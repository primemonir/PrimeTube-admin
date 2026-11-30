import { parseBoundedJson } from './lib/request-validation.js';
import { requireAdmin, response, db, FieldValue } from './lib/firebase-admin.js';
import { isRemoteCommandTerminal, canTransitionRemoteCommand } from './lib/lifecycle-states.js';

const json = (statusCode, payload) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  body: JSON.stringify(payload),
});

function iso(value) { return value?.toDate?.()?.toISOString?.() || null; }

export async function handler(event) {
  if (!['GET', 'PATCH'].includes(event.httpMethod)) return response(405, 'Method not allowed');
  try {
    const auth = await requireAdmin(event, event.httpMethod === 'GET' ? 'config:read' : 'config:write');
    if (auth.error) return auth.error;

    if (event.httpMethod === 'PATCH') {
      let body;
      try { body = parseBoundedJson(event); } catch { return response(400, 'Invalid JSON body'); }
      const id = String(body.id || '').trim();
      if (!/^[A-Za-z0-9_-]{12,80}$/.test(id) || body.action !== 'cancel') return response(400, 'Valid command ID and cancel action are required');
      const ref = db.collection('remoteCommands').doc(id);
      const outcome = await db.runTransaction(async tx => {
        const currentRef = db.collection('remoteConfig').doc('current');
        const [snap, currentSnap] = await Promise.all([tx.get(ref), tx.get(currentRef)]);
        if (!snap.exists) return { missing: true };
        const data = snap.data();
        const current = data.status || data.backendState || 'published';
        if (isRemoteCommandTerminal(current)) return { conflict: true, status: current };
        const cancelFrom = data.androidState || (current === 'draft' ? 'draft' : 'pending');
        if (!canTransitionRemoteCommand(cancelFrom, 'cancelled') || Number(data.receivedCount || 0) > 0 || current === 'received') return { conflict: true, status: current };
        tx.update(ref, {
          status: 'cancelled',
          backendState: 'cancelled',
          androidState: 'cancelled',
          cancelledAt: FieldValue.serverTimestamp(),
          cancelledBy: auth.admin.uid,
          updatedAt: FieldValue.serverTimestamp(),
        });
        if (data.versionId) {
          tx.set(db.collection('remoteConfigVersions').doc(data.versionId), { status: 'cancelled', backendState: 'cancelled', androidState: 'cancelled', updatedAt: FieldValue.serverTimestamp() }, { merge: true });
          tx.set(db.collection('remoteConfigDrafts').doc(data.versionId), { status: 'cancelled', backendState: 'cancelled', updatedAt: FieldValue.serverTimestamp() }, { merge: true });
          if (currentSnap.exists && currentSnap.data()?.requestId === id) {
            tx.set(currentRef, { status: 'cancelled', backendState: 'cancelled', androidState: 'cancelled', updatedAt: FieldValue.serverTimestamp() }, { merge: true });
          }
        }
        tx.create(db.collection('auditLogs').doc(), {
          actorUid: auth.admin.uid, action: 'remote_command.cancelled', target: id,
          outcome: 'success', metadata: { priorStatus: current }, createdAt: FieldValue.serverTimestamp(),
        });
        return { cancelled: true, status: 'cancelled' };
      });
      if (outcome.missing) return response(404, 'Remote command not found');
      if (outcome.conflict) return response(409, `Command cannot be cancelled from state ${outcome.status}`);
      return json(200, outcome);
    }

    const snap = await db.collection('remoteCommands').orderBy('createdAt', 'desc').limit(50).get();
    const now = Date.now();
    const commands = [];
    const batch = db.batch();
    let hasExpiryUpdates = false;
    for (const doc of snap.docs) {
      const d = doc.data();
      const expiry = d.expiresAt?.toDate?.()?.getTime?.() ?? (Number.isFinite(d.expiresAt) ? d.expiresAt : null);
      let backendState = d.backendState || d.status || 'published';
      let androidState = d.androidState || (backendState === 'pending_android' ? 'pending' : backendState);
      const expiryState = d.androidState || backendState;
      if (expiry && expiry <= now && !isRemoteCommandTerminal(expiryState) && canTransitionRemoteCommand(expiryState, 'timed_out')) {
        backendState = 'timed_out';
        androidState = 'timed_out';
        batch.update(doc.ref, { status: 'timed_out', backendState, androidState, timedOutAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
        if (d.versionId) batch.set(db.collection('remoteConfigDrafts').doc(d.versionId), { status: 'timed_out', backendState, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        hasExpiryUpdates = true;
      }
      commands.push({
        id: doc.id, type: d.type || 'remote_config', version: d.version || null,
        backendState: backendState === 'pending_android' ? 'published' : backendState,
        androidState: androidState === 'pending_android' ? 'pending' : androidState,
        status: backendState === 'pending_android' ? 'published' : backendState,
        receivedCount: Number(d.receivedCount ?? d.ackCount ?? 0),
        appliedCount: Number(d.appliedCount || 0), rejectedCount: Number(d.rejectedCount || 0),
        expectedDeviceCount: Number(d.expectedDeviceCount || 0),
        createdAt: iso(d.createdAt), lastAckAt: iso(d.lastAckAt), expiresAt: iso(d.expiresAt),
      });
    }
    if (hasExpiryUpdates) await batch.commit();
    return json(200, { commands, states: ['draft', 'published', 'pending', 'received', 'confirmed', 'rejected', 'timed_out', 'cancelled'] });
  } catch {
    return response(500, 'Unable to load Android sync status');
  }
}
