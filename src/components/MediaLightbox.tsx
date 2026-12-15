import React, { useState, useEffect, useRef, useCallback } from 'react';
import { X, ShieldAlert, VolumeX, Download, ExternalLink, Music, File } from 'lucide-react';
import type { MediaItem } from '../types/media.ts';
import { formatBytes } from '../utils/formatters.ts';

interface MediaLightboxProps {
  item: MediaItem | null;
  folderTokens?: Record<string, string>;
  onClose: () => void;
  onCopyPermanentLink?: (item: MediaItem) => void;
}

export const MediaLightbox: React.FC<MediaLightboxProps> = ({
  item,
  folderTokens = {},
  onClose,
}) => {
  const [resolvedItem, setResolvedItem] = useState<MediaItem | null>(item);
  const [isMuted, setIsMuted] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  const handleUnmute = useCallback(() => {
    const video = videoRef.current;
    if (video) {
      video.muted = false;
      video.volume = 1.0;
      setIsMuted(false);
    }
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key.toLowerCase() === 'm' && videoRef.current) {
        videoRef.current.muted = !videoRef.current.muted;
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!item) {
      setResolvedItem(null);
      return;
    }

    setResolvedItem(item);

    if (!item.viewUrl) {
      const q = new URLSearchParams();
      if (item.key) q.set('key', item.key);
      if (item.id) q.set('id', item.id);
      if (item.originalFilename) q.set('filename', item.originalFilename);

      fetch(`/api/resolve?${q.toString()}`, {
        headers: {
          'X-Folder-Tokens': JSON.stringify(folderTokens),
        },
      })
        .then((res) => res.json())
        .then((data) => {
          if (!data.error && !data.locked) {
            setResolvedItem((prev) => (prev ? { ...prev, ...data } : data));
          }
        })
        .catch(() => {});
    }
  }, [item, folderTokens]);

  const handlePlayVideo = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;

    video.muted = false;
    video.volume = 1.0;

    const playPromise = video.play();
    if (playPromise !== undefined) {
      playPromise
        .then(() => {
          setIsMuted(false);
        })
        .catch((error) => {
          if (error.name === 'NotAllowedError' || error.name === 'AbortError') {
            video.muted = true;
            setIsMuted(true);
            video.play().catch(() => {});
          }
        });
    }
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const onVolumeChange = () => {
      setIsMuted(video.muted);
    };

    video.addEventListener('volumechange', onVolumeChange);
    return () => video.removeEventListener('volumechange', onVolumeChange);
  }, [resolvedItem?.viewUrl]);

  useEffect(() => {
    if (!isMuted) return;

    const onUserInteraction = () => {
      handleUnmute();
    };

    window.addEventListener('pointerdown', onUserInteraction, { once: true });
    window.addEventListener('touchstart', onUserInteraction, { once: true });
    window.addEventListener('keydown', onUserInteraction, { once: true });

    return () => {
      window.removeEventListener('pointerdown', onUserInteraction);
      window.removeEventListener('touchstart', onUserInteraction);
      window.removeEventListener('keydown', onUserInteraction);
    };
  }, [isMuted, handleUnmute]);

  useEffect(() => {
    if (resolvedItem?.type === 'video' && resolvedItem.viewUrl) {
      handlePlayVideo();
    }
  }, [resolvedItem?.viewUrl, resolvedItem?.type, handlePlayVideo]);

  if (!resolvedItem) return null;

  const currentItem = resolvedItem;

  return (
    <div
      onDoubleClick={onClose}
      className="fixed inset-0 z-50 w-screen h-dvh bg-black flex items-center justify-center m-0 p-0 overflow-hidden select-none"
    >
      {/* Top-Right Cross Button */}
      <button
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        aria-label="Close viewer"
        title="Close (or double-click screen)"
        className="fixed top-4 right-4 sm:top-6 sm:right-6 z-50 p-2.5 rounded-full bg-zinc-900/80 hover:bg-zinc-800 text-white/90 hover:text-white backdrop-blur-xl border border-white/15 transition-all duration-200 active:scale-90 cursor-pointer shadow-[0_8px_24px_rgba(0,0,0,0.8)]"
      >
        <X className="w-5 h-5 sm:w-6 sm:h-6" />
      </button>

      {/* Tap to unmute hint */}
      {isMuted && currentItem.type === 'video' && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            handleUnmute();
          }}
          className="fixed bottom-8 left-1/2 -translate-x-1/2 z-50 inline-flex items-center gap-2.5 px-5 py-2.5 rounded-full bg-white text-zinc-950 font-semibold text-xs shadow-2xl cursor-pointer hover:bg-zinc-200 active:scale-95 transition-all animate-bounce"
        >
          <VolumeX className="w-4 h-4 text-zinc-900" />
          <span>Tap to unmute</span>
        </button>
      )}

      <div className="w-full h-full flex items-center justify-center bg-black p-4">
        {currentItem.type === 'video' ? (
          <video
            ref={videoRef}
            key={currentItem.viewUrl}
            src={currentItem.viewUrl}
            controls
            autoPlay
            playsInline
            onLoadedMetadata={handlePlayVideo}
            onCanPlay={handlePlayVideo}
            className="w-full h-full max-w-full max-h-full object-contain"
          />
        ) : currentItem.type === 'audio' ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-md w-full rounded-2xl bg-zinc-900/80 border border-white/10 p-6 sm:p-8 text-center space-y-5 backdrop-blur-xl shadow-2xl"
          >
            <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto">
              <Music className="w-8 h-8 text-emerald-400" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-semibold text-white break-all">
                {currentItem.originalFilename}
              </h3>
              <p className="text-xs text-zinc-400 font-mono mt-1">
                {currentItem.extension.toUpperCase()} · {formatBytes(currentItem.size)}
              </p>
            </div>
            <audio
              src={currentItem.viewUrl}
              controls
              autoPlay
              className="w-full"
            />
            {currentItem.downloadUrl && (
              <a
                href={currentItem.downloadUrl}
                download={currentItem.originalFilename}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-semibold text-zinc-950 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Original</span>
              </a>
            )}
          </div>
        ) : currentItem.type === 'file' ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-md w-full rounded-2xl bg-zinc-900/80 border border-white/10 p-6 sm:p-8 text-center space-y-5 backdrop-blur-xl shadow-2xl"
          >
            <div className="w-16 h-16 rounded-2xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center mx-auto">
              <File className="w-8 h-8 text-sky-400" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-semibold text-white break-all">
                {currentItem.originalFilename}
              </h3>
              <p className="text-xs text-zinc-400 font-mono mt-1">
                {currentItem.extension.toUpperCase() || 'FILE'} · {formatBytes(currentItem.size)}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              {currentItem.downloadUrl && (
                <a
                  href={currentItem.downloadUrl}
                  download={currentItem.originalFilename}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-semibold text-zinc-950 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download File</span>
                </a>
              )}
              {currentItem.viewUrl && (
                <a
                  href={currentItem.viewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-white/10 text-xs font-semibold text-white transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Raw</span>
                </a>
              )}
            </div>
          </div>
        ) : currentItem.isSvg ? (
          <div className="flex flex-col items-center justify-center w-full h-full p-4">
            <img
              src={currentItem.viewUrl}
              alt={currentItem.originalFilename}
              referrerPolicy="no-referrer"
              className="w-full h-full max-w-full max-h-full object-contain"
            />
            <div className="absolute bottom-6 flex items-center gap-1.5 text-xs text-amber-400 bg-black/80 border border-amber-800/60 px-3 py-1.5 rounded-full backdrop-blur-md">
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Sandboxed SVG</span>
            </div>
          </div>
        ) : (
          <img
            src={currentItem.viewUrl}
            alt={currentItem.originalFilename}
            referrerPolicy="no-referrer"
            className="w-full h-full max-w-full max-h-full object-contain"
          />
        )}
      </div>
    </div>
  );
};
