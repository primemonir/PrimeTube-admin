import { enforceRateLimit } from './lib/rate-limit.js';
import { jsonResponse } from './lib/security-policy.js';
import { getAppCheck } from 'firebase-admin/app-check';
import { adminAuth, db, response } from './lib/firebase-admin.js';
import { isUidInRolloutBucket } from './lib/rollout-bucket.js';

import { extractBearerToken } from './lib/security-policy.js';
const json = (statusCode, payload) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  body: JSON.stringify(payload),
});

export { isUidInRolloutBucket } from './lib/rollout-bucket.js';

export async function handler(event) {
  if (event.httpMethod !== 'GET') return response(405, 'Method not allowed');
  if (process.env.ANDROID_INGESTION_ENABLED !== 'true' || process.env.ANDROID_APP_CHECK_REQUIRED !== 'true') {
    return response(503, 'Android OTA distribution is not enabled');
  }
  const bearerToken = extractBearerToken(event.headers);
  if (!bearerToken) return response(401, 'Firebase Authentication token required');
  let decoded;
  try { decoded = await adminAuth.verifyIdToken(bearerToken, true); }
  catch { return response(401, 'Invalid or revoked Firebase token'); }

  { const limited = await enforceRateLimit(db, { scope: 'android-ota', identity: decoded.uid, limit: 30, windowSeconds: 60 }); if (!limited.allowed) return jsonResponse(429, { error: 'Too many requests' }, { 'Retry-After': String(limited.retryAfterSeconds) }); }
  const appCheck = event.headers?.['x-firebase-appcheck'] || event.headers?.['X-Firebase-AppCheck'];
  if (!appCheck) return response(401, 'Firebase App Check token required');
  try {
    const checked = await getAppCheck().verifyToken(appCheck);
    if (checked.appId !== process.env.ANDROID_FIREBASE_APP_ID) return response(401, 'Android app identity mismatch');
  } catch {
    return response(401, 'Invalid App Check token');
  }

  try {
    const snap = await db.collection('appReleaseState').doc('current').get();
    if (!snap.exists) return json(200, { updateAvailable: false });
    const d = snap.data();
    const currentVersion = String(event.queryStringParameters?.currentVersion || '').trim();
    if (d.status === 'rolled_back' || !d.versionName || d.versionName === currentVersion) {
      return json(200, { updateAvailable: false, status: d.status || 'up_to_date', rolledBackVersion: d.rolledBackVersion || null });
    }
    const eligible = isUidInRolloutBucket(decoded.uid, d.releaseId || d.versionName, d.rolloutPercent);
    if (!eligible) {
      return json(200, { updateAvailable: false, stagedRolloutDeferred: true, rolloutPercent: Number(d.rolloutPercent || 0) });
    }
    return json(200, {
      updateAvailable: true,
      releaseId: d.releaseId,
      versionName: d.versionName,
      packageId: d.packageId || 'app.primetube',
      sha256: d.sha256,
      signingCertificateSha256: d.signingCertificateSha256,
      downloadUrl: d.downloadUrl,
      forceUpdate: Boolean(d.forceUpdate),
      rolloutPercent: Number(d.rolloutPercent || 0),
    });
  } catch {
    return response(500, 'Unable to evaluate Android OTA status');
  }
}
