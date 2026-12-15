import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Navbar } from './components/Navbar.tsx';
import { GalleryControls } from './components/GalleryControls.tsx';
import { ExplorerAddressBar } from './components/ExplorerAddressBar.tsx';
import { FolderCard } from './components/FolderCard.tsx';
import { MediaCard } from './components/MediaCard.tsx';
import { MediaListItem } from './components/MediaListItem.tsx';
import { MediaLightbox } from './components/MediaLightbox.tsx';
import { DirectPlayer } from './components/DirectPlayer.tsx';
import { UploadModal } from './components/UploadModal.tsx';
import { SelectionActionBar } from './components/SelectionActionBar.tsx';
import { DownloadProgressToast } from './components/DownloadProgressToast.tsx';
import {
  CreateFolderModal,
  UnlockFolderModal,
  DeleteConfirmModal,
  MoveFileModal,
} from './components/FolderModals.tsx';
import type {
  MediaItem,
  FolderItem,
  FilterCategory,
  SortOrder,
  ViewMode,
  DownloadProgressState,
  FolderManifestFile,
} from './types/media.ts';
import { downloadMultipleDirect, downloadFilesAsZip } from './utils/multiDownloader.ts';
import { Upload, FolderOpen, AlertTriangle, RefreshCw, Check, Lock } from 'lucide-react';

function parseDirectTargetFromUrl(): { filename?: string; key?: string; id?: string } | null {
  const pathname = window.location.pathname;
  const search = window.location.search;
  const urlParams = new URLSearchParams(search);

  if (pathname.startsWith('/d/') || pathname === '/d' || pathname.startsWith('/direct')) {
    const directPath = pathname.replace(/^\/(?:d|direct)\/?/, '');
    if (directPath) {
      return { filename: decodeURIComponent(directPath) };
    }
    const v = urlParams.get('v') || urlParams.get('file');
    const id = urlParams.get('id');
    const name = urlParams.get('filename') || urlParams.get('name');
    if (name || v || id) {
      return {
        filename: name ? decodeURIComponent(name) : undefined,
        key: v || undefined,
        id: id || undefined,
      };
    }
  }

  const rawPath = pathname.replace(/^\/+/, '');
  if (
    rawPath &&
    !rawPath.startsWith('f/') &&
    rawPath !== 'f' &&
    !rawPath.startsWith('api/') &&
    !rawPath.startsWith('src/') &&
    !rawPath.startsWith('@') &&
    rawPath !== 'index.html' &&
    rawPath.includes('.')
  ) {
    return { filename: decodeURIComponent(rawPath) };
  }

  const v = urlParams.get('v') || urlParams.get('file');
  const id = urlParams.get('id');
  if (v || id) {
    return { key: v || undefined, id: id || undefined };
  }

  return null;
}

function parseFolderIdFromUrl(): string | null {
  const pathname = window.location.pathname;
  if (pathname.startsWith('/f/')) {
    const id = pathname.replace(/^\/f\/?/, '').split('/')[0];
    return id ? decodeURIComponent(id) : null;
  }
  return null;
}

