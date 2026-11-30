import { parseBoundedJson } from './lib/request-validation.js';
import { requireAdmin, response, db, FieldValue } from './lib/firebase-admin.js';
const json = (statusCode, payload) => ({ statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, body: JSON.stringify(payload) });
export async function handler(event) {
  try {
    if (event.httpMethod === 'GET') {
      const auth = await requireAdmin(event, 'privacy:read');
      if (auth.error) return auth.error;
      const snap = await db.collection('privacyRequests').orderBy('createdAt', 'desc').limit(50).get();
      const requests = snap.docs.map(doc => { const d = doc.data(); return { id: doc.id, uid: d.uid, type: d.type, status: d.status, requestedAt: d.createdAt?.toDate?.().toISOString() || null }; });
      return json(200, { requests, count: requests.length, source: 'privacyRequests' });
    }
    if (event.httpMethod === 'POST') {
      const auth = await requireAdmin(event, 'privacy:request');
      if (auth.error) return auth.error;
      let body;
      try { body = parseBoundedJson(event); } catch { return response(400, 'Invalid JSON body'); }
      const uid = typeof body.uid === 'string' ? body.uid.trim() : '';
      const type = body.type;
      if (!/^[A-Za-z0-9_-]{20,128}$/.test(uid) || !['export','deletion'].includes(type)) return response(400, 'Valid Firebase UID and request type are required');
      const ref = db.collection('privacyRequests').doc();
      const batch = db.batch();
      batch.set(ref, { uid, type, status: 'pending_approval', requestedBy: auth.admin.uid, createdAt: FieldValue.serverTimestamp(), policyVersion: 'phase4-v1' });
      batch.set(db.collection('auditLogs').doc(), { actorUid: auth.admin.uid, action: `privacy.${type}_requested`, target: ref.id, outcome: 'success', metadata: { subjectUid: uid, status: 'pending_approval' }, createdAt: FieldValue.serverTimestamp() });
      await batch.commit();
      return json(201, { created: true, id: ref.id, status: 'pending_approval', execution: 'not_started' });
    }
    return response(405, 'Method not allowed');
  } catch { return response(500, 'Unable to process privacy request'); }
}
