import React, { useCallback, useEffect, useState } from 'react';
import { Activity, AlertTriangle, Check, Cpu, RefreshCw, ShieldAlert, ShieldCheck, Smartphone } from 'lucide-react';
import { callAdminFunction } from '../lib/admin-api.js';
import ShimmerSkeleton from '../components/ShimmerSkeleton.jsx';

export default function DiagnosticCenterView({ user, onNotice }) {
  const [diag, setDiag] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const runProbe = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      const data = await callAdminFunction(user, 'admin-diagnostics');
      setDiag(data);
    } catch (err) {
      setError(err.message || 'Unable to execute live diagnostic probe');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    runProbe();
  }, [runProbe]);

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <section className="panel" style={{ padding: 22 }}>
        <div className="panel-head">
          <div>
            <div className="eyebrow"><Cpu size={13} /> LIVE SYSTEM DIAGNOSTICS</div>
            <h2>Diagnostic Center</h2>
            <p>Real-time health probes across Firebase Auth, Firestore indexes, Remote Config ACK, Android Ingestion, OTA & FCM</p>
          </div>
          <button type="button" className="secondary-btn" onClick={runProbe} disabled={loading}>
            <RefreshCw size={14} /> {loading ? 'Probing…' : 'Run Diagnostic Probe'}
          </button>
        </div>

        {loading ? (
          <ShimmerSkeleton rows={5} label="Running diagnostic probes…" />
        ) : error ? (
          <div className="auth-error" role="alert">{error}</div>
        ) : (
          <>
            <div className="metrics-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', marginBottom: 18 }}>
              <div className="metric-card">
                <div className="metric-top"><span>Firestore Probe Latency</span><div className="metric-icon green"><Activity size={17} /></div></div>
                <strong>{diag?.firestoreLatencyMs != null ? `${diag.firestoreLatencyMs} ms` : '—'}</strong>
                <div className="metric-foot"><span>Total probe duration: {diag?.totalDurationMs ?? '—'} ms</span></div>
              </div>
              <div className="metric-card">
                <div className="metric-top"><span>Subsystems Monitored</span><div className="metric-icon blue"><Cpu size={17} /></div></div>
                <strong>{diag?.subsystems?.length || 0} Services</strong>
                <div className="metric-foot"><span>Zero-trust server verification</span></div>
              </div>
              <div className="metric-card">
                <div className="metric-top"><span>Production Blockers</span><div className="metric-icon gold"><ShieldCheck size={17} /></div></div>
                <strong>{diag?.readiness?.blockers?.length ?? 0} Gates</strong>
                <div className="metric-foot"><span>{diag?.readiness?.productionReady ? 'All gates verified' : 'Fail-closed safeguards active'}</span></div>
              </div>
            </div>

            <div style={{ display: 'grid', gap: 10 }}>
              {(diag?.subsystems || []).map(sub => {
                const isHealthy = sub.status === 'healthy';
                const isStandby = sub.status === 'standby';
                return (
                  <div key={sub.id} className="check-row" style={{ padding: '14px 16px', border: '1px solid var(--line-soft)', borderRadius: 10, background: 'var(--card-inset)' }}>
                    <span style={{ color: isHealthy ? '#10B981' : isStandby ? '#a2a2a2' : '#EF4444' }}>
                      {isHealthy ? <Check size={16} /> : <AlertTriangle size={16} />}
                    </span>
                    <div style={{ flex: 1 }}>
                      <b style={{ display: 'block', fontSize: 14 }}>{sub.name}</b>
                      <small style={{ color: 'var(--text-soft)' }}>{sub.detail}</small>
                    </div>
                    <span className={`status-pill ${isHealthy ? 'online' : 'offline'}`} style={{ textTransform: 'uppercase', fontSize: 11 }}>
                      {sub.status}
                    </span>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      <section className="panel" style={{ padding: 22 }}>
        <div className="panel-head">
          <div>
            <h2><Smartphone size={17} /> Modular Android Integration Kit</h2>
            <p>Four Kotlin modules: HeartbeatSender, RemoteConfigClient, ConfigAcknowledgement and ForceLogoutListener.</p>
          </div>
          <button type="button" className="secondary-btn" onClick={() => onNotice?.('Android Integration Kit: see android-client/ plus Firebase Setup, App Check, Android Permissions and Privacy Consent guides. Template only; not yet compiled into the Android app.')}>
            Verify Kit Location
          </button>
        </div>
        <div className="config-info">
          <ShieldAlert size={16} /> This is a modular source template. It has not been compiled against the existing Android Gradle project or shipped in an APK. FCM token registration and client delivery receipts are not yet wired into the Android app.
        </div>
      </section>
    </div>
  );
}
