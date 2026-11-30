import { enforceRateLimit } from './lib/rate-limit.js';
import { jsonResponse } from './lib/security-policy.js';
import { getAppCheck } from 'firebase-admin/app-check';
import { adminAuth, db, response, FieldValue } from './lib/firebase-admin.js';
import { canTransitionRemoteCommand } from './lib/lifecycle-states.js';

import { extractBearerToken } from './lib/security-policy.js';
const json = (statusCode, payload) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  body: JSON.stringify(payload),
});

async function verifyClient(event) {
  const bearerToken = extractBearerToken(event.headers);
  if (!bearerToken) return { error: response(401, 'Firebase Authentication token required') };
  let decoded;
  try { decoded = await adminAuth.verifyIdToken(bearerToken, true); }
  catch { return { error: response(401, 'Invalid or revoked Firebase token') }; }
  { const limited = await enforceRateLimit(db, { scope: 'android-config', identity: decoded.uid, limit: 30, windowSeconds: 60 }); if (!limited.allowed) return jsonResponse(429, { error: 'Too many requests' }, { 'Retry-After': String(limited.retryAfterSeconds) }); }
  const appCheck = event.headers?.['x-firebase-appcheck'] || event.headers?.['X-Firebase-AppCheck'];
  if (!appCheck) return { error: response(401, 'Firebase App Check token required') };
  try {
    const checked = await getAppCheck().verifyToken(appCheck);
    if (checked.appId !== process.env.ANDROID_FIREBASE_APP_ID) return { error: response(401, 'Android app identity mismatch') };
  } catch { return { error: response(401, 'Invalid App Check token') }; }
  return { uid: decoded.uid };
}

export async function handler(event) {
  if (event.httpMethod !== 'GET') return response(405, 'Method not allowed');
  if (process.env.ANDROID_INGESTION_ENABLED !== 'true' || process.env.ANDROID_APP_CHECK_REQUIRED !== 'true') return response(503, 'Android integration is not enabled');
  const client = await verifyClient(event);
  if (client.error) return client.error;
  try {
    const currentRef = db.collection('remoteConfig').doc('current');
    const snap = await currentRef.get();
    if (!snap.exists) return json(200, { available: false, version: 0 });
    const data = snap.data();
    const since = Math.max(0, Number(event.queryStringParameters?.since) || 0);
    if (Number(data.version || 0) <= since) return json(200, { available: false, version: Number(data.version || 0) });
    const commandId = String(data.requestId || '');
    if (!/^[A-Za-z0-9_-]{12,80}$/.test(commandId)) return response(409, 'Published configuration has no valid command record');
    const deviceId = String(event.queryStringParameters?.deviceId || '').trim();
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(deviceId)) return response(400, 'A valid app-scoped deviceId is required');
    const commandRef = db.collection('remoteCommands').doc(commandId);
    const deviceRef = db.collection('devices').doc(`${client.uid}_${deviceId}`);
    const outcome = await db.runTransaction(async tx => {
      const receivedRef = commandRef.collection('receipts').doc(`${client.uid}_${deviceId}`);
      const [commandSnap, receivedSnap, deviceSnap] = await Promise.all([tx.get(commandRef), tx.get(receivedRef), tx.get(deviceRef)]);
      if (!commandSnap.exists) return { missing: true };
      if (!deviceSnap.exists || deviceSnap.data()?.consentedDiagnostics !== true) return { unregistered: true };
      const command = commandSnap.data();
      const state = command.backendState || command.status || 'published';
      const androidState = command.androidState || 'pending';
      const expiry = command.expiresAt?.toDate?.()?.getTime?.();
      if (!['published', 'pending_android'].includes(state)) return { unavailable: state };
      if (['cancelled', 'timed_out', 'rejected', 'confirmed'].includes(androidState)) return { unavailable: androidState };
      if (expiry && expiry <= Date.now()) {
        if (!canTransitionRemoteCommand(androidState, 'timed_out')) return { unavailable: androidState };
        tx.update(commandRef, { status: 'timed_out', backendState: 'timed_out', androidState: 'timed_out', timedOutAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
        tx.set(db.collection('remoteConfigVersions').doc(commandId), { status: 'timed_out', backendState: 'timed_out', androidState: 'timed_out', updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        tx.set(db.collection('remoteConfigDrafts').doc(commandId), { status: 'timed_out', backendState: 'timed_out', updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        return { unavailable: 'timed_out' };
      }
      const commandUpdate = {
        status: 'received', backendState: 'published', androidState: 'received',
        lastReceivedUid: client.uid, lastReceivedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };
      if (!receivedSnap.exists) {
        const priorAndroidState = androidState;
        if (priorAndroidState === 'pending' && !canTransitionRemoteCommand(priorAndroidState, 'received')) return { unavailable: priorAndroidState };
        if (['confirmed', 'rejected'].includes(priorAndroidState)) return { unavailable: priorAndroidState };
        tx.create(receivedRef, { uid: client.uid, deviceId, status: 'received', receivedAt: FieldValue.serverTimestamp() });
        commandUpdate.receivedCount = FieldValue.increment(1);
      }
      tx.update(commandRef, commandUpdate);
      return { available: true };
    });
    if (outcome.missing) return response(404, 'Remote command record not found');
    if (outcome.unregistered) return response(403, 'Register this consented Android device before fetching remote config');
    if (outcome.unavailable) return json(200, { available: false, state: outcome.unavailable, version: Number(data.version || 0) });
    return json(200, {
      available: true, version: data.version, config: data.config,
      configHash: data.configHash, commandId, backendState: 'published',
      androidState: 'received',
    });
  } catch {
    return response(500, 'Unable to retrieve remote configuration');
  }
}
