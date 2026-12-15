import React, { useState } from 'react';
import {
  Home,
  ArrowUp,
  Lock,
  Unlock,
  Folder,
  Download,
} from 'lucide-react';
import type { FolderItem } from '../types/media.ts';

interface ExplorerAddressBarProps {
  breadcrumbs: FolderItem[];
  currentFolder: FolderItem | null;
  isCurrentUnlocked: boolean;
  onNavigateFolder: (folderId: string | null) => void;
  onDropFileToFolder: (fileKey: string, targetFolderId: string | null, label: string) => void;
  onDownloadCurrentFolder?: () => void;
}

export const ExplorerAddressBar: React.FC<ExplorerAddressBarProps> = ({
  breadcrumbs,
  currentFolder,
  isCurrentUnlocked,
  onNavigateFolder,
  onDropFileToFolder,
  onDownloadCurrentFolder,
}) => {
  const [dragTargetId, setDragTargetId] = useState<string | 'root' | null>(null);

  const parentFolderId =
    breadcrumbs.length > 1 ? breadcrumbs[breadcrumbs.length - 2].id : null;

  const handleDragOver = (e: React.DragEvent, id: string | 'root') => {
    if (e.dataTransfer.types.includes('application/x-flaremedia-key')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      setDragTargetId(id);
    }
  };

  const handleDrop = (e: React.DragEvent, targetId: string | null, label: string) => {
    const fileKey = e.dataTransfer.getData('application/x-flaremedia-key');
    setDragTargetId(null);
    if (fileKey) {
      e.preventDefault();
      e.stopPropagation();
      onDropFileToFolder(fileKey, targetId, label);
    }
  };

  return (
    <div className="flex items-center gap-1.5">
      {currentFolder && (
        <button
          onClick={() => onNavigateFolder(parentFolderId)}
          title="Go up one folder"
          aria-label="Go up one folder"
          className="flex items-center justify-center h-8 w-8 rounded-lg bg-zinc-900/80 hover:bg-zinc-800 text-zinc-400 hover:text-white border border-white/[0.08] transition-colors shrink-0 cursor-pointer"
        >
          <ArrowUp className="w-3.5 h-3.5" />
        </button>
      )}

      <nav
        aria-label="Folder path"
        className="flex items-center gap-0.5 flex-1 min-w-0 h-8 overflow-x-auto rounded-lg bg-zinc-900/75 border border-white/[0.08] px-2 text-xs font-mono"
      >
        <button
          onClick={() => onNavigateFolder(null)}
          onDragOver={(e) => handleDragOver(e, 'root')}
          onDragLeave={() => setDragTargetId(null)}
          onDrop={(e) => handleDrop(e, null, 'Root')}
          className={`flex items-center gap-1 px-1.5 py-0.5 rounded transition-colors shrink-0 cursor-pointer whitespace-nowrap ${
            dragTargetId === 'root'
              ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400'
              : !currentFolder
              ? 'text-sky-400 font-medium'
              : 'text-zinc-400 hover:text-white hover:bg-white/[0.06]'
          }`}
        >
          <Home className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span>root</span>
        </button>

        {breadcrumbs.map((crumb, index) => {
          const isLast = index === breadcrumbs.length - 1;
          const isDragOver = dragTargetId === crumb.id;

          return (
            <React.Fragment key={crumb.id}>
              <span className="text-zinc-600 select-none px-0.5" aria-hidden="true">/</span>
              <button
                onClick={() => onNavigateFolder(crumb.id)}
                onDragOver={(e) => handleDragOver(e, crumb.id)}
                onDragLeave={() => setDragTargetId(null)}
                onDrop={(e) => handleDrop(e, crumb.id, crumb.name)}
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded transition-colors shrink-0 cursor-pointer whitespace-nowrap ${
                  isDragOver
                    ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400'
                    : isLast
                    ? 'text-zinc-100 font-medium'
                    : 'text-zinc-400 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <Folder className="w-3 h-3 text-sky-400 shrink-0" />
                <span className="max-w-[110px] sm:max-w-[180px] truncate">{crumb.name}</span>
                {crumb.hasPassword &&
                  (isLast && isCurrentUnlocked ? (
                    <Unlock className="w-3 h-3 text-emerald-400 shrink-0" />
                  ) : (
                    <Lock className="w-3 h-3 text-rose-400 shrink-0" />
                  ))}
              </button>
            </React.Fragment>
          );
        })}
      </nav>

      {currentFolder && onDownloadCurrentFolder && (
        <button
          onClick={onDownloadCurrentFolder}
          title={`Download "${currentFolder.name}" as ZIP`}
          aria-label={`Download "${currentFolder.name}" as ZIP`}
          className="flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-lg bg-zinc-900/80 hover:bg-emerald-500/15 text-emerald-400 hover:text-emerald-300 border border-white/[0.08] hover:border-emerald-500/35 transition-colors shrink-0 cursor-pointer text-xs font-medium"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Download</span>
        </button>
      )}
    </div>
  );
};
