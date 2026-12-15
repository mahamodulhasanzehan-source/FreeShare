import { ListObjectsV2Command, type ListObjectsV2CommandOutput } from '@aws-sdk/client-s3';
import { getS3Client, b2Config, isB2Configured } from './s3Client.ts';

const MAX_SINGLE_FILE_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB hard ceiling per file

export function validateFileType(_mimeType: string, filename: string): { valid: boolean; error?: string } {
  const trimmed = (filename || '').trim();
  if (!trimmed || trimmed.length > 512) {
    return { valid: false, error: 'Invalid filename.' };
  }
  return { valid: true };
}

export function validateFileSize(sizeBytes: number): { valid: boolean; error?: string } {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return { valid: false, error: 'File size must be greater than 0 bytes' };
  }
  if (sizeBytes > MAX_SINGLE_FILE_BYTES) {
    return { valid: false, error: 'File size exceeds maximum supported limit (5 GB)' };
  }
  return { valid: true };
}

const USAGE_CACHE_TTL_MS = 60_000;
let cachedUsage: { usedBytes: number; fileCount: number; expiresAt: number } | null = null;

export function invalidateStorageCache(): void {
  cachedUsage = null;
}

export function adjustStorageCache(deltaBytes: number, deltaCount: number): void {
  if (!cachedUsage) return;
  cachedUsage.usedBytes = Math.max(0, cachedUsage.usedBytes + deltaBytes);
  cachedUsage.fileCount = Math.max(0, cachedUsage.fileCount + deltaCount);
}

export async function getBucketStorageUsage(): Promise<{ usedBytes: number; maxBytes: number; fileCount: number }> {
  if (!isB2Configured()) {
    return { usedBytes: 0, maxBytes: b2Config.maxTotalStorageBytes, fileCount: 0 };
  }

  if (cachedUsage && Date.now() < cachedUsage.expiresAt) {
    return {
      usedBytes: cachedUsage.usedBytes,
      maxBytes: b2Config.maxTotalStorageBytes,
      fileCount: cachedUsage.fileCount,
    };
  }

  try {
    const s3 = getS3Client();
    let totalBytes = 0;
    let fileCount = 0;
    let continuationToken: string | undefined = undefined;

    do {
      const command: ListObjectsV2Command = new ListObjectsV2Command({
        Bucket: b2Config.bucket,
        Prefix: 'v1/',
        ContinuationToken: continuationToken,
        MaxKeys: 1000,
      });
      const response: ListObjectsV2CommandOutput = await s3.send(command);
      if (response.Contents) {
        for (const item of response.Contents) {
          totalBytes += item.Size || 0;
          if (item.Key && !item.Key.endsWith('.thumb.jpg')) {
            fileCount++;
          }
        }
      }
      continuationToken = response.NextContinuationToken;
    } while (continuationToken);

    cachedUsage = {
      usedBytes: totalBytes,
      fileCount,
      expiresAt: Date.now() + USAGE_CACHE_TTL_MS,
    };

    return {
      usedBytes: totalBytes,
      maxBytes: b2Config.maxTotalStorageBytes,
      fileCount,
    };
  } catch {
    return { usedBytes: 0, maxBytes: b2Config.maxTotalStorageBytes, fileCount: 0 };
  }
}
