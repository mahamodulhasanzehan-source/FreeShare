import React, { useState } from 'react';
import {
  Home,
  ChevronRight,
  ArrowUp,
  FolderPlus,
  Lock,
  Unlock,
  Folder,
} from 'lucide-react';
import type { FolderItem } from '../types/media.ts';

interface ExplorerAddressBarProps {
  breadcrumbs: FolderItem[];
  currentFolder: FolderItem | null;
  isCurrentUnlocked: boolean;
  onNavigateFolder: (folderId: string | null) => void;
  onNewFolder: () => void;
  onDropFileToFolder: (fileKey: string, targetFolderId: string | null, label: string) => void;
}

export const ExplorerAddressBar: React.FC<ExplorerAddressBarProps> = ({
  breadcrumbs,
  currentFolder,
  isCurrentUnlocked,
  onNavigateFolder,
  onNewFolder,
  onDropFileToFolder,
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
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 py-2.5 border-b border-white/[0.06]">
      {/* Address Bar & Up Button */}
      <div className="flex items-center gap-2 min-w-0 flex-1">
        {currentFolder && (
          <button
            onClick={() => onNavigateFolder(parentFolderId)}
            title="Go up one folder"
            aria-label="Go up one folder"
            className="flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-white/[0.08] transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
        )}

        <nav
          aria-label="Folder path"
          className="flex items-center gap-1 flex-1 min-w-0 min-h-[40px] overflow-x-auto rounded-xl bg-zinc-900/70 border border-white/[0.08] px-2.5 py-1 text-xs font-mono"
        >
          <button
            onClick={() => onNavigateFolder(null)}
            onDragOver={(e) => handleDragOver(e, 'root')}
            onDragLeave={() => setDragTargetId(null)}
            onDrop={(e) => handleDrop(e, null, 'Root')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg transition-colors shrink-0 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60 ${
              dragTargetId === 'root'
                ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400'
                : !currentFolder
                ? 'bg-sky-500/15 text-sky-300 font-medium'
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
                <ChevronRight className="w-3.5 h-3.5 text-zinc-600 shrink-0" aria-hidden="true" />
                <button
                  onClick={() => onNavigateFolder(crumb.id)}
                  onDragOver={(e) => handleDragOver(e, crumb.id)}
                  onDragLeave={() => setDragTargetId(null)}
                  onDrop={(e) => handleDrop(e, crumb.id, crumb.name)}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg transition-colors shrink-0 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60 ${
                    isDragOver
                      ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400'
                      : isLast
                      ? 'bg-sky-500/15 text-sky-300 font-medium'
                      : 'text-zinc-400 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  <Folder className="w-3.5 h-3.5 text-sky-400 shrink-0" />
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
      </div>

      {/* New Folder Action */}
      <button
        onClick={onNewFolder}
        className="flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-xs font-semibold text-sky-300 hover:text-sky-200 transition-colors active:scale-[0.98] shrink-0 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60"
      >
        <FolderPlus className="w-4 h-4 text-sky-400 shrink-0" />
        <span>New Folder</span>
      </button>
    </div>
  );
};
