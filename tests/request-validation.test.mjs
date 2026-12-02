import test from 'node:test';
import assert from 'node:assert/strict';
import { isSafeHttpsUrl, parseJsonBody } from '../netlify/functions/lib/request-validation.js';

test('parses a bounded JSON object', () => {
  assert.deepEqual(parseJsonBody({ body: '{"ok":true}' }), { value: { ok: true } });
});

test('rejects malformed, non-object and oversized JSON bodies', () => {
  assert.ok(parseJsonBody({ body: '{bad' }).error);
  assert.ok(parseJsonBody({ body: '[]' }).error);
  assert.ok(parseJsonBody({ body: '123456' }, 5).error);
});

test('accepts public HTTPS URLs', () => {
  assert.equal(isSafeHttpsUrl('https://downloads.example.com/prime-tube.apk'), true);
});

test('rejects unsafe download URL schemes, credentials, local and IP hosts', () => {
  for (const url of [
    'http://downloads.example.com/app.apk',
    'https://user:pass@downloads.example.com/app.apk',
    'https://localhost/app.apk',
    'https://service.local/app.apk',
    'https://127.0.0.1/app.apk',
    'https://192.168.1.5/app.apk',
    'https://[::1]/app.apk',
    'https://downloads.example.com:8443/app.apk',
  ]) assert.equal(isSafeHttpsUrl(url), false, url);
});

import { validateNotificationInput, validateReleaseInput } from '../netlify/functions/lib/phase6-validation.js';

const goodRelease = {
  packageId: 'app.primetube', versionName: '3.1.0', sha256: 'a'.repeat(64),
  signingCertificateSha256: 'B'.repeat(64), downloadUrl: 'https://github.com/example/prime-tube/releases/download/v3.1.0/prime-tube-3.1.0-github-universal.apk', rolloutPercent: 25,
};

test('release validation accepts strict SemVer and normalizes fingerprints', () => {
  const result = validateReleaseInput(goodRelease);
  assert.ok(result.value);
  assert.equal(result.value.sha256, 'a'.repeat(64));
  assert.equal(result.value.signingCertificateSha256, 'b'.repeat(64));
  assert.equal(result.value.rolloutPercent, 25);
  assert.equal(result.value.releaseKey.length, 64);
});

test('release validation rejects invalid SemVer, wrong package and malformed fingerprints', () => {
  for (const versionName of ['01.2.3', '1.2', 'v1.2.3', '1.2.3-01']) {
    assert.ok(validateReleaseInput({ ...goodRelease, versionName }).error, versionName);
  }
  assert.ok(validateReleaseInput({ ...goodRelease, packageId: 'other.app' }).error);
  assert.ok(validateReleaseInput({ ...goodRelease, sha256: 'xyz' }).error);
  assert.ok(validateReleaseInput({ ...goodRelease, rolloutPercent: 101 }).error);
});

test('release validation only accepts what the Android OTA client accepts', () => {
  for (const downloadUrl of [
    'https://downloads.example.com/prime-tube.apk',
    'https://evil.example/github.com/prime-tube.apk',
    'https://github.com.evil.example/prime-tube.apk',
    'https://github.com:8443/example/prime-tube.apk',
    'http://github.com/example/prime-tube.apk',
  ]) {
    assert.ok(validateReleaseInput({ ...goodRelease, downloadUrl }).error, downloadUrl);
  }
  for (const downloadUrl of [
    'https://github.com/example/prime-tube/releases/download/v3.1.0/app.apk',
    'https://objects.githubusercontent.com/github-production-release-asset/app.apk',
    'https://release-assets.githubusercontent.com/github-production-release-asset/app.apk',
    'https://GitHub.com/example/prime-tube/releases/download/v3.1.0/app.apk',
  ]) {
    const result = validateReleaseInput({ ...goodRelease, downloadUrl });
    assert.ok(result.value, downloadUrl);
    assert.equal(new URL(result.value.downloadUrl).hostname, new URL(result.value.downloadUrl).hostname.toLowerCase());
  }
  assert.ok(validateReleaseInput({ ...goodRelease, versionName: '3.1.0+build.5' }).error);
  assert.ok(validateReleaseInput({ ...goodRelease, versionName: '3.1.0-rc.1' }).value);
});

test('notification validation requires a bounded request ID and supported audience', () => {
  const input = { title: 'Service update', message: 'A new version is available.', audience: 'testers', requestId: 'request_1234567890' };
  const result = validateNotificationInput(input);
  assert.ok(result.value);
  assert.equal(result.value.payloadHash.length, 64);
  assert.ok(validateNotificationInput({ ...input, requestId: 'short' }).error);
  assert.ok(validateNotificationInput({ ...input, audience: 'unknown' }).error);
  assert.ok(validateNotificationInput({ ...input, title: 'x'.repeat(81) }).error);
});

test('notification idempotency hash changes when campaign content changes', () => {
  const base = { title: 'Update', message: 'Message', audience: 'testers', requestId: 'request_1234567890' };
  const a = validateNotificationInput(base).value.payloadHash;
  const b = validateNotificationInput({ ...base, message: 'Changed' }).value.payloadHash;
  assert.notEqual(a, b);
});
