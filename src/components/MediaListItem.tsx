import React, { useState, useRef, useEffect } from 'react';
import {
  Download,
  Link2,
  Check,
  Video,
  Music,
  File,
  MoreVertical,
  HardDrive,
  FileText,
  Calendar,
  Trash2,
  FolderInput,
  CheckSquare,
} from 'lucide-react';
import type { MediaItem } from '../types/media.ts';
import { formatBytes, formatRelativeTime } from '../utils/formatters.ts';

interface MediaListItemProps {
  item: MediaItem;
  selectionMode?: boolean;
  isSelected?: boolean;
  onToggleSelect?: (item: MediaItem) => void;
  onOpen: (item: MediaItem) => void;
  onCopyLink: (item: MediaItem) => void;
  onDelete: (item: MediaItem) => void;
  onMoveRequest: (item: MediaItem) => void;
}

export const MediaListItem: React.FC<MediaListItemProps> = ({
  item,
  selectionMode = false,
  isSelected = false,
  onToggleSelect,
  onOpen,
  onCopyLink,
  onDelete,
  onMoveRequest,
}) => {
  const [copied, setCopied] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [imgError, setImgError] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const previewUrl =
    item.type === 'video'
      ? item.thumbUrl
      : item.type === 'image'
      ? item.thumbUrl || (item.size <= 200 * 1024 ? item.viewUrl : undefined)
      : undefined;

  useEffect(() => {
    setImgError(false);
  }, [item.key, previewUrl]);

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

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    onCopyLink(item);
    setCopied(true);
    setTimeout(() => {
      setCopied(false);
      setMenuOpen(false);
    }, 1500);
  };

  const handleDownload = (e: React.MouseEvent) => {
    e.stopPropagation();
    setMenuOpen(false);
    const targetUrl = item.downloadUrl || item.viewUrl;
    if (targetUrl) {
      const a = document.createElement('a');
      a.href = targetUrl;
      a.download = item.originalFilename;
      if (!item.downloadUrl) {
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      }
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  };

  const toggleMenu = (e: React.MouseEvent) => {
    e.stopPropagation();
    setMenuOpen((prev) => !prev);
  };

  const handleDragStart = (e: React.DragEvent) => {
    e.dataTransfer.setData('application/x-flaremedia-key', item.key);
    e.dataTransfer.setData('text/plain', item.originalFilename);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleRowClick = (e: React.MouseEvent) => {
    if ((selectionMode || e.ctrlKey || e.metaKey || e.shiftKey) && onToggleSelect) {
      e.preventDefault();
      onToggleSelect(item);
      return;
    }
    onOpen(item);
  };

  return (
    <div
      draggable
      onDragStart={handleDragStart}
      onClick={handleRowClick}
      className={`group relative flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border transition-all duration-150 cursor-pointer ${
        isSelected
          ? 'bg-sky-500/10 border-sky-400 ring-1 ring-sky-400/50'
          : 'bg-zinc-900/45 hover:bg-zinc-900/80 border-white/[0.07] hover:border-white/[0.16]'
      }`}
    >
      {/* Left: Selection, Thumbnail & Name */}
      <div className="flex items-center gap-3 min-w-0 flex-1">
        {onToggleSelect && (selectionMode || isSelected) && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSelect(item);
            }}
            aria-label={isSelected ? 'Deselect file' : 'Select file'}
            className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
              isSelected
                ? 'bg-sky-500 border-sky-400 text-zinc-950'
                : 'bg-zinc-950 border-white/30 text-transparent hover:border-sky-400'
            }`}
          >
            <Check className="w-3 h-3 stroke-[3]" />
          </button>
        )}
        <div className="relative h-10 w-14 sm:h-11 sm:w-16 shrink-0 rounded-lg bg-zinc-950 overflow-hidden flex items-center justify-center border border-white/10">
          {item.type === 'video' ? (
            previewUrl && !imgError ? (
              <img
                src={previewUrl}
                alt={item.originalFilename}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <Video className="w-4 h-4 sm:w-5 sm:h-5 text-zinc-400" />
            )
          ) : item.type === 'audio' ? (
            <Music className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-400" />
          ) : item.type === 'file' ? (
            <div className="flex flex-col items-center">
              <File className="w-4 h-4 text-sky-400" />
              <span className="text-[8px] font-mono text-zinc-400 uppercase">{item.extension}</span>
            </div>
          ) : previewUrl && !imgError ? (
            <img
              src={previewUrl}
              alt={item.originalFilename}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
            />
          ) : (
            <div className="flex flex-col items-center">
              <FileText className="w-4 h-4 text-zinc-400" />
              <span className="text-[8px] font-mono text-zinc-400 uppercase">{item.extension}</span>
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-zinc-100 truncate group-hover:text-white transition-colors">
            {item.originalFilename}
          </p>
          <p className="text-xs text-zinc-500 font-mono tabular-nums mt-0.5 flex items-center gap-1.5">
            <span>{formatBytes(item.size)}</span>
            <span aria-hidden="true">·</span>
            <span>{formatRelativeTime(item.uploadedAt)}</span>
          </p>
        </div>
      </div>

      {/* Right: Three Dots Menu */}
      <div className="relative shrink-0" ref={menuRef}>
        <button
          onClick={toggleMenu}
          aria-label="File options and metadata"
          title="Details and options"
          className="p-2 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white transition-colors cursor-pointer"
        >
          <MoreVertical className="w-4 h-4" />
        </button>

        {menuOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-0 top-full mt-1.5 z-40 w-52 rounded-xl bg-zinc-900 border border-white/10 shadow-[0_16px_40px_rgba(0,0,0,0.85)] p-2 text-xs text-zinc-300 animate-scale-in"
          >
            <div className="space-y-1.5 pb-2 border-b border-white/[0.06] text-[11px] font-mono">
              <div className="flex items-center gap-2 text-zinc-400">
                <HardDrive className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                <span>
                  Size: <strong className="text-zinc-200 tabular-nums font-medium">{formatBytes(item.size)}</strong>
                </span>
              </div>
              <div className="flex items-center gap-2 text-zinc-400">
                <FileText className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                <span>
                  Format: <strong className="text-zinc-200 font-medium">{item.extension.toUpperCase()}</strong>
                </span>
              </div>
              <div className="flex items-center gap-2 text-zinc-400">
                <Calendar className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                <span>
                  Uploaded: <strong className="text-zinc-200 font-medium">{formatRelativeTime(item.uploadedAt)}</strong>
                </span>
              </div>
            </div>

            <div className="pt-1.5 space-y-1">
              <button
                onClick={handleCopy}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-left text-zinc-200 hover:text-white transition-colors cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Link2 className="w-3.5 h-3.5 text-zinc-400" />}
                <span>{copied ? 'Link Copied!' : 'Copy Share Link'}</span>
              </button>
              <button
                onClick={handleDownload}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-left text-zinc-200 hover:text-white transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-zinc-400" />
                <span>Download Original</span>
              </button>
              {onToggleSelect && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen(false);
                    onToggleSelect(item);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-sky-500/15 text-left text-zinc-200 hover:text-sky-200 transition-colors cursor-pointer"
                >
                  <CheckSquare className="w-3.5 h-3.5 text-sky-400" />
                  <span>{isSelected ? 'Deselect File' : 'Select Multiple'}</span>
                </button>
              )}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen(false);
                  onMoveRequest(item);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-sky-500/15 text-left text-sky-300 hover:text-sky-200 transition-colors cursor-pointer"
              >
                <FolderInput className="w-3.5 h-3.5 text-sky-400" />
                <span>Move to Folder...</span>
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen(false);
                  onDelete(item);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-rose-500/15 text-left text-rose-400 hover:text-rose-300 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete File</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
