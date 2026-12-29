export type TransferStage =
  | 'idle'
  | 'fetching'
  | 'resolving_folder'
  | 'streaming'
  | 'uploading_local'
  | 'completed'
  | 'error';

export type TransferTab = 'url' | 'local';

export interface DriveUser {
  displayName?: string | null;
  emailAddress?: string | null;
  photoLink?: string | null;
}

export interface DownloadProgress {
  downloadedBytes: number;
  totalBytes: number | null;
  percent: number | null;
  mimeType: string;
}

export interface ServerTransferProgress {
  stage: 'fetching' | 'resolving_folder' | 'streaming';
  message: string;
  bytesTransferred: number;
  totalBytes: number | null;
  percent: number | null;
  filename?: string;
  mimeType?: string;
  folderName?: string;
}

export interface ServerTransferResult {
  fileId: string;
  filename: string;
  sizeBytes: number;
  mimeType: string;
  folderName: string;
  webViewLink: string;
}

export interface UploadProgress {
  uploadedBytes: number;
  totalBytes: number;
  percent: number;
  currentChunk: number;
  totalChunks: number;
}

export interface TransferHistoryItem {
  id: string;
  fileId: string;
  filename: string;
  sizeBytes: number;
  mimeType: string;
  folderName: string;
  webViewLink: string;
  sourceType: 'server_url' | 'local' | 'url';
  sourceUrl?: string;
  completedAt: string;
}
