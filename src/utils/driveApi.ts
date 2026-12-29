import type { DriveUser, UploadProgress } from '../types/transfer';

export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const DEFAULT_FOLDER_NAME = 'ai_video_pipeline';
export const RESUMABLE_CHUNK_GRANULARITY = 256 * 1024; // 256 KiB required by Google Drive API
export const DEFAULT_CHUNK_SIZE = 4 * 1024 * 1024; // 4 MiB (16 * 256 KiB)

export interface DriveUploadResult {
  id: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  webViewLink: string;
}

export class DriveAuthExpiredError extends Error {
  constructor(message = 'Google Drive access token expired or is invalid. Please reconnect.') {
    super(message);
    this.name = 'DriveAuthExpiredError';
  }
}

export function buildFolderSearchQuery(folderName: string): string {
  const escaped = folderName.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  return `name = '${escaped}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
}

async function readDriveErrorMessage(response: Response): Promise<string> {
  try {
    const text = await response.text();
    if (!text) return `HTTP ${response.status}`;
    const parsed = JSON.parse(text) as { error?: { message?: string } };
    if (parsed?.error?.message) {
      return parsed.error.message;
    }
    return text;
  } catch {
    return `HTTP ${response.status} ${response.statusText}`.trim();
  }
}

export async function fetchDriveUser(
  accessToken: string,
  fetchImpl: typeof fetch = fetch
): Promise<DriveUser | null> {
  try {
    const res = await fetchImpl(
      'https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress,photoLink)',
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { user?: DriveUser };
    return data.user ?? null;
  } catch {
    return null;
  }
}

export async function findOrCreateDriveFolder(
  accessToken: string,
  folderName: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ id: string; name: string; created: boolean } | null> {
  const trimmed = folderName.trim();
  if (!trimmed) {
    return null;
  }

  const query = encodeURIComponent(buildFolderSearchQuery(trimmed));
  const searchRes = await fetchImpl(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)&spaces=drive&pageSize=1`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (searchRes.status === 401) {
    throw new DriveAuthExpiredError();
  }
  if (!searchRes.ok) {
    const errMsg = await readDriveErrorMessage(searchRes);
    throw new Error(`Failed to search Google Drive folders: ${errMsg}`);
  }

  const searchJson = (await searchRes.json()) as {
    files?: Array<{ id: string; name: string }>;
  };

  if (searchJson.files && searchJson.files.length > 0) {
    return {
      id: searchJson.files[0].id,
      name: searchJson.files[0].name,
      created: false,
    };
  }

  const createRes = await fetchImpl(
    'https://www.googleapis.com/drive/v3/files?fields=id,name',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
      },
      body: JSON.stringify({
        name: trimmed,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    }
  );

  if (createRes.status === 401) {
    throw new DriveAuthExpiredError();
  }
  if (!createRes.ok) {
    const errMsg = await readDriveErrorMessage(createRes);
    throw new Error(`Failed to create folder "${trimmed}" in Google Drive: ${errMsg}`);
  }

  const created = (await createRes.json()) as { id: string; name: string };
  return {
    id: created.id,
    name: created.name,
    created: true,
  };
}

export async function initResumableUploadSession(
  params: {
    accessToken: string;
    filename: string;
    mimeType: string;
    totalSize: number;
    parentFolderId?: string;
  },
  fetchImpl: typeof fetch = fetch
): Promise<string> {
  const metadata: Record<string, unknown> = {
    name: params.filename,
  };
  if (params.parentFolderId) {
    metadata.parents = [params.parentFolderId];
  }

  const res = await fetchImpl(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,size,mimeType,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': params.mimeType,
        'X-Upload-Content-Length': String(params.totalSize),
      },
      body: JSON.stringify(metadata),
    }
  );

  if (res.status === 401) {
    throw new DriveAuthExpiredError();
  }
  if (!res.ok) {
    const errMsg = await readDriveErrorMessage(res);
    throw new Error(`Failed to initialize Google Drive resumable upload: ${errMsg}`);
  }

  const uploadUrl = res.headers.get('Location');
  if (!uploadUrl) {
    throw new Error('Google Drive did not return a resumable upload session URL.');
  }

  return uploadUrl;
}

export function parseRangeLastByte(rangeHeader: string | null): number | null {
  if (!rangeHeader) return null;
  const match = rangeHeader.match(/bytes=0-(\d+)/i);
  if (!match?.[1]) return null;
  const value = Number.parseInt(match[1], 10);
  return Number.isFinite(value) ? value : null;
}

