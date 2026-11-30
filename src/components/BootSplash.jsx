import React from 'react';
import { LockKeyhole, Play, ShieldCheck } from 'lucide-react';

export default function BootSplash({ title = 'Verifying Admin Session…', detail = 'Validating Firebase identity token and server-side RBAC policy', stage = 'auth' }) {
  return (
    <main className="boot-splash-screen" role="status" aria-live="polite">
      <div className="boot-splash-card">
        <div className="boot-logo-ring" aria-hidden="true">
          <div className="boot-logo-core">
            <span>P</span>
            <Play size={14} fill="currentColor" />
          </div>
        </div>
        <div className="boot-eyebrow">
          <ShieldCheck size={14} /> PRIME TUBE CONTROL CENTER
        </div>
        <h1>{title}</h1>
        <p>{detail}</p>
        <div className="boot-progress-track" aria-hidden="true">
          <div className="boot-progress-bar" />
        </div>
        <div className="boot-stages">
          <span className={stage === 'auth' ? 'active' : 'done'}>01 · Identity Token</span>
          <span className={stage === 'rbac' ? 'active' : ''}>02 · Server RBAC</span>
          <span className={stage === 'ready' ? 'active' : ''}>03 · Workspace Mount</span>
        </div>
        <small className="boot-foot">
          <LockKeyhole size={12} /> Zero-trust administrator verification · Fail-closed architecture
        </small>
      </div>
    </main>
  );
}
