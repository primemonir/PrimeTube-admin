import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Clock3, FileClock, Globe2, RefreshCw, ShieldAlert } from 'lucide-react';
import { callAdminFunction } from '../lib/admin-api.js';

const dateLabel = value => {
  if (!value) return '—';
  const date = typeof value === 'string' || typeof value === 'number' ? new Date(value)
    : value?._seconds ? new Date(value._seconds * 1000)
    : value?.seconds ? new Date(value.seconds * 1000) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleString() : '—';
};

function useDiagnostics(user) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true); setError('');
    try { setData(await callAdminFunction(user, 'admin-diagnostics')); }
    catch (err) { setData(null); setError(err.message || 'Diagnostics are unavailable'); }
    finally { setLoading(false); }
  }, [user]);
  useEffect(() => { load(); }, [load]);
  return { data, loading, error, load };
}

function StatusPill({ status }) {
  const tone = status === 'healthy' || status === 'connected' ? 'online' : status === 'unreachable' || status === 'failed' ? 'offline' : '';
  return <span className={`status-pill ${tone}`}>{String(status || 'unknown').replaceAll('_', ' ')}</span>;
}

export function LiveOperationsView({ user }) {
  const { data, loading, error, load } = useDiagnostics(user);
  const counts = useMemo(() => {
    const list = data?.subsystems || [];
    return { healthy: list.filter(x => x.status === 'healthy').length, degraded: list.filter(x => ['degraded', 'unreachable'].includes(x.status)).length, standby: list.filter(x => x.status === 'standby').length };
  }, [data]);
  return <div className="operations-workspace">
    <section className="panel" style={{padding:22}}>
      <div className="panel-head"><div><div className="eyebrow"><Activity size={13}/> LIVE OPERATIONS</div><h2>Verified subsystem health</h2><p>Each status comes from a server-side probe. Standby means not connected, not healthy.</p></div><button className="secondary-btn" onClick={load} disabled={loading}><RefreshCw size={14}/>{loading ? 'Probing…' : 'Run probe'}</button></div>
      {loading ? <p role="status">Checking connected subsystems…</p> : error ? <div className="auth-error" role="alert">{error}</div> : <>
        <div className="metrics-grid" style={{gridTemplateColumns:'repeat(3,minmax(0,1fr))'}}>
          <div className="metric-card"><div className="metric-top"><span>Healthy</span><CheckCircle2 size={17}/></div><strong>{counts.healthy}</strong><div className="metric-foot">Verified probe success</div></div>
          <div className="metric-card"><div className="metric-top"><span>Degraded</span><AlertTriangle size={17}/></div><strong>{counts.degraded}</strong><div className="metric-foot">Probe failed or degraded</div></div>
          <div className="metric-card"><div className="metric-top"><span>Standby</span><Clock3 size={17}/></div><strong>{counts.standby}</strong><div className="metric-foot">Integration not active</div></div>
        </div>
        <div className="config-info" style={{marginTop:14}}>Firestore probe: {data?.firestoreLatencyMs == null ? 'not measured' : `${data.firestoreLatencyMs} ms`} · Total probe: {data?.totalDurationMs ?? '—'} ms · Generated: {dateLabel(data?.generatedAt)}</div>
        <div className="phase3-workflow-list" style={{marginTop:16}}>{(data?.subsystems || []).map(item => <article className="phase3-workflow-card" key={item.id}><div><h3>{item.name}</h3><p>{item.detail}</p><small>Probe ID: {item.id}</small></div><StatusPill status={item.status}/></article>)}</div>
        {!data?.subsystems?.length && <div className="coming-panel"><h2>No subsystem probe results</h2><p>The server returned no subsystem records. No sample health data is shown.</p></div>}
      </>}
    </section>
    <div className="phase3-note">This page does not show user activity as live unless Android heartbeat ingestion is connected. A successful Firestore probe does not prove FCM, OTA or Android delivery.</div>
  </div>;
}

export function UpstreamTrackerView({ user }) {
  const { data, loading, error, load } = useDiagnostics(user);
  const integrations = (data?.subsystems || []).filter(item => ['remote_config_sync','android_ingestion','ota_release_manager','fcm_push_broadcast'].includes(item.id));
  return <div className="operations-workspace">
    <section className="panel" style={{padding:22}}>
      <div className="panel-head"><div><div className="eyebrow"><Globe2 size={13}/> UPSTREAM INTEGRATIONS</div><h2>Provider & client connection tracker</h2><p>Tracks configured integration boundaries and server-observed states.</p></div><button className="secondary-btn" onClick={load} disabled={loading}><RefreshCw size={14}/>{loading ? 'Checking…' : 'Refresh status'}</button></div>
      {loading ? <p role="status">Checking upstream integrations…</p> : error ? <div className="auth-error" role="alert">{error}</div> : <>
        <div className="phase3-workflow-list">{integrations.map(item => <article className="phase3-workflow-card" key={item.id}><div><h3>{item.name}</h3><p>{item.detail}</p><small>Integration key: {item.id}</small></div><StatusPill status={item.status}/></article>)}</div>
        {!integrations.length && <div className="coming-panel"><h2>No upstream status returned</h2><p>The diagnostics endpoint returned no integration records.</p></div>}
        <div className="config-warning" style={{marginTop:16}}><ShieldAlert size={16}/> Environment configuration is not the same as a successful provider delivery or Android acknowledgement. Check each subsystem's actual state before enabling production traffic.</div>
        <p className="config-note">Last checked: {dateLabel(data?.generatedAt)}</p>
      </>}
    </section>
  </div>;
}

export function BuildHistoryView({ user }) {
  const [releases, setReleases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { const result = await callAdminFunction(user, 'admin-releases'); setReleases(Array.isArray(result.releases) ? result.releases : []); }
    catch (err) { setReleases([]); setError(err.message || 'Release history is unavailable'); }
    finally { setLoading(false); }
  }, [user]);
  useEffect(() => { load(); }, [load]);
  return <div className="operations-workspace">
    <section className="panel" style={{padding:22}}>
      <div className="panel-head"><div><div className="eyebrow"><FileClock size={13}/> BUILD & RELEASE HISTORY</div><h2>Registered release records</h2><p>Server metadata history · latest 50 records · not a CI build log</p></div><button className="secondary-btn" onClick={load} disabled={loading}><RefreshCw size={14}/>{loading ? 'Loading…' : 'Refresh'}</button></div>
      {loading ? <p role="status">Loading release records…</p> : error ? <div className="auth-error" role="alert">{error}</div> : releases.length === 0 ? <div className="coming-panel"><h2>No registered releases</h2><p>No release metadata has been registered. CI provider history is not connected, so no build runs can be displayed yet.</p></div> : <div className="phase3-workflow-list">{releases.map(item => <article className="phase3-workflow-card" key={item.id}><div><h3>{item.versionName || 'Unnamed release'}</h3><p>{item.packageId || 'app.primetube'} · Rollout {Number(item.rolloutPercent || 0)}%</p><small>Created: {dateLabel(item.createdAt)} · SHA-256: {item.sha256 ? `${String(item.sha256).slice(0,12)}…` : 'Not supplied'}</small></div><div className="phase3-workflow-meta"><StatusPill status={item.status || 'unknown'}/><small>Force update: {item.forceUpdate ? 'On' : 'Off'}</small></div></article>)}</div>}
    </section>
    <div className="phase3-note">This page intentionally labels Firestore release registrations as release records. GitHub Actions/CI job IDs, artifact logs, build duration and build provenance are not available until a CI provider integration is configured.</div>
  </div>;
}
