import React, { useState, useRef, useEffect } from 'react';
import { X, FileUp, AlertCircle, CheckCircle2, RotateCcw, Shield, Folder } from 'lucide-react';
import type { UploadTask } from '../types/media.ts';
import { formatSpeed, truncateFilename } from '../utils/formatters.ts';
import { uploadSingleFile, uploadMultipartFile } from '../utils/s3Uploader.ts';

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
  const turnstileTokenRef = useRef<string | undefined>(undefined);
  const turnstileWidgetIdRef = useRef<string | null>(null);
  const turnstileWaitersRef = useRef<Array<(token: string) => void>>([]);
  const turnstileContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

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

  const handleFilesAdded = (files: FileList | null) => {
    if (!files || files.length === 0) return;

    const newTasks: UploadTask[] = Array.from(files).map((file) => ({
      id: Math.random().toString(36).substring(2, 9),
      file,
      folderId,
      status: 'queued',
      progress: 0,
      bytesUploaded: 0,
      totalBytes: file.size,
      speedBytesPerSec: 0,
      mode: file.size > 10 * 1024 * 1024 ? 'multipart' : 'single',
      abortController: new AbortController(),
    }));

    setTasks((prev) => [...prev, ...newTasks]);
    newTasks.forEach((task) => startUpload(task));
  };

  const startUpload = async (task: UploadTask) => {
    setTasks((prev) =>
      prev.map((t) =>
        t.id === task.id
          ? {
              ...t,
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

  const retryTask = (task: UploadTask) => {
    const updated = {
      ...task,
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xl p-2 sm:p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex flex-col w-full max-w-2xl max-h-[90dvh] rounded-2xl bg-zinc-950 border border-white/10 shadow-[0_24px_50px_rgba(0,0,0,0.9)] overflow-hidden animate-scale-in"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.07] px-4 sm:px-6 py-3.5 sm:py-4 bg-zinc-900/50">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold text-white tracking-tight truncate">
              {folderName ? `Upload to "${folderName}"` : 'Upload Files'}
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5 flex items-center gap-1.5">
              {folderName && (
                <>
                  <Folder className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span className="font-mono text-sky-300">/{folderName}</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>Any file type supported with original bytes preserved.</span>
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

        {/* Dropzone */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              handleFilesAdded(e.dataTransfer.files);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`group relative flex flex-col items-center justify-center p-8 sm:p-10 border-2 border-dashed rounded-2xl transition-all duration-200 cursor-pointer ${
              isDragging
                ? 'border-emerald-400 bg-emerald-500/10 scale-[0.99]'
                : 'border-white/[0.1] bg-white/[0.015] hover:border-emerald-400/40 hover:bg-white/[0.035]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                handleFilesAdded(e.target.files);
                e.target.value = '';
              }}
            />
            <div className="w-12 h-12 rounded-xl bg-zinc-900/80 border border-white/10 flex items-center justify-center text-white mb-3 shadow-inner group-hover:scale-105 transition-transform">
              <FileUp className="w-6 h-6 text-emerald-400" />
            </div>
            <p className="text-sm font-medium text-white text-center">
              Drop any files here, or{' '}
              <span className="text-emerald-400 underline underline-offset-4 decoration-emerald-500/50 group-hover:decoration-emerald-400 transition-colors">
                browse
              </span>
            </p>
            <p className="text-xs text-zinc-500 mt-1.5 text-center font-mono">
              Videos, Images, Audio, Archives, Docs, Code & any file · Up to 5 GB
            </p>
          </div>

          {/* Turnstile Container (if key exists) */}
          {siteKey && (
            <div className="flex justify-center py-1">
              <div ref={turnstileContainerRef} />
            </div>
          )}

          {/* Upload Queue List */}
          {tasks.length > 0 && (
            <div className="space-y-2 mt-4">
              <h3 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">
                Upload Queue ({tasks.length})
              </h3>
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {tasks.map((task) => (
                  <div
                    key={task.id}
                    className="p-3 rounded-xl bg-zinc-900/60 border border-white/[0.06] space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 min-w-0 pr-2">
                        <span className="font-medium text-zinc-200 truncate">
                          {truncateFilename(task.file.name, 30)}
                        </span>
                        <span className="text-[10px] text-zinc-500 font-mono shrink-0">
                          {task.mode === 'multipart' ? '10MB Multi-Part' : 'Direct PUT'}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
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
                          title="Cancel"
                          className="p-1 rounded text-zinc-500 hover:text-zinc-300 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Progress Bar */}
                    <div className="h-1.5 w-full bg-zinc-800/80 rounded-full overflow-hidden shadow-inner">
                      <div
                        className={`h-full transition-all duration-200 ${
                          task.status === 'done'
                            ? 'bg-emerald-400'
                            : task.status === 'error'
                            ? 'bg-rose-500'
                            : 'bg-gradient-to-r from-sky-400 to-emerald-400'
                        }`}
                        style={{ width: `${task.progress}%` }}
                      />
                    </div>

                    {task.errorMsg && (
                      <p className="text-[11px] text-rose-400 font-mono">{task.errorMsg}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer Notice */}
        <div className="border-t border-white/[0.07] bg-zinc-900/30 px-4 sm:px-6 py-3 flex items-center justify-between text-xs text-zinc-500">
          <div className="flex items-center gap-1.5 text-[11px] sm:text-xs">
            <Shield className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            <span>
              <span className="hidden sm:inline">Direct browser-to-storage transfer. </span>No account required.
            </span>
          </div>
          <button
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-white transition-colors shrink-0 ml-2 cursor-pointer shadow-sm"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
