import React from 'react';
import BrandLogo from './BrandLogo.jsx';

// Slim, perfectly centered boot screen: brand mark, one-line status,
// one thin animated progress line. No rings, no glow, no jargon.
export default function BootSplash({ title = 'Verifying access…', stage = 'auth' }) {
  const width = stage === 'ready' ? '92%' : stage === 'rbac' ? '58%' : '30%';
  return (
    <main className="boot-splash-screen" role="status" aria-live="polite">
      <div className="boot-splash-card">
        <BrandLogo size={46} radius={12} />
        <h1>{title}</h1>
        <div className="boot-progress-track" aria-hidden="true">
          <div className="boot-progress-bar" style={{ width }} />
        </div>
      </div>
    </main>
  );
}
