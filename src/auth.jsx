import React, { useEffect, useRef, useState } from 'react';
import BrandLogo from "./components/BrandLogo.jsx";
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { auth, firebaseConfigured, firebaseProblems, googleProvider } from './lib/firebase';
import { ShieldCheck, LogIn, LogOut, LoaderCircle, LockKeyhole } from 'lucide-react';
import BootSplash from './components/BootSplash.jsx';

async function verifyAdmin(user) {
  const token = await user.getIdToken(true);
  const response = await fetch('/.netlify/functions/admin-session', {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'This Google account is not authorized as an administrator.');
  if (!payload.admin || typeof payload.admin.uid !== 'string' || payload.admin.uid !== user.uid) {
    throw new Error('The server returned an invalid administrator session.');
  }
  return payload.admin;
}

export function AuthGate({ children }) {
  const [user, setUser] = useState(null);
  const [admin, setAdmin] = useState(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const authRevision = useRef(0);

  useEffect(() => {
    if (!firebaseConfigured || !auth) { setStatus('config'); return undefined; }
    let mounted = true;
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      const revision = ++authRevision.current;
      if (!mounted) return;
      setUser(nextUser);
      setAdmin(null);
      setError('');
      if (!nextUser) { setStatus('signed-out'); return; }
      setStatus('checking');
      try {
        const verifiedAdmin = await verifyAdmin(nextUser);
        if (!mounted || revision !== authRevision.current) return;
        setAdmin(verifiedAdmin);
        setStatus('authorized');
      } catch (err) {
        if (!mounted || revision !== authRevision.current) return;
        setError(err?.message || 'Administrator verification failed.');
        setStatus('denied');
      }
    }, () => {
      if (!mounted) return;
      ++authRevision.current;
      setUser(null);
      setAdmin(null);
      setError('Firebase could not restore the sign-in session. Please sign in again.');
      setStatus('signed-out');
    });
    return () => {
      mounted = false;
      ++authRevision.current;
      unsubscribe();
    };
  }, []);

  const login = async () => {
    if (authBusy) return;
    setAuthBusy(true);
    setError('');
    try { await signInWithPopup(auth, googleProvider); }
    catch (err) {
      setError(err.code === 'auth/popup-closed-by-user'
        ? 'Sign-in window was closed.'
        : err.code === 'auth/popup-blocked'
          ? 'Your browser blocked the sign-in window. Allow pop-ups for this site and try again.'
          : `Google sign-in failed. Check Firebase Authorized domains and try again. [${err.code || err.message || 'unknown error'}]`);
    } finally { setAuthBusy(false); }
  };

  const logout = async () => {
    setAuthBusy(true);
    setStatus('checking');
    try { await signOut(auth); }
    catch {
      setError('Sign-out could not be completed. Please retry.');
      setStatus(admin ? 'authorized' : 'denied');
    } finally { setAuthBusy(false); }
  };

  if (status === 'loading') return <BootSplash title="Verifying Admin Session…" detail="Restoring Firebase identity token and initializing secure workspace" stage="auth" />;
  if (status === 'checking') return <BootSplash title="Verifying Server RBAC…" detail="Checking your verified Google identity and server-side administrator permissions" stage="rbac" />;
  if (status === 'config') return <GateScreen title="Firebase setup required" detail="Add the Firebase Web App values in Netlify → Site configuration → Environment variables, then trigger a NEW deploy (VITE_ values are baked in at build time). This console stays locked until configuration is complete." error={firebaseProblems.join(' · ')} />;
  if (status === 'signed-out') return <GateScreen title="Prime Tube Admin" detail="Sign in with your authorized Google Account. Access is granted by Firebase UID, not by email address." error={error} action={login} actionBusy={authBusy} />;
  if (status === 'denied') return <GateScreen title="Administrator access denied" detail="Your Google account is authenticated, but its Firebase UID is not on the administrator allowlist." error={error} action={logout} actionLabel="Sign out" actionBusy={authBusy} />;
  return <>{React.cloneElement(children, { authenticatedUser: user, admin, onSignOut: logout })}</>;
}

function GateScreen({ title, detail, error, action, actionLabel = 'Continue with Google', actionBusy = false, busy = false }) {
  return <main className="auth-screen"><section className="auth-card" aria-labelledby="auth-title"><div className="auth-mark" aria-hidden="true"><BrandLogo size={44} radius={11} /></div><div className="auth-eyebrow"><ShieldCheck size={14}/> SECURE ADMIN ACCESS</div><h1 id="auth-title">{title}</h1><p>{detail}</p>{error && <div className="auth-error" role="alert">{error}</div>}{action && <button className="auth-action" onClick={action} disabled={actionBusy} aria-busy={actionBusy}>{actionBusy ? <LoaderCircle size={17} className="auth-spinner"/> : actionLabel === 'Continue with Google' ? <LogIn size={17}/> : <LogOut size={17}/>} {actionBusy ? 'Please wait…' : actionLabel}</button>}{busy && <div className="auth-loading" role="status"><LoaderCircle size={17} className="auth-spinner"/> Please wait…</div>}<small><LockKeyhole size={12}/> Protected by Firebase Authentication and server-side RBAC</small></section></main>;
}
