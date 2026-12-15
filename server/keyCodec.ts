export type MediaKind = 'image' | 'video' | 'audio' | 'file';

export interface DecodedMediaKey {
  key: string;
  folderId: string | null;
  id: string;
  type: MediaKind;
  originalFilename: string;
  uploadedAt: number;
  extension: string;
  hasThumb: boolean;
}

const BASE_INVERSION = 9999999999999;

const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'avif', 'bmp', 'ico', 'tiff']);
const VIDEO_EXTS = new Set(['mp4', 'webm', 'mov', 'mkv', 'avi', 'm4v', 'ogv']);
const AUDIO_EXTS = new Set(['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac', 'opus', 'weba']);

export function detectMediaKind(mimeType: string, ext: string): { type: MediaKind; tag: 'img' | 'vid' | 'aud' | 'file' } {
  const mime = (mimeType || '').toLowerCase();
  const normalizedExt = (ext || '').toLowerCase();

  if (mime.startsWith('image/') || IMAGE_EXTS.has(normalizedExt)) {
    return { type: 'image', tag: 'img' };
  }
  if (mime.startsWith('video/') || VIDEO_EXTS.has(normalizedExt)) {
    return { type: 'video', tag: 'vid' };
  }
  if (mime.startsWith('audio/') || AUDIO_EXTS.has(normalizedExt)) {
    return { type: 'audio', tag: 'aud' };
  }
  return { type: 'file', tag: 'file' };
}

function tagToKind(tag: string, ext: string): MediaKind {
  if (tag === 'img' || tag === 'imgt') return 'image';
  if (tag === 'vid' || tag === 'vidt') return 'video';
  if (tag === 'aud') return 'audio';
  return detectMediaKind('', ext).type;
}

export function getThumbKey(id: string): string {
  return `thumbs/${id}.jpg`;
}

export function encodeMediaKey(
  filename: string,
  mimeType: string,
  folderId?: string | null,
  hasThumb?: boolean
): { key: string; id: string; type: MediaKind; folderId: string | null; hasThumb: boolean } {
  const extMatch = filename.match(/\.([a-zA-Z0-9]+)$/);
  const ext = extMatch ? extMatch[1].toLowerCase() : 'bin';
  const { type, tag } = detectMediaKind(mimeType, ext);

  const thumbEnabled = Boolean(hasThumb && (tag === 'img' || tag === 'vid'));
  const finalTag = thumbEnabled ? `${tag}t` : tag;

  const now = Date.now();
  const invertedTs = String(BASE_INVERSION - now).padStart(13, '0');
  const id = Math.random().toString(36).substring(2, 10);
  const safeBase64Name = Buffer.from(filename).toString('base64url');
  const cleanFolderId = folderId ? folderId.trim() : null;

  const prefix = cleanFolderId ? `v1/f/${cleanFolderId}/` : 'v1/';
  const key = `${prefix}${invertedTs}_${finalTag}_${id}_${safeBase64Name}.${ext}`;

  return { key, id, type, folderId: cleanFolderId, hasThumb: thumbEnabled };
}

export function rebuildKeyForFolder(existingKey: string, targetFolderId: string | null): string {
  const parts = existingKey.match(/^v1\/(?:f\/[a-zA-Z0-9_-]+\/)?(.+)$/);
  if (!parts) {
    throw new Error('Invalid media key format');
  }
  const leaf = parts[1];
  return targetFolderId ? `v1/f/${targetFolderId}/${leaf}` : `v1/${leaf}`;
}

export function decodeMediaKey(key: string, s3LastModified?: Date): DecodedMediaKey {
  const match = key.match(
    /^v1\/(?:f\/([a-zA-Z0-9_-]+)\/)?(\d{13})_(imgt?|vidt?|aud|file)_([a-zA-Z0-9]+)_(.+)\.([a-zA-Z0-9]+)$/
  );

  if (match) {
    const [, folderId, invertedTs, typeTag, id, safeBase64Name, ext] = match;
    const uploadedAt = BASE_INVERSION - Number(invertedTs);
    let originalFilename: string;
    try {
      originalFilename = Buffer.from(safeBase64Name, 'base64url').toString('utf-8');
    } catch {
      originalFilename = `file_${id}.${ext}`;
    }

    return {
      key,
      folderId: folderId || null,
      id,
      type: tagToKind(typeTag, ext),
      originalFilename,
      uploadedAt: isNaN(uploadedAt) ? (s3LastModified?.getTime() || Date.now()) : uploadedAt,
      extension: ext.toLowerCase(),
      hasThumb: typeTag === 'imgt' || typeTag === 'vidt',
    };
  }

  const id = Math.random().toString(36).substring(2, 10);
  const cleanName = key.split('/').pop() || key;
  const ext = (cleanName.match(/\.([a-zA-Z0-9]+)$/)?.[1] || '').toLowerCase();
  const { type } = detectMediaKind('', ext);

  return {
    key,
    folderId: null,
    id,
    type,
    originalFilename: cleanName,
    uploadedAt: s3LastModified?.getTime() || Date.now(),
    extension: ext,
    hasThumb: false,
  };
}
