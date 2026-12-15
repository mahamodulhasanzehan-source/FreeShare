import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  FileUp,
  AlertCircle,
  CheckCircle2,
  RotateCcw,
  Shield,
  Folder,
  FolderUp,
  Plus,
  Upload,
  Trash2,
} from 'lucide-react';
import type { UploadTask } from '../types/media.ts';
import { formatBytes, formatSpeed, truncateFilename } from '../utils/formatters.ts';
import { uploadSingleFile, uploadMultipartFile } from '../utils/s3Uploader.ts';
import {
  extractInputFiles,
  extractDroppedEntries,
  getParentRelativeDir,
  ensureFolderHierarchy,
  type ExtractedUploadFile,
} from '../utils/folderUpload.ts';

interface UploadModalProps {
  isOpen: boolean;
  folderId?: string | null;
  folderName?: string | null;
  folderTokens?: Record<string, string>;
  onClose: () => void;
  onUploadSuccess: () => void;
}

export const UploadModal: React.FC<UploadModalProps> = ({
  isOpen,
  folderId = null,
  folderName = null,
  folderTokens = {},
  onClose,
  onUploadSuccess,
}) => {
  const [tasks, setTasks] = useState<UploadTask[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [preparingFolders, setPreparingFolders] = useState(false);
  const [prepError, setPrepError] = useState<string | null>(null);
  const turnstileTokenRef = useRef<string | undefined>(undefined);
  const turnstileWidgetIdRef = useRef<string | null>(null);
  const turnstileWaitersRef = useRef<Array<(token: string) => void>>([]);
  const turnstileContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const siteKey = (import.meta as any).env?.VITE_TURNSTILE_SITE_KEY || '';

  useEffect(() => {
    if (!isOpen || !siteKey || !(window as any).turnstile) {
      turnstileTokenRef.current = undefined;
      turnstileWidgetIdRef.current = null;
      turnstileWaitersRef.current = [];
      return;
    }

    const timer = setTimeout(() => {
      if (turnstileContainerRef.current) {
        turnstileContainerRef.current.innerHTML = '';
        try {
          turnstileWidgetIdRef.current = (window as any).turnstile.render(
            turnstileContainerRef.current,
            {
              sitekey: siteKey,
              theme: 'dark',
              callback: (token: string) => {
                const nextWaiter = turnstileWaitersRef.current.shift();
                if (nextWaiter) {
                  nextWaiter(token);
                  if (turnstileWidgetIdRef.current && (window as any).turnstile) {
                    (window as any).turnstile.reset(turnstileWidgetIdRef.current);
                  }
                } else {
                  turnstileTokenRef.current = token;
                }
              },
              'expired-callback': () => {
                turnstileTokenRef.current = undefined;
              },
            }
          );
        } catch {}
      }
    }, 100);

    return () => {
      clearTimeout(timer);
      turnstileWaitersRef.current = [];
    };
  }, [isOpen, siteKey]);

  const consumeTurnstileToken = async (signal?: AbortSignal): Promise<string | undefined> => {
    if (!siteKey) return undefined;

    if (turnstileTokenRef.current) {
      const tok = turnstileTokenRef.current;
      turnstileTokenRef.current = undefined;
      if (turnstileWidgetIdRef.current && (window as any).turnstile) {
        try {
          (window as any).turnstile.reset(turnstileWidgetIdRef.current);
        } catch {}
      }
      return tok;
    }

    return new Promise<string>((resolve, reject) => {
      if (signal?.aborted) {
        reject(new Error('Upload cancelled'));
        return;
      }

      const waiter = (tok: string) => {
        signal?.removeEventListener('abort', onAbort);
        resolve(tok);
      };

      const onAbort = () => {
        turnstileWaitersRef.current = turnstileWaitersRef.current.filter((w) => w !== waiter);
        reject(new Error('Upload cancelled'));
      };

      signal?.addEventListener('abort', onAbort, { once: true });
      turnstileWaitersRef.current.push(waiter);
    });
  };

  if (!isOpen) return null;

  const appendExtractedFiles = (extracted: ExtractedUploadFile[]) => {
    if (!extracted || extracted.length === 0) return;
    setPrepError(null);

    setTasks((prev) => {
      const existingQueuedKeys = new Set(
        prev
          .filter((t) => t.status === 'queued')
          .map((t) => `${t.relativePath || ''}:${t.file.name}:${t.file.size}:${t.file.lastModified}`)
      );

      const newTasks: UploadTask[] = [];
      for (const entry of extracted) {
        const { file, relativePath } = entry;
        const key = `${relativePath || ''}:${file.name}:${file.size}:${file.lastModified}`;
        if (existingQueuedKeys.has(key)) continue;
        existingQueuedKeys.add(key);

        newTasks.push({
          id: Math.random().toString(36).substring(2, 9),
          file,
          folderId,
          relativePath,
          status: 'queued',
          progress: 0,
          bytesUploaded: 0,
          totalBytes: file.size,
          speedBytesPerSec: 0,
          mode: file.size > 10 * 1024 * 1024 ? 'multipart' : 'single',
          abortController: new AbortController(),
        });
      }

      return newTasks.length > 0 ? [...prev, ...newTasks] : prev;
    });
  };

  const startUpload = async (task: UploadTask) => {
    setTasks((prev) =>
      prev.map((t) =>
        t.id === task.id
          ? {
              ...t,
              folderId: task.folderId,
              status: 'uploading',
              progress: 0,
              bytesUploaded: 0,
              speedBytesPerSec: 0,
              errorMsg: undefined,
              abortController: task.abortController,
            }
          : t
      )
    );

    const onProgress = (uploaded: number, total: number, speed: number) => {
      const pct = Math.min(Math.round((uploaded / total) * 100), 100);
      setTasks((prev) =>
        prev.map((t) =>
          t.id === task.id
            ? { ...t, progress: pct, bytesUploaded: uploaded, speedBytesPerSec: speed }
            : t
        )
      );
    };

    try {
      const token = await consumeTurnstileToken(task.abortController?.signal);
      if (task.mode === 'multipart') {
        await uploadMultipartFile(task, token, onProgress, folderTokens);
      } else {
        await uploadSingleFile(task, token, onProgress, folderTokens);
      }

      setTasks((prev) =>
        prev.map((t) => (t.id === task.id ? { ...t, status: 'done', progress: 100 } : t))
      );
      onUploadSuccess();
    } catch (err: any) {
      setTasks((prev) =>
        prev.map((t) =>
          t.id === task.id ? { ...t, status: 'error', errorMsg: err.message || 'Upload failed' } : t
        )
      );
    }
  };

  const startAllQueued = async () => {
    const queuedTasks = tasks.filter((t) => t.status === 'queued');
    if (queuedTasks.length === 0) return;

    setPrepError(null);
    const relativeDirs = queuedTasks
      .map((t) => getParentRelativeDir(t.relativePath))
      .filter((d): d is string => Boolean(d));

    let pathMap: Record<string, string> = {};
    if (relativeDirs.length > 0) {
      setPreparingFolders(true);
      try {
        pathMap = await ensureFolderHierarchy(folderId, relativeDirs, folderTokens);
        onUploadSuccess();
      } catch (err: any) {
        setPrepError(err.message || 'Failed to create folder structure');
        setPreparingFolders(false);
        return;
      }
      setPreparingFolders(false);
    }

    const resolvedTasks = queuedTasks.map((task) => {
      const dir = getParentRelativeDir(task.relativePath);
      const targetFolderId = dir ? pathMap[dir] || task.folderId : task.folderId;
      return { ...task, folderId: targetFolderId };
    });

    resolvedTasks.forEach((task) => startUpload(task));
  };

  const retryTask = async (task: UploadTask) => {
    let targetFolderId = task.folderId;
    const dir = getParentRelativeDir(task.relativePath);
    if (dir && targetFolderId === folderId) {
      try {
        const pathMap = await ensureFolderHierarchy(folderId, [dir], folderTokens);
        if (pathMap[dir]) targetFolderId = pathMap[dir];
      } catch (err: any) {
        setPrepError(err.message || 'Failed to prepare folder');
        return;
      }
    }

    const updated = {
      ...task,
      folderId: targetFolderId,
      status: 'queued' as const,
      progress: 0,
      bytesUploaded: 0,
      abortController: new AbortController(),
    };
    startUpload(updated);
  };

  const cancelTask = (task: UploadTask) => {
    task.abortController?.abort();
    setTasks((prev) => prev.filter((t) => t.id !== task.id));
  };

  const clearFinished = () => {
    setTasks((prev) => prev.filter((t) => t.status === 'queued' || t.status === 'uploading'));
  };

  const queuedCount = tasks.filter((t) => t.status === 'queued').length;
  const uploadingCount = tasks.filter((t) => t.status === 'uploading').length;
  const finishedCount = tasks.filter((t) => t.status === 'done' || t.status === 'error').length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xl p-2 sm:p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex flex-col w-full max-w-2xl max-h-[90dvh] rounded-2xl bg-zinc-950 border border-white/10 shadow-[0_24px_50px_rgba(0,0,0,0.9)] overflow-hidden animate-scale-in"
      >
        <div className="flex items-center justify-between border-b border-white/[0.07] px-4 sm:px-6 py-3.5 sm:py-4 bg-zinc-900/50">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold text-white tracking-tight truncate">
              {folderName ? `Upload to "${folderName}"` : 'Upload Files & Folders'}
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5 flex items-center gap-1.5">
              {folderName && (
                <>
                  <Folder className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span className="font-mono text-sky-300">/{folderName}</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>Pick files or entire folders, then upload together.</span>
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close upload modal"
            className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto space-y-4">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              appendExtractedFiles(extractInputFiles(e.target.files));
              e.target.value = '';
            }}
          />
          <input
            ref={folderInputRef}
            type="file"
            multiple
            {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
            className="hidden"
            onChange={(e) => {
              appendExtractedFiles(extractInputFiles(e.target.files));
              e.target.value = '';
            }}
          />

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={async (e) => {
              e.preventDefault();
              setIsDragging(false);
              const extracted = await extractDroppedEntries(e.dataTransfer);
              appendExtractedFiles(extracted);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`group relative flex ${
              tasks.length > 0
                ? 'flex-row items-center justify-between gap-2 px-3.5 py-2.5'
                : 'flex-col items-center justify-center p-6 sm:p-9'
            } border-2 border-dashed rounded-2xl transition-all duration-200 cursor-pointer ${
              isDragging
                ? 'border-emerald-400 bg-emerald-500/10 scale-[0.99]'
                : 'border-white/[0.1] bg-white/[0.015] hover:border-emerald-400/40 hover:bg-white/[0.035]'
            }`}
          >
            {tasks.length > 0 ? (
              <>
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-zinc-900/80 border border-white/10 flex items-center justify-center shrink-0">
                    <Plus className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-medium text-white truncate">
                      Drop files or folders here
                    </p>
                    <p className="text-[11px] text-zinc-500 font-mono truncate">
                      Or use buttons to add more
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      fileInputRef.current?.click();
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-[11px] font-medium text-emerald-400 cursor-pointer"
                  >
                    + Files
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      folderInputRef.current?.click();
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-[11px] font-medium text-sky-400 cursor-pointer"
                  >
                    + Folder
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="w-12 h-12 rounded-xl bg-zinc-900/80 border border-white/10 flex items-center justify-center text-white mb-3 shadow-inner group-hover:scale-105 transition-transform">
                  <FileUp className="w-6 h-6 text-emerald-400" />
                </div>
                <p className="text-sm font-medium text-white text-center">
                  Drop files or folders here
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      fileInputRef.current?.click();
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-emerald-500/35 text-xs font-medium text-emerald-400 transition-colors cursor-pointer"
                  >
                    <FileUp className="w-3.5 h-3.5" />
                    <span>Select Files</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      folderInputRef.current?.click();
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-sky-500/35 text-xs font-medium text-sky-400 transition-colors cursor-pointer"
                  >
                    <FolderUp className="w-3.5 h-3.5" />
                    <span>Select Folder</span>
                  </button>
                </div>
                <p className="text-xs text-zinc-500 mt-2.5 text-center font-mono">
                  Any file type · Preserves folder structure · Up to 5 GB/file
                </p>
              </>
            )}
          </div>

          {siteKey && (
            <div className="flex justify-center py-1">
              <div ref={turnstileContainerRef} />
            </div>
          )}

          {prepError && (
            <p className="text-xs text-rose-400 font-mono bg-rose-500/10 border border-rose-500/25 rounded-xl px-3 py-2">
              {prepError}
            </p>
          )}

          {tasks.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">
                  Queue ({tasks.length})
                  {uploadingCount > 0 && (
                    <span className="ml-2 text-sky-400 normal-case font-mono">
                      · {uploadingCount} uploading
                    </span>
                  )}
                </h3>
                {finishedCount > 0 && (
                  <button
                    onClick={clearFinished}
                    className="flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear finished</span>
                  </button>
                )}
              </div>

              <div className="space-y-2 max-h-56 sm:max-h-64 overflow-y-auto pr-1">
                {tasks.map((task) => {
                  const relDir = getParentRelativeDir(task.relativePath);
                  return (
                    <div
                      key={task.id}
                      className="p-3 rounded-xl bg-zinc-900/60 border border-white/[0.06] space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-medium text-zinc-200 truncate">
                            {truncateFilename(task.file.name, 26)}
                          </span>
                          {relDir && (
                            <span className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/10 border border-sky-500/20 text-[10px] font-mono text-sky-300 max-w-[140px] truncate shrink-0">
                              <Folder className="w-2.5 h-2.5 shrink-0" />
                              <span className="truncate">{relDir}</span>
                            </span>
                          )}
                          <span className="text-[10px] text-zinc-500 font-mono shrink-0">
                            {formatBytes(task.totalBytes)}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {task.status === 'queued' && (
                            <span className="text-sky-400 text-[11px] font-mono">Ready</span>
                          )}
                          {task.status === 'uploading' && (
                            <span className="font-mono text-zinc-400 text-[11px] tabular-nums">
                              {formatSpeed(task.speedBytesPerSec)} · {task.progress}%
                            </span>
                          )}
                          {task.status === 'done' && (
                            <span className="flex items-center gap-1 text-emerald-400 text-[11px]">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Done</span>
                            </span>
                          )}
                          {task.status === 'error' && (
                            <span className="flex items-center gap-1 text-rose-400 text-[11px]">
                              <AlertCircle className="w-3.5 h-3.5" />
                              <span>Failed</span>
                            </span>
                          )}
                          {task.status === 'error' && (
                            <button
                              onClick={() => retryTask(task)}
                              title="Retry upload"
                              className="p-1 rounded text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            onClick={() => cancelTask(task)}
                            title="Remove"
                            className="p-1 rounded text-zinc-500 hover:text-zinc-300 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="h-1.5 w-full bg-zinc-800/80 rounded-full overflow-hidden shadow-inner">
                        <div
                          className={`h-full transition-all duration-200 ${
                            task.status === 'done'
                              ? 'bg-emerald-400'
                              : task.status === 'error'
                              ? 'bg-rose-500'
                              : task.status === 'queued'
                              ? 'bg-sky-500/40'
                              : 'bg-gradient-to-r from-sky-400 to-emerald-400'
                          }`}
                          style={{ width: task.status === 'queued' ? '100%' : `${task.progress}%` }}
                        />
                      </div>

                      {task.errorMsg && (
                        <p className="text-[11px] text-rose-400 font-mono">{task.errorMsg}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-white/[0.07] bg-zinc-900/40 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
          <div className="flex items-center gap-1.5 text-[11px] sm:text-xs">
            <Shield className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            <span>
              <span className="hidden sm:inline">Direct transfer. </span>No account required.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 ml-auto">
            {tasks.length > 0 && (
              <>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Files</span>
                </button>
                <button
                  onClick={() => folderInputRef.current?.click()}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200 transition-colors cursor-pointer"
                >
                  <FolderUp className="w-3.5 h-3.5 text-sky-400" />
                  <span>Folder</span>
                </button>
              </>
            )}
            {queuedCount > 0 && (
              <button
                onClick={startAllQueued}
                disabled={preparingFolders}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-xs font-semibold text-zinc-950 transition-colors cursor-pointer shadow-sm"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {preparingFolders
                    ? 'Creating folders...'
                    : `Upload ${queuedCount === 1 ? '1 File' : `${queuedCount} Files`}`}
                </span>
              </button>
            )}
            <button
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-white transition-colors shrink-0 cursor-pointer shadow-sm"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
