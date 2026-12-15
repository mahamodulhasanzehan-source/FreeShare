import type { IncomingMessage, ServerResponse } from 'http';
import { Readable } from 'stream';
import { GetObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { getS3Client, b2Config, isB2Configured } from './s3Client.ts';
import { verifyStreamSignature } from './folderStore.ts';

const MAX_STREAM_CHUNK_BYTES = 2 * 1024 * 1024; // 2 MB chunk cap per request

function isValidStreamKey(key: string): boolean {
  return (
    typeof key === 'string' &&
    key.startsWith('v1/') &&
    !key.includes('..') &&
    !key.endsWith('.thumb.jpg') &&
    key.length > 5
  );
}

function buildCappedRangeHeader(rangeHeader: string | undefined): string {
  if (!rangeHeader || !rangeHeader.startsWith('bytes=')) {
    return `bytes=0-${MAX_STREAM_CHUNK_BYTES - 1}`;
  }

  const spec = rangeHeader.slice('bytes='.length).split(',')[0].trim();

  // Suffix range: e.g. bytes=-500
  if (spec.startsWith('-')) {
    const suffixLen = Number(spec.slice(1));
    if (Number.isFinite(suffixLen) && suffixLen > 0) {
      const capped = Math.min(suffixLen, MAX_STREAM_CHUNK_BYTES);
      return `bytes=-${capped}`;
    }
    return `bytes=0-${MAX_STREAM_CHUNK_BYTES - 1}`;
  }

  const [startStr, endStr] = spec.split('-');
  const start = Number(startStr);
  if (!Number.isFinite(start) || start < 0) {
    return `bytes=0-${MAX_STREAM_CHUNK_BYTES - 1}`;
  }

  const maxAllowedEnd = start + MAX_STREAM_CHUNK_BYTES - 1;
  if (endStr) {
    const requestedEnd = Number(endStr);
    if (Number.isFinite(requestedEnd) && requestedEnd >= start) {
      return `bytes=${start}-${Math.min(requestedEnd, maxAllowedEnd)}`;
    }
  }

  return `bytes=${start}-${maxAllowedEnd}`;
}

export async function handleStreamMedia(
  req: IncomingMessage,
  res: ServerResponse,
  urlObj: URL
): Promise<void> {
  if (!isB2Configured()) {
    res.statusCode = 503;
    res.end('Storage not configured');
    return;
  }

  const key = urlObj.searchParams.get('key') || '';
  const exp = urlObj.searchParams.get('exp') || '';
  const sig = urlObj.searchParams.get('sig') || '';

  if (!isValidStreamKey(key) || !verifyStreamSignature(key, exp, sig)) {
    res.statusCode = 403;
    res.end('Invalid or expired stream token');
    return;
  }

  const s3 = getS3Client();

  if (req.method === 'HEAD') {
    try {
      const head = await s3.send(
        new HeadObjectCommand({
          Bucket: b2Config.bucket,
          Key: key,
        })
      );
      res.statusCode = 200;
      res.setHeader('Accept-Ranges', 'bytes');
      if (head.ContentType) res.setHeader('Content-Type', head.ContentType);
      if (typeof head.ContentLength === 'number') {
        res.setHeader('Content-Length', String(head.ContentLength));
      }
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.end();
    } catch (err: any) {
      res.statusCode = err?.$metadata?.httpStatusCode || 404;
      res.end();
    }
    return;
  }

  const cappedRange = buildCappedRangeHeader(
    typeof req.headers.range === 'string' ? req.headers.range : undefined
  );

  try {
    const s3Res = await s3.send(
      new GetObjectCommand({
        Bucket: b2Config.bucket,
        Key: key,
        Range: cappedRange,
      })
    );

    res.statusCode = s3Res.ContentRange ? 206 : 200;
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', s3Res.ContentType || 'application/octet-stream');
    res.setHeader('Cache-Control', 'private, max-age=3600');

    if (s3Res.ContentRange) {
      res.setHeader('Content-Range', s3Res.ContentRange);
    }
    if (typeof s3Res.ContentLength === 'number') {
      res.setHeader('Content-Length', String(s3Res.ContentLength));
    }

    const body = s3Res.Body as any;
    if (!body) {
      res.end();
      return;
    }

    const nodeStream: NodeJS.ReadableStream =
      typeof body.pipe === 'function'
        ? body
        : Readable.fromWeb(body.transformToWebStream ? body.transformToWebStream() : body);

    const onClose = () => {
      if (typeof (nodeStream as any).destroy === 'function') {
        (nodeStream as any).destroy();
      }
    };
    req.once('close', onClose);

    nodeStream.on('error', () => {
      req.off('close', onClose);
      if (!res.writableEnded) res.end();
    });

    nodeStream.on('end', () => {
      req.off('close', onClose);
    });

    nodeStream.pipe(res);
  } catch (err: any) {
    const status = err?.$metadata?.httpStatusCode;
    if (status === 416) {
      res.statusCode = 416;
      res.end();
      return;
    }
    res.statusCode = status || 500;
    res.end('Stream error');
  }
}
