import {
  ListObjectsV2Command,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
  CopyObjectCommand,
  CreateMultipartUploadCommand,
  UploadPartCommand,
  CompleteMultipartUploadCommand,
  AbortMultipartUploadCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { getS3Client, b2Config, isB2Configured } from './s3Client.ts';
import { encodeMediaKey, decodeMediaKey, rebuildKeyForFolder } from './keyCodec.ts';
import { verifyTurnstileToken } from './turnstile.ts';
import {
  validateFileType,
  validateFileSize,
  getBucketStorageUsage,
  adjustStorageCache,
  invalidateStorageCache,
} from './storageLimits.ts';
import {
  toPublicFolder,
  verifyFolderChainAccess,
  isValidFolderId,
  buildSignedStreamUrl,
} from './folderStore.ts';

function validateMediaKeyPath(key: unknown): key is string {
  return (
    typeof key === 'string' &&
    key.startsWith('v1/') &&
    !key.includes('..') &&
    !key.endsWith('.thumb.jpg') &&
    key.length > 5
  );
}

function getSidecarThumbKey(mediaKey: string): string {
  return `${mediaKey}.thumb.jpg`;
}

function buildContentDisposition(filename: string): string {
  const cleanFilename = filename.replace(/["\r\n]/g, '_');
  const asciiFallback = cleanFilename.replace(/[^\x20-\x7E]/g, '_').replace(/;/g, '_');
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(cleanFilename)}`;
}

export async function handleListMedia(params: {
  limit?: number;
  offset?: number;
  continuationToken?: string;
  filter?: string;
  sort?: string;
  search?: string;
  folderId?: string | null;
  folderTokens?: Record<string, string>;
}) {
  if (!isB2Configured()) {
    return {
      items: [],
      folders: [],
      allFolders: [],
      breadcrumbs: [],
      totalItems: 0,
      hasMore: false,
      nextOffset: 0,
      nextContinuationToken: null,
      configured: false,
      message: 'Backblaze B2 is not configured. Set B2_APPLICATION_KEY in .env.',
    };
  }

  const folderId = params.folderId ? params.folderId.trim() : null;
  const folderTokens = params.folderTokens || {};

  const access = await verifyFolderChainAccess(folderId, folderTokens);
  const publicAllFolders = access.allFolders.map(toPublicFolder);

  if (!access.allowed) {
    return {
      locked: true,
      lockedFolder: access.lockedFolder,
      breadcrumbs: access.chain,
      items: [],
      folders: [],
      allFolders: publicAllFolders,
      totalItems: 0,
      hasMore: false,
      nextOffset: 0,
      nextContinuationToken: null,
      configured: true,
    };
  }

  const s3 = getS3Client();
  const limit = Math.min(Math.max(params.limit || 48, 1), 120);
  const offset = Math.max(params.offset || 0, 0);
  const listPrefix = folderId ? `v1/f/${folderId}/` : 'v1/';

  const contents: Array<{ Key?: string; LastModified?: Date; Size?: number; ETag?: string }> = [];
  let s3Continuation = params.continuationToken || undefined;
  let pagesRead = 0;

  do {
    const listResponse: any = await s3.send(
      new ListObjectsV2Command({
        Bucket: b2Config.bucket,
        Prefix: listPrefix,
        Delimiter: '/',
        MaxKeys: 1000,
        ContinuationToken: s3Continuation,
      })
    );
    if (listResponse.Contents) {
      contents.push(...listResponse.Contents);
    }
    s3Continuation = listResponse.NextContinuationToken;
    pagesRead++;
  } while (s3Continuation && pagesRead < 5);

  const thumbKeySet = new Set<string>();
  for (const obj of contents) {
    if (obj.Key && obj.Key.endsWith('.thumb.jpg')) {
      thumbKeySet.add(obj.Key);
    }
  }

  const filter = params.filter || 'all';
  const search = (params.search || '').trim().toLowerCase();
  const sort = params.sort || 'newest';

  let childFolders = publicAllFolders.filter((f) => (f.parentId || null) === folderId);

  if (search) {
    childFolders = childFolders.filter((f) => f.name.toLowerCase().includes(search));
  }

  let decoded = contents
    .filter((item) => item.Key && !item.Key.endsWith('/') && !item.Key.endsWith('.thumb.jpg'))
    .map((item) => {
      const key = item.Key || '';
      const meta = decodeMediaKey(key, item.LastModified);
      return {
        ...meta,
        hasThumb: thumbKeySet.has(getSidecarThumbKey(key)),
        size: item.Size || 0,
        eTag: item.ETag || '',
      };
    });

  if (filter === 'image') {
    decoded = decoded.filter((i) => i.type === 'image');
  } else if (filter === 'video') {
    decoded = decoded.filter((i) => i.type === 'video');
  } else if (filter === 'audio') {
    decoded = decoded.filter((i) => i.type === 'audio');
  } else if (filter === 'other') {
    decoded = decoded.filter((i) => i.type === 'file');
  }

  if (search) {
    decoded = decoded.filter((i) => i.originalFilename.toLowerCase().includes(search));
  }

  if (sort === 'oldest') {
    decoded.sort((a, b) => a.uploadedAt - b.uploadedAt);
  } else {
    decoded.sort((a, b) => b.uploadedAt - a.uploadedAt);
  }

  const totalItems = decoded.length;
  const pageItems = decoded.slice(offset, offset + limit);
  const nextOffset = offset + pageItems.length;
  const hasMore = nextOffset < totalItems;

  const itemsWithUrls = await Promise.all(
    pageItems.map(async (item) => {
      try {
        const thumbPromise = item.hasThumb
          ? getSignedUrl(
              s3,
              new GetObjectCommand({ Bucket: b2Config.bucket, Key: getSidecarThumbKey(item.key) }),
              { expiresIn: 3600 }
            )
          : Promise.resolve(undefined);

        const [viewUrl, downloadUrl, thumbUrl] = await Promise.all([
          getSignedUrl(
            s3,
            new GetObjectCommand({ Bucket: b2Config.bucket, Key: item.key }),
            { expiresIn: 3600 }
          ),
          getSignedUrl(
            s3,
            new GetObjectCommand({
              Bucket: b2Config.bucket,
              Key: item.key,
              ResponseContentDisposition: buildContentDisposition(item.originalFilename),
            }),
            { expiresIn: 3600 }
          ),
          thumbPromise,
        ]);

        return {
          ...item,
          viewUrl,
          downloadUrl,
          thumbUrl,
          streamUrl: item.type === 'video' ? buildSignedStreamUrl(item.key) : undefined,
          isSvg: item.extension === 'svg',
        };
      } catch {
        return {
          ...item,
          viewUrl: '',
          downloadUrl: '',
          thumbUrl: undefined,
          streamUrl: undefined,
          isSvg: item.extension === 'svg',
        };
      }
    })
  );

  return {
    items: itemsWithUrls,
    folders: childFolders,
    allFolders: publicAllFolders,
    breadcrumbs: access.chain,
    totalItems,
    hasMore,
    nextOffset,
    nextContinuationToken: s3Continuation || null,
    configured: true,
    locked: false,
  };
}

export async function handleResolveMedia(
  params: { key?: string; id?: string; filename?: string; folderTokens?: Record<string, string> } | string,
  idArg?: string
) {
  if (!isB2Configured()) {
    throw new Error('Backblaze B2 is not configured.');
  }

  const s3 = getS3Client();

  let targetKey = typeof params === 'string' ? params : (params.key || '');
  let targetId = typeof params === 'object' ? params.id : idArg;
  let targetFilename = typeof params === 'object' ? (params.filename || '') : '';
  const folderTokens = typeof params === 'object' ? (params.folderTokens || {}) : {};

  if (targetKey && !targetKey.startsWith('v1/')) {
    if (!targetFilename && targetKey.includes('.')) {
      targetFilename = targetKey;
    } else if (!targetId) {
      targetId = targetKey;
    }
  }

  let finalKey = targetKey.startsWith('v1/') && !targetKey.endsWith('.thumb.jpg') ? targetKey : '';

  if (!finalKey) {
    let continuationToken: string | undefined = undefined;
    let foundKey: string | null = null;

    do {
      const listCmd: ListObjectsV2Command = new ListObjectsV2Command({
        Bucket: b2Config.bucket,
        Prefix: 'v1/',
        MaxKeys: 1000,
        ContinuationToken: continuationToken,
      });
      const listRes: any = await s3.send(listCmd);
      const contents = listRes.Contents || [];

      for (const item of contents) {
        if (!item.Key || item.Key.endsWith('.thumb.jpg')) continue;
        const decoded = decodeMediaKey(item.Key, item.LastModified);

        if (targetId && decoded.id === targetId) {
          foundKey = item.Key;
          break;
        }

        if (
          targetFilename &&
          decoded.originalFilename.toLowerCase() === targetFilename.toLowerCase()
        ) {
          foundKey = item.Key;
          break;
        }

        if (targetKey && (item.Key === targetKey || item.Key.endsWith(targetKey) || item.Key.includes(targetKey))) {
          foundKey = item.Key;
          break;
        }
      }

      if (foundKey) {
        finalKey = foundKey;
        break;
      }

      continuationToken = listRes.NextContinuationToken;
    } while (continuationToken);
  }

  if (!finalKey) {
    throw new Error('Media file not found.');
  }

  const decodedKey = decodeMediaKey(finalKey);
  if (decodedKey.folderId) {
    const access = await verifyFolderChainAccess(decodedKey.folderId, folderTokens);
    if (!access.allowed) {
      return {
        locked: true,
        lockedFolder: access.lockedFolder,
        folderId: decodedKey.folderId,
      };
    }
  }

  const head = await s3.send(
    new HeadObjectCommand({
      Bucket: b2Config.bucket,
      Key: finalKey,
    })
  );

  const decoded = decodeMediaKey(finalKey, head.LastModified);

  const [viewUrl, downloadUrl] = await Promise.all([
    getSignedUrl(
      s3,
      new GetObjectCommand({ Bucket: b2Config.bucket, Key: finalKey }),
      { expiresIn: 3600 }
    ),
    getSignedUrl(
      s3,
      new GetObjectCommand({
        Bucket: b2Config.bucket,
        Key: finalKey,
        ResponseContentDisposition: buildContentDisposition(decoded.originalFilename),
      }),
      { expiresIn: 3600 }
    ),
  ]);

  return {
    ...decoded,
    size: head.ContentLength || 0,
    contentType: head.ContentType || '',
    viewUrl,
    downloadUrl,
    streamUrl: decoded.type === 'video' ? buildSignedStreamUrl(finalKey) : undefined,
    isSvg: decoded.extension === 'svg',
    locked: false,
  };
}

export async function handlePresignPut(body: {
  filename: string;
  mimeType: string;
  sizeBytes: number;
  folderId?: string | null;
  hasThumb?: boolean;
  folderTokens?: Record<string, string>;
  turnstileToken?: string;
  remoteIp?: string;
}) {
  if (!isB2Configured()) {
    throw new Error('Backblaze B2 is not configured. Provide B2_APPLICATION_KEY.');
  }

  const turnstile = await verifyTurnstileToken(body.turnstileToken, body.remoteIp);
  if (!turnstile.success) {
    throw new Error(turnstile.error || 'Turnstile verification failed');
  }

  const folderId = body.folderId ? body.folderId.trim() : null;
  if (folderId) {
    const access = await verifyFolderChainAccess(folderId, body.folderTokens || {});
    if (!access.allowed) {
      throw new Error('Folder is locked. Unlock it before uploading.');
    }
  }

  const typeCheck = validateFileType(body.mimeType, body.filename);
  if (!typeCheck.valid) {
    throw new Error(typeCheck.error);
  }

  const sizeCheck = validateFileSize(body.sizeBytes);
  if (!sizeCheck.valid) {
    throw new Error(sizeCheck.error);
  }

  const storage = await getBucketStorageUsage();
  if (storage.usedBytes + body.sizeBytes > storage.maxBytes) {
    throw new Error('Storage limit exceeded. Bucket has reached maximum capacity.');
  }

  const s3 = getS3Client();
  const { key, id, type, hasThumb } = encodeMediaKey(
    body.filename,
    body.mimeType,
    folderId,
    Boolean(body.hasThumb)
  );

  const putCommand = new PutObjectCommand({
    Bucket: b2Config.bucket,
    Key: key,
    ContentType: body.mimeType || 'application/octet-stream',
  });

  const thumbPromise = hasThumb
    ? getSignedUrl(
        s3,
        new PutObjectCommand({
          Bucket: b2Config.bucket,
          Key: getSidecarThumbKey(key),
          ContentType: 'image/jpeg',
        }),
        { expiresIn: 900 }
      )
    : Promise.resolve(undefined);

  const [uploadUrl, thumbUploadUrl] = await Promise.all([
    getSignedUrl(s3, putCommand, { expiresIn: 900 }),
    thumbPromise,
  ]);

  adjustStorageCache(body.sizeBytes, 1);

  return {
    key,
    id,
    type,
    folderId,
    uploadUrl,
    thumbUploadUrl,
    method: 'PUT',
  };
}

export async function handlePresignThumb(body: {
  key: string;
  folderTokens?: Record<string, string>;
}) {
  if (!isB2Configured()) {
    throw new Error('Backblaze B2 is not configured.');
  }
  if (!validateMediaKeyPath(body.key)) {
    throw new Error('Invalid file key.');
  }

  const decoded = decodeMediaKey(body.key);
  if (decoded.folderId) {
    const access = await verifyFolderChainAccess(decoded.folderId, body.folderTokens || {});
    if (!access.allowed) {
      throw new Error('Folder is locked.');
    }
  }

  const s3 = getS3Client();
  const thumbKey = getSidecarThumbKey(body.key);
  const [thumbUploadUrl, thumbViewUrl] = await Promise.all([
    getSignedUrl(
      s3,
      new PutObjectCommand({
        Bucket: b2Config.bucket,
        Key: thumbKey,
        ContentType: 'image/jpeg',
      }),
      { expiresIn: 300 }
    ),
    getSignedUrl(
      s3,
      new GetObjectCommand({
        Bucket: b2Config.bucket,
        Key: thumbKey,
      }),
      { expiresIn: 3600 }
    ),
  ]);

  return { thumbUploadUrl, thumbViewUrl };
}

export async function handleMultipartStart(body: {
  filename: string;
  mimeType: string;
  sizeBytes: number;
  folderId?: string | null;
  hasThumb?: boolean;
  folderTokens?: Record<string, string>;
  turnstileToken?: string;
  remoteIp?: string;
}) {
  if (!isB2Configured()) {
    throw new Error('Backblaze B2 is not configured. Provide B2_APPLICATION_KEY.');
  }

  const turnstile = await verifyTurnstileToken(body.turnstileToken, body.remoteIp);
  if (!turnstile.success) {
    throw new Error(turnstile.error || 'Turnstile verification failed');
  }

  const folderId = body.folderId ? body.folderId.trim() : null;
  if (folderId) {
    const access = await verifyFolderChainAccess(folderId, body.folderTokens || {});
    if (!access.allowed) {
      throw new Error('Folder is locked. Unlock it before uploading.');
    }
  }

  const typeCheck = validateFileType(body.mimeType, body.filename);
  if (!typeCheck.valid) {
    throw new Error(typeCheck.error);
  }

  const sizeCheck = validateFileSize(body.sizeBytes);
  if (!sizeCheck.valid) {
    throw new Error(sizeCheck.error);
  }

  const storage = await getBucketStorageUsage();
  if (storage.usedBytes + body.sizeBytes > storage.maxBytes) {
    throw new Error('Storage limit exceeded. Bucket has reached maximum capacity.');
  }

  const s3 = getS3Client();
  const { key, id, type, hasThumb } = encodeMediaKey(
    body.filename,
    body.mimeType,
    folderId,
    Boolean(body.hasThumb)
  );

  const createCommand = new CreateMultipartUploadCommand({
    Bucket: b2Config.bucket,
    Key: key,
    ContentType: body.mimeType || 'application/octet-stream',
  });

  const thumbPromise = hasThumb
    ? getSignedUrl(
        s3,
        new PutObjectCommand({
          Bucket: b2Config.bucket,
          Key: getSidecarThumbKey(key),
          ContentType: 'image/jpeg',
        }),
        { expiresIn: 900 }
      )
    : Promise.resolve(undefined);

  const [response, thumbUploadUrl] = await Promise.all([
    s3.send(createCommand),
    thumbPromise,
  ]);

  adjustStorageCache(body.sizeBytes, 1);

  return {
    key,
    id,
    type,
    folderId,
    uploadId: response.UploadId,
    thumbUploadUrl,
  };
}

export async function handleMultipartSignPart(body: {
  key: string;
  uploadId: string;
  partNumber: number;
}) {
  if (!isB2Configured()) {
    throw new Error('Backblaze B2 is not configured.');
  }
  if (!validateMediaKeyPath(body.key)) {
    throw new Error('Invalid key');
  }

  const s3 = getS3Client();
  const uploadPartCommand = new UploadPartCommand({
    Bucket: b2Config.bucket,
    Key: body.key,
    UploadId: body.uploadId,
    PartNumber: body.partNumber,
  });

  const uploadUrl = await getSignedUrl(s3, uploadPartCommand, { expiresIn: 900 });

  return {
    partNumber: body.partNumber,
    uploadUrl,
  };
}

export async function handleMultipartComplete(body: {
  key: string;
  uploadId: string;
  parts: Array<{ PartNumber: number; ETag: string }>;
}) {
  if (!isB2Configured()) {
    throw new Error('Backblaze B2 is not configured.');
  }
  if (!validateMediaKeyPath(body.key)) {
    throw new Error('Invalid key');
  }

  const s3 = getS3Client();
  const sortedParts = [...body.parts].sort((a, b) => a.PartNumber - b.PartNumber);

  const completeCommand = new CompleteMultipartUploadCommand({
    Bucket: b2Config.bucket,
    Key: body.key,
    UploadId: body.uploadId,
    MultipartUpload: {
      Parts: sortedParts,
    },
  });

  const response = await s3.send(completeCommand);

  return {
    success: true,
    location: response.Location,
    key: body.key,
  };
}

export async function handleMultipartAbort(body: {
  key: string;
  uploadId: string;
}) {
  if (!isB2Configured() || !validateMediaKeyPath(body.key)) {
    return { aborted: false };
  }

  const s3 = getS3Client();
  const abortCommand = new AbortMultipartUploadCommand({
    Bucket: b2Config.bucket,
    Key: body.key,
    UploadId: body.uploadId,
  });

  await s3.send(abortCommand);
  invalidateStorageCache();
  return { aborted: true };
}

export async function handleDeleteMedia(body: {
  key: string;
  folderTokens?: Record<string, string>;
}) {
  if (!isB2Configured()) {
    throw new Error('Backblaze B2 is not configured.');
  }
  if (!validateMediaKeyPath(body.key)) {
    throw new Error('Invalid file key.');
  }

  const decoded = decodeMediaKey(body.key);
  if (decoded.folderId) {
    const access = await verifyFolderChainAccess(decoded.folderId, body.folderTokens || {});
    if (!access.allowed) {
      throw new Error('Folder is locked. Unlock it before deleting files.');
    }
  }

  const s3 = getS3Client();
  await Promise.all([
    s3.send(
      new DeleteObjectCommand({
        Bucket: b2Config.bucket,
        Key: body.key,
      })
    ),
    s3
      .send(
        new DeleteObjectCommand({
          Bucket: b2Config.bucket,
          Key: getSidecarThumbKey(body.key),
        })
      )
      .catch(() => {}),
  ]);

  invalidateStorageCache();

  return { deleted: true, key: body.key };
}

export async function handleMoveMedia(body: {
  key: string;
  targetFolderId: string | null;
  folderTokens?: Record<string, string>;
}) {
  if (!isB2Configured()) {
    throw new Error('Backblaze B2 is not configured.');
  }
  if (!validateMediaKeyPath(body.key)) {
    throw new Error('Invalid file key.');
  }

  const targetFolderId = body.targetFolderId ? body.targetFolderId.trim() : null;
  if (targetFolderId && !isValidFolderId(targetFolderId)) {
    throw new Error('Invalid target folder ID.');
  }

  const tokens = body.folderTokens || {};
  const decoded = decodeMediaKey(body.key);

  if (decoded.folderId) {
    const srcAccess = await verifyFolderChainAccess(decoded.folderId, tokens);
    if (!srcAccess.allowed) {
      throw new Error('Source folder is locked.');
    }
  }

  if (targetFolderId) {
    const dstAccess = await verifyFolderChainAccess(targetFolderId, tokens);
    if (!dstAccess.allowed) {
      return {
        moved: false,
        locked: true,
        lockedFolder: dstAccess.lockedFolder,
        error: 'Target folder is password protected. Unlock it first.',
      };
    }
  }

  if ((decoded.folderId || null) === targetFolderId) {
    return { moved: true, oldKey: body.key, newKey: body.key };
  }

  const newKey = rebuildKeyForFolder(body.key, targetFolderId);
  const encodedSourceKey = body.key.split('/').map(encodeURIComponent).join('/');
  const s3 = getS3Client();

  await s3.send(
    new CopyObjectCommand({
      Bucket: b2Config.bucket,
      CopySource: `${b2Config.bucket}/${encodedSourceKey}`,
      Key: newKey,
      MetadataDirective: 'COPY',
    })
  );

  await s3.send(
    new DeleteObjectCommand({
      Bucket: b2Config.bucket,
      Key: body.key,
    })
  );

  // Move sidecar thumbnail if present
  const oldThumbKey = getSidecarThumbKey(body.key);
  const newThumbKey = getSidecarThumbKey(newKey);
  const encodedOldThumb = oldThumbKey.split('/').map(encodeURIComponent).join('/');
  try {
    await s3.send(
      new CopyObjectCommand({
        Bucket: b2Config.bucket,
        CopySource: `${b2Config.bucket}/${encodedOldThumb}`,
        Key: newThumbKey,
        MetadataDirective: 'COPY',
      })
    );
    await s3.send(
      new DeleteObjectCommand({
        Bucket: b2Config.bucket,
        Key: oldThumbKey,
      })
    );
  } catch {}

  return {
    moved: true,
    oldKey: body.key,
    newKey,
    targetFolderId,
  };
}

export async function handleStats() {
  const usage = await getBucketStorageUsage();
  return {
    ...usage,
    configured: isB2Configured(),
  };
}
