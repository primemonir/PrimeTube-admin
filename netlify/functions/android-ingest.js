import { enforceRateLimit } from './lib/rate-limit.js';
import { jsonResponse } from './lib/security-policy.js';
import { getAppCheck } from 'firebase-admin/app-check';
import { adminAuth, db, FieldValue, response } from './lib/firebase-admin.js';
import { parseAndroidIngestBody, safeUid, countsTowardAndroidIngestQuota } from './lib/android-ingest-validation.js';
import { compareConsentEpoch } from './lib/consent-epoch.js';

import { extractBearerToken } from './lib/security-policy.js';
const JSON_HEADERS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};
const MAX_EVENTS_PER_UID_PER_DAY = 2000;

function result(statusCode, payload) {
  return { statusCode, headers: JSON_HEADERS, body: JSON.stringify(payload) };
}

function dayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export async function handler(event) {
  if (event.httpMethod !== 'POST') return response(405, 'Method not allowed');
  if (process.env.ANDROID_INGESTION_ENABLED !== 'true') {
    return result(503, { error: 'Android ingestion is not enabled' });
  }
  if (process.env.ANDROID_APP_CHECK_REQUIRED !== 'true' || !process.env.ANDROID_FIREBASE_APP_ID) {
    return result(503, { error: 'Android App Check enforcement is not configured' });
  }

  const contentType = event.headers?.['content-type'] || event.headers?.['Content-Type'] || '';
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) return response(415, 'Content-Type must be application/json');

  const bearerToken = extractBearerToken(event.headers);
  if (!bearerToken) return response(401, 'Firebase Authentication token required');

  let decoded;
  try { decoded = await adminAuth.verifyIdToken(bearerToken, true); }
  catch { return response(401, 'Invalid or expired authentication token'); }
  if (!safeUid(decoded.uid)) return response(401, 'Invalid authenticated identity');

  { const limited = await enforceRateLimit(db, { scope: 'android-ingest', identity: decoded.uid, limit: 60, windowSeconds: 60 }); if (!limited.allowed) return jsonResponse(429, { error: 'Too many requests' }, { 'Retry-After': String(limited.retryAfterSeconds) }); }
  const appCheckToken = event.headers?.['x-firebase-appcheck'] || event.headers?.['X-Firebase-AppCheck'];
  if (!appCheckToken) return response(401, 'Firebase App Check token required');
  try {
    const verifiedAppCheck = await getAppCheck().verifyToken(appCheckToken);
    if (verifiedAppCheck.appId !== process.env.ANDROID_FIREBASE_APP_ID) {
      return response(401, 'Firebase App Check app identity mismatch');
    }
  } catch { return response(401, 'Invalid Firebase App Check token'); }

  const parsed = parseAndroidIngestBody(event.body || '');
  if (parsed.error) return response(400, parsed.error);
  const input = parsed.value;
  const uid = decoded.uid;
  const today = dayKey();
  const deviceKey = `${uid}_${input.deviceId}`;
  const eventRef = db.collection('ingestionEvents').doc(`${uid}_${input.eventId}`);
  const quotaRef = db.collection('ingestionQuotas').doc(`${uid}_${today}`);
  const deviceRef = db.collection('devices').doc(deviceKey);
  const dailyRef = db.collection('analyticsDaily').doc(today);
  const activeRef = db.collection('analyticsDailyUsers').doc(`${today}_${uid}`);
  const presenceRef = db.collection('userPresence').doc(uid);
  const userRef = db.collection('users').doc(uid);

  try {
    const outcome = await db.runTransaction(async tx => {
      const [eventSnap, quotaSnap, activeSnap, userSnap, deviceSnap] = await Promise.all([
        tx.get(eventRef), tx.get(quotaRef), tx.get(activeRef), tx.get(userRef), tx.get(deviceRef),
      ]);
      if (eventSnap.exists) return { duplicate: true };
      const currentDevice = deviceSnap.exists ? deviceSnap.data() : null;
      if (currentDevice?.consentEpoch && compareConsentEpoch(input.consentEpoch, currentDevice.consentEpoch) < 0) return { staleConsentEpoch: true };
      if (input.eventType !== 'consent_revoked' && currentDevice?.consentedDiagnostics === false && currentDevice.consentEpoch === input.consentEpoch) return { revoked: true };
      const used = Number(quotaSnap.data()?.count || 0);
      // Consent revocation must never be blocked by an exhausted telemetry quota.
      if (countsTowardAndroidIngestQuota(input.eventType) && (!Number.isSafeInteger(used) || used >= MAX_EVENTS_PER_UID_PER_DAY)) return { limited: true };

      const now = FieldValue.serverTimestamp();
      tx.set(eventRef, {
        uid,
        eventId: input.eventId,
        eventType: input.eventType,
        deviceId: input.deviceId,
        createdAt: now,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      });
      if (countsTowardAndroidIngestQuota(input.eventType)) {
        tx.set(quotaRef, { count: used + 1, updatedAt: now, expiresAt: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000) });
      }

      // WorkManager has a 15-minute minimum periodic interval; allow a 30-minute
      // freshness window to avoid falsely marking healthy installations offline.
      const onlineUntil = new Date(Date.now() + 30 * 60 * 1000);
      if (input.eventType === 'device_register') {
        tx.set(deviceRef, {
          uid,
          deviceId: input.deviceId,
          platform: 'android',
          appVersion: input.appVersion,
          lastSeenAt: now,
          onlineUntil,
          pushPermission: input.pushPermission,
          installationState: 'installed',
          consentedDiagnostics: true,
          consentEpoch: input.consentEpoch,
          updatedAt: now,
        }, { merge: true });
      } else if (input.eventType === 'session_start') {
        const dailyUpdate = {
          date: today,
          sessions: FieldValue.increment(1),
          updatedAt: now,
        };
        if (!activeSnap.exists) {
          tx.create(activeRef, { uid, date: today, createdAt: now, expiresAt: new Date(Date.now() + 400 * 24 * 60 * 60 * 1000) });
          dailyUpdate.activeUsers = FieldValue.increment(1);
        }
        tx.set(dailyRef, dailyUpdate, { merge: true });
        tx.set(deviceRef, {
          uid,
          deviceId: input.deviceId,
          platform: 'android',
          appVersion: input.appVersion,
          lastSeenAt: now,
          onlineUntil,
          pushPermission: input.pushPermission,
          installationState: 'installed',
          consentedDiagnostics: true,
          consentEpoch: input.consentEpoch,
          updatedAt: now,
        }, { merge: true });
      } else if (input.eventType === 'consent_revoked') {
        tx.set(deviceRef, {
          uid, deviceId: input.deviceId, platform: 'android', appVersion: input.appVersion,
          lastSeenAt: now, onlineUntil: new Date(0), installationState: 'consent_revoked',
          consentedDiagnostics: false, consentEpoch: input.consentEpoch, pushPermission: 'unknown', updatedAt: now,
        }, { merge: true });
      } else {
        tx.set(deviceRef, { uid, deviceId: input.deviceId, platform: 'android', appVersion: input.appVersion, lastSeenAt: now, onlineUntil, pushPermission: input.pushPermission, installationState: 'installed', consentedDiagnostics: true, consentEpoch: input.consentEpoch, updatedAt: now }, { merge: true });
      }
      if (input.eventType !== 'consent_revoked') {
        const displayName = typeof decoded.name === 'string' ? decoded.name.slice(0, 100) : null;
        const email = typeof decoded.email === 'string' ? decoded.email.slice(0, 254) : null;
        tx.set(userRef, { ...(displayName ? { displayName, displayNameLower: displayName.toLowerCase() } : {}), ...(email ? { email, emailLower: email.toLowerCase() } : {}), appVersion: input.appVersion, lastSeenAt: now, sortAt: now, onlineUntil, updatedAt: now, ...(userSnap.exists ? {} : { createdAt: now, status: 'active' }) }, { merge: true });
        tx.set(presenceRef, { uid, onlineUntil, lastSeenAt: now, appVersion: input.appVersion, updatedAt: now }, { merge: true });
      }
      return { accepted: true };
    });

    if (outcome.duplicate) return result(200, { accepted: true, duplicate: true, eventId: input.eventId });
    if (outcome.staleConsentEpoch) return result(200, { accepted: true, stale: true, eventId: input.eventId });
    if (outcome.revoked) return response(403, 'Diagnostics consent was revoked; enable consent again to start a new consent epoch');
    if (outcome.limited) return result(429, { error: 'Daily ingestion limit reached' });
    return result(202, { accepted: true, eventId: input.eventId, status: 'received' });
  } catch {
    return result(500, { error: 'Unable to accept Android event' });
  }
}
