import { getMessaging } from 'firebase-admin/messaging';
import { requireAdmin, response, db, FieldValue, app } from './lib/firebase-admin.js';
import { parseJsonBody } from './lib/request-validation.js';
import { createHash } from 'node:crypto';
import { canTransitionFcmDelivery } from './lib/lifecycle-states.js';

const json = (statusCode, payload) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  body: JSON.stringify(payload),
});
const safeId = value => createHash('sha256').update(String(value)).digest('hex');

export async function handler(event) {
  if (event.httpMethod !== 'POST') return response(405, 'Method not allowed');
  try {
    const auth = await requireAdmin(event, 'notifications:write');
    if (auth.error) return auth.error;
    const parsed = parseJsonBody(event, 16 * 1024);
    if (parsed.error) return response(400, parsed.error);
    const campaignId = String(parsed.value.id || '').trim();
    const targetUid = parsed.value.targetUid ? String(parsed.value.targetUid).trim() : null;
    if (!/^[A-Za-z0-9_-]{12,80}$/.test(campaignId)) return response(400, 'A valid notification campaign ID is required');
    if (targetUid && !/^[A-Za-z0-9:_-]{1,128}$/.test(targetUid)) return response(400, 'Invalid target Firebase UID');

    const campaignRef = db.collection('notificationCampaigns').doc(campaignId);
    const initial = await campaignRef.get();
    if (!initial.exists) return response(404, 'Notification campaign draft not found');
    const campaign = initial.data();
    const expiry = campaign.expiresAt?.toDate?.()?.getTime?.() ?? (Number.isFinite(campaign.expiresAt) ? campaign.expiresAt : null);
    if (expiry && expiry <= Date.now()) {
      const oldTimeline = campaign.timeline || {};
      const providerFailed = Number(oldTimeline.providerFailedCount ?? oldTimeline.failedCount ?? 0);
      const expiredCount = Number(oldTimeline.queuedCount || 0) + Math.max(0, Number(oldTimeline.sentCount || 0) - Number(oldTimeline.acceptedCount || 0) - providerFailed) + Math.max(0, Number(oldTimeline.acceptedCount || 0) - Number(oldTimeline.deliveredCount || 0) - Number(oldTimeline.clientFailedCount || 0));
      await campaignRef.update({ status: 'expired', delivery: 'expired', 'timeline.expiredCount': FieldValue.increment(expiredCount), 'timeline.queuedCount': 0, expiredAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      const expiredRecipients = await campaignRef.collection('recipients').where('status', 'in', ['queued', 'sent_to_fcm', 'accepted_by_fcm']).limit(500).get();
      if (!expiredRecipients.empty) {
        const expiryBatch = db.batch();
        for (const recipient of expiredRecipients.docs) expiryBatch.update(recipient.ref, { status: 'expired', expiredAt: FieldValue.serverTimestamp() });
        await expiryBatch.commit();
      }
      return json(410, { status: 'expired', delivery: 'expired' });
    }
    if (['sent_to_fcm', 'accepted_by_fcm', 'delivered', 'failed', 'expired'].includes(campaign.status)) {
      return json(200, { duplicate: true, status: campaign.status, delivery: campaign.delivery });
    }
    if (!['testers', 'active_30d', 'all'].includes(campaign.audience)) return response(409, 'Campaign audience is not supported');

    // Only devices with an explicit notification grant are eligible.
    const deviceSnap = await db.collection('devices').where('pushPermission', '==', 'granted').limit(500).get();
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const eligible = deviceSnap.docs.filter(doc => {
      const d = doc.data();
      if (targetUid && d.uid !== targetUid) return false;
      if (typeof d.uid !== 'string' || typeof d.deviceId !== 'string' || d.deviceId.length < 20) return false;
      if (campaign.audience === 'testers' && d.isTester !== true) return false;
      if (campaign.audience === 'active_30d') {
        const lastSeen = d.lastSeenAt?.toDate?.()?.getTime?.() || (d.lastSeenAt instanceof Date ? d.lastSeenAt.getTime() : 0);
        if (lastSeen < cutoff) return false;
      }
      const token = d.fcmToken || d.pushToken;
      return typeof token === 'string' && token.length > 20;
    });

    const timeline = {
      targetDeviceCount: eligible.length, queuedCount: eligible.length,
      sentCount: 0, acceptedCount: 0, deliveredCount: 0, failedCount: 0, providerFailedCount: 0, clientFailedCount: 0, expiredCount: 0,
      providerConfigured: process.env.FCM_DISPATCH_ENABLED === 'true',
    };

    // A short lease prevents two admins/retries from sending the same campaign concurrently.
    const lock = await db.runTransaction(async tx => {
      const fresh = await tx.get(campaignRef);
      if (!fresh.exists) return { missing: true };
      const d = fresh.data();
      if (['sent_to_fcm', 'accepted_by_fcm', 'delivered', 'failed', 'expired'].includes(d.status)) return { duplicate: true, status: d.status };
      const leaseUntil = Number(d.dispatchLeaseUntil || 0);
      if (d.dispatchState === 'dispatching' && leaseUntil > Date.now()) return { busy: true };
      if (!['draft', 'queued'].includes(d.status)) return { conflict: true, status: d.status };
      tx.update(campaignRef, {
        status: 'queued', delivery: 'queued', dispatchState: 'dispatching',
        dispatchLeaseUntil: Date.now() + 5 * 60 * 1000,
        targetUid: targetUid || null, timeline,
        queuedBy: auth.admin.uid, queuedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { locked: true };
    });
    if (lock.missing) return response(404, 'Notification campaign not found');
    if (lock.duplicate) return json(200, { duplicate: true, status: lock.status });
    if (lock.busy) return response(409, 'Campaign dispatch is already in progress');
    if (lock.conflict) return response(409, `Campaign cannot dispatch from state ${lock.status}`);

    const queueBatch = db.batch();
    const recipientRefs = eligible.map(doc => {
      const d = doc.data();
      const uid = String(d.uid || '');
      const deviceId = String(d.deviceId || '');
      const ref = campaignRef.collection('recipients').doc(safeId(`${uid}:${deviceId}`));
      queueBatch.set(ref, { uid, deviceId, status: 'queued', queuedAt: FieldValue.serverTimestamp() }, { merge: true });
      return { ref, token: d.fcmToken || d.pushToken };
    });
    queueBatch.create(db.collection('auditLogs').doc(), {
      actorUid: auth.admin.uid, action: 'notification.queued', target: campaignId,
      outcome: 'success',
      metadata: { eligibleDevicesCount: eligible.length, targetUid, audience: campaign.audience, providerConfigured: timeline.providerConfigured },
      createdAt: FieldValue.serverTimestamp(),
    });
    await queueBatch.commit();

    // Fail closed: keep durable queued recipients until FCM is configured and tokens exist.
    if (process.env.FCM_DISPATCH_ENABLED !== 'true' || eligible.length === 0) {
      await campaignRef.update({
        status: 'queued', delivery: 'queued', dispatchState: 'queued',
        dispatchLeaseUntil: 0,
        timeline,
        queueReason: eligible.length === 0 ? 'no_eligible_fcm_tokens' : 'fcm_provider_disabled',
        updatedAt: FieldValue.serverTimestamp(),
      });
      return json(202, {
        status: 'queued', delivery: 'queued', timeline,
        reason: eligible.length === 0 ? 'No eligible devices with registered FCM tokens for this audience' : 'FCM provider dispatch is disabled',
      });
    }

    if (!canTransitionFcmDelivery('queued', 'sent_to_fcm')) return response(409, 'Invalid FCM delivery state transition');
    const sentBatch = db.batch();
    for (const item of recipientRefs) sentBatch.update(item.ref, { status: 'sent_to_fcm', sentToFcmAt: FieldValue.serverTimestamp() });
    sentBatch.update(campaignRef, {
      status: 'sent_to_fcm', delivery: 'sent_to_fcm', dispatchState: 'sending',
      timeline: { ...timeline, queuedCount: 0, sentCount: recipientRefs.length },
      sentToFcmAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
    });
    await sentBatch.commit();

    let acceptedCount = 0;
    let failedCount = 0;
    const messaging = getMessaging(app);
    for (let offset = 0; offset < recipientRefs.length; offset += 500) {
      const group = recipientRefs.slice(offset, offset + 500);
      const result = await messaging.sendEachForMulticast({
        tokens: group.map(item => item.token),
        data: { campaignId, title: String(campaign.title || '').slice(0, 80), body: String(campaign.message || '').slice(0, 500) },
      });
      const updateBatch = db.batch();
      result.responses.forEach((providerResult, index) => {
        const nextState = providerResult.success ? 'accepted_by_fcm' : 'failed';
        if (!canTransitionFcmDelivery('sent_to_fcm', nextState)) throw new Error('Invalid FCM provider state transition');
        if (providerResult.success) {
          acceptedCount += 1;
          updateBatch.update(group[index].ref, { status: 'accepted_by_fcm', acceptedAt: FieldValue.serverTimestamp(), fcmMessageId: providerResult.messageId || null });
        } else {
          failedCount += 1;
          updateBatch.update(group[index].ref, { status: 'failed', failedAt: FieldValue.serverTimestamp(), failureCode: String(providerResult.error?.code || 'fcm_send_failed').slice(0, 100) });
        }
      });
      await updateBatch.commit();
    }
    const finalStatus = acceptedCount > 0 ? 'accepted_by_fcm' : 'failed';
    const finalTimeline = { ...timeline, queuedCount: 0, sentCount: recipientRefs.length, acceptedCount, failedCount, providerFailedCount: failedCount, clientFailedCount: 0, deliveredCount: 0 };
    await campaignRef.update({
      status: finalStatus, delivery: finalStatus, dispatchState: 'complete', dispatchLeaseUntil: 0,
      timeline: finalTimeline, fcmAcceptedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
    });
    await db.collection('auditLogs').add({
      actorUid: auth.admin.uid, action: 'notification.fcm_result', target: campaignId,
      outcome: acceptedCount > 0 ? 'success' : 'failure',
      metadata: { sentCount: recipientRefs.length, acceptedCount, failedCount },
      createdAt: FieldValue.serverTimestamp(),
    });
    return json(200, { status: finalStatus, delivery: finalStatus, timeline: finalTimeline });
  } catch {
    return response(500, 'Unable to queue or dispatch notification campaign');
  }
}
