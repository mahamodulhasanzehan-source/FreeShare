import crypto from 'crypto';
import {
  ListObjectsV2Command,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getS3Client, b2Config, isB2Configured } from './s3Client.ts';

export interface FolderRecord {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: number;
  passwordHash: string | null;
}

export interface PublicFolder {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: number;
  hasPassword: boolean;
}

const FOLDER_PREFIX = 'folders/';
const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');
const FOLDER_CACHE_TTL_MS = 30_000;

let cachedFolders: { records: FolderRecord[]; expiresAt: number } | null = null;

export function invalidateFolderCache(): void {
  cachedFolders = null;
}

function getTokenSecret(): string {
  if (process.env.SESSION_SECRET) {
    return process.env.SESSION_SECRET;
  }
  if (b2Config.applicationKey) {
    return crypto
      .createHmac('sha256', b2Config.applicationKey)
      .update('flaremedia-folder-session-v1')
      .digest('hex');
  }
  return EPHEMERAL_FALLBACK_SECRET;
}

export function isValidFolderId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{4,32}$/.test(id);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function signFolderToken(folderId: string): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + 12 * 60 * 60 * 1000;
  const payload = Buffer.from(JSON.stringify({ folderId, exp: expiresAt })).toString('base64url');
  const sig = crypto.createHmac('sha256', getTokenSecret()).update(payload).digest('base64url');
  return { token: `${payload}.${sig}`, expiresAt };
}

export function verifyFolderToken(token: string, expectedFolderId: string): boolean {
  if (!token || typeof token !== 'string') return false;
  const dotIdx = token.indexOf('.');
  if (dotIdx === -1) return false;

  const payload = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  const expectedSig = crypto.createHmac('sha256', getTokenSecret()).update(payload).digest('base64url');

  const bufA = Buffer.from(providedSig);
  const bufB = Buffer.from(expectedSig);
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      folderId?: string;
      exp?: number;
    };
    if (!parsed.folderId || !parsed.exp) return false;
    if (Date.now() > parsed.exp) return false;
    return parsed.folderId === expectedFolderId;
  } catch {
    return false;
  }
}

export function buildSignedStreamUrl(key: string, ttlSeconds = 3600): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = crypto
    .createHmac('sha256', getTokenSecret())
    .update(`stream:${key}:${exp}`)
    .digest('base64url');
  return `/api/stream?key=${encodeURIComponent(key)}&exp=${exp}&sig=${sig}`;
}

export function verifyStreamSignature(key: string, expRaw: string, sig: string): boolean {
  if (!key || !expRaw || !sig) return false;
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || Math.floor(Date.now() / 1000) > exp) {
    return false;
  }
  const expectedSig = crypto
    .createHmac('sha256', getTokenSecret())
    .update(`stream:${key}:${exp}`)
    .digest('base64url');
  const bufA = Buffer.from(sig);
  const bufB = Buffer.from(expectedSig);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function toPublicFolder(record: FolderRecord): PublicFolder {
  return {
    id: record.id,
    name: record.name,
    parentId: record.parentId,
    createdAt: record.createdAt,
    hasPassword: Boolean(record.passwordHash),
  };
}

async function readStreamToString(body: any): Promise<string> {
  if (!body) return '';
  if (typeof body.transformToString === 'function') {
    return await body.transformToString('utf-8');
  }
  const chunks: Buffer[] = [];
  for await (const chunk of body) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf-8');
}

