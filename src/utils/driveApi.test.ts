import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFolderSearchQuery,
  findOrCreateDriveFolder,
  initResumableUploadSession,
  parseRangeLastByte,
  RESUMABLE_CHUNK_GRANULARITY,
  uploadBlobInChunks,
} from './driveApi';
import { downloadUrlWithProgress } from './urlDownloader';

test('buildFolderSearchQuery escapes single quotes and backslashes', () => {
  assert.equal(
    buildFolderSearchQuery("team's_assets\\raw"),
    "name = 'team\\'s_assets\\\\raw' and mimeType = 'application/vnd.google-apps.folder' and trashed = false"
  );
});

test('findOrCreateDriveFolder returns existing folder if found without creating duplicate', async () => {
  const calls: Array<{ url: string; method?: string }> = [];
  const mockFetch: typeof fetch = async (input, init) => {
    calls.push({ url: String(input), method: init?.method });
    return new Response(
      JSON.stringify({ files: [{ id: 'folder_123', name: 'ai_video_pipeline' }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const folder = await findOrCreateDriveFolder('tok_abc', 'ai_video_pipeline', mockFetch);
  assert.deepEqual(folder, { id: 'folder_123', name: 'ai_video_pipeline', created: false });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'GET');
});

test('findOrCreateDriveFolder creates folder when search returns empty', async () => {
  let step = 0;
  const mockFetch: typeof fetch = async (_input, init) => {
    step += 1;
    if (step === 1) {
      assert.equal(init?.method, 'GET');
      return new Response(JSON.stringify({ files: [] }), { status: 200 });
    }
    assert.equal(init?.method, 'POST');
    return new Response(
      JSON.stringify({ id: 'folder_new_99', name: 'ai_video_pipeline' }),
      { status: 200 }
    );
  };

  const folder = await findOrCreateDriveFolder('tok_abc', 'ai_video_pipeline', mockFetch);
  assert.deepEqual(folder, { id: 'folder_new_99', name: 'ai_video_pipeline', created: true });
});

test('initResumableUploadSession sends Drive v3 resumable metadata and reads Location header', async () => {
  const mockFetch: typeof fetch = async (input, init) => {
    assert.equal(
      String(input),
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,size,mimeType,webViewLink'
    );
    assert.equal(init?.method, 'POST');
    const headers = init?.headers as Record<string, string>;
    assert.equal(headers['X-Upload-Content-Type'], 'video/mp4');
    assert.equal(headers['X-Upload-Content-Length'], '1048576');
    assert.deepEqual(JSON.parse(String(init?.body)), {
      name: 'clip.mp4',
      parents: ['folder_123'],
    });

    return new Response(null, {
      status: 200,
      headers: {
        Location: 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=xyz',
      },
    });
  };

  const location = await initResumableUploadSession(
    {
      accessToken: 'tok_abc',
      filename: 'clip.mp4',
      mimeType: 'video/mp4',
      totalSize: 1048576,
      parentFolderId: 'folder_123',
    },
    mockFetch
  );

  assert.equal(
    location,
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=xyz'
  );
});

test('uploadBlobInChunks handles multi-chunk 308 resume responses followed by 200 completion', async () => {
  const chunkSize = RESUMABLE_CHUNK_GRANULARITY; // 256 KiB
  const totalBytes = chunkSize * 2 + 1024; // 3 chunks
  const blob = new Blob([new Uint8Array(totalBytes)], { type: 'video/mp4' });

  const rangesSeen: string[] = [];
  const progressEvents: number[] = [];

  let callNum = 0;
  const mockFetch: typeof fetch = async (_input, init) => {
    callNum += 1;
    const headers = init?.headers as Record<string, string>;
    rangesSeen.push(headers['Content-Range']);

    if (callNum === 1) {
      return new Response(null, {
        status: 308,
        headers: { Range: `bytes=0-${chunkSize - 1}` },
      });
    }
    if (callNum === 2) {
      return new Response(null, {
        status: 308,
        headers: { Range: `bytes=0-${chunkSize * 2 - 1}` },
      });
    }
    return new Response(
      JSON.stringify({
        id: 'drive_file_42',
        name: 'clip.mp4',
        size: String(totalBytes),
        mimeType: 'video/mp4',
        webViewLink: 'https://drive.google.com/file/d/drive_file_42/view',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const result = await uploadBlobInChunks(
    {
      uploadUrl: 'https://upload.example/session',
      blob,
      mimeType: 'video/mp4',
      chunkSize,
      onProgress: (p) => progressEvents.push(p.percent),
    },
    mockFetch
  );

  assert.equal(rangesSeen.length, 3);
  assert.equal(rangesSeen[0], `bytes 0-${chunkSize - 1}/${totalBytes}`);
  assert.equal(rangesSeen[1], `bytes ${chunkSize}-${chunkSize * 2 - 1}/${totalBytes}`);
  assert.equal(rangesSeen[2], `bytes ${chunkSize * 2}-${totalBytes - 1}/${totalBytes}`);
  assert.equal(progressEvents[0], 0);
  assert.equal(progressEvents[progressEvents.length - 1], 100);
  assert.equal(result.id, 'drive_file_42');
  assert.equal(result.webViewLink, 'https://drive.google.com/file/d/drive_file_42/view');
});

test('parseRangeLastByte parses Drive Range header', () => {
  assert.equal(parseRangeLastByte('bytes=0-262143'), 262143);
  assert.equal(parseRangeLastByte(null), null);
});

test('downloadUrlWithProgress streams chunks and reports progress', async () => {
  const payload = new Uint8Array([1, 2, 3, 4, 5, 6]);
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(payload.slice(0, 3));
      controller.enqueue(payload.slice(3, 6));
      controller.close();
    },
  });

  const mockFetch: typeof fetch = async () =>
    new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': 'video/mp4; charset=utf-8',
        'Content-Length': '6',
        'Content-Disposition': 'attachment; filename="sample.mp4"',
      },
    });

  const percents: Array<number | null> = [];
  const res = await downloadUrlWithProgress('https://cdn.example.com/video', {
    fetchImpl: mockFetch,
    onProgress: (p) => percents.push(p.percent),
  });

  assert.equal(res.downloadedBytes, 6);
  assert.equal(res.totalBytes, 6);
  assert.equal(res.mimeType, 'video/mp4');
  assert.equal(res.contentDisposition, 'attachment; filename="sample.mp4"');
  assert.deepEqual(percents, [0, 50, 100]);
});
