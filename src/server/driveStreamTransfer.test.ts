import test from 'node:test';
import assert from 'node:assert/strict';
import type { Readable } from 'node:stream';
import type { drive_v3 } from 'googleapis';
import { streamRemoteUrlToDrive } from './driveStreamTransfer';
import { streamUrlTransferViaServer } from '../utils/serverTransferClient';

test('streamRemoteUrlToDrive resolves/creates target folder and streams bytes directly to drive.files.create', async () => {
  const payload = new Uint8Array([10, 20, 30, 40, 50, 60, 70, 80]);
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(payload.slice(0, 4));
      controller.enqueue(payload.slice(4, 8));
      controller.close();
    },
  });

  const mockFetch: typeof fetch = async () =>
    new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': 'video/mp4',
        'Content-Length': '8',
        'Content-Disposition': 'attachment; filename="demo_master.mp4"',
      },
    });

  let createdFolderName: string | undefined;
  let uploadedFilename: string | undefined;
  let uploadedParents: string[] | undefined;
  let streamedBytesRead = 0;

  const mockDrive = {
    files: {
      list: async () => ({ data: { files: [] } }),
      create: async (params: {
        requestBody?: { name?: string; mimeType?: string; parents?: string[] };
        media?: { mimeType?: string; body?: Readable };
      }) => {
        if (params.requestBody?.mimeType === 'application/vnd.google-apps.folder') {
          createdFolderName = params.requestBody.name;
          return { data: { id: 'folder_99', name: createdFolderName } };
        }
        uploadedFilename = params.requestBody?.name;
        uploadedParents = params.requestBody?.parents;
        if (params.media?.body) {
          for await (const chunk of params.media.body) {
            streamedBytesRead += (chunk as Buffer).length;
          }
        }
        return {
          data: {
            id: 'file_777',
            name: uploadedFilename,
            size: String(streamedBytesRead),
            mimeType: 'video/mp4',
            webViewLink: 'https://drive.google.com/file/d/file_777/view',
          },
        };
      },
    },
  } as unknown as drive_v3.Drive;

  const progressEvents: Array<{ stage: string; bytes: number }> = [];
  const result = await streamRemoteUrlToDrive({
    url: 'https://cdn.example.com/asset',
    folderName: 'ai_video_pipeline',
    accessToken: 'tok_xyz',
    fetchImpl: mockFetch,
    lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
    driveClient: mockDrive,
    onProgress: (ev) => progressEvents.push({ stage: ev.stage, bytes: ev.bytesTransferred }),
  });

  assert.equal(createdFolderName, 'ai_video_pipeline');
  assert.equal(uploadedFilename, 'demo_master.mp4');
  assert.deepEqual(uploadedParents, ['folder_99']);
  assert.equal(streamedBytesRead, 8);
  assert.equal(result.fileId, 'file_777');
  assert.equal(result.webViewLink, 'https://drive.google.com/file/d/file_777/view');
  assert.equal(progressEvents.some((e) => e.stage === 'resolving_folder'), true);
  assert.equal(progressEvents[progressEvents.length - 1]?.bytes, 8);
});

test('streamUrlTransferViaServer parses chunked SSE progress and complete events', async () => {
  const sseChunks = [
    'event: progress\ndata: {"stage":"fetching","message":"Connecting...","bytesTransferred":0,"totalBytes":null,"percent":null}\n\n',
    'event: progress\ndata: {"stage":"streaming","message":"Streaming...","bytesTransferred":512,"totalBytes":1024,"percent":50}\n\n',
    'event: complete\ndata: {"fileId":"f1","filename":"clip.mp4","sizeBytes":1024,"mimeType":"video/mp4","folderName":"ai_video_pipeline","webViewLink":"https://drive.google.com/file/d/f1/view"}\n\n',
  ];

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of sseChunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });

  const mockFetch: typeof fetch = async () =>
    new Response(stream, {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' },
    });

  const seenPercents: Array<number | null> = [];
  const result = await streamUrlTransferViaServer({
    url: 'https://cdn.example.com/clip.mp4',
    folderName: 'ai_video_pipeline',
    accessToken: 'tok_abc',
    fetchImpl: mockFetch,
    onProgress: (p) => seenPercents.push(p.percent),
  });

  assert.deepEqual(seenPercents, [null, 50]);
  assert.equal(result.fileId, 'f1');
  assert.equal(result.webViewLink, 'https://drive.google.com/file/d/f1/view');
});
