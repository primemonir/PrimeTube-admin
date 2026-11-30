import { FieldPath } from 'firebase-admin/firestore';
import { requireAdmin, response, db } from './lib/firebase-admin.js';
import { decodeSearchCursor, encodeSearchCursor } from './lib/search-pagination.js';
const json = (statusCode, payload) => ({ statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, body: JSON.stringify(payload) });
const validUid = value => /^[A-Za-z0-9:_-]{20,128}$/.test(value || '');
function serialize(doc) {
  const d = doc.data();
  const onlineUntil = d.onlineUntil?.toDate?.() || null;
  return { uid: doc.id, displayName: typeof d.displayName === 'string' ? d.displayName.slice(0, 100) : null, email: typeof d.email === 'string' ? d.email.slice(0, 254) : null, status: ['active','disabled','pending'].includes(d.status) ? d.status : 'unknown', appRole: ['user','moderator','admin'].includes(d.appRole) ? d.appRole : 'user', appVersion: typeof d.appVersion === 'string' ? d.appVersion.slice(0,32) : null, createdAt: d.createdAt?.toDate?.().toISOString() || null, lastSeenAt: d.lastSeenAt?.toDate?.().toISOString() || null, online: Boolean(onlineUntil && onlineUntil.getTime() > Date.now()), onlineUntil: onlineUntil?.toISOString() || null };
}
export async function handler(event) {
  if (event.httpMethod !== 'GET') return response(405, 'Method not allowed');
  try {
    const auth = await requireAdmin(event, 'users:read');
    if (auth.error) return auth.error;
    const params = event.queryStringParameters || {};
    const q = String(params.q || '').trim().slice(0, 254);
    const status = ['all','active','disabled','pending','online','offline'].includes(params.status) ? (params.status || 'all') : 'all';
    const limit = Math.min(Math.max(Number(params.limit) || 25, 1), 50);
    const cursor = params.cursor ? decodeSearchCursor(params.cursor) : null;
    if (params.cursor && !cursor) return response(400, 'Invalid search cursor');
    if (!q) return response(400, 'Search query is required');
    if (validUid(q)) {
      const doc = await db.collection('users').doc(q).get();
      if (!doc.exists) return json(200, { users: [], nextCursor: null, count: 0, searchMode: 'uid-exact' });
      const row = serialize(doc);
      const onlineCount = (await db.collection('users').where('onlineUntil', '>', new Date()).count().get()).data().count;
      const matches = status === 'all' || row.status === status || (status === 'online' && row.online) || (status === 'offline' && !row.online);
      return json(200, { users: matches ? [row] : [], nextCursor: null, count: matches ? 1 : 0, onlineCount, searchMode: 'uid-exact' });
    }
    const field = q.includes('@') ? 'emailLower' : 'displayNameLower';
    const normalized = q.toLowerCase();
    let query = db.collection('users');
    if (status === 'online') query = query.where('onlineUntil', '>', new Date());
    else if (status === 'offline') query = query.where('onlineUntil', '<=', new Date());
    else if (['active','disabled','pending'].includes(status)) query = query.where('status', '==', status);
    query = query.where(field, '>=', normalized).where(field, '<=', `${normalized}\uf8ff`);
    if (status === 'online' || status === 'offline') query = query.orderBy('onlineUntil', 'desc').orderBy(field, 'asc').orderBy(FieldPath.documentId(), 'asc');
    else query = query.orderBy(field, 'asc').orderBy(FieldPath.documentId(), 'asc');
    if (cursor) query = status === 'online' || status === 'offline' ? query.startAfter(new Date(cursor.timestamp), cursor.value, cursor.uid) : query.startAfter(cursor.value, cursor.uid);
    const snap = await query.limit(limit + 1).get();
    const docs = snap.docs.slice(0, limit);
    const last = docs.at(-1);
    const nextCursor = snap.docs.length > limit && last ? (status === 'online' || status === 'offline' ? encodeSearchCursor(String(last.get(field) || ''), last.id, last.get('onlineUntil')?.toDate?.().getTime()) : encodeSearchCursor(String(last.get(field) || ''), last.id)) : null;
    const onlineCount = (await db.collection('users').where('onlineUntil', '>', new Date()).count().get()).data().count;
    return json(200, { users: docs.map(serialize), nextCursor, count: docs.length, onlineCount, searchMode: field, indexRequired: true });
  } catch { return response(500, 'Unable to search users; verify the required Firestore indexes and normalized search fields'); }
}
