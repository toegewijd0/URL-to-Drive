import { Readable, Transform } from 'node:stream';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import { google, type drive_v3 } from 'googleapis';
import {
  inferMimeTypeFromFilename,
  normalizeMimeType,
  resolveTargetFilename,
} from '../utils/fileMetadata.ts';
import { fetchWithSafeRedirects, type DnsLookupFn } from './urlSafety.ts';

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

export function buildDriveFolderQuery(folderName: string): string {
  const escaped = folderName.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  return `name = '${escaped}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
}

export function createDriveClientFromToken(accessToken: string): drive_v3.Drive {
  const auth = new google.auth.OAuth2();
  auth.setCredentials({ access_token: accessToken });
  return google.drive({ version: 'v3', auth });
}

export async function findOrCreateFolderOnDrive(
  drive: drive_v3.Drive,
  folderName: string
): Promise<{ id: string; name: string; created: boolean } | null> {
  const trimmed = folderName.trim();
  if (!trimmed) {
    return null;
  }

  const listRes = await drive.files.list({
    q: buildDriveFolderQuery(trimmed),
    fields: 'files(id, name)',
    spaces: 'drive',
    pageSize: 1,
  });

  const existing = listRes.data.files?.[0];
  if (existing?.id) {
    return {
      id: existing.id,
      name: existing.name || trimmed,
      created: false,
    };
  }

  const createRes = await drive.files.create({
    requestBody: {
      name: trimmed,
      mimeType: 'application/vnd.google-apps.folder',
    },
    fields: 'id, name',
  });

  if (!createRes.data.id) {
    throw new Error(`Failed to create folder "${trimmed}" in Google Drive.`);
  }

  return {
    id: createRes.data.id,
    name: createRes.data.name || trimmed,
    created: true,
  };
}

export async function streamRemoteUrlToDrive(params: {
  url: string;
  fileName?: string;
  folderName?: string;
  accessToken: string;
  signal?: AbortSignal;
  onProgress?: (event: ServerTransferProgress) => void;
  fetchImpl?: typeof fetch;
  lookupFn?: DnsLookupFn;
  driveClient?: drive_v3.Drive;
}): Promise<ServerTransferResult> {
  const targetFolderInput =
    params.folderName === undefined ? 'ai_video_pipeline' : params.folderName.trim();

  params.onProgress?.({
    stage: 'fetching',
    message: 'Connecting to remote URL on server...',
    bytesTransferred: 0,
    totalBytes: null,
    percent: null,
  });

  const { response, finalUrl } = await fetchWithSafeRedirects(params.url, {
    signal: params.signal,
    fetchImpl: params.fetchImpl,
    lookupFn: params.lookupFn,
  });

  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new Error(
      `Remote server returned HTTP ${response.status}${response.statusText ? ` (${response.statusText})` : ''}`
    );
  }

  if (!response.body) {
    throw new Error('Remote server returned an empty response stream.');
  }

  const headerMime = normalizeMimeType(response.headers.get('content-type'));
  const contentDisposition = response.headers.get('content-disposition');
  const contentLengthRaw = response.headers.get('content-length');
  const parsedLength = contentLengthRaw ? Number.parseInt(contentLengthRaw, 10) : NaN;
  const totalBytes = Number.isFinite(parsedLength) && parsedLength > 0 ? parsedLength : null;

  const resolvedFilename = resolveTargetFilename({
    customFilename: params.fileName,
    contentDisposition,
    url: finalUrl,
    mimeType: headerMime,
  });

  const resolvedMime =
    headerMime !== 'application/octet-stream'
      ? headerMime
      : inferMimeTypeFromFilename(resolvedFilename);

  const drive = params.driveClient ?? createDriveClientFromToken(params.accessToken);

  let folder: { id: string; name: string; created: boolean } | null = null;
  if (targetFolderInput) {
    params.onProgress?.({
      stage: 'resolving_folder',
      message: `Finding or creating "${targetFolderInput}" in Google Drive...`,
      bytesTransferred: 0,
      totalBytes,
      percent: totalBytes ? 0 : null,
      filename: resolvedFilename,
      mimeType: resolvedMime,
      folderName: targetFolderInput,
    });
    folder = await findOrCreateFolderOnDrive(drive, targetFolderInput);
  }

  const effectiveFolderName = folder?.name || 'Drive Root';
  let bytesTransferred = 0;
  let lastEmitAt = 0;
  let lastEmitBytes = 0;

  const emitStreamingProgress = (force = false) => {
    const now = Date.now();
    if (!force && now - lastEmitAt < 180 && bytesTransferred - lastEmitBytes < 262144) {
      return;
    }
    lastEmitAt = now;
    lastEmitBytes = bytesTransferred;
    const percent =
      totalBytes !== null
        ? Math.min(99, Math.round((bytesTransferred / totalBytes) * 100))
        : null;
    params.onProgress?.({
      stage: 'streaming',
      message: `Streaming directly to ${effectiveFolderName}...`,
      bytesTransferred,
      totalBytes,
      percent,
      filename: resolvedFilename,
      mimeType: resolvedMime,
      folderName: effectiveFolderName,
    });
  };

  emitStreamingProgress(true);

  const sourceStream = Readable.fromWeb(response.body as unknown as WebReadableStream);
  const countingStream = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      bytesTransferred += chunk.length;
      emitStreamingProgress(false);
      callback(null, chunk);
    },
  });

  if (params.signal) {
    const onAbort = () => {
      const abortErr = new Error('Transfer was cancelled.');
      abortErr.name = 'AbortError';
      sourceStream.destroy(abortErr);
      countingStream.destroy(abortErr);
    };
    if (params.signal.aborted) {
      onAbort();
    } else {
      params.signal.addEventListener('abort', onAbort, { once: true });
    }
  }

  const pipedStream = sourceStream.pipe(countingStream);

  const uploadResponse = await drive.files.create(
    {
      requestBody: {
        name: resolvedFilename,
        ...(folder?.id ? { parents: [folder.id] } : {}),
      },
      media: {
        mimeType: resolvedMime,
        body: pipedStream,
      },
      fields: 'id, name, size, mimeType, webViewLink',
    },
    {
      signal: params.signal,
    }
  );

  const createdFile = uploadResponse.data;
  if (!createdFile.id) {
    throw new Error('Google Drive did not return a file ID after streaming upload.');
  }

  const finalSize = Number.parseInt(createdFile.size ?? String(bytesTransferred), 10) || bytesTransferred;
  const finalMime = createdFile.mimeType || resolvedMime;
  const finalWebViewLink =
    createdFile.webViewLink || `https://drive.google.com/file/d/${createdFile.id}/view`;

  params.onProgress?.({
    stage: 'streaming',
    message: 'Stream complete.',
    bytesTransferred: finalSize,
    totalBytes: totalBytes ?? finalSize,
    percent: 100,
    filename: createdFile.name || resolvedFilename,
    mimeType: finalMime,
    folderName: effectiveFolderName,
  });

  return {
    fileId: createdFile.id,
    filename: createdFile.name || resolvedFilename,
    sizeBytes: finalSize,
    mimeType: finalMime,
    folderName: effectiveFolderName,
    webViewLink: finalWebViewLink,
  };
}
