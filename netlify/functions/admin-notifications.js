import { requireAdmin, response, db, FieldValue } from './lib/firebase-admin.js';
import { parseJsonBody } from './lib/request-validation.js';
import { validateNotificationInput } from './lib/phase6-validation.js';

export async function handler(event) {
  try {
    if (!['GET', 'POST'].includes(event.httpMethod)) return response(405, 'Method not allowed');
    const auth = await requireAdmin(event, event.httpMethod === 'GET' ? 'notifications:read' : 'notifications:write');
    if (auth.error) return auth.error;
    if (event.httpMethod === 'GET') {
      const snap = await db.collection('notificationCampaigns').orderBy('createdAt', 'desc').limit(50).get();
      const now = Date.now();
      const batch = db.batch();
      const campaigns = snap.docs.map(doc => {
        const data = doc.data();
        const expiry = data.expiresAt?.toDate?.()?.getTime?.() ?? (Number.isFinite(data.expiresAt) ? data.expiresAt : null);
        if (expiry && expiry <= now && !['delivered', 'failed', 'expired'].includes(data.status)) {
          const timeline = data.timeline || {};
          const providerFailed = Number(timeline.providerFailedCount ?? timeline.failedCount ?? 0);
          const outstanding = Math.max(0, Number(timeline.queuedCount || 0)) +
            Math.max(0, Number(timeline.sentCount || 0) - Number(timeline.acceptedCount || 0) - providerFailed) +
            Math.max(0, Number(timeline.acceptedCount || 0) - Number(timeline.deliveredCount || 0) - Number(timeline.clientFailedCount || 0));
          const nextTimeline = { ...timeline, expiredCount: Number(timeline.expiredCount || 0) + outstanding, queuedCount: 0 };
          batch.update(doc.ref, { status: 'expired', delivery: 'expired', timeline: nextTimeline, expiredAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
          return { id: doc.id, ...data, status: 'expired', delivery: 'expired', timeline: nextTimeline };
        }
        return { id: doc.id, ...data };
      });
      const newlyExpired = campaigns.filter(c => c.status === 'expired' && snap.docs.find(d => d.id === c.id)?.data()?.status !== 'expired');
      if (newlyExpired.length) {
        await batch.commit();
        for (const campaign of newlyExpired) {
          const recipients = await db.collection('notificationCampaigns').doc(campaign.id).collection('recipients')
            .where('status', 'in', ['queued', 'sent_to_fcm', 'accepted_by_fcm']).limit(500).get();
          if (!recipients.empty) {
            const recipientBatch = db.batch();
            for (const recipient of recipients.docs) recipientBatch.update(recipient.ref, { status: 'expired', expiredAt: FieldValue.serverTimestamp() });
            await recipientBatch.commit();
          }
        }
      }
      return { statusCode: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify({ campaigns, states: ['queued', 'sent_to_fcm', 'accepted_by_fcm', 'delivered', 'failed', 'expired'] }) };
    }
    const parsedBody = parseJsonBody(event, 8 * 1024);
    if (parsedBody.error) return response(400, parsedBody.error);
    const validated = validateNotificationInput(parsedBody.value);
    if (validated.error) return response(400, validated.error);
    const { title, message, audience, requestId, payloadHash } = validated.value;
    // Stable request ID makes retry after a network timeout safe and prevents duplicate drafts.
    const ref = db.collection('notificationCampaigns').doc(requestId);
    const auditRef = db.collection('auditLogs').doc();
    const outcome = await db.runTransaction(async tx => {
      const existing = await tx.get(ref);
      if (existing.exists) {
        const prior = existing.data();
        if (prior.payloadHash !== payloadHash) return { conflict: true };
        return { duplicate: true };
      }
      tx.create(ref, {
        title, message, audience, payloadHash, requestId,
        status: 'draft', delivery: 'not_dispatched',
        createdBy: auth.admin.uid, createdAt: FieldValue.serverTimestamp(), scheduledAt: null,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      });
      tx.create(auditRef, {
        actorUid: auth.admin.uid, action: 'notification.draft_created', target: ref.id,
        outcome: 'success', metadata: { audience }, createdAt: FieldValue.serverTimestamp(),
      });
      return { created: true };
    });
    if (outcome.conflict) return response(409, 'This requestId was already used for different notification content');
    return { statusCode: outcome.duplicate ? 200 : 201, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify({ id: ref.id, status: 'draft', delivery: 'not_dispatched', duplicate: Boolean(outcome.duplicate) }) };
  } catch {
    return response(500, 'Unable to process notification campaign');
  }
}
