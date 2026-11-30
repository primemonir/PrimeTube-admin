import { FieldPath } from 'firebase-admin/firestore';
import { requireAdmin, response, db } from './lib/firebase-admin.js';
import { decodeCollectionCursor, encodeCollectionCursor } from './lib/collection-pagination.js';
const json=(statusCode,payload)=>({statusCode,headers:{'Content-Type':'application/json','Cache-Control':'no-store'},body:JSON.stringify(payload)});
export async function handler(event){
 if(event.httpMethod!=='GET')return response(405,'Method not allowed');
 try{
  const auth=await requireAdmin(event,'audit:read');if(auth.error)return auth.error;
  const p=event.queryStringParameters||{};const limit=Math.min(Math.max(Number(p.limit)||50,1),100);const cursor=p.cursor?decodeCollectionCursor(p.cursor):null;if(p.cursor&&!cursor)return response(400,'Invalid cursor');
  if(p.q){const exact=await db.collection('auditLogs').doc(String(p.q).slice(0,128)).get();if(exact.exists){const d=exact.data();return json(200,{logs:[{id:exact.id,actorUid:typeof d.actorUid==='string'?d.actorUid:null,action:typeof d.action==='string'?d.action.slice(0,100):'unknown',target:typeof d.target==='string'?d.target.slice(0,128):null,outcome:['success','failure'].includes(d.outcome)?d.outcome:'unknown',metadata:{},createdAt:d.createdAt?.toDate?.().toISOString()||null}],count:1,nextCursor:null});}}
  let query=db.collection('auditLogs');
  if(p.q){const term=String(p.q).slice(0,128);query=query.where(term.includes('.')?'action':'actorUid','==',term);}
  query=query.orderBy('createdAt','desc').orderBy(FieldPath.documentId(),'desc');
  if(p.outcome&&['success','failure'].includes(p.outcome))query=query.where('outcome','==',p.outcome);
  if(cursor)query=query.startAfter(new Date(cursor.timestamp),cursor.id);
  const snap=await query.limit(limit+1).get();const docs=snap.docs.slice(0,limit);
  const logs=docs.map(doc=>{const d=doc.data();const metadata=d.metadata&&typeof d.metadata==='object'?Object.fromEntries(Object.entries(d.metadata).filter(([key,value])=>!/(token|secret|password|email|phone|ip|message|body|credential)/i.test(key)&&['string','number','boolean'].includes(typeof value)).slice(0,12)):{};return{id:doc.id,actorUid:typeof d.actorUid==='string'?d.actorUid:null,action:typeof d.action==='string'?d.action.slice(0,100):'unknown',target:typeof d.target==='string'?d.target.slice(0,128):null,outcome:['success','failure'].includes(d.outcome)?d.outcome:'unknown',metadata,createdAt:d.createdAt?.toDate?.().toISOString()||null};});
  const last=docs.at(-1);const ts=last?.get('createdAt')?.toDate?.().getTime();const nextCursor=snap.size>limit&&Number.isSafeInteger(ts)?encodeCollectionCursor({timestamp:ts,id:last.id}):null;
  return json(200,{logs,count:logs.length,nextCursor});
 }catch{return response(500,'Unable to load audit log');}
}
