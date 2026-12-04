import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity, ArrowUpRight, ChevronDown, ChevronRight, Command,
  LayoutDashboard, LockKeyhole, PackageCheck, Play, RefreshCw,
  Gauge, Settings2, ShieldCheck, Smartphone, Sparkles, Users, X, Zap, RotateCcw, BookmarkPlus,
} from 'lucide-react';
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { Metric } from './OperationalViews.jsx';
import { callAdminFunction } from '../lib/admin-api.js';
import { describeLoadError, summarizeAnalytics, summarizeReleases } from '../lib/dashboard-data.js';
import {
  DASHBOARD_WIDGETS, DEFAULT_DASHBOARD_LAYOUT, moveDashboardWidget, normalizeDashboardLayout,
} from '../lib/dashboard-layout.js';

const STORAGE_KEY = 'primeTubeAdminDashboardLayout.v1';
const SAVED_VIEWS_KEY = 'primeTubeAdminSavedViews.v1';
const SETUP_EVENTS = [
  { icon: PackageCheck, tone: 'gold', title: 'Release pipeline awaits verification', detail: 'No APK signature has been verified or release distributed from this console.', time: 'Release' },
  { icon: ShieldCheck, tone: 'green', title: 'Security checks are pending setup', detail: 'Verify the existing Firebase project, Service Account and server-side administrator permissions.', time: 'Security' },
  { icon: Activity, tone: 'blue', title: 'Remote configuration is not verified', detail: 'No Android acknowledgement has confirmed an applied configuration.', time: 'Android' },
  { icon: Users, tone: 'purple', title: 'Admin UID allowlist needs verification', detail: 'Add and verify authorized Firebase UIDs before enabling privileged actions.', time: 'Access' },
];
const CHECKLIST = [
  'Verify Firebase project & app identity',
  'Bind admin accounts to verified UIDs',
  'Verify server-side role checks',
  'Configure and inspect audit logging',
  'Connect Android remote config safely',
];

