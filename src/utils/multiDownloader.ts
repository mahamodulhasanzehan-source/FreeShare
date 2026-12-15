import { Zip, ZipPassThrough } from 'fflate';
import type { MediaItem, DownloadProgressState } from '../types/media.ts';

export interface ZipDownloadEntry {
  relativePath: string;
  filename: string;
  size: number;
  viewUrl: string;
  streamUrl?: string;
}

const STREAM_CHUNK_SIZE = 2 * 1024 * 1024;

function triggerBrowserSave(href: string, filename: string, newTabFallback = false): void {
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  if (newTabFallback) {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  }
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function downloadMultipleDirect(items: MediaItem[]): Promise<void> {
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const targetUrl = item.downloadUrl || item.viewUrl;
    if (!targetUrl) continue;
    triggerBrowserSave(targetUrl, item.originalFilename, !item.downloadUrl);
    if (i < items.length - 1) {
      await new Promise((r) => setTimeout(r, 260));
    }
  }
}

async function fetchViaStreamRange(
  streamUrl: string,
  expectedSize: number,
  signal: AbortSignal,
  onBytes: (delta: number) => void
): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let offset = 0;
  let total = expectedSize;

  while (true) {
    if (signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const end = total > 0 ? Math.min(offset + STREAM_CHUNK_SIZE - 1, total - 1) : offset + STREAM_CHUNK_SIZE - 1;
    const res = await fetch(streamUrl, {
      headers: { Range: `bytes=${offset}-${end}` },
      signal,
    });

    if (!res.ok && res.status !== 206) {
      throw new Error(`Download failed (HTTP ${res.status})`);
    }

    const contentRange = res.headers.get('Content-Range');
    if (contentRange) {
      const match = contentRange.match(/bytes\s+\d+-\d+\/(\d+)/i);
      if (match) {
        total = Number(match[1]);
      }
    }

    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength === 0) break;

    chunks.push(buf);
    onBytes(buf.byteLength);
    offset += buf.byteLength;

    if (total > 0 && offset >= total) break;
    if (total <= 0 && buf.byteLength < STREAM_CHUNK_SIZE) break;
  }

  const combined = new Uint8Array(offset);
  let pos = 0;
  for (const c of chunks) {
    combined.set(c, pos);
    pos += c.byteLength;
  }
  return combined;
}

async function fetchEntryBytes(
  entry: ZipDownloadEntry,
  signal: AbortSignal,
  onBytes: (delta: number) => void
): Promise<Uint8Array> {
  let fetchedViaDirect = 0;

  try {
    const res = await fetch(entry.viewUrl, { signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          chunks.push(value);
          total += value.byteLength;
          fetchedViaDirect += value.byteLength;
          onBytes(value.byteLength);
        }
      }

      const out = new Uint8Array(total);
      let pos = 0;
      for (const c of chunks) {
        out.set(c, pos);
        pos += c.byteLength;
      }
      return out;
    }

    const arr = new Uint8Array(await res.arrayBuffer());
    onBytes(arr.byteLength);
    return arr;
  } catch (err: any) {
    if (signal.aborted || err?.name === 'AbortError') {
      throw err;
    }
    if (entry.streamUrl) {
      if (fetchedViaDirect > 0) {
        onBytes(-fetchedViaDirect);
      }
      return fetchViaStreamRange(entry.streamUrl, entry.size, signal, onBytes);
    }
    throw err;
  }
}

function dedupeZipPaths(entries: ZipDownloadEntry[]): ZipDownloadEntry[] {
  const seen = new Set<string>();
  return entries.map((entry) => {
    let candidate = entry.relativePath.replace(/^\/+/, '');
    if (!seen.has(candidate.toLowerCase())) {
      seen.add(candidate.toLowerCase());
      return { ...entry, relativePath: candidate };
    }
    const slashIdx = candidate.lastIndexOf('/');
    const dir = slashIdx >= 0 ? candidate.slice(0, slashIdx + 1) : '';
    const file = slashIdx >= 0 ? candidate.slice(slashIdx + 1) : candidate;
    const dotIdx = file.lastIndexOf('.');
    const base = dotIdx > 0 ? file.slice(0, dotIdx) : file;
    const ext = dotIdx > 0 ? file.slice(dotIdx) : '';
    let counter = 2;
    while (true) {
      const next = `${dir}${base} (${counter})${ext}`;
      if (!seen.has(next.toLowerCase())) {
        seen.add(next.toLowerCase());
        return { ...entry, relativePath: next };
      }
      counter++;
    }
  });
}

export async function downloadFilesAsZip(params: {
  zipName: string;
  label: string;
  entries: ZipDownloadEntry[];
  signal: AbortSignal;
  onProgress: (state: DownloadProgressState) => void;
}): Promise<void> {
  const { zipName, label, signal, onProgress } = params;
  const entries = dedupeZipPaths(params.entries);
  if (entries.length === 0) {
    throw new Error('No files to download.');
  }

  const totalBytes = entries.reduce((sum, e) => sum + (e.size || 0), 0);
  let loadedBytes = 0;
  let completedFiles = 0;

  onProgress({
    label,
    completedFiles: 0,
    totalFiles: entries.length,
    loadedBytes: 0,
    totalBytes,
    currentFile: entries[0]?.filename,
  });

  const zipChunks: Uint8Array[] = [];
  let zipError: unknown = null;

  const zip = new Zip((err, chunk) => {
    if (err) {
      zipError = err;
      return;
    }
    if (chunk && chunk.byteLength > 0) {
      zipChunks.push(chunk);
    }
  });

  const buffers: Array<Uint8Array | null> = new Array(entries.length).fill(null);
  let nextFetchIdx = 0;
  let nextFlushIdx = 0;
  const concurrency = Math.min(3, entries.length);

  const flushReady = () => {
    while (nextFlushIdx < entries.length && buffers[nextFlushIdx] !== null) {
      const idx = nextFlushIdx;
      const data = buffers[idx]!;
      buffers[idx] = null;

      const pass = new ZipPassThrough(entries[idx].relativePath);
      zip.add(pass);
      pass.push(data, true);
      if (zipError) throw zipError;

      nextFlushIdx++;
    }
  };

  let flushChain = Promise.resolve();

  const worker = async () => {
    while (true) {
      if (signal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      const idx = nextFetchIdx++;
      if (idx >= entries.length) return;

      const entry = entries[idx];
      const data = await fetchEntryBytes(entry, signal, (delta) => {
        loadedBytes = Math.max(0, loadedBytes + delta);
        onProgress({
          label,
          completedFiles,
          totalFiles: entries.length,
          loadedBytes,
          totalBytes,
          currentFile: entry.filename,
        });
      });

      buffers[idx] = data;
      completedFiles++;
      onProgress({
        label,
        completedFiles,
        totalFiles: entries.length,
        loadedBytes,
        totalBytes,
        currentFile: entry.filename,
      });

      flushChain = flushChain.then(() => flushReady());
      await flushChain;
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  await flushChain;

  if (signal.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  zip.end();
  if (zipError) throw zipError;

  const blobParts: BlobPart[] = zipChunks.map((c) => {
    const copy = new Uint8Array(c.byteLength);
    copy.set(c);
    return copy.buffer;
  });
  const zipBlob = new Blob(blobParts, { type: 'application/zip' });
  const blobUrl = URL.createObjectURL(zipBlob);
  const safeZipName = zipName.replace(/[\\/:*?"<>|]/g, '_').replace(/\.zip$/i, '') || 'download';

  triggerBrowserSave(blobUrl, `${safeZipName}.zip`);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 30_000);
}
