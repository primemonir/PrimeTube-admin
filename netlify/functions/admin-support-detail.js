import { parseBoundedJson } from './lib/request-validation.js';
import { requireAdmin, response, db, audit, FieldValue } from './lib/firebase-admin.js';
const json = (statusCode, payload) => ({ statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, body: JSON.stringify(payload) });
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);

export async function handler(event) {
  try {
    const auth = await requireAdmin(event, event.httpMethod === 'GET' ? 'support:detail' : 'support:write');
    if (auth.error) return auth.error;
    const id = event.queryStringParameters?.id || (() => { try { return parseBoundedJson(event).id; } catch { return ''; } })();
    if (!validId(id)) return response(400, 'Valid ticket id is required');
    const ticketRef = db.collection('supportTickets').doc(id);
    const ticket = await ticketRef.get();
    if (!ticket.exists) return response(404, 'Support ticket not found');

    if (event.httpMethod === 'GET') {
      await audit({ actorUid: auth.admin.uid, action: 'support.ticket.detail_viewed', target: id });
      const d = ticket.data();
      const messagesSnap = await ticketRef.collection('messages').orderBy('createdAt', 'asc').limit(100).get();
      const messages = messagesSnap.docs.map(doc => {
        const m = doc.data();
        return { id: doc.id, authorType: m.authorType === 'admin' ? 'admin' : 'user', body: typeof m.body === 'string' ? m.body.slice(0, 5000) : '', createdAt: m.createdAt?.toDate?.().toISOString() || null };
      });
      return json(200, { ticket: { id, uid: typeof d.uid === 'string' ? d.uid : null, subject: typeof d.subject === 'string' ? d.subject.slice(0, 160) : 'Support request', category: typeof d.category === 'string' ? d.category.slice(0, 40) : 'general', status: d.status || 'unknown', priority: d.priority || 'normal', createdAt: d.createdAt?.toDate?.().toISOString() || null }, messages });
    }

    if (event.httpMethod === 'POST') {
      let body;
      try { body = parseBoundedJson(event); } catch { return response(400, 'Invalid JSON body'); }
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      if (!message || message.length > 5000) return response(400, 'Message must contain 1 to 5000 characters');
      const messageRef = ticketRef.collection('messages').doc();
      const batch = db.batch();
      batch.set(messageRef, { authorType: 'admin', authorUid: auth.admin.uid, body: message, createdAt: FieldValue.serverTimestamp() });
      batch.update(ticketRef, { updatedAt: FieldValue.serverTimestamp(), lastReplyAt: FieldValue.serverTimestamp(), lastReplyBy: auth.admin.uid });
      batch.set(db.collection('auditLogs').doc(), { actorUid: auth.admin.uid, action: 'support.ticket.reply_created', target: id, outcome: 'success', metadata: { messageId: messageRef.id, characterCount: message.length }, createdAt: FieldValue.serverTimestamp() });
      await batch.commit();
      return json(201, { created: true, ticketId: id, messageId: messageRef.id });
    }
    return response(405, 'Method not allowed');
  } catch { return response(500, 'Unable to process support ticket detail'); }
}
