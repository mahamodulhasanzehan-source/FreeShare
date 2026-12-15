import React, { useState, useRef, useEffect } from 'react';
import {
  Play,
  Download,
  Link2,
  Check,
  FileQuestion,
  MoreVertical,
  FileText,
  Calendar,
  HardDrive,
  Music,
  FileArchive,
  FileCode,
  File,
  Trash2,
  FolderInput,
  CheckSquare,
} from 'lucide-react';
import type { MediaItem } from '../types/media.ts';
import { formatBytes, formatRelativeTime, truncateFilename } from '../utils/formatters.ts';

interface MediaCardProps {
  item: MediaItem;
  selectionMode?: boolean;
  isSelected?: boolean;
  onToggleSelect?: (item: MediaItem) => void;
  onOpen: (item: MediaItem) => void;
  onCopyLink: (item: MediaItem) => void;
  onDelete: (item: MediaItem) => void;
  onMoveRequest: (item: MediaItem) => void;
}

function getFileIcon(ext: string) {
  const e = ext.toLowerCase();
  if (['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz'].includes(e)) {
    return <FileArchive className="w-7 h-7 text-sky-400" />;
  }
  if (['js', 'ts', 'tsx', 'jsx', 'py', 'json', 'html', 'css', 'md', 'sh', 'yml', 'yaml', 'xml'].includes(e)) {
    return <FileCode className="w-7 h-7 text-emerald-400" />;
  }
  if (['pdf', 'doc', 'docx', 'txt', 'csv', 'rtf', 'xls', 'xlsx', 'ppt', 'pptx'].includes(e)) {
    return <FileText className="w-7 h-7 text-sky-300" />;
  }
  return <File className="w-7 h-7 text-zinc-400" />;
}

export const MediaCard: React.FC<MediaCardProps> = ({
  item,
  selectionMode = false,
  isSelected = false,
  onToggleSelect,
  onOpen,
  onCopyLink,
  onDelete,
  onMoveRequest,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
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

  const handleCardClick = (e: React.MouseEvent) => {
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
      onClick={handleCardClick}
      className={`group relative flex flex-col rounded-xl transition-all duration-200 hover:-translate-y-0.5 cursor-pointer overflow-visible border ${
        isSelected
          ? 'bg-sky-500/10 border-sky-400 ring-1 ring-sky-400/50'
          : 'bg-zinc-900/50 hover:bg-zinc-900/85 border-white/[0.07] hover:border-white/[0.18]'
      }`}
    >
      {/* Thumbnail Area */}
      <div className="relative aspect-video w-full bg-zinc-950 flex items-center justify-center overflow-hidden rounded-t-xl border-b border-white/[0.04]">
        {onToggleSelect && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSelect(item);
            }}
            aria-label={isSelected ? 'Deselect file' : 'Select file'}
            className={`absolute top-2 left-2 z-20 w-6 h-6 rounded-md border flex items-center justify-center transition-all cursor-pointer ${
              isSelected
                ? 'bg-sky-500 border-sky-400 text-zinc-950 opacity-100 shadow-md'
                : selectionMode
                ? 'bg-zinc-950/85 border-white/30 text-transparent opacity-100 hover:border-sky-400'
                : 'bg-zinc-950/80 border-white/25 text-transparent opacity-0 group-hover:opacity-100 hover:border-sky-400'
            }`}
          >
            <Check className="w-3.5 h-3.5 stroke-[3]" />
          </button>
        )}
        {item.type === 'video' ? (
          previewUrl && !imgError ? (
            <>
              <img
                src={previewUrl}
                alt={item.originalFilename}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.02]"
              />
              <div className="absolute bottom-2 left-2 flex items-center gap-1 rounded-md bg-black/75 px-2 py-0.5 text-[10px] font-mono text-zinc-200 backdrop-blur-sm">
                <Play className="w-2.5 h-2.5 fill-white text-white" />
                <span>VIDEO</span>
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center justify-center p-3 text-center">
              <div className="w-11 h-11 rounded-xl bg-zinc-900 border border-white/[0.08] flex items-center justify-center mb-1.5 group-hover:border-white/20 transition-colors">
                <Play className="w-4 h-4 fill-zinc-300 text-zinc-300 ml-0.5" />
              </div>
              <span className="text-[10px] font-mono text-zinc-500 uppercase">
                {item.extension || 'VIDEO'}
              </span>
            </div>
          )
        ) : item.type === 'audio' ? (
          <div className="flex flex-col items-center justify-center p-3 text-center">
            <div className="w-11 h-11 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mb-1.5">
              <Music className="w-5 h-5 text-emerald-400" />
            </div>
            <span className="text-[10px] font-mono text-emerald-400/80 uppercase">
              {item.extension || 'AUDIO'}
            </span>
          </div>
        ) : item.type === 'file' ? (
          <div className="flex flex-col items-center justify-center p-3 text-center">
            <div className="w-11 h-11 rounded-xl bg-zinc-900 border border-white/[0.08] flex items-center justify-center mb-1.5">
              {getFileIcon(item.extension)}
            </div>
            <span className="text-[10px] font-mono text-zinc-500 uppercase">
              {item.extension || 'FILE'}
            </span>
          </div>
        ) : previewUrl && !imgError ? (
          <img
            src={previewUrl}
            alt={item.originalFilename}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex flex-col items-center justify-center p-3 text-center text-zinc-400">
            <div className="w-11 h-11 rounded-xl bg-zinc-900 border border-white/[0.08] flex items-center justify-center mb-1.5">
              {imgError ? (
                <FileQuestion className="w-5 h-5 text-zinc-500" />
              ) : (
                <FileText className="w-5 h-5 text-zinc-400" />
              )}
            </div>
            <span className="text-[10px] font-mono text-zinc-500 uppercase">
              {item.extension || 'IMG'} · {formatBytes(item.size)}
            </span>
          </div>
        )}
      </div>

      {/* Card Body */}
      <div className="p-3 relative">
        <div className="flex items-center justify-between gap-1.5">
          <h3
            title={item.originalFilename}
            className="text-sm font-medium text-zinc-100 truncate group-hover:text-white transition-colors flex-1"
          >
            {truncateFilename(item.originalFilename, 30)}
          </h3>

          <div className="relative shrink-0" ref={menuRef}>
            <button
              onClick={toggleMenu}
              aria-label="File options and metadata"
              title="File options & details"
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {menuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 bottom-full mb-1.5 z-40 w-52 rounded-xl bg-zinc-900 border border-white/10 shadow-[0_16px_40px_rgba(0,0,0,0.85)] p-2 text-xs text-zinc-300 animate-scale-in"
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
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-white/10 text-left text-zinc-200 hover:text-white transition-colors cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Link2 className="w-3.5 h-3.5 text-zinc-400" />}
                    <span>{copied ? 'Link Copied!' : 'Copy Share Link'}</span>
                  </button>
                  <button
                    onClick={handleDownload}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-white/10 text-left text-zinc-200 hover:text-white transition-colors cursor-pointer"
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
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-sky-500/15 text-left text-zinc-200 hover:text-sky-200 transition-colors cursor-pointer"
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
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-sky-500/15 text-left text-sky-300 hover:text-sky-200 transition-colors cursor-pointer"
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
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-rose-500/15 text-left text-rose-400 hover:text-rose-300 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete File</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <p className="mt-0.5 text-xs text-zinc-500 font-mono tabular-nums flex items-center gap-1.5 truncate">
          <span>{formatBytes(item.size)}</span>
          <span aria-hidden="true">·</span>
          <span>{formatRelativeTime(item.uploadedAt)}</span>
        </p>
      </div>
    </div>
  );
};
