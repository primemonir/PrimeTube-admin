import React, { useEffect, useState } from 'react';

export default function RouteProgressBar({ activePage, refreshKey, busy = false }) {
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    setVisible(true);
    setProgress(28);
    const t1 = window.setTimeout(() => setProgress(76), 90);
    const t2 = window.setTimeout(() => setProgress(100), 220);
    const t3 = window.setTimeout(() => {
      setVisible(false);
      setProgress(0);
    }, 420);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [activePage, refreshKey]);

  const show = visible || busy;
  if (!show) return null;

  return (
    <div className="route-progress-shell" role="progressbar" aria-label="Workspace loading progress" aria-valuenow={busy ? 65 : progress}>
      <div className="route-progress-fill" style={{ width: `${busy ? 72 : progress}%` }} />
    </div>
  );
}
