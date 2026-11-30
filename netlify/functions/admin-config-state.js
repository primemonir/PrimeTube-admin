import { requireAdmin, response, db, FieldValue } from './lib/firebase-admin.js';
import { isRemoteCommandTerminal, canTransitionRemoteCommand } from './lib/lifecycle-states.js';

const json = (statusCode, payload) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  body: JSON.stringify(payload),
});

export async function handler(event) {
  if (event.httpMethod !== 'GET') return response(405, 'Method not allowed');
  try {
    const auth = await requireAdmin(event, 'config:read');
    if (auth.error) return auth.error;
    const snap = await db.collection('remoteConfig').doc('current').get();
    if (!snap.exists) return json(200, { exists: false, version: 0, backendState: 'draft', androidState: 'pending', status: 'draft' });
    const data = snap.data();
    const requestId = data.requestId || null;
    let command = null;
    if (requestId) {
      const commandSnap = await db.collection('remoteCommands').doc(requestId).get();
      if (commandSnap.exists) command = commandSnap.data();
    }
    let backendState = command?.backendState || data.backendState || (['pending_android', 'published_pending_android'].includes(command?.status || data.status) ? 'published' : command?.status || 'published');
    let androidState = command?.androidState || data.androidState || (['pending_android', 'published_pending_android'].includes(command?.status || data.status) ? 'pending' : command?.status || data.status || 'pending');
    const expiresAt = command?.expiresAt?.toDate?.()?.getTime?.() ?? (Number.isFinite(command?.expiresAt) ? command.expiresAt : null);
    if (expiresAt && expiresAt <= Date.now() && !isRemoteCommandTerminal(androidState) && canTransitionRemoteCommand(androidState, 'timed_out')) {
      backendState = 'published';
      androidState = 'timed_out';
      const patch = { status: 'timed_out', backendState, androidState, timedOutAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() };
      if (requestId) await db.collection('remoteCommands').doc(requestId).set(patch, { merge: true });
      if (requestId) await db.collection('remoteConfigVersions').doc(requestId).set(patch, { merge: true });
      if (requestId) await db.collection('remoteConfigDrafts').doc(requestId).set(patch, { merge: true });
      await db.collection('remoteConfig').doc('current').set(patch, { merge: true });
    }
    const status = androidState === 'pending' ? 'pending' : androidState;
    return json(200, {
      exists: true, version: Number(data.version || 0), versionId: requestId,
      status, backendState, androidState, configHash: data.configHash || null,
      createdAt: data.createdAt?.toDate?.()?.toISOString?.() || null,
      lastAckAt: command?.lastAckAt?.toDate?.()?.toISOString?.() || data.lastAckAt?.toDate?.()?.toISOString?.() || null,
      lastAckUid: command?.lastAckUid || data.lastAckUid || null,
      receivedCount: Number(command?.receivedCount || 0),
      ackCount: Number(command?.ackCount || 0),
      appliedCount: Number(command?.appliedCount || 0),
      rejectedCount: Number(command?.rejectedCount || 0),
      expectedDeviceCount: Number(command?.expectedDeviceCount || data.expectedDeviceCount || 0),
    });
  } catch {
    return response(500, 'Unable to load remote configuration state');
  }
}
