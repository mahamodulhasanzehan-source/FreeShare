import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  AlertTriangle,
  ArrowLeft,
  VolumeX,
  Music,
  File,
  Download,
  ExternalLink,
  Lock,
} from 'lucide-react';
import type { MediaItem, FolderItem } from '../types/media.ts';
import { formatBytes } from '../utils/formatters.ts';

interface DirectPlayerProps {
  target: {
    filename?: string;
    key?: string;
    id?: string;
  };
  folderTokens: Record<string, string>;
  onFolderUnlocked: (folderId: string, token: string) => void;
  onExitToMainMenu: () => void;
}

export const DirectPlayer: React.FC<DirectPlayerProps> = ({
  target,
  folderTokens,
  onFolderUnlocked,
  onExitToMainMenu,
}) => {
  const [item, setItem] = useState<MediaItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lockedFolder, setLockedFolder] = useState<FolderItem | null>(null);
  const [password, setPassword] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [useDirectFallback, setUseDirectFallback] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  const handleUnmute = useCallback(() => {
    const video = videoRef.current;
    if (video) {
      video.muted = false;
      video.volume = 1.0;
      setIsMuted(false);
    }
  }, []);

  const attemptPlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;

    video.muted = false;
    video.volume = 1.0;

    const promise = video.play();
    if (promise !== undefined) {
      promise
        .then(() => {
          setIsMuted(false);
        })
        .catch(() => {
          video.muted = true;
          setIsMuted(true);
          video.play().catch(() => {});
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
  }, [item?.viewUrl]);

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

  const fetchResolve = useCallback(
    (tokens: Record<string, string>) => {
      setLoading(true);
      setError(null);
      setLockedFolder(null);
      setIsBuffering(false);
      setUseDirectFallback(false);

      const query = new URLSearchParams();
      if (target.filename) query.set('filename', target.filename);
      if (target.key) query.set('v', target.key);
      if (target.id) query.set('id', target.id);

      fetch(`/api/resolve?${query.toString()}`, {
        headers: {
          'X-Folder-Tokens': JSON.stringify(tokens),
        },
      })
        .then(async (res) => {
          const data = await res.json();
          if (res.status === 401 && data.locked && data.lockedFolder) {
            setLockedFolder(data.lockedFolder);
            return;
          }
          if (!res.ok || data.error) {
            throw new Error(data.error || 'File not found');
          }
          setItem(data);
        })
        .catch((err) => {
          setError(err.message || 'Unable to load file');
        })
        .finally(() => {
          setLoading(false);
        });
    },
    [target.filename, target.key, target.id]
  );

  useEffect(() => {
    fetchResolve(folderTokens);
  }, [fetchResolve, folderTokens]);

  useEffect(() => {
    if (item?.type === 'video' && item.viewUrl) {
      attemptPlay();
    }
  }, [item?.viewUrl, item?.type, attemptPlay]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onExitToMainMenu();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onExitToMainMenu]);

  useEffect(() => {
    return () => {
      const video = videoRef.current;
      if (video) {
        video.pause();
        video.removeAttribute('src');
        video.load();
      }
    };
  }, [item?.key]);

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lockedFolder) return;
    setUnlocking(true);
    setUnlockError(null);
    try {
      const res = await fetch('/api/folders/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folderId: lockedFolder.id, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Incorrect password');
      }
      if (data.token) {
        onFolderUnlocked(lockedFolder.id, data.token);
        fetchResolve({ ...folderTokens, [lockedFolder.id]: data.token });
      }
    } catch (err: any) {
      setUnlockError(err.message || 'Incorrect password');
    } finally {
      setUnlocking(false);
    }
  };

  if (loading) {
    return (
      <div className="fixed inset-0 z-50 w-screen h-dvh bg-black flex flex-col items-center justify-center m-0 p-0 overflow-hidden select-none">
        <div className="w-8 h-8 rounded-full border-2 border-zinc-700 border-t-white animate-spin" />
      </div>
    );
  }

  if (lockedFolder) {
    return (
      <div className="fixed inset-0 z-50 w-screen h-dvh bg-black flex flex-col items-center justify-center p-6 select-none">
        <form
          onSubmit={handleUnlockSubmit}
          className="max-w-sm w-full p-6 rounded-2xl bg-zinc-900/70 border border-white/10 backdrop-blur-xl space-y-4"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center">
              <Lock className="w-5 h-5 text-rose-400" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">Protected Folder</h2>
              <p className="text-xs text-zinc-400">
                Enter password for <span className="text-zinc-200">{lockedFolder.name}</span>
              </p>
            </div>
          </div>

          <input
            type="password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Folder password"
            className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-sky-500/60 focus:outline-none"
          />

          {unlockError && (
            <p className="text-xs text-rose-400 font-mono">{unlockError}</p>
          )}

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onExitToMainMenu}
              className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200 cursor-pointer"
            >
              Main Menu
            </button>
            <button
              type="submit"
              disabled={unlocking}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-semibold text-zinc-950 cursor-pointer"
            >
              {unlocking ? 'Unlocking...' : 'Unlock & View'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  if (error || !item) {
    return (
      <div className="fixed inset-0 z-50 w-screen h-dvh bg-black flex flex-col items-center justify-center p-6 text-center select-none">
        <div className="max-w-md w-full p-8 rounded-2xl bg-zinc-900/60 border border-white/10 backdrop-blur-xl">
          <AlertTriangle className="w-10 h-10 text-rose-400 mx-auto mb-3" />
          <h2 className="text-base font-semibold text-white">File Unavailable</h2>
          <p className="mt-1 text-xs text-zinc-400 font-mono">{error || 'The requested file could not be found.'}</p>
          <button
            onClick={onExitToMainMenu}
            className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 transition-all cursor-pointer active:scale-95 shadow-lg"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Go to Main Menu</span>
          </button>
        </div>
      </div>
    );
  }

  const videoSrc = useDirectFallback ? item.viewUrl : item.streamUrl || item.viewUrl;

  return (
    <div
      onDoubleClick={onExitToMainMenu}
      className="fixed inset-0 z-50 w-screen h-dvh bg-black flex items-center justify-center m-0 p-0 overflow-hidden select-none"
    >
      {/* Top-Right Cross Button */}
      <button
        onClick={(e) => {
          e.stopPropagation();
          onExitToMainMenu();
        }}
        aria-label="Exit to main menu"
        title="Exit to main menu"
        className="fixed top-4 right-4 sm:top-6 sm:right-6 z-50 p-2.5 rounded-full bg-zinc-900/80 hover:bg-zinc-800 text-white/90 hover:text-white backdrop-blur-xl border border-white/15 transition-all duration-200 active:scale-90 cursor-pointer shadow-[0_8px_24px_rgba(0,0,0,0.8)]"
      >
        <X className="w-5 h-5 sm:w-6 sm:h-6" />
      </button>

      {/* Buffering Indicator */}
      {isBuffering && item.type === 'video' && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center">
          <div className="w-10 h-10 rounded-full border-2 border-white/20 border-t-sky-400 animate-spin bg-black/40 backdrop-blur-sm" />
        </div>
      )}

      {/* Tap to unmute hint */}
      {isMuted && item.type === 'video' && (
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
        {item.type === 'video' ? (
          <video
            ref={videoRef}
            key={videoSrc}
            src={videoSrc}
            controls
            autoPlay
            playsInline
            preload="metadata"
            onLoadStart={() => setIsBuffering(true)}
            onWaiting={() => setIsBuffering(true)}
            onSeeking={() => setIsBuffering(true)}
            onPlaying={() => setIsBuffering(false)}
            onSeeked={() => setIsBuffering(false)}
            onLoadedMetadata={attemptPlay}
            onCanPlay={() => {
              setIsBuffering(false);
              attemptPlay();
            }}
            onError={() => {
              if (!useDirectFallback && item.streamUrl && item.viewUrl) {
                setUseDirectFallback(true);
              } else {
                setIsBuffering(false);
              }
            }}
            className="w-full h-full max-w-full max-h-full object-contain"
          />
        ) : item.type === 'audio' ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-md w-full rounded-2xl bg-zinc-900/80 border border-white/10 p-6 sm:p-8 text-center space-y-5 backdrop-blur-xl shadow-2xl"
          >
            <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto">
              <Music className="w-8 h-8 text-emerald-400" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-semibold text-white break-all">
                {item.originalFilename}
              </h3>
              <p className="text-xs text-zinc-400 font-mono mt-1">
                {item.extension.toUpperCase()} · {formatBytes(item.size)}
              </p>
            </div>
            <audio src={item.viewUrl} controls autoPlay className="w-full" />
            {item.downloadUrl && (
              <a
                href={item.downloadUrl}
                download={item.originalFilename}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-semibold text-zinc-950 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Original</span>
              </a>
            )}
          </div>
        ) : item.type === 'file' ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-md w-full rounded-2xl bg-zinc-900/80 border border-white/10 p-6 sm:p-8 text-center space-y-5 backdrop-blur-xl shadow-2xl"
          >
            <div className="w-16 h-16 rounded-2xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center mx-auto">
              <File className="w-8 h-8 text-sky-400" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-semibold text-white break-all">
                {item.originalFilename}
              </h3>
              <p className="text-xs text-zinc-400 font-mono mt-1">
                {item.extension.toUpperCase() || 'FILE'} · {formatBytes(item.size)}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              {item.downloadUrl && (
                <a
                  href={item.downloadUrl}
                  download={item.originalFilename}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-semibold text-zinc-950 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download File</span>
                </a>
              )}
              {item.viewUrl && (
                <a
                  href={item.viewUrl}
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
        ) : (
          <img
            src={item.viewUrl}
            alt={item.originalFilename}
            referrerPolicy="no-referrer"
            className="w-full h-full max-w-full max-h-full object-contain"
          />
        )}
      </div>
    </div>
  );
};
