import React from 'react';
import {
  Search,
  LayoutGrid,
  List,
  SlidersHorizontal,
  Image as ImageIcon,
  Video as VideoIcon,
  Music,
  FileText,
  Layers,
  X,
  CheckSquare,
} from 'lucide-react';
import type { FilterCategory, SortOrder, ViewMode } from '../types/media.ts';

interface GalleryControlsProps {
  filter: FilterCategory;
  onFilterChange: (filter: FilterCategory) => void;
  sort: SortOrder;
  onSortChange: (sort: SortOrder) => void;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  totalItems: number;
  totalFolders: number;
  selectionMode: boolean;
  selectedCount: number;
  onToggleSelectionMode: () => void;
}

export const GalleryControls: React.FC<GalleryControlsProps> = ({
  filter,
  onFilterChange,
  sort,
  onSortChange,
  viewMode,
  onViewModeChange,
  searchQuery,
  onSearchChange,
  totalItems,
  totalFolders,
  selectionMode,
  selectedCount,
  onToggleSelectionMode,
}) => {
  const filterTabs: Array<{ id: FilterCategory; label: string; icon: React.ReactNode }> = [
    { id: 'all', label: 'All', icon: <Layers className="w-3.5 h-3.5 shrink-0" /> },
    { id: 'image', label: 'Images', icon: <ImageIcon className="w-3.5 h-3.5 shrink-0" /> },
    { id: 'video', label: 'Videos', icon: <VideoIcon className="w-3.5 h-3.5 shrink-0" /> },
    { id: 'audio', label: 'Audio', icon: <Music className="w-3.5 h-3.5 shrink-0" /> },
    { id: 'other', label: 'Files', icon: <FileText className="w-3.5 h-3.5 shrink-0" /> },
  ];

  return (
    <div className="flex flex-col gap-2 py-1.5 lg:flex-row lg:items-center lg:justify-between border-b border-white/[0.06] w-full">
      {/* Filter Tabs & Unboxed Count */}
      <div className="flex items-center justify-between sm:justify-start gap-2.5 w-full lg:w-auto min-w-0">
        <div className="inline-flex items-center rounded-lg bg-zinc-900/70 p-0.5 border border-white/[0.08] max-w-full">
          {filterTabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onFilterChange(tab.id)}
                title={tab.label}
                aria-label={tab.label}
                className={`flex items-center justify-center gap-1.5 h-8 px-2.5 sm:px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60 ${
                  active
                    ? 'bg-zinc-800 text-white border border-white/[0.08]'
                    : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                }`}
              >
                {tab.icon}
                <span className="hidden sm:inline">{tab.label}</span>
              </button>
            );
          })}
        </div>

        <span className="text-[11px] sm:text-xs text-zinc-500 font-mono tabular-nums whitespace-nowrap shrink-0">
          {totalFolders > 0 ? `${totalFolders}f · ` : ''}
          {totalItems} {totalItems === 1 ? 'file' : 'files'}
        </span>
      </div>

      {/* Search, Sort & View Mode */}
      <div className="flex items-center gap-1.5 w-full lg:w-auto">
        <div className="relative flex-1 min-w-0 sm:w-60 lg:w-56 xl:w-68">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-500 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search..."
            className="w-full h-9 rounded-lg border border-white/[0.08] bg-zinc-900/60 pl-8 pr-7 text-xs sm:text-sm text-white placeholder-zinc-500 focus:border-sky-500/50 focus:bg-zinc-900 focus:outline-none focus:ring-1 focus:ring-sky-500/30 transition-colors"
          />
          {searchQuery && (
            <button
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 h-9 text-xs text-zinc-400 bg-zinc-900/60 border border-white/[0.08] rounded-lg px-2 shrink-0 hover:border-white/20 transition-colors">
          <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
          <select
            value={sort}
            onChange={(e) => onSortChange(e.target.value as SortOrder)}
            aria-label="Sort order"
            className="bg-transparent text-zinc-200 hover:text-white focus:outline-none cursor-pointer text-xs"
          >
            <option value="newest" className="bg-zinc-900 text-white">Newest</option>
            <option value="oldest" className="bg-zinc-900 text-white">Oldest</option>
          </select>
        </div>

        <div className="inline-flex h-9 items-center rounded-lg bg-zinc-900/60 p-0.5 border border-white/[0.08] shrink-0">
          <button
            onClick={() => onViewModeChange('grid')}
            title="Grid view"
            aria-label="Grid view"
            className={`p-1.5 rounded-md transition-colors cursor-pointer ${
              viewMode === 'grid'
                ? 'bg-zinc-800 text-white'
                : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
          <button
            onClick={() => onViewModeChange('list')}
            title="List view"
            aria-label="List view"
            className={`p-1.5 rounded-md transition-colors cursor-pointer ${
              viewMode === 'list'
                ? 'bg-zinc-800 text-white'
                : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            <List className="w-4 h-4" />
          </button>
        </div>

        <button
          onClick={onToggleSelectionMode}
          title={selectionMode ? 'Exit selection mode' : 'Select multiple files'}
          aria-label={selectionMode ? 'Exit selection mode' : 'Select multiple files'}
          className={`flex items-center justify-center gap-1 h-9 px-2.5 rounded-lg border text-xs font-medium transition-colors shrink-0 cursor-pointer ${
            selectionMode || selectedCount > 0
              ? 'bg-sky-500/20 border-sky-500/50 text-sky-300'
              : 'bg-zinc-900/60 border-white/[0.08] text-zinc-400 hover:text-white hover:border-white/20'
          }`}
        >
          <CheckSquare className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">
            {selectedCount > 0 ? `Select (${selectedCount})` : 'Select'}
          </span>
        </button>
      </div>
    </div>
  );
};