export async function uploadBlobInChunks(
  params: {
    uploadUrl: string;
    blob: Blob;
    mimeType?: string;
    chunkSize?: number;
    onProgress?: (progress: UploadProgress) => void;
    signal?: AbortSignal;
  },
  fetchImpl: typeof fetch = fetch
): Promise<DriveUploadResult> {
  const totalBytes = params.blob.size;
  const mimeType = params.mimeType || params.blob.type || 'application/octet-stream';
  const rawChunkSize = params.chunkSize ?? DEFAULT_CHUNK_SIZE;
  const chunkSize =
    rawChunkSize >= RESUMABLE_CHUNK_GRANULARITY
      ? Math.floor(rawChunkSize / RESUMABLE_CHUNK_GRANULARITY) * RESUMABLE_CHUNK_GRANULARITY
      : RESUMABLE_CHUNK_GRANULARITY;

  // Handle 0-byte edge case
  if (totalBytes === 0) {
    params.onProgress?.({
      uploadedBytes: 0,
      totalBytes: 0,
      percent: 0,
      currentChunk: 1,
      totalChunks: 1,
    });

    const emptyRes = await fetchImpl(params.uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': mimeType,
        'Content-Length': '0',
      },
      body: params.blob,
      signal: params.signal,
    });

    if (emptyRes.status === 401) {
      throw new DriveAuthExpiredError();
    }
    if (emptyRes.status !== 200 && emptyRes.status !== 201) {
      const errMsg = await readDriveErrorMessage(emptyRes);
      throw new Error(`Google Drive upload failed: ${errMsg}`);
    }

    const fileJson = (await emptyRes.json()) as {
      id: string;
      name: string;
      size?: string;
      mimeType?: string;
      webViewLink?: string;
    };

    params.onProgress?.({
      uploadedBytes: 0,
      totalBytes: 0,
      percent: 100,
      currentChunk: 1,
      totalChunks: 1,
    });

    return {
      id: fileJson.id,
      name: fileJson.name,
      sizeBytes: Number.parseInt(fileJson.size ?? '0', 10) || 0,
      mimeType: fileJson.mimeType ?? mimeType,
      webViewLink:
        fileJson.webViewLink || `https://drive.google.com/file/d/${fileJson.id}/view`,
    };
  }

  const totalChunks = Math.ceil(totalBytes / chunkSize);
  let offset = 0;
  let chunkIndex = 0;

  params.onProgress?.({
    uploadedBytes: 0,
    totalBytes,
    percent: 0,
    currentChunk: 1,
    totalChunks,
  });

  while (offset < totalBytes) {
    chunkIndex += 1;
    const end = Math.min(offset + chunkSize, totalBytes);
    const chunk = params.blob.slice(offset, end);
    const contentRange = `bytes ${offset}-${end - 1}/${totalBytes}`;

    const res = await fetchImpl(params.uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': mimeType,
        'Content-Range': contentRange,
      },
      body: chunk,
      signal: params.signal,
    });

    if (res.status === 401) {
      throw new DriveAuthExpiredError();
    }

    if (res.status === 308) {
      const rangeLastByte = parseRangeLastByte(res.headers.get('Range'));
      const nextOffset = rangeLastByte !== null ? rangeLastByte + 1 : end;
      offset = nextOffset;

      params.onProgress?.({
        uploadedBytes: offset,
        totalBytes,
        percent: Math.min(99, Math.round((offset / totalBytes) * 100)),
        currentChunk: Math.min(totalChunks, chunkIndex + 1),
        totalChunks,
      });
      continue;
    }

    if (res.status === 200 || res.status === 201) {
      const fileJson = (await res.json()) as {
        id: string;
        name: string;
        size?: string;
        mimeType?: string;
        webViewLink?: string;
      };

      params.onProgress?.({
        uploadedBytes: totalBytes,
        totalBytes,
        percent: 100,
        currentChunk: totalChunks,
        totalChunks,
      });

      return {
        id: fileJson.id,
        name: fileJson.name,
        sizeBytes: Number.parseInt(fileJson.size ?? String(totalBytes), 10) || totalBytes,
        mimeType: fileJson.mimeType ?? mimeType,
        webViewLink:
          fileJson.webViewLink || `https://drive.google.com/file/d/${fileJson.id}/view`,
      };
    }

    const errMsg = await readDriveErrorMessage(res);
    throw new Error(`Google Drive chunk upload failed: ${errMsg}`);
  }

  throw new Error('Upload loop exited unexpectedly before receiving file metadata from Google Drive.');
}