export async function listAllFolderRecords(forceRefresh = false): Promise<FolderRecord[]> {
  if (!isB2Configured()) return [];

  if (!forceRefresh && cachedFolders && Date.now() < cachedFolders.expiresAt) {
    return cachedFolders.records;
  }

  const s3 = getS3Client();
  const keys: string[] = [];
  let continuationToken: string | undefined = undefined;

  do {
    const res: any = await s3.send(
      new ListObjectsV2Command({
        Bucket: b2Config.bucket,
        Prefix: FOLDER_PREFIX,
        MaxKeys: 1000,
        ContinuationToken: continuationToken,
      })
    );
    for (const obj of res.Contents || []) {
      if (obj.Key && obj.Key.endsWith('.json')) {
        keys.push(obj.Key);
      }
    }
    continuationToken = res.NextContinuationToken;
  } while (continuationToken);

  const records = await Promise.all(
    keys.map(async (key) => {
      try {
        const res = await s3.send(
          new GetObjectCommand({
            Bucket: b2Config.bucket,
            Key: key,
          })
        );
        const text = await readStreamToString(res.Body);
        return JSON.parse(text) as FolderRecord;
      } catch {
        return null;
      }
    })
  );

  const sorted = records
    .filter((r): r is FolderRecord => Boolean(r && r.id && r.name))
    .sort((a, b) => a.name.localeCompare(b.name));

  cachedFolders = {
    records: sorted,
    expiresAt: Date.now() + FOLDER_CACHE_TTL_MS,
  };

  return sorted;
}

export async function getFolderRecord(folderId: string): Promise<FolderRecord | null> {
  if (!isB2Configured() || !isValidFolderId(folderId)) return null;
  if (cachedFolders && Date.now() < cachedFolders.expiresAt) {
    const hit = cachedFolders.records.find((r) => r.id === folderId);
    if (hit) return hit;
  }

  const s3 = getS3Client();
  try {
    const res = await s3.send(
      new GetObjectCommand({
        Bucket: b2Config.bucket,
        Key: `${FOLDER_PREFIX}${folderId}.json`,
      })
    );
    const text = await readStreamToString(res.Body);
    return JSON.parse(text) as FolderRecord;
  } catch {
    return null;
  }
}

export async function saveFolderRecord(record: FolderRecord): Promise<void> {
  const s3 = getS3Client();
  await s3.send(
    new PutObjectCommand({
      Bucket: b2Config.bucket,
      Key: `${FOLDER_PREFIX}${record.id}.json`,
      Body: JSON.stringify(record),
      ContentType: 'application/json',
    })
  );
  invalidateFolderCache();
}

export async function deleteFolderRecord(folderId: string): Promise<void> {
  if (!isValidFolderId(folderId)) return;
  const s3 = getS3Client();
  await s3.send(
    new DeleteObjectCommand({
      Bucket: b2Config.bucket,
      Key: `${FOLDER_PREFIX}${folderId}.json`,
    })
  );
  invalidateFolderCache();
}

export async function verifyFolderChainAccess(
  folderId: string | null,
  tokens: Record<string, string>
): Promise<{
  allowed: boolean;
  lockedFolder?: PublicFolder;
  chain: PublicFolder[];
  allFolders: FolderRecord[];
}> {
  const all = await listAllFolderRecords();

  if (!folderId) {
    return { allowed: true, chain: [], allFolders: all };
  }
  if (!isValidFolderId(folderId)) {
    throw new Error('Invalid folder ID');
  }

  const map = new Map<string, FolderRecord>();
  for (const f of all) map.set(f.id, f);

  const chainRecords: FolderRecord[] = [];
  const visited = new Set<string>();
  let currId: string | null = folderId;

  while (currId) {
    if (visited.has(currId)) break;
    visited.add(currId);
    const rec = map.get(currId);
    if (!rec) {
      throw new Error('Folder not found');
    }
    chainRecords.unshift(rec);
    currId = rec.parentId;
  }

  const chain = chainRecords.map(toPublicFolder);

  for (const rec of chainRecords) {
    if (rec.passwordHash) {
      const token = tokens[rec.id];
      if (!token || !verifyFolderToken(token, rec.id)) {
        return { allowed: false, lockedFolder: toPublicFolder(rec), chain, allFolders: all };
      }
    }
  }

  return { allowed: true, chain, allFolders: all };
}
