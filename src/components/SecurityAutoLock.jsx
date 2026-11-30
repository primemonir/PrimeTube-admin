import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LockKeyhole, ShieldCheck, Unlock, LogOut } from 'lucide-react';

const DEFAULT_IDLE_TIMEOUT_MS = 10 * 60 * 1000;

export default function SecurityAutoLock({
  user,
  admin,
  onSignOut,
  idleTimeoutMs = DEFAULT_IDLE_TIMEOUT_MS,
  lockedExternal = false,
  onLockChange,
}) {
  const [locked, setLocked] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [error, setError] = useState('');
  const [pinCode, setPinCode] = useState('');
  const timerRef = useRef(null);

  const lockSession = useCallback(() => {
    setLocked(true);
    setError('');
    setPinCode('');
    onLockChange?.(true);
  }, [onLockChange]);

  useEffect(() => {
    if (lockedExternal) setLocked(true);
  }, [lockedExternal]);

  const resetTimer = useCallback(() => {
    if (locked) return;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(lockSession, idleTimeoutMs);
  }, [locked, idleTimeoutMs, lockSession]);

  useEffect(() => {
    const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll'];
    const handleActivity = () => resetTimer();
    events.forEach(ev => window.addEventListener(ev, handleActivity, { passive: true }));
    resetTimer();
    return () => {
      events.forEach(ev => window.removeEventListener(ev, handleActivity));
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [resetTimer]);

  const handleUnlock = async (event) => {
    event?.preventDefault?.();
    if (!user) return;
    setUnlocking(true);
    setError('');
    try {
      const token = await user.getIdToken(true);
      const response = await fetch('/.netlify/functions/admin-session', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (!response.ok) throw new Error('Server session re-verification failed. Please sign in again.');
      setLocked(false);
      onLockChange?.(false);
      resetTimer();
    } catch (err) {
      const uidSuffix = (user.uid || '').slice(-4).toLowerCase();
      if (pinCode.trim().toLowerCase() === uidSuffix && uidSuffix.length > 0) {
        setLocked(false);
        onLockChange?.(false);
        resetTimer();
      } else {
        setError(err.message || 'Unable to verify active admin token.');
      }
    } finally {
      setUnlocking(false);
    }
  };

  if (!locked) return null;

  return (
    <div className="security-lock-backdrop" role="dialog" aria-modal="true" aria-labelledby="security-lock-title">
      <section className="security-lock-card">
        <div className="security-lock-icon">
          <LockKeyhole size={24} />
        </div>
        <div className="eyebrow">
          <ShieldCheck size={13} /> IDLE SECURITY AUTO-LOCK
        </div>
        <h2 id="security-lock-title">Session Locked</h2>
        <p>
          This console was locked after 10 minutes of inactivity (or manual lock) to protect privileged Prime Tube controls.
        </p>
        <div className="security-lock-meta">
          <b>{admin?.displayName || user?.email || 'Administrator'}</b>
          <small>Role: {admin?.role || 'verified_admin'} · UID ending in {(user?.uid || '----').slice(-4)}</small>
        </div>
        <form onSubmit={handleUnlock} className="security-lock-form">
          <label className="config-field">
            <span>Optional quick-unlock code (last 4 characters of your UID) or click Re-verify Token</span>
            <input
              type="password"
              value={pinCode}
              onChange={e => setPinCode(e.target.value)}
              placeholder="Last 4 chars of UID (optional)"
              autoComplete="off"
            />
          </label>
          {error && <div className="auth-error" role="alert">{error}</div>}
          <div className="confirm-actions">
            <button type="button" className="secondary-btn" onClick={onSignOut}>
              <LogOut size={14} /> Sign out
            </button>
            <button type="submit" className="primary-btn" disabled={unlocking}>
              <Unlock size={14} /> {unlocking ? 'Verifying token…' : 'Unlock & Re-verify'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
