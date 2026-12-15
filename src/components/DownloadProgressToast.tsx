import React from 'react';
import { FolderArchive, X } from 'lucide-react';
import type { DownloadProgressState } from '../types/media.ts';
import { formatBytes } from '../utils/formatters.ts';

interface DownloadProgressToastProps {
  progress: DownloadProgressState | null;
  onCancel: () => void;
}

export const DownloadProgressToast: React.FC<DownloadProgressToastProps> = ({
  progress,
  onCancel,
}) => {
  if (!progress) return null;

  const pct =
    progress.totalBytes > 0
      ? Math.min(100, Math.round((progress.loadedBytes / progress.totalBytes) * 100))
      : progress.totalFiles > 0
      ? Math.round((progress.completedFiles / progress.totalFiles) * 100)
      : 0;

  return (
    <div className="fixed bottom-18 sm:bottom-6 right-3 sm:right-6 z-50 w-72 sm:w-80 rounded-2xl bg-zinc-950/95 border border-white/15 p-3.5 shadow-2xl backdrop-blur-xl animate-fade-in space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <FolderArchive className="w-4 h-4 text-sky-400 shrink-0" />
          <span className="text-xs font-semibold text-white truncate">{progress.label}</span>
        </div>
        <button
          onClick={onCancel}
          aria-label="Cancel download"
          className="p-1 rounded-md text-zinc-400 hover:text-rose-400 hover:bg-white/10 cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="h-1.5 w-full bg-zinc-800 rounded-full overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-200"
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400">
        <span>
          {progress.completedFiles}/{progress.totalFiles} files · {pct}%
        </span>
        <span>
          {formatBytes(progress.loadedBytes)} / {formatBytes(progress.totalBytes)}
        </span>
      </div>
    </div>
  );
};
