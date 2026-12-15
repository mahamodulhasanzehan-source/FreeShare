import crypto from 'crypto';
import {
  ListObjectsV2Command,
  DeleteObjectCommand,
  ListMultipartUploadsCommand,
  AbortMultipartUploadCommand,
} from '@aws-sdk/client-s3';
import { getS3Client, b2Config, isB2Configured } from './s3Client.ts';
import { decodeMediaKey, getThumbKey } from './keyCodec.ts';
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
} from './folderStore.ts';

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
    const extraThumbKeys = keys
      .map((k) => decodeMediaKey(k))
      .filter((d) => d.hasThumb)
      .map((d) => getThumbKey(d.id));

    const allDeleteKeys = [...keys, ...extraThumbKeys];
    for (let i = 0; i < allDeleteKeys.length; i += 20) {
      const batch = allDeleteKeys.slice(i, i + 20);
      await Promise.all(
        batch.map((Key) =>
          s3.send(new DeleteObjectCommand({ Bucket: b2Config.bucket, Key })).catch(() => {})
        )
      );
    }
    deletedCount += keys.length;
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
