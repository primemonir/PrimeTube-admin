import { enforceRateLimit } from './lib/rate-limit.js';
import { jsonResponse } from './lib/security-policy.js';
import { getAppCheck } from 'firebase-admin/app-check';
import { adminAuth, db, response, FieldValue } from './lib/firebase-admin.js';
import { compareConsentEpoch } from './lib/consent-epoch.js';

import { extractBearerToken } from './lib/security-policy.js';
const json = (statusCode, payload) => ({ statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, body: JSON.stringify(payload) });

export async function handler(event) {
  if (event.httpMethod !== 'POST') return response(405, 'Method not allowed');
  if (process.env.ANDROID_INGESTION_ENABLED !== 'true' || process.env.ANDROID_APP_CHECK_REQUIRED !== 'true' || !process.env.ANDROID_FIREBASE_APP_ID) return response(503, 'Android push registration is not enabled');
  const contentType = event.headers?.['content-type'] || event.headers?.['Content-Type'] || '';
  if (!/^application\/json(?:\s*;|$)/i.test(contentType) || Buffer.byteLength(event.body || '', 'utf8') > 8192) return response(400, 'A bounded application/json body is required');
  const bearerToken = extractBearerToken(event.headers);
  if (!bearerToken) return response(401, 'Firebase Authentication token required');
  let decoded;
  try { decoded = await adminAuth.verifyIdToken(bearerToken, true); } catch { return response(401, 'Invalid or revoked Firebase token'); }
  { const limited = await enforceRateLimit(db, { scope: 'android-push', identity: decoded.uid, limit: 20, windowSeconds: 60 }); if (!limited.allowed) return jsonResponse(429, { error: 'Too many requests' }, { 'Retry-After': String(limited.retryAfterSeconds) }); }
  const appCheck = event.headers?.['x-firebase-appcheck'] || event.headers?.['X-Firebase-AppCheck'];
  if (!appCheck) return response(401, 'Firebase App Check token required');
  try { const checked = await getAppCheck().verifyToken(appCheck); if (checked.appId !== process.env.ANDROID_FIREBASE_APP_ID) return response(401, 'Android app identity mismatch'); }
  catch { return response(401, 'Invalid App Check token'); }
  let body;
  try { body = JSON.parse(event.body || '{}'); } catch { return response(400, 'Invalid JSON body'); }
  const deviceId = String(body.deviceId || '').trim();
  const revoke = body.pushConsent === false;
  const token = String(body.fcmToken || '').trim();
  const pushConsentEpoch = Number(body.pushConsentEpoch);
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(deviceId) || !Number.isSafeInteger(pushConsentEpoch) || pushConsentEpoch < 1 || (!revoke && (token.length < 100 || token.length > 4096 || body.pushConsent !== true || body.pushPermission !== 'granted'))) return response(400, 'A valid FID, push consent epoch, FCM token and explicit permission are required');
  const ref = db.collection('devices').doc(`${decoded.uid}_${deviceId}`);
  try {
    await db.runTransaction(async tx => {
      const snap = await tx.get(ref);
      const current = snap.exists ? snap.data() : {};
      const currentEpoch = current.pushConsentEpoch == null ? null : String(current.pushConsentEpoch);
      if (currentEpoch && compareConsentEpoch(String(pushConsentEpoch), currentEpoch) < 0) return;
      if (revoke) {
        if (!snap.exists || current.uid !== decoded.uid) return;
        tx.update(ref, { fcmToken: FieldValue.delete(), pushPermission: 'denied', pushConsent: false, pushConsentEpoch, pushTokenUpdatedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      } else {
        tx.set(ref, {
          uid: decoded.uid, deviceId, platform: 'android',
          fcmToken: token, pushPermission: 'granted', pushConsent: true, pushConsentEpoch,
          pushTokenUpdatedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
          ...(snap.exists ? {} : { installationState: 'push_registered', createdAt: FieldValue.serverTimestamp() }),
          ...(current.consentedDiagnostics === true ? { consentedDiagnostics: true } : {}),
        }, { merge: true });
      }
    });
    return json(202, revoke ? { revoked: true, status: 'accepted' } : { registered: true, status: 'accepted' });
  } catch { return response(500, 'Unable to register push token'); }
}
