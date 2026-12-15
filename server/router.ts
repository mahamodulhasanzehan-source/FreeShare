import type { IncomingMessage, ServerResponse } from 'http';
import { b2Config } from './s3Client.ts';
import {
  handleListMedia,
  handleResolveMedia,
  handlePresignPut,
  handlePresignThumb,
  handleMultipartStart,
  handleMultipartSignPart,
  handleMultipartComplete,
  handleMultipartAbort,
  handleDeleteMedia,
  handleMoveMedia,
  handleStats,
} from './apiHandlers.ts';
import {
  handleListFolders,
  handleCreateFolder,
  handleEnsureFolderPath,
  handleUnlockFolder,
  handleFolderDownloadManifest,
  handleDeleteFolder,
} from './folderHandlers.ts';
import { handleStreamMedia } from './streamHandler.ts';

async function parseJsonBody(req: IncomingMessage): Promise<any> {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
    });
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function parseFolderTokensHeader(req: IncomingMessage): Record<string, string> {
  const raw = req.headers['x-folder-tokens'];
  if (!raw || typeof raw !== 'string') return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const clean: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'string') clean[k] = v;
      }
      return clean;
    }
  } catch {}
  return {};
}

function isAllowedOrigin(req: IncomingMessage, origin?: string): boolean {
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    const host = req.headers.host;
    if (host && parsed.host === host) return true;
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') return true;
    if (b2Config.appBaseUrl) {
      const allowedHost = new URL(b2Config.appBaseUrl).host;
      if (parsed.host === allowedHost) return true;
    }
  } catch {}
  return false;
}

function applyCorsHeaders(req: IncomingMessage, res: ServerResponse) {
  const origin = req.headers.origin;
  if (isAllowedOrigin(req, origin) && origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Folder-Tokens');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
}

function sendJson(req: IncomingMessage, res: ServerResponse, statusCode: number, data: any) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  applyCorsHeaders(req, res);
  res.end(JSON.stringify(data));
}

