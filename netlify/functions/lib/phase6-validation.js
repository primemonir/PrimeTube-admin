import { createHash } from 'node:crypto';
import { isSafeHttpsUrl } from './request-validation.js';

// Strict SemVer core with optional prerelease/build metadata.
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;
const SHA256 = /^[a-f0-9]{64}$/i;
const REQUEST_ID = /^[A-Za-z0-9_-]{12,80}$/;

export function validateReleaseInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'Release data must be an object' };
  const versionName = String(input.versionName || '').trim();
  const sha256 = String(input.sha256 || '').trim();
  const certificate = String(input.signingCertificateSha256 || '').replace(/:/g, '').trim();
  const downloadUrl = String(input.downloadUrl || '').trim();
  const rollout = Number(input.rolloutPercent ?? 0);
  if (!SEMVER.test(versionName)) return { error: 'Invalid semantic version' };
  if (input.packageId !== 'app.primetube') return { error: 'Package ID must match the existing Android application' };
  if (!SHA256.test(sha256) || !SHA256.test(certificate)) return { error: 'Valid APK SHA-256 and signing certificate SHA-256 are required' };
  if (!Number.isInteger(rollout) || rollout < 0 || rollout > 100) return { error: 'Rollout must be an integer from 0 to 100' };
  if (!isSafeHttpsUrl(downloadUrl)) return { error: 'A public HTTPS download URL is required' };
  const releaseKey = createHash('sha256').update(`app.primetube\n${versionName}`).digest('hex');
  return { value: { packageId: 'app.primetube', versionName, sha256: sha256.toLowerCase(), signingCertificateSha256: certificate.toLowerCase(), downloadUrl: new URL(downloadUrl).toString(), rolloutPercent: rollout, releaseKey } };
}

export function validateNotificationInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'Notification data must be an object' };
  const title = String(input.title || '').trim();
  const message = String(input.message || '').trim();
  const audience = input.audience;
  const requestId = String(input.requestId || '').trim();
  if (!title || title.length > 80 || !message || message.length > 500) return { error: 'Title (1–80) and message (1–500) are required' };
  if (!['all', 'active_30d', 'testers'].includes(audience)) return { error: 'Unsupported audience' };
  if (!REQUEST_ID.test(requestId)) return { error: 'A valid idempotency requestId is required' };
  const payloadHash = createHash('sha256').update(JSON.stringify({ title, message, audience })).digest('hex');
  return { value: { title, message, audience, requestId, payloadHash } };
}
