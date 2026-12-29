import type { DownloadProgress } from '../types/transfer';
import { normalizeMimeType } from './fileMetadata';

export class HttpDownloadError extends Error {
  status: number;
  statusText: string;

  constructor(status: number, statusText: string) {
    super(`Remote server returned HTTP ${status}${statusText ? ` (${statusText})` : ''}`);
    this.name = 'HttpDownloadError';
    this.status = status;
    this.statusText = statusText;
  }
}

export interface DownloadResult {
  blob: Blob;
  mimeType: string;
  contentDisposition: string | null;
  totalBytes: number | null;
  downloadedBytes: number;
}

export async function downloadUrlWithProgress(
  url: string,
  options: {
    onProgress?: (progress: DownloadProgress) => void;
    signal?: AbortSignal;
    fetchImpl?: typeof fetch;
  } = {}
): Promise<DownloadResult> {
  const fetchFn = options.fetchImpl ?? fetch;

  const response = await fetchFn(url, {
    method: 'GET',
    mode: 'cors',
    credentials: 'omit',
    signal: options.signal,
  });

  if (!response.ok) {
    throw new HttpDownloadError(response.status, response.statusText);
  }

  const mimeType = normalizeMimeType(response.headers.get('Content-Type'));
  const contentDisposition = response.headers.get('Content-Disposition');
  const contentLengthHeader = response.headers.get('Content-Length');
  const parsedLength = contentLengthHeader ? Number.parseInt(contentLengthHeader, 10) : NaN;
  const totalBytes = Number.isFinite(parsedLength) && parsedLength > 0 ? parsedLength : null;

  options.onProgress?.({
    downloadedBytes: 0,
    totalBytes,
    percent: totalBytes ? 0 : null,
    mimeType,
  });

  if (!response.body) {
    const blob = await response.blob();
    const finalMime = mimeType !== 'application/octet-stream' ? mimeType : normalizeMimeType(blob.type);
    options.onProgress?.({
      downloadedBytes: blob.size,
      totalBytes: blob.size,
      percent: 100,
      mimeType: finalMime,
    });
    return {
      blob,
      mimeType: finalMime,
      contentDisposition,
      totalBytes: blob.size,
      downloadedBytes: blob.size,
    };
  }

  const reader = response.body.getReader();
  const chunks: BlobPart[] = [];
  let downloadedBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        chunks.push(value);
        downloadedBytes += value.byteLength;
        const percent =
          totalBytes !== null
            ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 100))
            : null;
        options.onProgress?.({
          downloadedBytes,
          totalBytes,
          percent,
          mimeType,
        });
      }
    }
  } finally {
    reader.releaseLock();
  }

  const blob = new Blob(chunks, { type: mimeType });
  return {
    blob,
    mimeType,
    contentDisposition,
    totalBytes: totalBytes ?? downloadedBytes,
    downloadedBytes,
  };
}
