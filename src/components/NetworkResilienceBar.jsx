import React, { useCallback, useEffect, useState } from 'react';
import { Activity, RefreshCw, Wifi, WifiOff } from 'lucide-react';

export function useNetworkAndPing(user, onReconnectSync) {
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine !== false : true));
  const [pingMs, setPingMs] = useState(null);
  const [pingStatus, setPingStatus] = useState('checking');
  const [reconnectedAt, setReconnectedAt] = useState(null);

  const measurePing = useCallback(async () => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setIsOnline(false);
      setPingStatus('offline');
      setPingMs(null);
      return;
    }
    if (!user || typeof user.getIdToken !== 'function') return;
    const started = performance.now();
    try {
      const token = await user.getIdToken();
      const response = await fetch('/.netlify/functions/admin-session', {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const elapsed = Math.max(1, Math.round(performance.now() - started));
      if (response.ok) {
        setPingMs(elapsed);
        setPingStatus(elapsed < 350 ? 'healthy' : 'slow');
      } else {
        setPingMs(elapsed);
        setPingStatus('unreachable');
      }
    } catch {
      setPingMs(null);
      setPingStatus('unreachable');
    }
  }, [user]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setReconnectedAt(new Date().toISOString());
      measurePing();
      onReconnectSync?.();
    };
    const handleOffline = () => {
      setIsOnline(false);
      setPingStatus('offline');
      setPingMs(null);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    measurePing();
    const timer = window.setInterval(measurePing, 25000);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.clearInterval(timer);
    };
  }, [measurePing, onReconnectSync]);

  return { isOnline, pingMs, pingStatus, reconnectedAt, measurePing };
}

export function ApiPingBadge({ isOnline, pingMs, pingStatus, onRefreshPing }) {
  const tone = !isOnline || pingStatus === 'offline' ? 'offline' : pingStatus === 'healthy' ? 'healthy' : pingStatus === 'slow' ? 'slow' : 'unreachable';
  const label = !isOnline || pingStatus === 'offline'
    ? 'API: Offline'
    : pingMs != null
      ? `API: ${pingMs}ms`
      : pingStatus === 'checking'
        ? 'API: Checking…'
        : 'API: Unconnected';

  return (
    <button
      type="button"
      className={`api-ping-badge tone-${tone}`}
      onClick={onRefreshPing}
      title="Click to measure live Netlify Admin Function latency"
      aria-label={`Server connection status ${label}`}
    >
      <span className="ping-dot" />
      <Activity size={13} />
      <b><span className="ping-prefix">API: </span>{label.replace(/^API:\s*/, '')}</b>
    </button>
  );
}

export default function NetworkResilienceBar({ isOnline, reconnectedAt, onManualSync }) {
  const [showReconnected, setShowReconnected] = useState(false);

  useEffect(() => {
    if (!reconnectedAt) return undefined;
    setShowReconnected(true);
    const timer = window.setTimeout(() => setShowReconnected(false), 4500);
    return () => window.clearTimeout(timer);
  }, [reconnectedAt]);

  if (!isOnline) {
    return (
      <div className="network-banner offline" role="alert">
        <div className="network-banner-copy">
          <WifiOff size={16} />
          <b>Offline Mode: Viewing Cached Data</b>
          <span>Mutating actions (Ban, Delete, Publish, Rollback, Dispatch) are locked until connection returns.</span>
        </div>
      </div>
    );
  }

  if (showReconnected) {
    return (
      <div className="network-banner online" role="status" aria-live="polite">
        <div className="network-banner-copy">
          <Wifi size={16} />
          <b>Connection Restored</b>
          <span>Live server state automatically synchronized.</span>
        </div>
        {onManualSync && (
          <button type="button" className="secondary-btn" onClick={onManualSync}>
            <RefreshCw size={13} /> Sync now
          </button>
        )}
      </div>
    );
  }

  return null;
}
