import { parseBoundedJson } from './lib/request-validation.js';
import { requireAdmin, response, db, adminAuth, FieldValue } from './lib/firebase-admin.js';
const json=(statusCode,payload)=>({statusCode,headers:{'Content-Type':'application/json','Cache-Control':'no-store'},body:JSON.stringify(payload)});
export async function handler(event){
 if(event.httpMethod!=='POST')return response(405,'Method not allowed');
 try{
  const auth=await requireAdmin(event,'users:index');if(auth.error)return auth.error;
  let body;try{body=parseBoundedJson(event);}catch{return response(400,'Invalid JSON body');}
  const pageToken=typeof body.pageToken==='string'?body.pageToken:undefined;
  if(pageToken&&pageToken.length>4096)return response(400,'Invalid page token');
  const page=await adminAuth.listUsers(500,pageToken);
  const adminRefs=page.users.map(account=>db.collection('admins').doc(account.uid));
  const adminSnaps=adminRefs.length?await db.getAll(...adminRefs):[];
  const indexedAccounts=page.users.filter((account,index)=>!adminSnaps[index].exists||adminSnaps[index].data()?.active===false);
  const refs=indexedAccounts.map(account=>db.collection('users').doc(account.uid));
  const existingProfiles=refs.length?await db.getAll(...refs):[];
  let batch=db.batch();let writes=0;
  for(let i=0;i<indexedAccounts.length;i++){
   const account=indexedAccounts[i];
   const ref=refs[i];
   const existingProfile=existingProfiles[i];
   batch.set(ref,{...(existingProfile?.get('onlineUntil')?{}:{onlineUntil:new Date(0)}),...(account.displayName?{displayName:account.displayName.slice(0,100),displayNameLower:account.displayName.toLowerCase().slice(0,100)}:{}),...(account.email?{email:account.email.slice(0,254),emailLower:account.email.toLowerCase().slice(0,254)}:{}),...(account.metadata?.creationTime?{createdAt:new Date(account.metadata.creationTime)}:{}),...(existingProfile?.get('lastSeenAt')?{lastSeenAt:existingProfile.get('lastSeenAt')}:(account.metadata?.lastSignInTime?{lastSeenAt:new Date(account.metadata.lastSignInTime)}:{})),sortAt:existingProfile?.get('sortAt')||new Date(account.metadata?.lastSignInTime||account.metadata?.creationTime||Date.now()),status:account.disabled?'disabled':'active',authDisabled:Boolean(account.disabled),searchIndexedAt:FieldValue.serverTimestamp()},{merge:true});
   writes+=1;
   if(writes===450){await batch.commit();batch=db.batch();writes=0;}
  }
  if(writes)await batch.commit();
  await db.collection('auditLogs').add({actorUid:auth.admin.uid,action:'users.search_index_backfill',target:null,outcome:'success',metadata:{processed:indexedAccounts.length,scanned:page.users.length,hasMore:Boolean(page.pageToken)},createdAt:FieldValue.serverTimestamp()});
  return json(200,{processed:indexedAccounts.length,scanned:page.users.length,nextPageToken:page.pageToken||null,done:!page.pageToken});
 }catch{return response(500,'Unable to index Firebase Auth users for server-side search');}
}
