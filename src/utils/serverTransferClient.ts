import type { ServerTransferProgress, ServerTransferResult } from '../types/transfer';
import { DriveAuthExpiredError } from './driveApi';

export async function streamUrlTransferViaServer(params: {
  url: string;
  fileName?: string;
  folderName?: string;
  accessToken: string;
  signal?: AbortSignal;
  onProgress?: (progress: ServerTransferProgress) => void;
  fetchImpl?: typeof fetch;
}): Promise<ServerTransferResult> {
  const fetchFn = params.fetchImpl ?? fetch;

  const response = await fetchFn('/api/transfer-url', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.accessToken}`,
    },
    body: JSON.stringify({
      url: params.url,
      fileName: params.fileName?.trim() || undefined,
      folderName: params.folderName,
    }),
    signal: params.signal,
  });

  if (!response.ok) {
    let errorMsg = `Server returned HTTP ${response.status}`;
    try {
      const json = (await response.json()) as { error?: string };
      if (json.error) errorMsg = json.error;
    } catch {
      // Ignore JSON parse fallback
    }
    if (response.status === 401) {
      throw new DriveAuthExpiredError(errorMsg);
    }
    throw new Error(errorMsg);
  }

  if (!response.body) {
    throw new Error('Server did not return a progress stream.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let completedResult: ServerTransferResult | null = null;

  const processFrame = (frame: string) => {
    const lines = frame.split(/\r?\n/);
    let eventName = 'message';
    const dataLines: string[] = [];

    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice('event:'.length).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice('data:'.length).trim());
      }
    }

    if (dataLines.length === 0) return;
    const rawData = dataLines.join('\n');
    const parsed = JSON.parse(rawData) as Record<string, unknown>;

    if (eventName === 'progress') {
      params.onProgress?.(parsed as unknown as ServerTransferProgress);
    } else if (eventName === 'complete') {
      completedResult = parsed as unknown as ServerTransferResult;
    } else if (eventName === 'error') {
      const msg = typeof parsed.message === 'string' ? parsed.message : 'Server transfer failed.';
      if (parsed.statusCode === 401) {
        throw new DriveAuthExpiredError(msg);
      }
      throw new Error(msg);
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let boundary = buffer.indexOf('\n\n');
      while (boundary !== -1) {
        const frame = buffer.slice(0, boundary).trim();
        buffer = buffer.slice(boundary + 2);
        if (frame) {
          processFrame(frame);
        }
        boundary = buffer.indexOf('\n\n');
      }
    }

    buffer += decoder.decode();
    if (buffer.trim()) {
      processFrame(buffer.trim());
    }
  } finally {
    reader.releaseLock();
  }

  if (!completedResult) {
    throw new Error('Server stream ended before completing the Google Drive upload.');
  }

  return completedResult;
}
