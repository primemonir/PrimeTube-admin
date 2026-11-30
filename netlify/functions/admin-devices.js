import { jsonResponse } from './lib/security-policy.js';
import { FieldPath } from 'firebase-admin/firestore';
import { requireAdmin, response, db } from './lib/firebase-admin.js';
import { decodeCollectionCursor, encodeCollectionCursor } from './lib/collection-pagination.js';
const json = (statusCode, payload) => jsonResponse(statusCode, payload);
export async function handler(event) {
  if (event.httpMethod !== 'GET') return response(405, 'Method not allowed');
  try {
    const auth = await requireAdmin(event, 'devices:read'); if (auth.error) return auth.error;
    const p = event.queryStringParameters || {}; const limit = Math.min(Math.max(Number(p.limit) || 25, 1), 50);
    const cursor = p.cursor ? decodeCollectionCursor(p.cursor) : null; if (p.cursor && !cursor) return response(400, 'Invalid cursor');
    if (p.q) { const exact = await db.collection('devices').doc(String(p.q).slice(0,150)).get(); if (exact.exists) { const d=exact.data(); return json(200,{devices:[{id:exact.id,uid:d.uid||null,platform:['android','ios','web'].includes(d.platform)?d.platform:'unknown',appVersion:typeof d.appVersion==='string'?d.appVersion.slice(0,32):null,lastSeenAt:d.lastSeenAt?.toDate?.().toISOString()||null,online:Boolean(d.onlineUntil?.toDate?.()&&d.onlineUntil.toDate().getTime()>Date.now()),pushPermission:['granted','denied','default','unknown'].includes(d.pushPermission)?d.pushPermission:'unknown',installationState:['installed','uninstalled','unknown'].includes(d.installationState)?d.installationState:'unknown'}],count:1,nextCursor:null,source:'devices'}); } }
    let query = db.collection('devices');
    if (p.q) query = query.where('uid', '==', String(p.q).slice(0,128));
    query = query.orderBy('lastSeenAt', 'desc').orderBy(FieldPath.documentId(), 'desc');
    if (cursor) query = query.startAfter(new Date(cursor.timestamp), cursor.id);
    const snap = await query.limit(limit + 1).get(); const docs = snap.docs.slice(0, limit);
    const devices = docs.map(doc => { const d = doc.data(); const onlineUntil = d.onlineUntil?.toDate?.() || null; return { id: doc.id, uid: typeof d.uid === 'string' ? d.uid : null, platform: ['android','ios','web'].includes(d.platform) ? d.platform : 'unknown', appVersion: typeof d.appVersion === 'string' ? d.appVersion.slice(0,32) : null, lastSeenAt: d.lastSeenAt?.toDate?.().toISOString() || null, online: Boolean(onlineUntil && onlineUntil.getTime() > Date.now()), pushPermission: ['granted','denied','default','unknown'].includes(d.pushPermission) ? d.pushPermission : 'unknown', installationState: ['installed','uninstalled','unknown'].includes(d.installationState) ? d.installationState : 'unknown' }; });
    const last = docs.at(-1); const ts = last?.get('lastSeenAt')?.toDate?.().getTime(); const nextCursor = snap.size > limit && Number.isSafeInteger(ts) ? encodeCollectionCursor({ timestamp: ts, id: last.id }) : null;
    return json(200, { devices, count: devices.length, nextCursor, source: 'devices' });
  } catch { return response(500, 'Unable to load devices'); }
}
