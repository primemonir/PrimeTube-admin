import { FieldPath } from 'firebase-admin/firestore';
import { requireAdmin, response, db } from './lib/firebase-admin.js';
import { decodeCollectionCursor, encodeCollectionCursor } from './lib/collection-pagination.js';
const json=(statusCode,payload)=>({statusCode,headers:{'Content-Type':'application/json','Cache-Control':'no-store'},body:JSON.stringify(payload)});
export async function handler(event){
 if(event.httpMethod!=='GET')return response(405,'Method not allowed');
 try{
  const auth=await requireAdmin(event,'crashes:read');if(auth.error)return auth.error;
  const p=event.queryStringParameters||{};const limit=Math.min(Math.max(Number(p.limit)||25,1),50);const cursor=p.cursor?decodeCollectionCursor(p.cursor):null;if(p.cursor&&!cursor)return response(400,'Invalid cursor');
  if(p.q){const exact=await db.collection('crashReports').doc(String(p.q).slice(0,128)).get();if(exact.exists){const d=exact.data();return json(200,{reports:[{id:exact.id,uid:typeof d.uid==='string'?d.uid:null,appVersion:typeof d.appVersion==='string'?d.appVersion.slice(0,32):null,type:['crash','anr','error'].includes(d.type)?d.type:'error',summary:typeof d.summary==='string'?d.summary.slice(0,180):'',status:['new','investigating','resolved','ignored'].includes(d.status)?d.status:'new',createdAt:d.createdAt?.toDate?.().toISOString()||null}],count:1,nextCursor:null,source:'crashReports'});}}
  let query=db.collection('crashReports');
  if(p.q)query=query.where('uid','==',String(p.q).slice(0,128));
  query=query.orderBy('createdAt','desc').orderBy(FieldPath.documentId(),'desc');
  if(['new','investigating','resolved','ignored'].includes(p.status))query=query.where('status','==',p.status);
  if(cursor)query=query.startAfter(new Date(cursor.timestamp),cursor.id);
  const snap=await query.limit(limit+1).get();const docs=snap.docs.slice(0,limit);
  const reports=docs.map(doc=>{const d=doc.data();return{id:doc.id,uid:typeof d.uid==='string'?d.uid:null,appVersion:typeof d.appVersion==='string'?d.appVersion.slice(0,32):null,type:['crash','anr','error'].includes(d.type)?d.type:'error',summary:typeof d.summary==='string'?d.summary.slice(0,180):'Unspecified report',status:['new','investigating','resolved','ignored'].includes(d.status)?d.status:'new',createdAt:d.createdAt?.toDate?.().toISOString()||null};});
  const last=docs.at(-1);const ts=last?.get('createdAt')?.toDate?.().getTime();const nextCursor=snap.size>limit&&Number.isSafeInteger(ts)?encodeCollectionCursor({timestamp:ts,id:last.id}):null;
  return json(200,{reports,count:reports.length,nextCursor,source:'crashReports'});
 }catch{return response(500,'Unable to load crash reports');}
}
