import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchWithSafeRedirects,
  isPrivateOrReservedIp,
  validateRemoteUrl,
} from './urlSafety';

const publicLookup = async () => [{ address: '93.184.216.34', family: 4 }];
const privateLookup = async () => [{ address: '10.0.1.5', family: 4 }];
const metadataLookup = async () => [{ address: '169.254.169.254', family: 4 }];

test('isPrivateOrReservedIp flags loopback, RFC1918, metadata, and IPv6 local addresses', () => {
  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('10.24.0.1'), true);
  assert.equal(isPrivateOrReservedIp('172.16.5.1'), true);
  assert.equal(isPrivateOrReservedIp('192.168.1.10'), true);
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('fe80::1'), true);

  assert.equal(isPrivateOrReservedIp('93.184.216.34'), false);
  assert.equal(isPrivateOrReservedIp('8.8.8.8'), false);
  assert.equal(isPrivateOrReservedIp('2606:4700:4700::1111'), false);
});

test('validateRemoteUrl rejects local hostnames, private IPs, and non-http schemes', async () => {
  await assert.rejects(() => validateRemoteUrl('file:///etc/passwd', publicLookup));
  await assert.rejects(() => validateRemoteUrl('http://localhost:3000/test.mp4', publicLookup));
  await assert.rejects(() => validateRemoteUrl('http://metadata.google.internal/computeMetadata', publicLookup));
  await assert.rejects(() => validateRemoteUrl('http://127.0.0.1/secret', publicLookup));
  await assert.rejects(() => validateRemoteUrl('https://user:pass@cdn.example.com/a.mp4', publicLookup));
  await assert.rejects(() => validateRemoteUrl('https://internal.example.com/a.mp4', privateLookup));
  await assert.rejects(() => validateRemoteUrl('https://evil.example.com/a.mp4', metadataLookup));

  const valid = await validateRemoteUrl('https://cdn.example.com/videos/demo.mp4', publicLookup);
  assert.equal(valid.hostname, 'cdn.example.com');
});

test('fetchWithSafeRedirects blocks redirects pointing to private addresses', async () => {
  const mockFetch: typeof fetch = async () =>
    new Response(null, {
      status: 302,
      headers: { Location: 'http://169.254.169.254/latest/meta-data/' },
    });

  await assert.rejects(
    () =>
      fetchWithSafeRedirects('https://cdn.example.com/redirect', {
        fetchImpl: mockFetch,
        lookupFn: publicLookup,
      }),
    /private, loopback, or link-local/i
  );
});
