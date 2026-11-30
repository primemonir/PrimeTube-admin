// E2E-ONLY stub. Used exclusively by `npm run build:e2e`; never part of the production build.
export const getAuth=(app)=>{ if(!app||!app.options||!app.options.apiKey){ const e=new Error('Firebase: Error (auth/invalid-api-key).'); e.code='auth/invalid-api-key'; throw e; } return {}; };
export class GoogleAuthProvider{setCustomParameters(){}}
export const signInWithPopup=async()=>{};
export const signOut=async()=>{ window.__signedOut=true; };
export const onAuthStateChanged=(auth,cb)=>{ setTimeout(()=>cb(window.__noUser?null:{uid:'test-admin-uid',email:'admin@example.com',displayName:'Test Admin',getIdToken:async()=>'test-token'}),0); return ()=>{}; };
