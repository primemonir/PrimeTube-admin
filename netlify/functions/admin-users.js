import { FieldPath } from 'firebase-admin/firestore';
import { requireAdmin, response, db } from './lib/firebase-admin.js';
import { decodeUserCursor, encodeUserCursor } from './lib/user-pagination.js';

export async function handler(event) {
  if (event.httpMethod !== 'GET') return response(405, 'Method not allowed');
  try {
    const auth = await requireAdmin(event, 'users:read');
    if (auth.error) return auth.error;
    const limit = Math.min(Math.max(Number(event.queryStringParameters?.limit) || 25, 1), 50);
    const rawCursor = event.queryStringParameters?.cursor;
    const cursor = rawCursor ? decodeUserCursor(rawCursor) : null;
    if (rawCursor && !cursor) return response(400, 'Invalid pagination cursor');

    const status = event.queryStringParameters?.status;
    const orderField = status === 'online' || status === 'offline' ? 'onlineUntil' : 'sortAt';
    let query = db.collection('users');
    if (status === 'online') query = query.where('onlineUntil', '>', new Date());
    else if (status === 'offline') query = query.where('onlineUntil', '<=', new Date());
    else if (['active', 'disabled', 'pending'].includes(status)) query = query.where('status', '==', status);
    query = query.orderBy(orderField, 'desc').orderBy(FieldPath.documentId(), 'desc');
    if (cursor) query = query.startAfter(new Date(cursor.lastSeenAt), cursor.uid);
    const snap = await query.limit(limit + 1).get();
    const pageDocs = snap.docs.slice(0, limit);
    const users = pageDocs.map(doc => {
      const d = doc.data();
      return {
        uid: doc.id,
        displayName: typeof d.displayName === 'string' ? d.displayName.slice(0, 100) : null,
        status: ['active', 'disabled', 'pending'].includes(d.status) ? d.status : 'unknown',
        email: typeof d.email === 'string' ? d.email.slice(0, 254) : null,
        appRole: ['user', 'moderator', 'admin'].includes(d.appRole) ? d.appRole : 'user',
        online: Boolean(d.onlineUntil?.toDate?.() && d.onlineUntil.toDate().getTime() > Date.now()),
        createdAt: d.createdAt?.toDate?.().toISOString() || null,
        lastSeenAt: d.lastSeenAt?.toDate?.().toISOString() || null,
        appVersion: typeof d.appVersion === 'string' ? d.appVersion.slice(0, 32) : null,
      };
    });
    const last = pageDocs.at(-1);
    const lastSeenAt = last?.get(orderField)?.toDate?.().getTime();
    const nextCursor = snap.docs.length > limit && Number.isSafeInteger(lastSeenAt)
      ? encodeUserCursor({ lastSeenAt, uid: last.id })
      : null;
    const onlineCount = (await db.collection('users').where('onlineUntil', '>', new Date()).count().get()).data().count;
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
      body: JSON.stringify({ users, count: users.length, onlineCount, nextCursor, source: 'users', ordering: orderField === 'sortAt' ? 'sortAt_desc' : 'onlineUntil_desc' }),
    };
  } catch { return response(500, 'Unable to load users'); }
}
