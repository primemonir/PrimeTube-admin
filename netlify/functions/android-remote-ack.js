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

export async function handler(event) {
  if (event.httpMethod !== 'POST') return response(405, 'Method not allowed');
  const contentType = event.headers?.['content-type'] || event.headers?.['Content-Type'] || '';
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) return response(415, 'Content-Type must be application/json');
  if (typeof event.body !== 'string' || Buffer.byteLength(event.body, 'utf8') > 8192) return response(413, 'Request body is missing or too large');
  if (process.env.ANDROID_INGESTION_ENABLED !== 'true' || process.env.ANDROID_APP_CHECK_REQUIRED !== 'true') return response(503, 'Android integration is not enabled');
  const bearerToken = extractBearerToken(event.headers);
  if (!bearerToken) return response(401, 'Firebase Authentication token required');
  let decoded;
  try { decoded = await adminAuth.verifyIdToken(bearerToken, true); }
  catch { return response(401, 'Invalid or revoked Firebase token'); }
  { const limited = await enforceRateLimit(db, { scope: 'android-remote-ack', identity: decoded.uid, limit: 60, windowSeconds: 60 }); if (!limited.allowed) return jsonResponse(429, { error: 'Too many requests' }, { 'Retry-After': String(limited.retryAfterSeconds) }); }
  const appCheck = event.headers?.['x-firebase-appcheck'] || event.headers?.['X-Firebase-AppCheck'];
  if (!appCheck) return response(401, 'Firebase App Check token required');
  try {
    const checked = await getAppCheck().verifyToken(appCheck);
    if (checked.appId !== process.env.ANDROID_FIREBASE_APP_ID) return response(401, 'Android app identity mismatch');
  } catch { return response(401, 'Invalid App Check token'); }

  let body;
  try { body = JSON.parse(event.body || '{}'); } catch { return response(400, 'Invalid JSON body'); }
  const commandId = typeof body.commandId === 'string' ? body.commandId.trim() : '';
  const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
  const status = body.status;
  if (!/^[A-Za-z0-9_-]{12,80}$/.test(commandId) || !/^[A-Za-z0-9_-]{20,64}$/.test(deviceId) || !['received', 'applied', 'rejected'].includes(status)) {
    return response(400, 'Valid commandId, deviceId and acknowledgement status (received|applied|rejected) are required');
  }

  const commandRef = db.collection('remoteCommands').doc(commandId);
  const ackRef = commandRef.collection('acks').doc(`${decoded.uid}_${deviceId}`);
  const receivedRef = commandRef.collection('receipts').doc(`${decoded.uid}_${deviceId}`);
  const deviceRef = db.collection('devices').doc(`${decoded.uid}_${deviceId}`);
  try {
    const outcome = await db.runTransaction(async tx => {
      const [commandSnap, ackSnap, deviceSnap, receivedSnap] = await Promise.all([tx.get(commandRef), tx.get(ackRef), tx.get(deviceRef), tx.get(receivedRef)]);
      if (!commandSnap.exists) return { missing: true };
      if (!deviceSnap.exists || deviceSnap.data()?.consentedDiagnostics !== true) return { unregistered: true };
      if (!receivedSnap.exists) return { notReceived: true, state: 'pending' };
      const data = commandSnap.data();
      if (data.type !== 'remote_config') return { unsupported: true };
      const state = data.androidState || data.status || 'pending';
      const expiry = data.expiresAt?.toDate?.()?.getTime?.();
      if (expiry && expiry <= Date.now()) {
        if (!canTransitionRemoteCommand(state, 'timed_out')) return { terminal: true, status: state };
        tx.update(commandRef, { status: 'timed_out', androidState: 'timed_out', timedOutAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
        return { expired: true };
      }
      if (['confirmed', 'rejected', 'cancelled', 'timed_out'].includes(state)) return { terminal: true, status: state };
      const prior = ackSnap.exists ? ackSnap.data() : null;
      if (prior && ['applied', 'rejected'].includes(prior.status)) return { duplicate: true, status: prior.status, commandStatus: state };
      if (prior?.status === status) return { duplicate: true, status, commandStatus: state };

      const appliedCount = Number(data.appliedCount || 0) + (status === 'applied' ? 1 : 0);
      const rejectedCount = Number(data.rejectedCount || 0) + (status === 'rejected' ? 1 : 0);
      const receivedCount = Math.max(Number(data.receivedCount || 0), Number(data.ackCount || 0));
      const expected = Math.max(1, Number(data.expectedDeviceCount || 1));
      const terminalCount = appliedCount + rejectedCount;
      if (status !== 'received' && state !== 'received') return { notReceived: true, state };
      const androidState = appliedCount >= expected
        ? 'confirmed'
        : terminalCount >= expected && rejectedCount > 0
          ? 'rejected'
          : (status === 'received' || receivedCount > 0 || terminalCount > 0 ? 'received' : 'pending');
      if (androidState !== state && !canTransitionRemoteCommand(state, androidState)) {
        return { invalidTransition: true, state, next: androidState };
      }

      const ackData = {
        uid: decoded.uid, deviceId, status,
        appVersion: typeof body.appVersion === 'string' ? body.appVersion.slice(0, 32) : null,
        reason: status === 'rejected' && typeof body.reason === 'string' ? body.reason.slice(0, 300) : null,
        acknowledgedAt: FieldValue.serverTimestamp(),
      };
      if (ackSnap.exists) tx.update(ackRef, ackData);
      else tx.create(ackRef, ackData);
      tx.update(commandRef, {
        status: androidState, backendState: 'published', androidState,
        ackCount: FieldValue.increment(prior ? 0 : 1),
        appliedCount, rejectedCount,
        lastAckStatus: status, lastAckUid: decoded.uid,
        lastAckAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
      });
      if (data.versionId) {
        tx.set(db.collection('remoteConfigVersions').doc(data.versionId), {
          status: androidState, backendState: 'published', androidState,
          lastAckAt: FieldValue.serverTimestamp(), lastAckUid: decoded.uid,
          appliedCount, rejectedCount, expectedDeviceCount: expected,
        }, { merge: true });
        tx.set(db.collection('remoteConfig').doc('current'), {
          status: androidState, backendState: 'published', androidState,
          lastAckAt: FieldValue.serverTimestamp(), lastAckUid: decoded.uid,
          appliedCount, rejectedCount, expectedDeviceCount: expected,
        }, { merge: true });
      }
      return { acknowledged: true, status: androidState, acknowledgement: status, receivedCount, appliedCount, rejectedCount, expectedDeviceCount: expected };
    });
    if (outcome.missing) return response(404, 'Remote command not found');
    if (outcome.unregistered) return response(403, 'Register the consented Android device before acknowledging');
    if (outcome.unsupported) return response(400, 'Unsupported remote command type');
    if (outcome.expired) return response(410, 'Remote command expired');
    if (outcome.terminal) return response(409, `Remote command is ${outcome.status}`);
    if (outcome.notReceived) return response(409, `Android must fetch the command before applying it (current state: ${outcome.state})`);
    if (outcome.invalidTransition) return response(409, `Invalid remote command transition ${outcome.state} → ${outcome.next}`);
    return json(200, outcome);
  } catch {
    return response(500, 'Unable to persist Android acknowledgement');
  }
}
