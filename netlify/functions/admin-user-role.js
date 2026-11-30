import { parseBoundedJson } from './lib/request-validation.js';
import { requireAdmin, response, db, FieldValue } from './lib/firebase-admin.js';
const json = (statusCode, payload) => ({ statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, body: JSON.stringify(payload) });
const validUid = value => typeof value === 'string' && /^[A-Za-z0-9:_-]{1,128}$/.test(value);
export async function handler(event) {
  if (event.httpMethod !== 'PATCH') return response(405, 'Method not allowed');
  try {
    const auth = await requireAdmin(event, 'users:role');
    if (auth.error) return auth.error;
    let body;
    try { body = parseBoundedJson(event); } catch { return response(400, 'Invalid JSON body'); }
    const uid = typeof body.uid === 'string' ? body.uid.trim() : '';
    const role = body.role;
    if (!validUid(uid) || !['user', 'moderator', 'admin'].includes(role)) return response(400, 'Valid UID and role (user, moderator, admin) are required');
    if (uid === auth.admin.uid) return response(409, 'You cannot change your own role');
    if (role === 'admin' && auth.admin.role !== 'super_admin') return response(403, 'Only a super administrator may assign the app admin role');
    const adminRecord = await db.collection('admins').doc(uid).get();
    if (adminRecord.exists && adminRecord.data()?.active !== false) return response(409, 'Administrator identities must be managed through the separate administrator access workflow');
    const ref = db.collection('users').doc(uid);
    const snap = await ref.get();
    if (!snap.exists) return response(404, 'User profile not found');
    const batch = db.batch();
    batch.set(ref, { appRole: role, roleUpdatedAt: FieldValue.serverTimestamp(), roleUpdatedBy: auth.admin.uid, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    batch.set(db.collection('auditLogs').doc(), { actorUid: auth.admin.uid, action: 'user.app_role_updated', target: uid, outcome: 'success', metadata: { role }, createdAt: FieldValue.serverTimestamp() });
    await batch.commit();
    return json(200, { updated: true, uid, role, roleScope: 'application_only' });
  } catch { return response(500, 'Unable to update application role'); }
}
