import React, { useState, useRef, useEffect } from 'react';
import {
  Folder,
  Lock,
  Unlock,
  MoreVertical,
  FolderOpen,
  Link2,
  Trash2,
  Check,
  Calendar,
  FolderArchive,
} from 'lucide-react';
import type { FolderItem } from '../types/media.ts';
import { formatRelativeTime, isTouchDevice } from '../utils/formatters.ts';

interface FolderItemProps {
  folder: FolderItem;
  isUnlocked: boolean;
  isSelected: boolean;
  viewMode: 'grid' | 'list';
  onSelect: (folder: FolderItem) => void;
  onOpen: (folder: FolderItem) => void;
  onDelete: (folder: FolderItem) => void;
  onCopyLink: (folder: FolderItem) => void;
  onDownload: (folder: FolderItem) => void;
  onDropFile: (fileKey: string, targetFolder: FolderItem) => void;
}

export const FolderCard: React.FC<FolderItemProps> = ({
  folder,
  isUnlocked,
  isSelected,
  viewMode,
  onSelect,
  onOpen,
  onDelete,
  onCopyLink,
  onDownload,
  onDropFile,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const isTouch = isTouchDevice();

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, [menuOpen]);

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isTouch) {
      onOpen(folder);
    } else {
      onSelect(folder);
    }
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onOpen(folder);
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('application/x-flaremedia-key')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      setIsDragOver(true);
    }
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    const fileKey = e.dataTransfer.getData('application/x-flaremedia-key');
    setIsDragOver(false);
    if (fileKey) {
      e.preventDefault();
      e.stopPropagation();
      onDropFile(fileKey, folder);
    }
  };

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    onCopyLink(folder);
    setCopied(true);
    setTimeout(() => {
      setCopied(false);
      setMenuOpen(false);
    }, 1200);
  };

  const statusText = folder.hasPassword ? (isUnlocked ? 'Unlocked' : 'Locked') : 'Folder';

  const renderMenu = (positionClass: string) =>
    menuOpen && (
      <div
        onClick={(e) => e.stopPropagation()}
        className={`absolute right-0 ${positionClass} z-40 w-48 rounded-xl bg-zinc-900 border border-white/10 shadow-[0_16px_40px_rgba(0,0,0,0.85)] p-1.5 text-xs text-zinc-300 animate-scale-in`}
      >
        <div className="px-2.5 py-1.5 border-b border-white/[0.06] mb-1 flex items-center gap-2 text-[11px] font-mono text-zinc-400">
          <Calendar className="w-3 h-3 text-zinc-500 shrink-0" />
          <span>Created {formatRelativeTime(folder.createdAt)}</span>
        </div>
        <button
          onClick={(e) => {
            e.stopPropagation();
            setMenuOpen(false);
            onOpen(folder);
          }}
          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-sky-500/15 text-left text-zinc-200 hover:text-sky-300 transition-colors cursor-pointer"
        >
          <FolderOpen className="w-3.5 h-3.5 text-sky-400" />
          <span>Open Folder</span>
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            setMenuOpen(false);
            onDownload(folder);
          }}
          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-emerald-500/15 text-left text-emerald-300 hover:text-emerald-200 transition-colors cursor-pointer"
        >
          <FolderArchive className="w-3.5 h-3.5 text-emerald-400" />
          <span>Download Folder (.zip)</span>
        </button>
        <button
          onClick={handleCopy}
          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-white/10 text-left text-zinc-200 hover:text-white transition-colors cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Link2 className="w-3.5 h-3.5 text-zinc-400" />}
          <span>{copied ? 'Link Copied!' : 'Copy Folder Link'}</span>
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            setMenuOpen(false);
            onDelete(folder);
          }}
          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-rose-500/15 text-left text-rose-400 hover:text-rose-300 transition-colors cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Delete Folder</span>
        </button>
      </div>
    );

  if (viewMode === 'list') {
    return (
      <div
        onClick={handleClick}
        onDoubleClick={handleDoubleClick}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        title={isTouch ? 'Tap to open folder' : 'Double-click to open folder (or drop files here)'}
        className={`group relative flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border transition-all duration-150 cursor-pointer select-none ${
          isDragOver
            ? 'bg-sky-500/15 border-sky-400 ring-1 ring-sky-400/50'
            : isSelected
            ? 'bg-sky-500/10 border-sky-500/50'
            : 'bg-zinc-900/50 hover:bg-zinc-900/85 border-white/[0.07] hover:border-sky-500/40'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="relative h-10 w-12 shrink-0 rounded-lg bg-sky-500/10 border border-sky-500/20 flex items-center justify-center">
            <Folder className="w-5 h-5 text-sky-400 fill-sky-500/20" />
            {folder.hasPassword && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-zinc-950 border border-white/15 flex items-center justify-center">
                {isUnlocked ? (
                  <Unlock className="w-2.5 h-2.5 text-emerald-400" />
                ) : (
                  <Lock className="w-2.5 h-2.5 text-rose-400" />
                )}
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-zinc-100 truncate">{folder.name}</p>
            <p className="text-xs text-zinc-500 font-mono mt-0.5 flex items-center gap-1.5">
              <span
                className={
                  folder.hasPassword
                    ? isUnlocked
                      ? 'text-emerald-400'
                      : 'text-rose-400'
                    : 'text-sky-400'
                }
              >
                {statusText}
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatRelativeTime(folder.createdAt)}</span>
            </p>
          </div>
        </div>

        <div className="relative shrink-0" ref={menuRef}>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((prev) => !prev);
            }}
            aria-label="Folder options"
            className="p-2 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white transition-colors cursor-pointer"
          >
            <MoreVertical className="w-4 h-4" />
          </button>
          {renderMenu('top-full mt-1.5')}
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={handleClick}
      onDoubleClick={handleDoubleClick}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      title={isTouch ? 'Tap to open folder' : 'Double-click to open folder (or drop files here)'}
      className={`group relative flex flex-col rounded-xl border transition-all duration-200 cursor-pointer select-none overflow-visible ${
        isDragOver
          ? 'bg-sky-500/15 border-sky-400 ring-2 ring-sky-500/40 -translate-y-0.5'
          : isSelected
          ? 'bg-sky-500/10 border-sky-500/60'
          : 'bg-zinc-900/50 hover:bg-zinc-900/85 border-white/[0.07] hover:border-sky-500/40 hover:-translate-y-0.5'
      }`}
    >
      {/* Folder Preview Graphic */}
      <div className="relative aspect-video w-full bg-zinc-950 flex flex-col items-center justify-center rounded-t-xl border-b border-white/[0.05] overflow-hidden">
        <div className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center transition-transform duration-200 group-hover:scale-105">
          <Folder className="w-6 h-6 sm:w-7 sm:h-7 text-sky-400 fill-sky-500/20" />
          {folder.hasPassword && (
            <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-zinc-950 border border-white/15 flex items-center justify-center">
              {isUnlocked ? (
                <Unlock className="w-3 h-3 text-emerald-400" />
              ) : (
                <Lock className="w-3 h-3 text-rose-400" />
              )}
            </span>
          )}
        </div>

        {isDragOver && (
          <div className="absolute inset-0 bg-sky-500/10 flex items-end justify-center pb-2.5">
            <span className="text-[11px] font-semibold text-sky-300">Drop to move here</span>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="p-3">
        <div className="flex items-center justify-between gap-1.5">
          <h3 title={folder.name} className="text-sm font-medium text-zinc-100 truncate flex-1">
            {folder.name}
          </h3>

          <div className="relative shrink-0" ref={menuRef}>
            <button
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen((prev) => !prev);
              }}
              aria-label="Folder options"
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
            {renderMenu('bottom-full mb-1.5')}
          </div>
        </div>

        <p className="mt-0.5 text-xs text-zinc-500 font-mono flex items-center gap-1.5 truncate">
          <span
            className={
              folder.hasPassword
                ? isUnlocked
                  ? 'text-emerald-400'
                  : 'text-rose-400'
                : 'text-sky-400'
            }
          >
            {statusText}
          </span>
          <span aria-hidden="true">·</span>
          <span>{isTouch ? 'Tap to open' : 'Double-click'}</span>
        </p>
      </div>
    </div>
  );
};
