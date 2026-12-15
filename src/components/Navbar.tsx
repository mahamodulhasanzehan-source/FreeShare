import React from 'react';
import { Upload, FolderUp, FolderPlus } from 'lucide-react';

interface NavbarProps {
  currentFolderName?: string | null;
  onOpenUpload: () => void;
  onNewFolder: () => void;
  onGoHome: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentFolderName,
  onOpenUpload,
  onNewFolder,
  onGoHome,
}) => {
  const inFolder = Boolean(currentFolderName);

  return (
    <header className="sticky top-0 z-40 w-full border-b border-white/[0.07] bg-zinc-950/90 backdrop-blur-xl">
      <div className="mx-auto flex h-12 sm:h-14 max-w-[1440px] items-center justify-between gap-3 px-3 sm:px-6 lg:px-8">
        <button
          onClick={onGoHome}
          className="group flex items-center gap-2 text-sm sm:text-base font-bold tracking-tight text-white hover:text-zinc-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60 rounded-lg py-1"
        >
          <span className="w-5 h-5 sm:w-6 sm:h-6 rounded-lg bg-zinc-900 border border-white/15 flex items-center justify-center group-hover:border-sky-400/50 transition-colors">
            <span className="w-2 h-2 bg-gradient-to-br from-sky-400 via-emerald-400 to-rose-400 rounded-[1px] rotate-45 shrink-0" />
          </span>
          <span>FlareMedia</span>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={onNewFolder}
            title={inFolder ? `New subfolder in ${currentFolderName}` : 'New Folder'}
            aria-label="New Folder"
            className="flex items-center justify-center w-9 h-9 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-400 hover:text-sky-300 active:scale-95 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60"
          >
            <FolderPlus className="w-4 h-4" />
          </button>

          <button
            onClick={onOpenUpload}
            title={inFolder ? `Upload to "${currentFolderName}"` : 'Upload Files'}
            aria-label={inFolder ? `Upload to "${currentFolderName}"` : 'Upload Files'}
            className={`flex items-center justify-center w-9 h-9 rounded-lg active:scale-95 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950 ${
              inFolder
                ? 'text-zinc-950 bg-emerald-400 hover:bg-emerald-300 focus-visible:ring-emerald-400'
                : 'text-zinc-950 bg-white hover:bg-zinc-200 focus-visible:ring-sky-400'
            }`}
          >
            {inFolder ? (
              <FolderUp className="w-4 h-4 text-zinc-950" />
            ) : (
              <Upload className="w-4 h-4 text-zinc-950" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
