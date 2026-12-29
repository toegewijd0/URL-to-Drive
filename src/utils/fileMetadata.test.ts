import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyDownloadError,
  extractFilenameFromUrl,
  formatBytes,
  formatMegabytes,
  inferMimeTypeFromFilename,
  isValidHttpUrl,
  parseContentDispositionFilename,
  resolveTargetFilename,
} from './fileMetadata';

test('parseContentDispositionFilename handles quoted, unquoted, and UTF-8 headers', () => {
  assert.equal(
    parseContentDispositionFilename('attachment; filename="render_final.mp4"'),
    'render_final.mp4'
  );
  assert.equal(
    parseContentDispositionFilename("attachment; filename*=UTF-8''my%20video%20clip.mov"),
    'my video clip.mov'
  );
  assert.equal(
    parseContentDispositionFilename('inline; filename=../../secret.pdf'),
    'secret.pdf'
  );
  assert.equal(parseContentDispositionFilename(null), null);
});

test('extractFilenameFromUrl extracts path filenames and signed query parameters', () => {
  assert.equal(
    extractFilenameFromUrl('https://cdn.example.com/assets/intro%20clip.mp4?token=abc'),
    'intro clip.mp4'
  );
  assert.equal(
    extractFilenameFromUrl(
      'https://storage.example.com/blob?response-content-disposition=attachment%3B%20filename%3D%22export.zip%22'
    ),
    'export.zip'
  );
  assert.equal(extractFilenameFromUrl('https://example.com/'), null);
});

test('resolveTargetFilename prioritizes custom > content-disposition > url > mime fallback', () => {
  assert.equal(
    resolveTargetFilename({
      customFilename: 'custom_cut.mp4',
      contentDisposition: 'attachment; filename="header.mp4"',
      url: 'https://cdn.example.com/path.mp4',
      mimeType: 'video/mp4',
    }),
    'custom_cut.mp4'
  );

  assert.equal(
    resolveTargetFilename({
      customFilename: '   ',
      contentDisposition: 'attachment; filename="header_name.mov"',
      url: 'https://cdn.example.com/raw_id',
      mimeType: 'video/quicktime',
    }),
    'header_name.mov'
  );

  assert.equal(
    resolveTargetFilename({
      url: 'https://cdn.example.com/archive.zip',
      mimeType: 'application/zip',
    }),
    'archive.zip'
  );

  assert.equal(
    resolveTargetFilename({
      url: 'https://cdn.example.com/',
      mimeType: 'video/mp4',
    }),
    'downloaded_file.mp4'
  );
});

test('inferMimeTypeFromFilename and isValidHttpUrl behave accurately', () => {
  assert.equal(inferMimeTypeFromFilename('clip.MP4'), 'video/mp4');
  assert.equal(inferMimeTypeFromFilename('doc.pdf'), 'application/pdf');
  assert.equal(inferMimeTypeFromFilename('unknown.bin'), 'application/octet-stream');

  assert.equal(isValidHttpUrl('https://cdn.example.com/video.mp4'), true);
  assert.equal(isValidHttpUrl('http://localhost:3000/test.zip'), true);
  assert.equal(isValidHttpUrl('ftp://example.com/file.mp4'), false);
  assert.equal(isValidHttpUrl('not a url'), false);
});

test('formatBytes and formatMegabytes format numeric sizes accurately', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(5 * 1024 * 1024), '5.00 MB');
  assert.equal(formatMegabytes(2.5 * 1024 * 1024), '2.50 MB');
});

test('classifyDownloadError distinguishes CORS TypeError from HTTP errors and aborts', () => {
  const cors = classifyDownloadError(new TypeError('Failed to fetch'));
  assert.equal(cors.isCorsOrNetworkError, true);
  assert.equal(cors.isAborted, false);

  const httpErr = classifyDownloadError(new Error('Remote server returned HTTP 404'));
  assert.equal(httpErr.isCorsOrNetworkError, false);
  assert.equal(httpErr.isAborted, false);

  const abortErr = classifyDownloadError(new DOMException('Aborted', 'AbortError'));
  assert.equal(abortErr.isAborted, true);
  assert.equal(abortErr.isCorsOrNetworkError, false);
});
