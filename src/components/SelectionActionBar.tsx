import React from 'react';
import { Download, FolderArchive, CheckSquare, X } from 'lucide-react';
import { formatBytes } from '../utils/formatters.ts';

interface SelectionActionBarProps {
  selectedCount: number;
  totalSelectedBytes: number;
  allSelected: boolean;
  disabled?: boolean;
  onToggleSelectAll: () => void;
  onDownloadDirect: () => void;
  onDownloadZip: () => void;
  onClear: () => void;
}

export const SelectionActionBar: React.FC<SelectionActionBarProps> = ({
  selectedCount,
  totalSelectedBytes,
  allSelected,
  disabled = false,
  onToggleSelectAll,
  onDownloadDirect,
  onDownloadZip,
  onClear,
}) => {
  if (selectedCount === 0) return null;

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-1.5rem)] max-w-2xl rounded-2xl bg-zinc-950/95 border border-sky-500/30 shadow-[0_16px_48px_rgba(0,0,0,0.9)] backdrop-blur-xl px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 animate-fade-in">
      <div className="flex items-center gap-2 min-w-0">
        <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-md bg-sky-500/20 border border-sky-500/30 text-xs font-semibold text-sky-300 tabular-nums">
          {selectedCount}
        </span>
        <span className="text-xs text-zinc-200 font-medium truncate">
          selected · <span className="font-mono text-zinc-400">{formatBytes(totalSelectedBytes)}</span>
        </span>
      </div>

      <div className="flex items-center gap-1.5 ml-auto">
        <button
          onClick={onToggleSelectAll}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-xs font-medium text-zinc-300 hover:text-white transition-colors cursor-pointer"
        >
          <CheckSquare className="w-3.5 h-3.5 text-sky-400" />
          <span className="hidden sm:inline">{allSelected ? 'Deselect All' : 'Select All'}</span>
          <span className="sm:hidden">{allSelected ? 'None' : 'All'}</span>
        </button>

        <button
          onClick={onDownloadDirect}
          disabled={disabled}
          title="Download files individually at the same time"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-emerald-500/35 text-xs font-medium text-emerald-400 hover:text-emerald-300 disabled:opacity-50 transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Files</span>
        </button>

        <button
          onClick={onDownloadZip}
          disabled={disabled}
          title="Download selected files bundled as a single ZIP"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-xs font-semibold text-zinc-950 disabled:opacity-50 transition-colors cursor-pointer"
        >
          <FolderArchive className="w-3.5 h-3.5" />
          <span>ZIP</span>
        </button>

        <button
          onClick={onClear}
          aria-label="Clear selection"
          title="Cancel selection"
          className="p-1.5 rounded-lg bg-zinc-900 hover:bg-rose-500/20 text-zinc-400 hover:text-rose-300 border border-white/10 transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
