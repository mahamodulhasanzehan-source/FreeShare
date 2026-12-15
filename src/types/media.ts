export type MediaKind = 'image' | 'video' | 'audio' | 'file';

export interface MediaItem {
  key: string;
  folderId?: string | null;
  id: string;
  type: MediaKind;
  originalFilename: string;
  uploadedAt: number;
  extension: string;
  size: number;
  viewUrl?: string;
  downloadUrl?: string;
  thumbUrl?: string;
  streamUrl?: string;
  hasThumb?: boolean;
  isSvg: boolean;
  eTag?: string;
}

export interface FolderItem {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: number;
  hasPassword: boolean;
}

export type UploadStatus =
  | 'queued'
  | 'presigning'
  | 'uploading'
  | 'completing'
  | 'done'
  | 'error'
  | 'aborted';

export interface UploadTask {
  id: string;
  file: File;
  folderId?: string | null;
  relativePath?: string;
  status: UploadStatus;
  progress: number;
  bytesUploaded: number;
  totalBytes: number;
  speedBytesPerSec: number;
  errorMsg?: string;
  mode: 'single' | 'multipart';
  key?: string;
  uploadId?: string;
  abortController?: AbortController;
}

export interface FolderManifestFile {
  key: string;
  relativePath: string;
  filename: string;
  size: number;
  viewUrl: string;
  downloadUrl?: string;
  streamUrl?: string;
}

export interface DownloadProgressState {
  label: string;
  completedFiles: number;
  totalFiles: number;
  loadedBytes: number;
  totalBytes: number;
  currentFile?: string;
}

export type FilterCategory = 'all' | 'image' | 'video' | 'audio' | 'other';
export type SortOrder = 'newest' | 'oldest';
export type ViewMode = 'grid' | 'list';

export interface StorageStats {
  usedBytes: number;
  maxBytes: number;
  fileCount: number;
  configured: boolean;
}
