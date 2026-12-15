import React from 'react';
import { Upload, FolderUp } from 'lucide-react';

interface NavbarProps {
  currentFolderName?: string | null;
  onOpenUpload: () => void;
  onGoHome: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({ currentFolderName, onOpenUpload, onGoHome }) => {
  const inFolder = Boolean(currentFolderName);

  return (
    <header className="sticky top-0 z-40 w-full border-b border-white/[0.07] bg-zinc-950/85 backdrop-blur-xl">
      <div className="mx-auto flex h-14 sm:h-16 max-w-[1440px] items-center justify-between gap-4 sm:gap-8 px-4 sm:px-6 lg:px-8">
        <button
          onClick={onGoHome}
          className="group flex items-center gap-2.5 text-base sm:text-lg font-bold tracking-tight text-white hover:text-zinc-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60 rounded-lg py-1"
        >
          <span className="w-6 h-6 rounded-lg bg-zinc-900 border border-white/15 flex items-center justify-center group-hover:border-sky-400/50 transition-colors">
            <span className="w-2 h-2 bg-gradient-to-br from-sky-400 via-emerald-400 to-rose-400 rounded-[1px] rotate-45 shrink-0" />
          </span>
          <span>FlareMedia</span>
        </button>

        <div className="flex items-center shrink-0">
          <button
            onClick={onOpenUpload}
            className={`group flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold active:scale-[0.98] transition-all duration-150 rounded-xl whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950 ${
              inFolder
                ? 'text-zinc-950 bg-emerald-400 hover:bg-emerald-300 focus-visible:ring-emerald-400'
                : 'text-zinc-950 bg-white hover:bg-zinc-200 focus-visible:ring-sky-400'
            }`}
          >
            {inFolder ? (
              <FolderUp className="w-4 h-4 text-zinc-950 shrink-0" />
            ) : (
              <Upload className="w-4 h-4 text-zinc-950 shrink-0" />
            )}
            <span>{inFolder ? 'Upload to Folder' : 'Upload Files'}</span>
          </button>
        </div>
      </div>
    </header>
  );
};