export default function App() {
  const [items, setItems] = useState<MediaItem[]>([]);
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [allFolders, setAllFolders] = useState<FolderItem[]>([]);
  const [breadcrumbs, setBreadcrumbs] = useState<FolderItem[]>([]);
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(() => parseFolderIdFromUrl());
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [unlockedTokens, setUnlockedTokens] = useState<Record<string, string>>({});

  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextOffset, setNextOffset] = useState(0);
  const [totalItemsCount, setTotalItemsCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [lockedFolderPrompt, setLockedFolderPrompt] = useState<FolderItem | null>(null);
  const [pendingMoveAfterUnlock, setPendingMoveAfterUnlock] = useState<{
    fileKey: string;
    targetFolderId: string | null;
    label: string;
  } | null>(null);

  const [filter, setFilter] = useState<FilterCategory>('all');
  const [sort, setSort] = useState<SortOrder>('newest');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedItem, setSelectedItem] = useState<MediaItem | null>(null);

  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [isCreateFolderOpen, setIsCreateFolderOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<
    | { type: 'file'; item: MediaItem; name: string }
    | { type: 'folder'; folder: FolderItem; name: string }
    | null
  >(null);
  const [moveTarget, setMoveTarget] = useState<MediaItem | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedFileKeys, setSelectedFileKeys] = useState<string[]>([]);
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgressState | null>(null);
  const downloadAbortRef = useRef<AbortController | null>(null);
  const [pendingDownloadFolder, setPendingDownloadFolder] = useState<FolderItem | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [directTarget, setDirectTarget] = useState<{ filename?: string; key?: string; id?: string } | null>(() =>
    parseDirectTargetFromUrl()
  );

  const currentFolder = breadcrumbs.length > 0 ? breadcrumbs[breadcrumbs.length - 1] : null;

  const showToast = useCallback((msg: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToastMessage(msg);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  const fetchMedia = useCallback(
    async (appendOffset = 0) => {
      const isLoadMore = appendOffset > 0;
      if (isLoadMore) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const queryParams = new URLSearchParams({
          filter,
          sort,
          q: searchQuery,
          offset: String(appendOffset),
        });
        if (currentFolderId) {
          queryParams.set('folderId', currentFolderId);
        }
        const res = await fetch(`/api/media?${queryParams.toString()}`, {
          headers: {
            'X-Folder-Tokens': JSON.stringify(unlockedTokens),
          },
        });
        const data = await res.json();

        if (data.allFolders) {
          setAllFolders(data.allFolders);
        }

        if (res.status === 401 && data.locked && data.lockedFolder) {
          setBreadcrumbs(data.breadcrumbs || []);
          setLockedFolderPrompt(data.lockedFolder);
          setItems([]);
          setFolders([]);
          setHasMore(false);
          setNextOffset(0);
          setTotalItemsCount(0);
          return;
        }

        if (!res.ok) {
          throw new Error(data.error || 'Failed to fetch files');
        }

        if (isLoadMore) {
          setItems((prev) => [...prev, ...(data.items || [])]);
        } else {
          setItems(data.items || []);
        }
        setFolders(data.folders || []);
        setBreadcrumbs(data.breadcrumbs || []);
        setHasMore(Boolean(data.hasMore));
        setNextOffset(Number(data.nextOffset) || 0);
        setTotalItemsCount(Number(data.totalItems ?? (data.items || []).length));
      } catch (err: any) {
        setError(err.message || 'Error loading files');
      } finally {
        if (isLoadMore) {
          setLoadingMore(false);
        } else {
          setLoading(false);
        }
      }
    },
    [filter, sort, searchQuery, currentFolderId, unlockedTokens]
  );

  useEffect(() => {
    if (!directTarget) {
      fetchMedia(0);
    }
  }, [directTarget, fetchMedia]);

  useEffect(() => {
    const handlePopState = () => {
      const direct = parseDirectTargetFromUrl();
      if (direct) {
        setDirectTarget(direct);
        setSelectedItem(null);
        return;
      }
      setDirectTarget(null);
      setSelectedItem(null);
      setCurrentFolderId(parseFolderIdFromUrl());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigateToFolder = (folderId: string | null) => {
    setSelectedFolderId(null);
    setSelectionMode(false);
    setSelectedFileKeys([]);
    setCurrentFolderId(folderId);
    const nextUrl = folderId ? `/f/${encodeURIComponent(folderId)}` : '/';
    window.history.pushState({}, '', nextUrl);
  };

  const handleOpenFolder = (folder: FolderItem) => {
    if (folder.hasPassword && !unlockedTokens[folder.id]) {
      setLockedFolderPrompt(folder);
      return;
    }
    navigateToFolder(folder.id);
  };

  const handleCreateFolder = async (name: string, password: string) => {
    const res = await fetch('/api/folders/create', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Folder-Tokens': JSON.stringify(unlockedTokens),
      },
      body: JSON.stringify({
        name,
        parentId: currentFolderId,
        password,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Failed to create folder');
    }
    if (data.token && data.folder?.id) {
      setUnlockedTokens((prev) => ({ ...prev, [data.folder.id]: data.token }));
    }
    showToast(`Folder "${name}" created`);
    fetchMedia(0);
  };

  const executeMoveFile = async (
    fileKey: string,
    targetFolderId: string | null,
    label: string,
    tokensOverride?: Record<string, string>
  ) => {
    const tokens = tokensOverride || unlockedTokens;
    const res = await fetch('/api/media/move', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Folder-Tokens': JSON.stringify(tokens),
      },
      body: JSON.stringify({
        key: fileKey,
        targetFolderId,
      }),
    });
    const data = await res.json();
    if (res.status === 401 && data.locked && data.lockedFolder) {
      setPendingMoveAfterUnlock({ fileKey, targetFolderId, label });
      setLockedFolderPrompt(data.lockedFolder);
      return;
    }
    if (!res.ok) {
      showToast(data.error || 'Failed to move file');
      return;
    }
    showToast(`Moved file to ${label}`);
    fetchMedia();
  };

  const handleUnlockFolder = async (folder: FolderItem, password: string) => {
    const res = await fetch('/api/folders/unlock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folderId: folder.id, password }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Incorrect password');
    }

    const nextTokens = data.token
      ? { ...unlockedTokens, [folder.id]: data.token }
      : unlockedTokens;
    setUnlockedTokens(nextTokens);
    setLockedFolderPrompt(null);

    if (pendingMoveAfterUnlock) {
      const pending = pendingMoveAfterUnlock;
      setPendingMoveAfterUnlock(null);
      await executeMoveFile(pending.fileKey, pending.targetFolderId, pending.label, nextTokens);
      return;
    }

    if (pendingDownloadFolder) {
      const pending = pendingDownloadFolder;
      setPendingDownloadFolder(null);
      await handleDownloadFolder(pending, nextTokens);
      return;
    }

    if (currentFolderId !== folder.id) {
      navigateToFolder(folder.id);
    }
  };

  const toggleFileSelection = (item: MediaItem) => {
    setSelectedFileKeys((prev) => {
      const exists = prev.includes(item.key);
      const next = exists ? prev.filter((k) => k !== item.key) : [...prev, item.key];
      if (next.length > 0) setSelectionMode(true);
      return next;
    });
  };

  const toggleSelectAllFiles = () => {
    if (items.length === 0) return;
    if (selectedFileKeys.length === items.length) {
      setSelectedFileKeys([]);
    } else {
      setSelectedFileKeys(items.map((i) => i.key));
      setSelectionMode(true);
    }
  };

  const clearSelection = () => {
    setSelectedFileKeys([]);
    setSelectionMode(false);
  };

  const cancelActiveDownload = () => {
    downloadAbortRef.current?.abort();
    downloadAbortRef.current = null;
    setDownloadProgress(null);
  };

  const handleDownloadFolder = async (
    folder: FolderItem,
    tokensOverride?: Record<string, string>
  ) => {
    if (downloadProgress) {
      showToast('A bundle download is already in progress');
      return;
    }

    const tokens = tokensOverride || unlockedTokens;
    try {
      const res = await fetch('/api/folders/download-manifest', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Folder-Tokens': JSON.stringify(tokens),
        },
        body: JSON.stringify({ folderId: folder.id }),
      });
      const data = await res.json();

      if (res.status === 401 && data.locked && data.lockedFolder) {
        setPendingDownloadFolder(folder);
        setLockedFolderPrompt(data.lockedFolder);
        return;
      }

      if (!res.ok) {
        throw new Error(data.error || 'Failed to prepare folder download');
      }

      const files = (data.files || []) as FolderManifestFile[];
      if (files.length === 0) {
        showToast(`Folder "${folder.name}" has no files`);
        return;
      }

      const controller = new AbortController();
      downloadAbortRef.current = controller;

      await downloadFilesAsZip({
        zipName: folder.name,
        label: `Downloading "${folder.name}"`,
        entries: files.map((f) => ({
          relativePath: f.relativePath,
          filename: f.filename,
          size: f.size,
          viewUrl: f.viewUrl,
          streamUrl: f.streamUrl,
        })),
        signal: controller.signal,
        onProgress: setDownloadProgress,
      });

      showToast(`Downloaded "${folder.name}.zip"`);
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        showToast('Download cancelled');
      } else {
        showToast(err?.message || 'Failed to download folder');
      }
    } finally {
      downloadAbortRef.current = null;
      setDownloadProgress(null);
    }
  };

  const handleDownloadSelectedDirect = async () => {
    const selected = items.filter((i) => selectedFileKeys.includes(i.key));
    if (selected.length === 0) return;
    showToast(`Starting ${selected.length} file download${selected.length > 1 ? 's' : ''}...`);
    await downloadMultipleDirect(selected);
  };

  const handleDownloadSelectedZip = async () => {
    if (downloadProgress) {
      showToast('A bundle download is already in progress');
      return;
    }
    const selected = items.filter((i) => selectedFileKeys.includes(i.key));
    if (selected.length === 0) return;

    const controller = new AbortController();
    downloadAbortRef.current = controller;
    const zipBaseName = currentFolder ? currentFolder.name : 'FlareMedia_Files';

    try {
      await downloadFilesAsZip({
        zipName: zipBaseName,
        label: `Bundling ${selected.length} files`,
        entries: selected
          .filter((i) => Boolean(i.viewUrl))
          .map((i) => ({
            relativePath: i.originalFilename,
            filename: i.originalFilename,
            size: i.size,
            viewUrl: i.viewUrl!,
            streamUrl: i.streamUrl,
          })),
        signal: controller.signal,
        onProgress: setDownloadProgress,
      });
      showToast(`Downloaded "${zipBaseName}.zip"`);
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        showToast('Download cancelled');
      } else {
        showToast(err?.message || 'Failed to download ZIP');
      }
    } finally {
      downloadAbortRef.current = null;
      setDownloadProgress(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;

    if (deleteTarget.type === 'file') {
      const res = await fetch('/api/media/delete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Folder-Tokens': JSON.stringify(unlockedTokens),
        },
        body: JSON.stringify({ key: deleteTarget.item.key }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Failed to delete file');
        return;
      }
      showToast(`Deleted "${deleteTarget.name}"`);
      fetchMedia();
    } else {
      const res = await fetch('/api/folders/delete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Folder-Tokens': JSON.stringify(unlockedTokens),
        },
        body: JSON.stringify({ folderId: deleteTarget.folder.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Failed to delete folder');
        return;
      }
      showToast(`Deleted folder "${deleteTarget.name}"`);
      fetchMedia(0);
    }
  };

  const handleExitDirect = () => {
    const targetUrl = currentFolderId ? `/f/${encodeURIComponent(currentFolderId)}` : '/';
    window.history.pushState({}, '', targetUrl);
    setDirectTarget(null);
  };

  const handleOpenItem = (item: MediaItem) => {
    setSelectedItem(item);
    window.history.pushState({}, '', `/d/${encodeURIComponent(item.originalFilename)}`);
  };

  const handleCloseLightbox = () => {
    setSelectedItem(null);
    const targetUrl = currentFolderId ? `/f/${encodeURIComponent(currentFolderId)}` : '/';
    window.history.pushState({}, '', targetUrl);
  };

  const handleCopyLink = (item: MediaItem) => {
    const permalink = `${window.location.origin}/d/${encodeURIComponent(item.originalFilename)}`;
    navigator.clipboard.writeText(permalink);
    showToast(`Link copied: ${permalink}`);
  };

  const handleCopyFolderLink = (folder: FolderItem) => {
    const permalink = `${window.location.origin}/f/${encodeURIComponent(folder.id)}`;
    navigator.clipboard.writeText(permalink);
    showToast(`Folder link copied: ${permalink}`);
  };

  if (directTarget) {
    return (
      <DirectPlayer
        target={directTarget}
        folderTokens={unlockedTokens}
        onFolderUnlocked={(fid, token) =>
          setUnlockedTokens((prev) => ({ ...prev, [fid]: token }))
        }
        onExitToMainMenu={handleExitDirect}
      />
    );
  }

  const isEmpty = folders.length === 0 && items.length === 0;

  return (
    <div
      onClick={() => setSelectedFolderId(null)}
      className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col selection:bg-sky-500/30 selection:text-white"
    >
      {/* Navigation */}
      <Navbar
        currentFolderName={currentFolder?.name || null}
        onOpenUpload={() => setIsUploadOpen(true)}
        onNewFolder={() => setIsCreateFolderOpen(true)}
        onGoHome={() => navigateToFolder(null)}
      />

      {/* Main Explorer Container */}
      <main className="flex-1 mx-auto w-full max-w-[1440px] px-3 sm:px-6 lg:px-8 pt-2 pb-8 overflow-x-hidden space-y-1.5">
        {/* Address Bar */}
        <ExplorerAddressBar
          breadcrumbs={breadcrumbs}
          currentFolder={currentFolder}
          isCurrentUnlocked={Boolean(currentFolder && unlockedTokens[currentFolder.id])}
          onNavigateFolder={navigateToFolder}
          onDropFileToFolder={(fileKey, targetId, label) =>
            executeMoveFile(fileKey, targetId, label)
          }
          onDownloadCurrentFolder={
            currentFolder ? () => handleDownloadFolder(currentFolder) : undefined
          }
        />

        {/* Controls */}
        <section id="gallery">
          <GalleryControls
            filter={filter}
            onFilterChange={setFilter}
            sort={sort}
            onSortChange={setSort}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            totalItems={totalItemsCount || items.length}
            totalFolders={folders.length}
            selectionMode={selectionMode}
            selectedCount={selectedFileKeys.length}
            onToggleSelectionMode={() => {
              if (selectionMode || selectedFileKeys.length > 0) {
                clearSelection();
              } else {
                setSelectionMode(true);
              }
            }}
          />

          {/* Content Area */}
          <div className="mt-2.5">
            {loading ? (
              <div className="grid grid-cols-1 min-[440px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5 sm:gap-3">
                {Array.from({ length: 10 }).map((_, i) => (
                  <div
                    key={i}
                    className="aspect-video rounded-xl bg-zinc-900/70 animate-pulse border border-white/[0.06]"
                  />
                ))}
              </div>
            ) : currentFolderId && lockedFolderPrompt?.id === currentFolderId && !unlockedTokens[currentFolderId] ? (
              <div className="rounded-2xl border border-rose-500/25 bg-zinc-900/50 p-6 sm:p-8 text-center max-w-md mx-auto my-12">
                <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center mx-auto mb-4">
                  <Lock className="w-6 h-6 text-rose-400" />
                </div>
                <h3 className="text-base font-semibold text-white">Folder Locked</h3>
                <p className="mt-1 text-xs text-zinc-400">
                  "{lockedFolderPrompt.name}" requires a password to view or upload files.
                </p>
                <div className="mt-5 flex items-center justify-center gap-2">
                  <button
                    onClick={() => navigateToFolder(null)}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200 cursor-pointer"
                  >
                    Back to Root
                  </button>
                  <button
                    onClick={() => setLockedFolderPrompt(lockedFolderPrompt)}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-semibold text-zinc-950 cursor-pointer"
                  >
                    Enter Password
                  </button>
                </div>
              </div>
            ) : error ? (
              <div className="rounded-xl border border-rose-500/30 bg-rose-950/20 p-6 sm:p-8 text-center max-w-xl mx-auto my-12">
                <AlertTriangle className="w-8 h-8 text-rose-400 mx-auto mb-3" />
                <h3 className="text-base font-semibold text-rose-200">Unable to load files</h3>
                <p className="mt-1 text-xs text-zinc-400 font-mono">{error}</p>
                <button
                  onClick={() => fetchMedia(0)}
                  className="mt-4 inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-white transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry</span>
                </button>
              </div>
            ) : isEmpty ? (
              <div className="rounded-2xl border border-white/[0.08] bg-zinc-900/40 p-6 sm:p-10 text-center max-w-md mx-auto my-10 sm:my-16 animate-fade-in">
                <div className="w-12 h-12 rounded-2xl bg-zinc-900 border border-white/10 flex items-center justify-center text-sky-400 mx-auto mb-4">
                  <FolderOpen className="w-6 h-6" />
                </div>
                <h3 className="text-sm sm:text-base font-semibold text-white tracking-tight">
                  {currentFolder ? `"${currentFolder.name}" is empty` : 'No files or folders'}
                </h3>
                <p className="mt-1.5 text-xs text-zinc-400 leading-relaxed">
                  {searchQuery
                    ? `No items match "${searchQuery}".`
                    : currentFolder
                    ? 'Upload any file directly to this folder, or create a subfolder.'
                    : 'Upload any file type or create a folder to organize your storage.'}
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                  <button
                    onClick={() => setIsUploadOpen(true)}
                    className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold text-zinc-950 transition-colors active:scale-[0.98] cursor-pointer ${
                      currentFolder
                        ? 'bg-emerald-400 hover:bg-emerald-300'
                        : 'bg-white hover:bg-zinc-200'
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{currentFolder ? 'Upload to Folder' : 'Upload Files'}</span>
                  </button>
                </div>
              </div>
            ) : viewMode === 'grid' ? (
              <div className="grid grid-cols-1 min-[440px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5 sm:gap-3">
                {folders.map((folder) => (
                  <FolderCard
                    key={folder.id}
                    folder={folder}
                    isUnlocked={Boolean(unlockedTokens[folder.id])}
                    isSelected={selectedFolderId === folder.id}
                    viewMode="grid"
                    onSelect={(f) => setSelectedFolderId(f.id)}
                    onOpen={handleOpenFolder}
                    onCopyLink={handleCopyFolderLink}
                    onDownload={handleDownloadFolder}
                    onDelete={(f) => setDeleteTarget({ type: 'folder', folder: f, name: f.name })}
                    onDropFile={(fileKey, targetFolder) =>
                      executeMoveFile(fileKey, targetFolder.id, targetFolder.name)
                    }
                  />
                ))}
                {items.map((item) => (
                  <MediaCard
                    key={item.key}
                    item={item}
                    selectionMode={selectionMode}
                    isSelected={selectedFileKeys.includes(item.key)}
                    onToggleSelect={toggleFileSelection}
                    onOpen={handleOpenItem}
                    onCopyLink={handleCopyLink}
                    onMoveRequest={(i) => setMoveTarget(i)}
                    onDelete={(i) =>
                      setDeleteTarget({ type: 'file', item: i, name: i.originalFilename })
                    }
                  />
                ))}
              </div>
            ) : (
              <div className="space-y-2">
                {folders.map((folder) => (
                  <FolderCard
                    key={folder.id}
                    folder={folder}
                    isUnlocked={Boolean(unlockedTokens[folder.id])}
                    isSelected={selectedFolderId === folder.id}
                    viewMode="list"
                    onSelect={(f) => setSelectedFolderId(f.id)}
                    onOpen={handleOpenFolder}
                    onCopyLink={handleCopyFolderLink}
                    onDownload={handleDownloadFolder}
                    onDelete={(f) => setDeleteTarget({ type: 'folder', folder: f, name: f.name })}
                    onDropFile={(fileKey, targetFolder) =>
                      executeMoveFile(fileKey, targetFolder.id, targetFolder.name)
                    }
                  />
                ))}
                {items.map((item) => (
                  <MediaListItem
                    key={item.key}
                    item={item}
                    selectionMode={selectionMode}
                    isSelected={selectedFileKeys.includes(item.key)}
                    onToggleSelect={toggleFileSelection}
                    onOpen={handleOpenItem}
                    onCopyLink={handleCopyLink}
                    onMoveRequest={(i) => setMoveTarget(i)}
                    onDelete={(i) =>
                      setDeleteTarget({ type: 'file', item: i, name: i.originalFilename })
                    }
                  />
                ))}
              </div>
            )}

            {!loading && !error && hasMore && (
              <div className="mt-6 flex justify-center">
                <button
                  onClick={() => fetchMedia(nextOffset)}
                  disabled={loadingMore}
                  className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-200 hover:text-white transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {loadingMore ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-sky-400" />
                      <span>Loading more...</span>
                    </>
                  ) : (
                    <span>
                      Load More ({items.length} of {totalItemsCount})
                    </span>
                  )}
                </button>
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Lightbox Modal */}
      <MediaLightbox
        item={selectedItem}
        folderTokens={unlockedTokens}
        onClose={handleCloseLightbox}
        onCopyPermanentLink={handleCopyLink}
      />

      {/* Upload Modal */}
      <UploadModal
        isOpen={isUploadOpen}
        folderId={currentFolderId}
        folderName={currentFolder?.name || null}
        folderTokens={unlockedTokens}
        onClose={() => setIsUploadOpen(false)}
        onUploadSuccess={() => fetchMedia(0)}
      />

      {/* Create Folder Modal */}
      <CreateFolderModal
        isOpen={isCreateFolderOpen}
        parentFolder={currentFolder}
        onClose={() => setIsCreateFolderOpen(false)}
        onCreate={handleCreateFolder}
      />

      {/* Unlock Folder Modal */}
      <UnlockFolderModal
        folder={lockedFolderPrompt}
        onClose={() => {
          setLockedFolderPrompt(null);
          setPendingMoveAfterUnlock(null);
          setPendingDownloadFolder(null);
        }}
        onUnlock={handleUnlockFolder}
      />

      {/* Delete Confirmation Modal */}
      <DeleteConfirmModal
        target={deleteTarget ? { type: deleteTarget.type, name: deleteTarget.name } : null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />

      {/* Move File Modal */}
      <MoveFileModal
        fileName={moveTarget?.originalFilename || null}
        currentFolderId={currentFolderId}
        folders={allFolders}
        onClose={() => setMoveTarget(null)}
        onMove={(targetId, label) =>
          moveTarget
            ? executeMoveFile(moveTarget.key, targetId, label)
            : Promise.resolve()
        }
      />

      <SelectionActionBar
        selectedCount={selectedFileKeys.length}
        totalSelectedBytes={items
          .filter((i) => selectedFileKeys.includes(i.key))
          .reduce((sum, i) => sum + i.size, 0)}
        allSelected={items.length > 0 && selectedFileKeys.length === items.length}
        disabled={Boolean(downloadProgress)}
        onToggleSelectAll={toggleSelectAllFiles}
        onDownloadDirect={handleDownloadSelectedDirect}
        onDownloadZip={handleDownloadSelectedZip}
        onClear={clearSelection}
      />

      <DownloadProgressToast
        progress={downloadProgress}
        onCancel={cancelActiveDownload}
      />

      {/* Toast Alert */}
      {toastMessage && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 sm:left-auto sm:right-6 sm:translate-x-0 z-50 flex items-center gap-2 rounded-full bg-zinc-900/90 border border-white/10 px-4 py-2 text-xs text-white shadow-2xl backdrop-blur-xl animate-fade-in whitespace-nowrap">
          <Check className="w-3.5 h-3.5 text-emerald-400" />
          <span className="font-medium">{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
