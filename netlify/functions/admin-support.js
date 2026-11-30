import { parseBoundedJson } from './lib/request-validation.js';
import { jsonResponse } from './lib/security-policy.js';
import { FieldPath } from 'firebase-admin/firestore';
import { requireAdmin, response, db, FieldValue } from './lib/firebase-admin.js';
import { decodeCollectionCursor, encodeCollectionCursor } from './lib/collection-pagination.js';
const statuses = ['open','in_progress','resolved','closed'];
const json = (statusCode, payload) => jsonResponse(statusCode, payload);
export async function handler(event) {
  try {
    if (event.httpMethod === 'GET') {
      const auth = await requireAdmin(event, 'support:read'); if (auth.error) return auth.error;
      const p = event.queryStringParameters || {}; const limit = Math.min(Math.max(Number(p.limit) || 25, 1), 50); const cursor = p.cursor ? decodeCollectionCursor(p.cursor) : null; if (p.cursor && !cursor) return response(400, 'Invalid cursor');
      if (p.q) { const exact=await db.collection('supportTickets').doc(String(p.q).slice(0,128)).get(); if(exact.exists){const d=exact.data();return json(200,{tickets:[{id:exact.id,uid:typeof d.uid==='string'?d.uid:null,category:typeof d.category==='string'?d.category.slice(0,40):'general',subject:typeof d.subject==='string'?d.subject.slice(0,160):'Support request',status:statuses.includes(d.status)?d.status:'unknown',priority:['low','normal','high','urgent'].includes(d.priority)?d.priority:'normal',createdAt:d.createdAt?.toDate?.().toISOString()||null}],count:1,nextCursor:null,source:'supportTickets'});} }
      let query = db.collection('supportTickets');
      if (p.q) query = query.where('uid','==',String(p.q).slice(0,128));
      query = query.orderBy('createdAt','desc').orderBy(FieldPath.documentId(),'desc');
      if (p.status && statuses.includes(p.status)) query = query.where('status','==',p.status);
      if (cursor) query = query.startAfter(new Date(cursor.timestamp), cursor.id);
      const snap = await query.limit(limit+1).get(); const docs = snap.docs.slice(0,limit);
      const tickets = docs.map(doc => { const d=doc.data(); return { id:doc.id, uid:typeof d.uid==='string'?d.uid:null, category:typeof d.category==='string'?d.category.slice(0,40):'general', subject:typeof d.subject==='string'?d.subject.slice(0,160):'Support request', status:statuses.includes(d.status)?d.status:'unknown', priority:['low','normal','high','urgent'].includes(d.priority)?d.priority:'normal', createdAt:d.createdAt?.toDate?.().toISOString()||null }; });
      const last=docs.at(-1); const ts=last?.get('createdAt')?.toDate?.().getTime(); const nextCursor=snap.size>limit&&Number.isSafeInteger(ts)?encodeCollectionCursor({timestamp:ts,id:last.id}):null;
      return json(200,{tickets,count:tickets.length,nextCursor,source:'supportTickets'});
    }
    if (event.httpMethod === 'PATCH') {
      const auth = await requireAdmin(event, 'support:write'); if (auth.error) return auth.error;
      let body; try { body=parseBoundedJson(event); } catch { return response(400,'Invalid JSON body'); }
      const id=typeof body.id==='string'?body.id.trim():''; const status=body.status;
      if(!/^[A-Za-z0-9_-]{1,128}$/.test(id)||!statuses.includes(status)) return response(400,'Valid ticket id and status are required');
      const ref=db.collection('supportTickets').doc(id); const snap=await ref.get(); if(!snap.exists)return response(404,'Support ticket not found');
      const batch=db.batch(); batch.update(ref,{status,updatedAt:FieldValue.serverTimestamp(),updatedBy:auth.admin.uid}); batch.set(db.collection('auditLogs').doc(),{actorUid:auth.admin.uid,action:'support.ticket.status_updated',target:id,outcome:'success',metadata:{status},createdAt:FieldValue.serverTimestamp()}); await batch.commit(); return json(200,{updated:true,id,status});
    }
    return response(405,'Method not allowed');
  } catch { return response(500,'Unable to process support request'); }
}
