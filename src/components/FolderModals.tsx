import React, { useState, useEffect } from 'react';
import {
  X,
  FolderPlus,
  Lock,
  Eye,
  EyeOff,
  Trash2,
  FolderInput,
  Home,
  Folder,
  AlertTriangle,
} from 'lucide-react';
import type { FolderItem } from '../types/media.ts';

interface CreateFolderModalProps {
  isOpen: boolean;
  parentFolder: FolderItem | null;
  onClose: () => void;
  onCreate: (name: string, password: string) => Promise<void>;
}

export const CreateFolderModal: React.FC<CreateFolderModalProps> = ({
  isOpen,
  parentFolder,
  onClose,
  onCreate,
}) => {
  const [name, setName] = useState('');
  const [usePassword, setUsePassword] = useState(false);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setName('');
      setUsePassword(false);
      setPassword('');
      setShowPassword(false);
      setError(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Enter a folder name.');
      return;
    }
    if (usePassword && !password) {
      setError('Enter a password or disable password protection.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onCreate(name.trim(), usePassword ? password : '');
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to create folder');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xl p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-zinc-950 border border-white/10 shadow-2xl overflow-hidden animate-scale-in"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.07] bg-zinc-900/50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center">
              <FolderPlus className="w-4 h-4 text-sky-400" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">Create New Folder</h2>
              <p className="text-[11px] text-zinc-400 font-mono">
                Location: {parentFolder ? `/${parentFolder.name}` : '/root'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">Folder Name</label>
            <input
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Private Backups"
              maxLength={80}
              className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-sky-500/60 focus:outline-none focus:ring-1 focus:ring-sky-500/40"
            />
          </div>

          <div className="rounded-xl border border-white/[0.07] bg-zinc-900/50 p-3.5 space-y-3">
            <label className="flex items-center justify-between cursor-pointer">
              <div className="flex items-center gap-2">
                <Lock className={`w-4 h-4 ${usePassword ? 'text-rose-400' : 'text-zinc-500'}`} />
                <div>
                  <span className="text-xs font-medium text-zinc-200 block">Password Protection</span>
                  <span className="text-[11px] text-zinc-500">Optional · Lock folder access</span>
                </div>
              </div>
              <input
                type="checkbox"
                checked={usePassword}
                onChange={(e) => setUsePassword(e.target.checked)}
                className="h-4 w-4 accent-sky-500 cursor-pointer"
              />
            </label>

            {usePassword && (
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter folder password"
                  className="w-full rounded-lg border border-white/10 bg-zinc-950 px-3 py-2 pr-9 text-xs text-white placeholder-zinc-500 focus:border-rose-500/60 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            )}
          </div>

          {error && (
            <p className="text-xs text-rose-400 font-mono bg-rose-500/10 border border-rose-500/25 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-zinc-300 border border-white/10 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-xs font-semibold text-zinc-950 transition-colors cursor-pointer"
            >
              {submitting ? 'Creating...' : 'Create Folder'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface UnlockFolderModalProps {
  folder: FolderItem | null;
  onClose: () => void;
  onUnlock: (folder: FolderItem, password: string) => Promise<void>;
}

export const UnlockFolderModal: React.FC<UnlockFolderModalProps> = ({
  folder,
  onClose,
  onUnlock,
}) => {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (folder) {
      setPassword('');
      setShowPassword(false);
      setError(null);
    }
  }, [folder]);

  if (!folder) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await onUnlock(folder, password);
    } catch (err: any) {
      setError(err.message || 'Incorrect password');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-xl p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl bg-zinc-950 border border-white/10 shadow-2xl overflow-hidden animate-scale-in"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.07] bg-zinc-900/50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-rose-500/15 border border-rose-500/30 flex items-center justify-center">
              <Lock className="w-4 h-4 text-rose-400" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">Protected Folder</h2>
              <p className="text-[11px] text-zinc-400 truncate max-w-[200px]">{folder.name}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter folder password"
              className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3.5 py-2.5 pr-10 text-sm text-white placeholder-zinc-500 focus:border-sky-500/60 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((p) => !p)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          {error && (
            <p className="text-xs text-rose-400 font-mono bg-rose-500/10 border border-rose-500/25 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-zinc-300 border border-white/10 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-xs font-semibold text-zinc-950 transition-colors cursor-pointer"
            >
              {submitting ? 'Unlocking...' : 'Unlock'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface DeleteConfirmModalProps {
  target: { type: 'file' | 'folder'; name: string } | null;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export const DeleteConfirmModal: React.FC<DeleteConfirmModalProps> = ({
  target,
  onClose,
  onConfirm,
}) => {
  const [deleting, setDeleting] = useState(false);

  if (!target) return null;

  const handleConfirm = async () => {
    setDeleting(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-xl p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl bg-zinc-950 border border-rose-500/25 shadow-2xl overflow-hidden animate-scale-in"
      >
        <div className="p-5 space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4 text-rose-400" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">
                Delete {target.type === 'folder' ? 'Folder' : 'File'}
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5 break-all">
                Permanently remove <span className="text-zinc-200 font-medium">{target.name}</span>
                {target.type === 'folder' ? ' and all files inside it' : ''}?
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              onClick={onClose}
              disabled={deleting}
              className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-zinc-300 border border-white/10 cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={handleConfirm}
              disabled={deleting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{deleting ? 'Deleting...' : 'Delete'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface MoveFileModalProps {
  fileName: string | null;
  currentFolderId: string | null;
  folders: FolderItem[];
  onClose: () => void;
  onMove: (targetFolderId: string | null, label: string) => Promise<void>;
}

export const MoveFileModal: React.FC<MoveFileModalProps> = ({
  fileName,
  currentFolderId,
  folders,
  onClose,
  onMove,
}) => {
  const [moving, setMoving] = useState(false);

  if (!fileName) return null;

  const handleSelect = async (folderId: string | null, label: string) => {
    setMoving(true);
    try {
      await onMove(folderId, label);
      onClose();
    } finally {
      setMoving(false);
    }
  };

  const folderMap = new Map(folders.map((f) => [f.id, f]));
  const getFolderPath = (folder: FolderItem): string => {
    const parts: string[] = [folder.name];
    const seen = new Set<string>([folder.id]);
    let curr = folder.parentId;
    while (curr && !seen.has(curr)) {
      seen.add(curr);
      const parent = folderMap.get(curr);
      if (!parent) break;
      parts.unshift(parent.name);
      curr = parent.parentId;
    }
    return parts.join(' / ');
  };

  const sortedFolders = [...folders]
    .map((f) => ({ folder: f, path: getFolderPath(f) }))
    .sort((a, b) => a.path.localeCompare(b.path));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xl p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl bg-zinc-950 border border-white/10 shadow-2xl overflow-hidden animate-scale-in"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.07] bg-zinc-900/50">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center shrink-0">
              <FolderInput className="w-4 h-4 text-sky-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-white">Move File</h2>
              <p className="text-[11px] text-zinc-400 truncate">{fileName}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 max-h-72 overflow-y-auto space-y-1">
          <button
            disabled={moving || currentFolderId === null}
            onClick={() => handleSelect(null, 'Root')}
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs text-zinc-200 hover:bg-sky-500/15 disabled:opacity-40 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Home className="w-3.5 h-3.5 text-sky-400" />
              <span>Root (Main Gallery)</span>
            </span>
            {currentFolderId === null && <span className="text-[10px] text-zinc-500 font-mono">Current</span>}
          </button>

          {sortedFolders.map(({ folder: f, path }) => (
            <button
              key={f.id}
              disabled={moving || currentFolderId === f.id}
              onClick={() => handleSelect(f.id, f.name)}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs text-zinc-200 hover:bg-sky-500/15 disabled:opacity-40 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 min-w-0">
                <Folder className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span className="truncate">{path}</span>
              </span>
              <span className="flex items-center gap-1.5 shrink-0">
                {f.hasPassword && <Lock className="w-3 h-3 text-rose-400" />}
                {currentFolderId === f.id && <span className="text-[10px] text-zinc-500 font-mono">Current</span>}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
