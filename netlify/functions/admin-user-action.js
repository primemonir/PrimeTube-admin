import { parseBoundedJson } from './lib/request-validation.js';
import { requireAdmin, response, db, adminAuth, FieldValue } from './lib/firebase-admin.js';

const json = (statusCode, payload) => ({ statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, body: JSON.stringify(payload) });

export async function handler(event) {
  if (event.httpMethod !== 'PATCH') return response(405, 'Method not allowed');
  try {
    const auth = await requireAdmin(event, 'users:write');
    if (auth.error) return auth.error;
    let body;
    try { body = parseBoundedJson(event); } catch { return response(400, 'Invalid JSON body'); }
    const uid = typeof body.uid === 'string' ? body.uid.trim() : '';
    const status = body.status;
    if (!/^[A-Za-z0-9_-]{20,128}$/.test(uid) || !['active', 'disabled'].includes(status)) return response(400, 'A valid Firebase UID and status are required');
    if (uid === auth.admin.uid) return response(409, 'Administrators cannot disable their own account through this endpoint');
    const adminRecord = await db.collection('admins').doc(uid).get();
    if (adminRecord.exists && adminRecord.data()?.active !== false) return response(409, 'Administrator identities must be managed through the separate administrator access workflow');
    const userRef = db.collection('users').doc(uid);
    const userSnap = await userRef.get();
    if (!userSnap.exists) return response(404, 'User profile not found');
    // Update Firebase Auth first; only report success after both identity and profile updates complete.
    await adminAuth.updateUser(uid, { disabled: status === 'disabled' });
    if (status === 'disabled') await adminAuth.revokeRefreshTokens(uid);
    const devices = status === 'disabled' ? await db.collection('devices').where('uid', '==', uid).limit(400).get() : { docs: [], size: 0 };
    const batch = db.batch();
    for (const device of devices.docs) batch.set(device.ref, { onlineUntil: new Date(0), forceLogoutAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    if (status === 'disabled') batch.set(db.collection('userPresence').doc(uid), { onlineUntil: new Date(0), forceLogoutAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    batch.set(userRef, { status, ...(status === 'disabled' ? { forceLogoutAt: FieldValue.serverTimestamp(), sessionEpoch: FieldValue.increment(1), onlineUntil: new Date(0) } : {}), updatedAt: FieldValue.serverTimestamp(), updatedBy: auth.admin.uid }, { merge: true });
    batch.set(db.collection('auditLogs').doc(), { actorUid: auth.admin.uid, action: 'user.status_updated', target: uid, outcome: 'success', metadata: { status, affectedDevices: devices.size }, createdAt: FieldValue.serverTimestamp() });
    await batch.commit();
    return json(200, { updated: true, uid, status, authDisabled: status === 'disabled', affectedDevices: devices.size });
  } catch (error) {
    // Firebase Auth and Firestore are separate services; a failure after Auth update
    // must be reconciled by an operator using the returned server logs, not guessed as success.
    return response(500, 'Unable to complete user status update; verify Auth and profile state before retrying');
  }
}
