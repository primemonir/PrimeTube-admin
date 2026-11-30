import { enforceRateLimit } from './lib/rate-limit.js';
import { jsonResponse } from './lib/security-policy.js';
import { createHash } from 'node:crypto';
import { getAppCheck } from 'firebase-admin/app-check';
import { adminAuth, db, response, FieldValue } from './lib/firebase-admin.js';
import { canTransitionFcmDelivery } from './lib/lifecycle-states.js';

import { extractBearerToken } from './lib/security-policy.js';
const json = (statusCode, payload) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  body: JSON.stringify(payload),
});
const safeId = value => createHash('sha256').update(String(value)).digest('hex');

export async function handler(event) {
  if (event.httpMethod !== 'POST') return response(405, 'Method not allowed');
  const contentType = event.headers?.['content-type'] || event.headers?.['Content-Type'] || '';
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) return response(415, 'Content-Type must be application/json');
  if (typeof event.body !== 'string' || Buffer.byteLength(event.body, 'utf8') > 8192) return response(413, 'Request body is missing or too large');
  if (process.env.ANDROID_INGESTION_ENABLED !== 'true' || process.env.ANDROID_APP_CHECK_REQUIRED !== 'true') return response(503, 'Android notification receipt ingestion is not enabled');
  const bearerToken = extractBearerToken(event.headers);
  if (!bearerToken) return response(401, 'Firebase Authentication token required');
  let decoded;
  try { decoded = await adminAuth.verifyIdToken(bearerToken, true); }
  catch { return response(401, 'Invalid or revoked Firebase token'); }
  { const limited = await enforceRateLimit(db, { scope: 'android-notif-ack', identity: decoded.uid, limit: 60, windowSeconds: 60 }); if (!limited.allowed) return jsonResponse(429, { error: 'Too many requests' }, { 'Retry-After': String(limited.retryAfterSeconds) }); }
  const appCheck = event.headers?.['x-firebase-appcheck'] || event.headers?.['X-Firebase-AppCheck'];
  if (!appCheck) return response(401, 'Firebase App Check token required');
  try {
    const checked = await getAppCheck().verifyToken(appCheck);
    if (checked.appId !== process.env.ANDROID_FIREBASE_APP_ID) return response(401, 'Android app identity mismatch');
  } catch { return response(401, 'Invalid App Check token'); }

  let body;
  try { body = JSON.parse(event.body || '{}'); } catch { return response(400, 'Invalid JSON body'); }
  const campaignId = String(body.campaignId || '').trim();
  const deviceId = String(body.deviceId || '').trim();
  const receiptStatus = body.status;
  if (!/^[A-Za-z0-9_-]{12,80}$/.test(campaignId) || !/^[A-Za-z0-9_-]{20,64}$/.test(deviceId) || !['delivered', 'failed'].includes(receiptStatus)) {
    return response(400, 'Valid campaignId, deviceId and receipt status (delivered|failed) are required');
  }

  const campaignRef = db.collection('notificationCampaigns').doc(campaignId);
  const recipientRef = campaignRef.collection('recipients').doc(safeId(`${decoded.uid}:${deviceId}`));
  try {
    const outcome = await db.runTransaction(async tx => {
      const [campaignSnap, recipientSnap] = await Promise.all([tx.get(campaignRef), tx.get(recipientRef)]);
      if (!campaignSnap.exists) return { notFound: true };
      if (!recipientSnap.exists || recipientSnap.data()?.uid !== decoded.uid || recipientSnap.data()?.deviceId !== deviceId) return { unauthorized: true };
      const recipient = recipientSnap.data();
      if (recipient.status === receiptStatus) return { duplicate: true, status: receiptStatus };
      if (!canTransitionFcmDelivery(recipient.status, receiptStatus)) return { conflict: true, state: recipient.status };
      const campaign = campaignSnap.data();
      const expiry = campaign.expiresAt?.toDate?.()?.getTime?.() ?? (Number.isFinite(campaign.expiresAt) ? campaign.expiresAt : null);
      if (expiry && expiry <= Date.now()) {
        if (!canTransitionFcmDelivery(recipient.status, 'expired')) return { conflict: true, state: recipient.status };
        tx.update(recipientRef, { status: 'expired', expiredAt: FieldValue.serverTimestamp() });
        tx.update(campaignRef, { status: 'expired', delivery: 'expired', 'timeline.expiredCount': FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() });
        return { expired: true };
      }
      const timeline = campaign.timeline || {};
      const deliveredCount = Number(timeline.deliveredCount || 0) + (receiptStatus === 'delivered' ? 1 : 0);
      const providerFailedCount = Number(timeline.providerFailedCount ?? timeline.failedCount ?? 0);
      const clientFailedCount = Number(timeline.clientFailedCount || 0) + (receiptStatus === 'failed' ? 1 : 0);
      const failedCount = providerFailedCount + clientFailedCount;
      const acceptedCount = Number(timeline.acceptedCount || 0);
      const allReceiptsComplete = deliveredCount + clientFailedCount >= acceptedCount;
      const campaignStatus = allReceiptsComplete
        ? (deliveredCount > 0 ? 'delivered' : 'failed')
        : 'accepted_by_fcm';
      tx.update(recipientRef, { status: receiptStatus, clientReceiptAt: FieldValue.serverTimestamp() });
      tx.update(campaignRef, {
        status: campaignStatus, delivery: campaignStatus,
        'timeline.deliveredCount': deliveredCount,
        'timeline.clientFailedCount': clientFailedCount,
        'timeline.providerFailedCount': providerFailedCount,
        'timeline.failedCount': failedCount,
        'timeline.lastReceiptAt': new Date().toISOString(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { recorded: true, recipientStatus: receiptStatus, campaignStatus, deliveredCount, failedCount };
    });
    if (outcome.notFound) return response(404, 'Campaign not found');
    if (outcome.unauthorized) return response(403, 'No matching FCM recipient exists for this signed-in device');
    if (outcome.conflict) return response(409, `Receipt cannot be recorded from recipient state ${outcome.state}`);
    if (outcome.expired) return json(410, { status: 'expired' });
    return json(200, outcome);
  } catch {
    return response(500, 'Unable to record notification delivery receipt');
  }
}
