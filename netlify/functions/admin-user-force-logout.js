import { parseBoundedJson } from './lib/request-validation.js';
import { requireAdmin, response, db, adminAuth, FieldValue } from './lib/firebase-admin.js';
const json = (statusCode, payload) => ({ statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, body: JSON.stringify(payload) });
const validUid = value => typeof value === 'string' && /^[A-Za-z0-9:_-]{1,128}$/.test(value);

export async function handler(event) {
  if (event.httpMethod !== 'POST') return response(405, 'Method not allowed');
  try {
    const auth = await requireAdmin(event, 'users:force_logout');
    if (auth.error) return auth.error;
    let body;
    try { body = parseBoundedJson(event); } catch { return response(400, 'Invalid JSON body'); }
    const uid = typeof body.uid === 'string' ? body.uid.trim() : '';
    if (!validUid(uid)) return response(400, 'A valid Firebase UID is required');
    if (uid === auth.admin.uid) return response(409, 'You cannot force logout your own administrator session');
    const adminRecord = await db.collection('admins').doc(uid).get();
    if (adminRecord.exists && adminRecord.data()?.active !== false) return response(409, 'Administrator identities must be managed through the separate administrator access workflow');
    const profileRef = db.collection('users').doc(uid);
    const profile = await profileRef.get();
    if (!profile.exists) return response(404, 'User profile not found');
    await adminAuth.revokeRefreshTokens(uid);
    const authUser = await adminAuth.getUser(uid);
    const batch = db.batch();
    batch.set(db.collection('userPresence').doc(uid), { onlineUntil: new Date(0), forceLogoutAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    batch.set(profileRef, { forceLogoutAt: FieldValue.serverTimestamp(), sessionEpoch: FieldValue.increment(1), onlineUntil: new Date(0), updatedAt: FieldValue.serverTimestamp(), updatedBy: auth.admin.uid }, { merge: true });
    const devices = await db.collection('devices').where('uid', '==', uid).limit(200).get();
    for (const doc of devices.docs) batch.set(doc.ref, { onlineUntil: new Date(0), forceLogoutAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    batch.set(db.collection('auditLogs').doc(), { actorUid: auth.admin.uid, action: 'user.force_logout', target: uid, outcome: 'success', metadata: { tokensValidAfterTime: authUser.tokensValidAfterTime || null, affectedDevices: devices.size }, createdAt: FieldValue.serverTimestamp() });
    await batch.commit();
    return json(200, { updated: true, uid, refreshTokensRevoked: true, affectedDevices: devices.size, clientReauthenticationRequired: true });
  } catch { return response(500, 'Force logout could not be completed; verify Firebase Auth and session state before retrying'); }
}
