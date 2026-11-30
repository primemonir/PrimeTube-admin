import { parseBoundedJson } from './lib/request-validation.js';
import { requireAdmin, response, db, adminAuth, FieldValue } from './lib/firebase-admin.js';
const json = (statusCode, payload) => ({ statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, body: JSON.stringify(payload) });
const validUid = value => typeof value === 'string' && /^[A-Za-z0-9:_-]{1,128}$/.test(value);
async function deleteQueryInBatches(query) {
  let deleted = 0;
  while (true) {
    const snap = await query.limit(400).get();
    if (snap.empty) break;
    const batch = db.batch();
    for (const doc of snap.docs) batch.delete(doc.ref);
    await batch.commit();
    deleted += snap.size;
    if (snap.size < 400) break;
  }
  return deleted;
}
export async function handler(event) {
  if (event.httpMethod !== 'DELETE') return response(405, 'Method not allowed');
  try {
    const auth = await requireAdmin(event, 'users:delete');
    if (auth.error) return auth.error;
    let body;
    try { body = parseBoundedJson(event); } catch { return response(400, 'Invalid JSON body'); }
    const uid = typeof body.uid === 'string' ? body.uid.trim() : '';
    const confirmation = body.confirmation;
    if (!validUid(uid) || confirmation !== uid) return response(400, 'UID and exact matching confirmation are required');
    if (uid === auth.admin.uid) return response(409, 'An administrator cannot delete their own account');
    const adminRecord = await db.collection('admins').doc(uid).get();
    if (adminRecord.exists && adminRecord.data()?.active !== false) return response(409, 'Administrator identities must be managed through the separate administrator access workflow');
    const profileRef = db.collection('users').doc(uid);
    const profile = await profileRef.get();
    if (!profile.exists) return response(404, 'User profile not found');
    await profileRef.set({ deletionState: 'deletion_pending', deletionRequestedAt: FieldValue.serverTimestamp(), deletionRequestedBy: auth.admin.uid }, { merge: true });
    try { await adminAuth.revokeRefreshTokens(uid); } catch (error) { if (error?.code !== 'auth/user-not-found') throw error; }
    try { await adminAuth.deleteUser(uid); } catch (error) { if (error?.code !== 'auth/user-not-found') throw error; }
    let supportTicketCount = 0;
    let supportMessageCount = 0;
    while (true) {
      const tickets = await db.collection('supportTickets').where('uid', '==', uid).limit(100).get();
      if (tickets.empty) break;
      for (const ticket of tickets.docs) { supportMessageCount += await deleteQueryInBatches(ticket.ref.collection('messages')); await ticket.ref.delete(); supportTicketCount += 1; }
      if (tickets.size < 100) break;
    }
    const [remoteAckCount, deviceCount, eventCount, quotaCount, dailyUserCount, crashCount, privacyCount] = await Promise.all([
      deleteQueryInBatches(db.collectionGroup('acks').where('uid', '==', uid)),
      deleteQueryInBatches(db.collection('devices').where('uid', '==', uid)),
      deleteQueryInBatches(db.collection('ingestionEvents').where('uid', '==', uid)),
      deleteQueryInBatches(db.collection('ingestionQuotas').where('uid', '==', uid)),
      deleteQueryInBatches(db.collection('analyticsDailyUsers').where('uid', '==', uid)),
      deleteQueryInBatches(db.collection('crashReports').where('uid', '==', uid)),
      deleteQueryInBatches(db.collection('privacyRequests').where('uid', '==', uid)),
    ]);
    await deleteQueryInBatches(db.collection('privacyRequests').where('subjectUid', '==', uid));
    await db.collection('userPresence').doc(uid).delete().catch(() => {});
    const batch = db.batch();
    batch.delete(profileRef);
    batch.set(db.collection('auditLogs').doc(), { actorUid: auth.admin.uid, action: 'user.permanently_deleted', target: uid, outcome: 'success', metadata: { deviceCount, eventCount, quotaCount, dailyUserCount, remoteAckCount, crashCount, privacyCount, supportTickets: supportTicketCount, supportMessages: supportMessageCount, firebaseAuthDeleted: true }, createdAt: FieldValue.serverTimestamp() });
    await batch.commit();
    return json(200, { deleted: true, uid, firebaseAuthDeleted: true, deletedRecords: { devices: deviceCount, ingestionEvents: eventCount, ingestionQuotas: quotaCount, analyticsDailyUsers: dailyUserCount, remoteAcknowledgements: remoteAckCount, crashCount, privacyCount, supportTickets: supportTicketCount, supportMessages: supportMessageCount }, retainedAuditRecord: true });
  } catch { return response(500, 'Account deletion did not fully complete. Inspect the deletionState and Firebase Auth record before retrying.'); }
}
