import crypto from 'crypto';
import {
  ListObjectsV2Command,
  GetObjectCommand,
  DeleteObjectCommand,
  ListMultipartUploadsCommand,
  AbortMultipartUploadCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { getS3Client, b2Config, isB2Configured } from './s3Client.ts';
import { decodeMediaKey } from './keyCodec.ts';
import { invalidateStorageCache } from './storageLimits.ts';
import {
  isValidFolderId,
  hashPassword,
  verifyPassword,
  signFolderToken,
  toPublicFolder,
  listAllFolderRecords,
  getFolderRecord,
  saveFolderRecord,
  deleteFolderRecord,
  verifyFolderChainAccess,
  buildSignedStreamUrl,
  type FolderRecord,
} from './folderStore.ts';

function buildDownloadDisposition(filename: string): string {
  const cleanFilename = filename.replace(/["\r\n]/g, '_');
  const asciiFallback = cleanFilename.replace(/[^\x20-\x7E]/g, '_').replace(/;/g, '_');
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(cleanFilename)}`;
}

export async function handleListFolders() {
  if (!isB2Configured()) {
    return { folders: [], configured: false };
  }
  const all = await listAllFolderRecords();
  return {
    folders: all.map(toPublicFolder),
    configured: true,
  };
}

export async function handleCreateFolder(body: {
  name: string;
  parentId?: string | null;
  password?: string;
  folderTokens?: Record<string, string>;
}) {
  if (!isB2Configured()) {
    throw new Error('Backblaze B2 is not configured.');
  }

  const trimmedName = (body.name || '').trim();
  if (!trimmedName || trimmedName.length > 80) {
    throw new Error('Folder name must be between 1 and 80 characters.');
  }
  if (/[\\/]/.test(trimmedName)) {
    throw new Error('Folder name cannot contain slashes.');
  }

  const parentId = body.parentId ? body.parentId.trim() : null;
  if (parentId) {
    const access = await verifyFolderChainAccess(parentId, body.folderTokens || {});
    if (!access.allowed) {
      throw new Error('Parent folder is locked. Unlock it first.');
    }
  }

  const all = await listAllFolderRecords(true);
  const duplicate = all.find(
    (f) =>
      (f.parentId || null) === parentId &&
      f.name.toLowerCase() === trimmedName.toLowerCase()
  );
  if (duplicate) {
    throw new Error('A folder with this name already exists here.');
  }

  const id = `fld_${crypto.randomBytes(5).toString('hex')}`;
  const rawPassword = typeof body.password === 'string' ? body.password : '';
  const passwordHash = rawPassword.length > 0 ? hashPassword(rawPassword) : null;

  const record = {
    id,
    name: trimmedName,
    parentId,
    createdAt: Date.now(),
    passwordHash,
  };

  await saveFolderRecord(record);

  const auth = passwordHash ? signFolderToken(id) : null;
  return {
    folder: toPublicFolder(record),
    token: auth?.token,
    expiresAt: auth?.expiresAt,
  };
}

export async function handleEnsureFolderPath(body: {
  parentId?: string | null;
  paths: string[];
  folderTokens?: Record<string, string>;
}) {
  if (!isB2Configured()) {
    throw new Error('Backblaze B2 is not configured.');
  }

  const rootParentId = body.parentId ? body.parentId.trim() : null;
  const tokens = body.folderTokens || {};

  if (rootParentId) {
    const access = await verifyFolderChainAccess(rootParentId, tokens);
    if (!access.allowed) {
      return {
        locked: true,
        lockedFolder: access.lockedFolder,
        error: 'Parent folder is locked. Unlock it first.',
      };
    }
  }

  const rawPaths = Array.isArray(body.paths) ? body.paths : [];
  const uniquePaths = Array.from(
    new Set(
      rawPaths
        .map((p) => (typeof p === 'string' ? p.trim().replace(/^\/+|\/+$/g, '') : ''))
        .filter(Boolean)
    )
  ).slice(0, 500);

  const workingFolders: FolderRecord[] = [...(await listAllFolderRecords(true))];
  const pathMap: Record<string, string> = {};
  let createdCount = 0;

  for (const relPath of uniquePaths) {
    const segments = relPath.split('/').map((s) => s.trim()).filter(Boolean);
    if (segments.length === 0) continue;

    let currParentId = rootParentId;
    for (const seg of segments) {
      if (seg === '.' || seg === '..' || /[\\/]/.test(seg) || seg.length > 80) {
        throw new Error(`Invalid folder segment "${seg}".`);
      }

      const existing = workingFolders.find(
        (f) =>
          (f.parentId || null) === currParentId &&
          f.name.toLowerCase() === seg.toLowerCase()
      );

      if (existing) {
        if (existing.passwordHash) {
          const subAccess = await verifyFolderChainAccess(existing.id, tokens);
          if (!subAccess.allowed) {
            return {
              locked: true,
              lockedFolder: subAccess.lockedFolder,
              error: `Folder "${existing.name}" is locked. Unlock it first.`,
            };
          }
        }
        currParentId = existing.id;
      } else {
        const record: FolderRecord = {
          id: `fld_${crypto.randomBytes(5).toString('hex')}`,
          name: seg,
          parentId: currParentId,
          createdAt: Date.now(),
          passwordHash: null,
        };
        await saveFolderRecord(record);
        workingFolders.push(record);
        currParentId = record.id;
        createdCount++;
      }
    }

    if (currParentId) {
      pathMap[relPath] = currParentId;
    }
  }

  return {
    pathMap,
    createdCount,
    locked: false,
  };
}

export async function handleUnlockFolder(body: { folderId: string; password: string }) {
  if (!isB2Configured()) {
    throw new Error('Backblaze B2 is not configured.');
  }
  if (!isValidFolderId(body.folderId)) {
    throw new Error('Invalid folder ID.');
  }

  const record = await getFolderRecord(body.folderId);
  if (!record) {
    throw new Error('Folder not found.');
  }

  if (!record.passwordHash) {
    return {
      unlocked: true,
      folderId: record.id,
      folder: toPublicFolder(record),
    };
  }

  const ok = verifyPassword(typeof body.password === 'string' ? body.password : '', record.passwordHash);
  if (!ok) {
    throw new Error('Incorrect folder password.');
  }

  const { token, expiresAt } = signFolderToken(record.id);
  return {
    unlocked: true,
    folderId: record.id,
    folder: toPublicFolder(record),
    token,
    expiresAt,
  };
}

export async function handleFolderDownloadManifest(body: {
  folderId: string;
  folderTokens?: Record<string, string>;
}) {
  if (!isB2Configured()) {
    throw new Error('Backblaze B2 is not configured.');
  }
  if (!isValidFolderId(body.folderId)) {
    throw new Error('Invalid folder ID.');
  }

  const tokens = body.folderTokens || {};
  const access = await verifyFolderChainAccess(body.folderId, tokens);
  if (!access.allowed) {
    return {
      locked: true,
      lockedFolder: access.lockedFolder,
      error: 'Folder is locked. Unlock it first.',
    };
  }

  const rootFolder = access.chain[access.chain.length - 1];
  if (!rootFolder) {
    throw new Error('Folder not found.');
  }

  const all = access.allFolders;
  const subtree: Array<{ id: string; relDir: string }> = [
    { id: rootFolder.id, relDir: rootFolder.name },
  ];
  const seen = new Set<string>([rootFolder.id]);
  const queue: Array<{ id: string; relDir: string }> = [
    { id: rootFolder.id, relDir: rootFolder.name },
  ];

  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const f of all) {
      if (f.parentId === curr.id && !seen.has(f.id)) {
        if (f.passwordHash) {
          const childAccess = await verifyFolderChainAccess(f.id, tokens);
          if (!childAccess.allowed) {
            return {
              locked: true,
              lockedFolder: childAccess.lockedFolder,
              error: `Subfolder "${f.name}" is locked. Unlock it first.`,
            };
          }
        }
        const entry = { id: f.id, relDir: `${curr.relDir}/${f.name}` };
        seen.add(f.id);
        subtree.push(entry);
        queue.push(entry);
      }
    }
  }

  const s3 = getS3Client();
  const usedPaths = new Set<string>();
  const rawFiles: Array<{
    key: string;
    relativePath: string;
    filename: string;
    size: number;
  }> = [];

  const dedupeRelativePath = (relDir: string, filename: string): string => {
    const candidate = `${relDir}/${filename}`;
    if (!usedPaths.has(candidate.toLowerCase())) {
      usedPaths.add(candidate.toLowerCase());
      return candidate;
    }
    const dotIdx = filename.lastIndexOf('.');
    const base = dotIdx > 0 ? filename.slice(0, dotIdx) : filename;
    const ext = dotIdx > 0 ? filename.slice(dotIdx) : '';
    let counter = 2;
    while (true) {
      const next = `${relDir}/${base} (${counter})${ext}`;
      if (!usedPaths.has(next.toLowerCase())) {
        usedPaths.add(next.toLowerCase());
        return next;
      }
      counter++;
    }
  };

  for (const folderEntry of subtree) {
    let continuationToken: string | undefined = undefined;
    do {
      const res: any = await s3.send(
        new ListObjectsV2Command({
          Bucket: b2Config.bucket,
          Prefix: `v1/f/${folderEntry.id}/`,
          Delimiter: '/',
          MaxKeys: 1000,
          ContinuationToken: continuationToken,
        })
      );

      for (const obj of res.Contents || []) {
        if (!obj.Key || obj.Key.endsWith('/') || obj.Key.endsWith('.thumb.jpg')) continue;
        const meta = decodeMediaKey(obj.Key, obj.LastModified);
        rawFiles.push({
          key: obj.Key,
          relativePath: dedupeRelativePath(folderEntry.relDir, meta.originalFilename),
          filename: meta.originalFilename,
          size: obj.Size || 0,
        });
      }

      continuationToken = res.NextContinuationToken;
    } while (continuationToken);
  }

  const files = await Promise.all(
    rawFiles.map(async (f) => {
      const [viewUrl, downloadUrl] = await Promise.all([
        getSignedUrl(
          s3,
          new GetObjectCommand({ Bucket: b2Config.bucket, Key: f.key }),
          { expiresIn: 3600 }
        ),
        getSignedUrl(
          s3,
          new GetObjectCommand({
            Bucket: b2Config.bucket,
            Key: f.key,
            ResponseContentDisposition: buildDownloadDisposition(f.filename),
          }),
          { expiresIn: 3600 }
        ),
      ]);
      return {
        ...f,
        viewUrl,
        downloadUrl,
        streamUrl: buildSignedStreamUrl(f.key),
      };
    })
  );

  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);

  return {
    folderId: rootFolder.id,
    folderName: rootFolder.name,
    totalFiles: files.length,
    totalBytes,
    files,
    locked: false,
  };
}

async function deleteAllObjectsWithPrefix(prefix: string): Promise<number> {
  const s3 = getS3Client();
  let deletedCount = 0;
  let continuationToken: string | undefined = undefined;

  do {
    const res: any = await s3.send(
      new ListObjectsV2Command({
        Bucket: b2Config.bucket,
        Prefix: prefix,
        MaxKeys: 1000,
        ContinuationToken: continuationToken,
      })
    );
    const keys = (res.Contents || []).map((c: any) => c.Key).filter(Boolean) as string[];

    for (let i = 0; i < keys.length; i += 20) {
      const batch = keys.slice(i, i + 20);
      await Promise.all(
        batch.map((Key) =>
          s3.send(new DeleteObjectCommand({ Bucket: b2Config.bucket, Key })).catch(() => {})
        )
      );
    }
    deletedCount += keys.filter((k) => !k.endsWith('.thumb.jpg')).length;
    continuationToken = res.NextContinuationToken;
  } while (continuationToken);

  try {
    const mpRes: any = await s3.send(
      new ListMultipartUploadsCommand({
        Bucket: b2Config.bucket,
        Prefix: prefix,
      })
    );
    const uploads = mpRes.Uploads || [];
    for (const u of uploads) {
      if (u.Key && u.UploadId) {
        await s3
          .send(
            new AbortMultipartUploadCommand({
              Bucket: b2Config.bucket,
              Key: u.Key,
              UploadId: u.UploadId,
            })
          )
          .catch(() => {});
      }
    }
  } catch {}

  return deletedCount;
}

export async function handleDeleteFolder(body: {
  folderId: string;
  folderTokens?: Record<string, string>;
}) {
  if (!isB2Configured()) {
    throw new Error('Backblaze B2 is not configured.');
  }
  if (!isValidFolderId(body.folderId)) {
    throw new Error('Invalid folder ID.');
  }

  const tokens = body.folderTokens || {};
  const access = await verifyFolderChainAccess(body.folderId, tokens);
  if (!access.allowed) {
    throw new Error('Folder is locked. Unlock it before deleting.');
  }

  const all = access.allFolders;
  const toDeleteIds: string[] = [body.folderId];
  const queue = [body.folderId];

  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const f of all) {
      if (f.parentId === curr && !toDeleteIds.includes(f.id)) {
        if (f.passwordHash) {
          const childAccess = await verifyFolderChainAccess(f.id, tokens);
          if (!childAccess.allowed) {
            throw new Error(`Subfolder "${f.name}" is password protected. Unlock it first.`);
          }
        }
        toDeleteIds.push(f.id);
        queue.push(f.id);
      }
    }
  }

  let deletedFiles = 0;
  for (const fid of toDeleteIds) {
    deletedFiles += await deleteAllObjectsWithPrefix(`v1/f/${fid}/`);
    await deleteFolderRecord(fid);
  }

  invalidateStorageCache();

  return {
    deleted: true,
    folderId: body.folderId,
    deletedFolders: toDeleteIds.length,
    deletedFiles,
  };
}