export async function apiRouter(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const urlObj = new URL(req.url || '/', 'http://localhost');
  const pathname = urlObj.pathname;

  if (!pathname.startsWith('/api/')) {
    return false;
  }

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    applyCorsHeaders(req, res);
    res.end();
    return true;
  }

  const folderTokens = parseFolderTokensHeader(req);

  try {
    if (pathname === '/api/stream' && (req.method === 'GET' || req.method === 'HEAD')) {
      await handleStreamMedia(req, res, urlObj);
      return true;
    }

    if (pathname === '/api/media' && req.method === 'GET') {
      const limit = Number(urlObj.searchParams.get('limit')) || 48;
      const offset = Math.max(Number(urlObj.searchParams.get('offset')) || 0, 0);
      const continuationToken = urlObj.searchParams.get('continuationToken') || undefined;
      const filter = urlObj.searchParams.get('filter') || 'all';
      const sort = urlObj.searchParams.get('sort') || 'newest';
      const search = urlObj.searchParams.get('q') || '';
      const folderId = urlObj.searchParams.get('folderId') || null;

      const result = await handleListMedia({
        limit,
        offset,
        continuationToken,
        filter,
        sort,
        search,
        folderId,
        folderTokens,
      });
      if ((result as any).locked) {
        sendJson(req, res, 401, result);
        return true;
      }
      sendJson(req, res, 200, result);
      return true;
    }

    if (pathname === '/api/media/delete' && (req.method === 'POST' || req.method === 'DELETE')) {
      const body = await parseJsonBody(req);
      const result = await handleDeleteMedia({ ...body, folderTokens });
      sendJson(req, res, 200, result);
      return true;
    }

    if (pathname === '/api/media/move' && req.method === 'POST') {
      const body = await parseJsonBody(req);
      const result = await handleMoveMedia({ ...body, folderTokens });
      if ((result as any).locked) {
        sendJson(req, res, 401, result);
        return true;
      }
      sendJson(req, res, 200, result);
      return true;
    }

    if (pathname === '/api/media/thumb' && req.method === 'POST') {
      const body = await parseJsonBody(req);
      const result = await handlePresignThumb({ ...body, folderTokens });
      sendJson(req, res, 200, result);
      return true;
    }

    if (pathname === '/api/folders' && req.method === 'GET') {
      const result = await handleListFolders();
      sendJson(req, res, 200, result);
      return true;
    }

    if (pathname === '/api/folders/create' && req.method === 'POST') {
      const body = await parseJsonBody(req);
      const result = await handleCreateFolder({ ...body, folderTokens });
      sendJson(req, res, 200, result);
      return true;
    }

    if (pathname === '/api/folders/ensure-path' && req.method === 'POST') {
      const body = await parseJsonBody(req);
      const result = await handleEnsureFolderPath({ ...body, folderTokens });
      if ((result as any).locked) {
        sendJson(req, res, 401, result);
        return true;
      }
      sendJson(req, res, 200, result);
      return true;
    }

    if (pathname === '/api/folders/unlock' && req.method === 'POST') {
      const body = await parseJsonBody(req);
      const result = await handleUnlockFolder(body);
      sendJson(req, res, 200, result);
      return true;
    }

    if (pathname === '/api/folders/download-manifest' && req.method === 'POST') {
      const body = await parseJsonBody(req);
      const result = await handleFolderDownloadManifest({ ...body, folderTokens });
      if ((result as any).locked) {
        sendJson(req, res, 401, result);
        return true;
      }
      sendJson(req, res, 200, result);
      return true;
    }

    if (pathname === '/api/folders/delete' && (req.method === 'POST' || req.method === 'DELETE')) {
      const body = await parseJsonBody(req);
      const result = await handleDeleteFolder({ ...body, folderTokens });
      sendJson(req, res, 200, result);
      return true;
    }

    if (pathname === '/api/resolve' && (req.method === 'GET' || req.method === 'POST')) {
      const v = urlObj.searchParams.get('v') || urlObj.searchParams.get('key') || urlObj.searchParams.get('file');
      const id = urlObj.searchParams.get('id');
      const filename = urlObj.searchParams.get('filename') || urlObj.searchParams.get('name');
      const postBody = req.method === 'POST' ? await parseJsonBody(req) : {};

      const targetKey = v || postBody.key || postBody.v || postBody.file || '';
      const targetId = id || postBody.id || '';
      const targetFilename = filename || postBody.filename || postBody.name || '';

      if (!targetKey && !targetId && !targetFilename) {
        sendJson(req, res, 400, { error: 'Media identifier or filename is required' });
        return true;
      }

      const result = await handleResolveMedia({
        key: targetKey,
        id: targetId,
        filename: targetFilename,
        folderTokens,
      });
      if ((result as any).locked) {
        sendJson(req, res, 401, result);
        return true;
      }
      sendJson(req, res, 200, result);
      return true;
    }

    if (pathname === '/api/stats' && req.method === 'GET') {
      const result = await handleStats();
      sendJson(req, res, 200, result);
      return true;
    }

    if (pathname === '/api/upload/presign' && req.method === 'POST') {
      const body = await parseJsonBody(req);
      const result = await handlePresignPut({ ...body, folderTokens });
      sendJson(req, res, 200, result);
      return true;
    }

    if (pathname === '/api/upload/multipart/start' && req.method === 'POST') {
      const body = await parseJsonBody(req);
      const result = await handleMultipartStart({ ...body, folderTokens });
      sendJson(req, res, 200, result);
      return true;
    }

    if (pathname === '/api/upload/multipart/sign-part' && req.method === 'POST') {
      const body = await parseJsonBody(req);
      const result = await handleMultipartSignPart(body);
      sendJson(req, res, 200, result);
      return true;
    }

    if (pathname === '/api/upload/multipart/complete' && req.method === 'POST') {
      const body = await parseJsonBody(req);
      const result = await handleMultipartComplete(body);
      sendJson(req, res, 200, result);
      return true;
    }

    if (pathname === '/api/upload/multipart/abort' && req.method === 'POST') {
      const body = await parseJsonBody(req);
      const result = await handleMultipartAbort(body);
      sendJson(req, res, 200, result);
      return true;
    }

    sendJson(req, res, 404, { error: 'Not found' });
    return true;
  } catch (err: any) {
    sendJson(req, res, 400, { error: err.message || 'API request error' });
    return true;
  }
}