function readLayout() {
  try { return normalizeDashboardLayout(JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')); }
  catch { return normalizeDashboardLayout(DEFAULT_DASHBOARD_LAYOUT); }
}

const PERIOD_BY_RANGE = { '7 days': '7d', '30 days': '30d', '90 days': '90d' };

export default function DashboardWorkspace({ user, refreshKey = 0, isOnline, pingMs, pingStatus, onNavigate, onRefresh, onOpenCommand }) {
  const [layout, setLayout] = useState(readLayout);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [range, setRange] = useState('7 days');
  const [viewName, setViewName] = useState('');
  const [selectedView, setSelectedView] = useState('');
  const [savedViews, setSavedViews] = useState(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(SAVED_VIEWS_KEY) || '[]');
      return Array.isArray(parsed) ? parsed.filter(item => item && typeof item.name === 'string' && item.layout).slice(0, 12) : [];
    } catch { return []; }
  });
  const [analytics, setAnalytics] = useState({ state: 'loading', data: null, message: '' });
  const [releases, setReleases] = useState({ state: 'loading', data: null, message: '' });
  const [readiness, setReadiness] = useState({ state: 'loading', data: null, message: '' });
  const loadLive = useCallback(async (signal) => {
    if (!user) return;
    setAnalytics(value => ({ ...value, state: 'loading' }));
    setReleases(value => ({ ...value, state: 'loading' }));
    const [a, r, s] = await Promise.allSettled([
      callAdminFunction(user, 'admin-analytics', { query: { period: PERIOD_BY_RANGE[range] || '7d' }, signal }),
      callAdminFunction(user, 'admin-releases', { signal }),
      callAdminFunction(user, 'admin-system-readiness', { signal }),
    ]);
    if (signal?.aborted) return;
    setAnalytics(a.status === 'fulfilled'
      ? { state: 'ready', data: summarizeAnalytics(a.value), message: '' }
      : { state: 'error', data: null, message: describeLoadError(a.reason) });
    setReleases(r.status === 'fulfilled'
      ? { state: 'ready', data: summarizeReleases(r.value), message: '' }
      : { state: 'error', data: null, message: describeLoadError(r.reason) });
    setReadiness(s.status === 'fulfilled'
      ? { state: 'ready', data: s.value, message: '' }
      : { state: 'error', data: null, message: describeLoadError(s.reason) });
  }, [user, range]);
  useEffect(() => {
    const controller = new AbortController();
    loadLive(controller.signal);
    return () => controller.abort();
  }, [loadLive, refreshKey]);
  const visibleWidgets = useMemo(() => new Set(layout.visible), [layout.visible]);

  const updateLayout = (next) => {
    const normalized = normalizeDashboardLayout(next);
    setLayout(normalized);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized)); } catch { /* Preferences remain usable for this session. */ }
  };
  const toggleWidget = (id) => {
    const visible = visibleWidgets.has(id) ? layout.visible.filter(item => item !== id) : [...layout.visible, id];
    updateLayout({ ...layout, visible });
  };
  const moveWidget = (id, direction) => updateLayout({ ...layout, order: moveDashboardWidget(layout.order, id, direction) });
  const resetLayout = () => updateLayout(DEFAULT_DASHBOARD_LAYOUT);
  const saveView = () => {
    const name = viewName.trim().slice(0, 40);
    if (!name) return;
    const next = [...savedViews.filter(item => item.name.toLowerCase() !== name.toLowerCase()), { name, layout }];
    const bounded = next.slice(-12);
    setSavedViews(bounded);
    try { localStorage.setItem(SAVED_VIEWS_KEY, JSON.stringify(bounded)); } catch { /* Current session remains usable. */ }
    setSelectedView(name);
    setViewName('');
  };
  const applySavedView = (name) => {
    setSelectedView(name);
    const match = savedViews.find(item => item.name === name);
    if (match) updateLayout(match.layout);
  };

  const renderWidget = (id) => {
    if (id === 'metrics') return <section className="dashboard-widget metrics-grid" key={id} aria-label="Key metrics">
      <Metric label="Active users (latest day)" value={analytics.state === 'ready' && analytics.data?.available && analytics.data.latest.activeUsers !== null ? analytics.data.latest.activeUsers.toLocaleString() : '—'} change={analytics.state === 'loading' ? 'Loading…' : analytics.state === 'error' ? analytics.message : analytics.data?.available ? `As of ${analytics.data.latest.date}` : 'No analytics received yet'} icon={Users} tone="gold" />
      <Metric label={`Sessions (${range})`} value={analytics.state === 'ready' && analytics.data?.available ? analytics.data.totals.sessions.toLocaleString() : '—'} change={analytics.state === 'ready' && analytics.data?.available ? `${analytics.data.totals.crashes.toLocaleString()} crashes recorded` : analytics.state === 'loading' ? 'Loading…' : 'No data'} icon={Smartphone} tone="blue" />
      <Metric label="Latest release" value={releases.state === 'ready' && releases.data?.available ? `v${releases.data.latest.versionName}` : releases.state === 'loading' ? '…' : 'None registered'} change={releases.state === 'error' ? releases.message : releases.data?.available ? (releases.data.latest.rolloutPercent === null ? 'Rollout unknown' : `${releases.data.latest.rolloutPercent}% rollout`) : 'Register one in Release Manager'} icon={PackageCheck} tone="purple" />
      <Metric label="Platform health" value={isOnline ? (pingMs ? `${pingMs}ms` : 'Connected') : 'Offline'} change="Connection probe only · not full system health" icon={Activity} tone="green" />
    </section>;

    if (id === 'usage') return <section className="panel chart-panel dashboard-widget" key={id}>
      <div className="panel-head"><div><h2>Usage overview</h2><p>{analytics.state === 'ready' && analytics.data?.available ? 'Aggregated daily telemetry from Android ingestion' : analytics.state === 'error' ? analytics.message : analytics.state === 'loading' ? 'Loading telemetry…' : 'Trusted telemetry only · no records received yet'}</p></div><select value={range} onChange={event => setRange(event.target.value)} aria-label="Usage date range"><option>7 days</option><option>30 days</option><option>90 days</option></select></div>
      <div className="chart-legend"><span><i/> {analytics.data?.available ? 'Active users per day' : 'No telemetry available'}</span><small>{range}</small></div>
      <div className="chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={analytics.data?.available ? analytics.data.series : []} margin={{ top: 10, right: 8, left: -22, bottom: 0 }}><defs><linearGradient id="primeUsageFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#a2a2a2" stopOpacity={0.25}/><stop offset="100%" stopColor="#a2a2a2" stopOpacity={0}/></linearGradient></defs><CartesianGrid stroke="#242424" vertical={false}/><XAxis dataKey="date" tick={{ fill: '#777', fontSize: 11 }} axisLine={false} tickLine={false}/><YAxis tick={{ fill: '#777', fontSize: 10 }} axisLine={false} tickLine={false}/><Tooltip contentStyle={{ background: '#171717', border: '1px solid #2f2f2f', borderRadius: 10, color: '#eeeeee' }}/><Area type="monotone" dataKey="activeUsers" stroke="#a2a2a2" strokeWidth={2.5} fill="url(#primeUsageFill)"/></AreaChart></ResponsiveContainer></div>
      <div className="chart-foot"><span><i className="tiny-dot"/> {analytics.data?.available ? `${analytics.data.series.length} day(s) of data` : 'No analytics data received'}</span><span>{analytics.state === 'ready' ? 'Source: daily telemetry aggregates' : analytics.state === 'error' ? 'Live analytics unavailable' : 'Connecting…'}</span></div>
    </section>;

    if (id === 'release') return <section className="panel release-panel dashboard-widget" key={id}>
      <div className="panel-head"><div><h2>Release overview</h2><p>Android distribution status</p></div><button className="text-btn" onClick={() => onNavigate('Release Manager')}>Manage <ChevronRight size={14}/></button></div>
      <div className="release-version"><div className="app-icon"><Play size={18} fill="currentColor"/></div><div><b>PRIME TUBE</b><small>Existing Android application</small></div><span className="version-pill">{releases.state === 'ready' && releases.data?.available ? `v${releases.data.latest.versionName}` : '—'}</span></div>
      <div className="release-progress"><div><span>Rollout</span><b>{releases.state === 'loading' ? 'Loading…' : releases.state === 'error' ? releases.message : releases.data?.available && releases.data.latest.rolloutPercent !== null ? `${releases.data.latest.rolloutPercent}%` : 'No release registered'}</b></div><div className="progress-track"><i style={{ width: `${releases.data?.available && releases.data.latest.rolloutPercent !== null ? releases.data.latest.rolloutPercent : 0}%` }}/></div></div>
      <div className="release-meta"><div><small>Package ID</small><b>app.primetube</b></div><div><small>Registered releases</small><b className="muted">{releases.state === 'ready' ? releases.data.count : '—'}</b></div></div>
      <button className="outline-wide" onClick={() => onNavigate('Build History')}>View build history <ArrowUpRight size={14}/></button>
    </section>;

    if (id === 'activity') return <section className="panel activity-panel dashboard-widget" key={id}>
      <div className="panel-head"><div><h2>Setup & activity</h2><p>Verified setup items requiring attention</p></div><button className="icon-btn" onClick={() => onNavigate('Audit Logs')} aria-label="Open audit logs"><Command size={17}/></button></div>
      <div className="event-list">{SETUP_EVENTS.map((event, index) => <div className="event" key={event.title}><div className={`event-icon ${event.tone}`}><event.icon size={16}/></div><div className="event-copy"><b>{event.title}</b><span>{event.detail}</span></div><small>{event.time}</small></div>)}</div>
    </section>;

    if (id === 'checklist') return <section className="panel checklist-panel dashboard-widget" key={id}>
      <div className="panel-head"><div><h2>System readiness</h2><p>{readiness.state === 'ready' ? 'Live result from the readiness service' : readiness.state === 'error' ? readiness.message : 'Checking…'}</p></div><span className="check-count">{readiness.state === 'ready' ? `${(readiness.data?.checks || []).filter(c => c.ok === true || c.status === 'pass' || c.status === 'ok').length} / ${(readiness.data?.checks || []).length}` : '—'}</span></div>
      {readiness.state === 'ready' ? (readiness.data?.checks || []).map(check => <div className="check-row" key={check.id || check.label || check.name}><span className={(check.ok === true || check.status === 'pass' || check.status === 'ok') ? 'done-check' : 'empty-check'} /><span>{check.label || check.name || check.id}</span>{(check.ok === true || check.status === 'pass' || check.status === 'ok') ? <ShieldCheck size={13} /> : <LockKeyhole size={13} />}</div>) : <p className="config-note">{readiness.state === 'error' ? 'Readiness data is unavailable right now.' : 'Loading readiness…'}</p>}
      <button className="text-btn checklist-link" onClick={() => onNavigate('Security Center')}>Open security setup <ChevronRight size={14}/></button>
    </section>;
    return null;
  };

  return <div className={`prime-command-center dashboard-density-${layout.density}`}>
    <div className="health-strip" role="status"><span className={`hero-status-dot ${pingStatus === 'healthy' || pingStatus === 'slow' ? 'is-reachable' : 'is-unknown'}`} /><div className="health-strip-copy"><b>{!isOnline ? 'Network unavailable' : pingStatus === 'healthy' || pingStatus === 'slow' ? 'Admin API reachable' : pingStatus === 'unreachable' ? 'Admin API unreachable' : 'Checking Admin API'}</b><small>{pingMs ? `Admin health probe ${pingMs} ms` : 'A connection probe is not a full system health check'}</small></div><span className="health-strip-actions"><button className="text-btn" onClick={onOpenCommand}>Open command palette</button><button className="text-btn" onClick={() => onNavigate('Diagnostic Center')}>Run diagnostics</button></span></div>

    <div className="dashboard-toolbar">
      <div><span className="toolbar-kicker">YOUR WORKSPACE</span><b>Overview & operations</b><small>Arrange the information that matters to you.</small></div>
      <div className="dashboard-toolbar-actions"><button className="secondary-btn" onClick={onRefresh}><RefreshCw size={14}/> Refresh</button><button className={`secondary-btn ${preferencesOpen ? 'active' : ''}`} onClick={() => setPreferencesOpen(open => !open)} aria-expanded={preferencesOpen} aria-controls="dashboard-preferences"><Settings2 size={14}/> Customize</button></div>
    </div>

    {preferencesOpen && <section className="dashboard-preferences" id="dashboard-preferences" aria-label="Dashboard preferences">
      <div className="preferences-head"><div><b><LayoutDashboard size={15}/> Personalize dashboard</b><small>Preferences are stored in this browser on this device.</small></div><button className="icon-btn" onClick={() => setPreferencesOpen(false)} aria-label="Close dashboard preferences"><X size={17}/></button></div>
      <div className="preferences-layout"><div className="preferences-widget-list">{layout.order.map((id, index) => { const widget = DASHBOARD_WIDGETS.find(item => item.id === id); if (!widget) return null; return <div className="preferences-widget-row" key={id}><label><input type="checkbox" checked={visibleWidgets.has(id)} onChange={() => toggleWidget(id)}/><span><b>{widget.label}</b><small>{widget.description}</small></span></label><div><button className="icon-btn" disabled={index === 0} onClick={() => moveWidget(id, -1)} aria-label={`Move ${widget.label} up`}><ChevronDown className="move-up-icon" size={15}/></button><button className="icon-btn" disabled={index === layout.order.length - 1} onClick={() => moveWidget(id, 1)} aria-label={`Move ${widget.label} down`}><ChevronDown size={15}/></button></div></div>; })}</div>
        <div className="preferences-side">
          <label className="density-label">Widget density<select value={layout.density} onChange={event => updateLayout({ ...layout, density: event.target.value })}><option value="comfortable">Comfortable</option><option value="compact">Compact</option></select></label>
          <label className="density-label">Saved workspace view<select value={selectedView} onChange={event => applySavedView(event.target.value)}><option value="">Choose saved view…</option>{savedViews.map(view => <option key={view.name} value={view.name}>{view.name}</option>)}</select></label>
          <div className="save-view-control"><input value={viewName} onChange={event => setViewName(event.target.value)} maxLength={40} placeholder="Name this layout" aria-label="Saved view name"/><button className="secondary-btn" onClick={saveView} disabled={!viewName.trim()}><BookmarkPlus size={13}/> Save view</button></div>
          <small className="saved-view-note">Up to 12 named layouts · saved in this browser only.</small>
          <button className="text-btn" onClick={resetLayout}><RotateCcw size={13}/> Restore default layout</button>
        </div></div>
    </section>}

    <div className="setup-banner"><div className="banner-symbol"><Zap size={21}/></div><div className="banner-copy"><b>{analytics.state === 'ready' && analytics.data?.available ? 'Live telemetry is flowing' : 'Your control room is ready for setup'}</b><span>{analytics.state === 'ready' && analytics.data?.available ? 'Metrics below come from server-side aggregates. Missing values are shown as — rather than estimated.' : 'No telemetry has been received yet, or it could not be loaded. Empty or unavailable data is shown honestly; no sample metrics are presented as production data.'}</span></div><button onClick={() => onNavigate('Diagnostic Center')}>Run diagnostics <ChevronRight size={15}/></button></div>

    <div className="dashboard-widget-grid">{layout.order.filter(id => visibleWidgets.has(id)).map(renderWidget)}</div>
    {!layout.visible.some(id => layout.order.includes(id)) && <div className="dashboard-empty"><LayoutDashboard size={24}/><b>Your dashboard is clear</b><span>Choose Customize to add widgets back to this workspace.</span><button className="secondary-btn" onClick={resetLayout}>Restore default widgets</button></div>}
  </div>;
}
