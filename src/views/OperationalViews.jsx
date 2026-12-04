import React, { useRef, useState } from "react";
import { Activity, AlertTriangle, Check, ChevronRight, CircleHelp, Command, Gauge, History, RefreshCw, RotateCcw, Send, ShieldAlert, ShieldCheck, Ban, CheckCircle2, XCircle } from "lucide-react";
import { callAdminFunction } from "../lib/admin-api.js";
import HoldConfirmButton from "../components/HoldConfirmButton.jsx";
import DiagnosticCenterView from "./DiagnosticCenterView.jsx";

export function SecurityCenterModule({ user, mode = "Security Center", onNotice }) {
  // Dispatch only; hooks live in the child views so the hook order never depends on `mode`.
  if (mode === "Diagnostic Center") return <DiagnosticCenterView user={user} onNotice={onNotice} />;
  return <SystemReadinessView user={user} mode={mode} />;
}

function SystemReadinessView({ user, mode }) {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = React.useCallback(async () => {
    setLoading(true); setError('');
    try { setReport(await callAdminFunction(user, 'admin-system-readiness')); }
    catch (err) { setReport(null); setError(err.message || 'Unable to load server readiness'); }
    finally { setLoading(false); }
  }, [user]);
  React.useEffect(() => { load(); }, [load]);
  const labels = {
    firebaseProjectConfigured: 'Firebase project ID configured',
    firebaseProjectMatchesExpected: 'Firebase project matches Prime Tube',
    serviceAccountJsonValid: 'Service Account JSON structure valid',
    serviceAccountProjectMatches: 'Service Account belongs to the correct project',
    adminAllowlistConfigured: 'Admin UID allowlist configured',
    androidIngestionDisabledByDefault: 'Android ingestion remains fail-closed',
    androidAppCheckRequired: 'Android App Check is required',
    androidAppIdConfigured: 'Firebase Android App ID configured',
    firestoreDatabaseAndRegionVerified: 'Existing Firestore database and region verified',
    firestoreTtlPoliciesVerified: 'Firestore TTL policies verified',
    fcmProviderConfigured: 'FCM delivery provider configured',
    androidClientIntegrationVerified: 'Android client integration verified',
    apkSignatureVerificationVerified: 'APK signature verification verified',
    backupRestoreVerified: 'Backup and restore drill verified',
    monitoringAndAlertingVerified: 'Monitoring and alerting verified',
    productionDeploymentVerified: 'Production deployment verified',
  };
  return <div style={{display:'grid',gap:18}}>
    <section className="panel" style={{padding:22}}>
      <div className="panel-head"><div><div className="eyebrow">SECURITY & PRODUCTION GATES</div><h2>{mode === "Security Center" ? "System readiness" : mode === "Live Operations" ? "Live operations health" : "Upstream integration tracker"}</h2><p>Server-side checks only · no secrets are displayed</p></div><button className="secondary-btn" onClick={load} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
      {loading ? <p role="status">Checking server configuration…</p> : error ? <div className="auth-error" role="alert">{error}</div> : <>
        <div className="config-warning" style={{marginBottom:16}}><ShieldAlert size={17}/> This report does not replace a security audit or live integration test. Manual verification gates remain blocked until evidence is recorded.</div>
        <div className="metrics-grid" style={{gridTemplateColumns:'repeat(2,minmax(0,1fr))'}}>
          <Metric label="Production status" value={report?.productionReady ? 'Ready' : 'Blocked'} change={report?.productionReady ? 'All reported gates passed' : `${report?.blockers?.length ?? 0} unresolved gates`} icon={ShieldCheck} tone={report?.productionReady ? 'green' : 'gold'} />
          <Metric label="Last checked" value={report?.generatedAt ? new Date(report.generatedAt).toLocaleTimeString() : '—'} change={report?.generatedAt ? new Date(report.generatedAt).toLocaleDateString() : 'Not checked'} icon={Activity} tone="blue" />
        </div>
        <div style={{display:'grid',gap:9,marginTop:18}}>{Object.entries(report?.checks || {}).map(([key, passed])=><div key={key} className="check-row" style={{padding:'12px 14px',border:'1px solid var(--line-soft)',borderRadius:10,background:'var(--card-inset)'}}><span style={{color:passed?'#8bc9a1':'#a2a2a2'}}>{passed?<Check size={16}/>:<AlertTriangle size={16}/>}</span><span style={{flex:1}}>{labels[key] || key}</span><b style={{fontSize:11,color:passed?'#8bc9a1':'#a2a2a2'}}>{passed?'PASS':'BLOCKED'}</b></div>)}</div>
        <p style={{fontSize:12,color:'var(--text-soft)',marginTop:14}}>Report generated: {report?.generatedAt ? new Date(report.generatedAt).toLocaleString() : '—'} · Environment values are never returned.</p>
      </>}
    </section>
    <section className="panel" style={{padding:22}}><h2>Production rule</h2><p style={{color:'var(--text-soft)',lineHeight:1.6}}>Do not enable Android ingestion, FCM delivery, release distribution or destructive admin actions until their corresponding server, Android and operational checks have been independently verified. A configured variable alone is not proof of a working integration.</p></section>
  </div>;
}

export function ReleaseManagerModule({ user, onNotice, isOffline = false }) {
  const [releases, setReleases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [actionBusyId, setActionBusyId] = useState('');
  const [error, setError] = useState('');
  const [form, setForm] = useState({ versionName: '', sha256: '', signingCertificateSha256: '', downloadUrl: '', rolloutPercent: 0 });
  const load = React.useCallback(async () => {
    setLoading(true); setError('');
    try { const data = await callAdminFunction(user, 'admin-releases'); setReleases(data.releases || []); }
    catch (err) { setError(err.message || 'Unable to load release records'); setReleases([]); }
    finally { setLoading(false); }
  }, [user]);
  React.useEffect(() => { load(); }, [load]);
  const submit = async (event) => {
    event.preventDefault();
    if (isOffline) { onNotice('Offline Mode: Cannot register release while disconnected.'); return; }
    setBusy(true); setError('');
    try {
      const data = await callAdminFunction(user, 'admin-releases', { method: 'POST', body: { ...form, packageId: 'app.primetube', rolloutPercent: Number(form.rolloutPercent) } });
      if (!data.id || data.status !== 'draft_pending_verification') throw new Error('Server did not confirm a release draft');
      setForm({ versionName: '', sha256: '', signingCertificateSha256: '', downloadUrl: '', rolloutPercent: 0 });
      onNotice(`Release metadata saved as draft ${data.id}. Verify SHA-256 hashes below before starting staged rollout.`);
      await load();
    } catch (err) { setError(err.message || 'Unable to save release draft'); }
    finally { setBusy(false); }
  };

  const runReleaseAction = async (id, body, successMsg) => {
    if (isOffline) { onNotice('Offline Mode: Release actions are locked while offline.'); return; }
    setActionBusyId(id);
    try {
      await callAdminFunction(user, 'admin-release-action', { method: 'PATCH', body: { id, ...body } });
      onNotice(successMsg);
      await load();
    } catch (err) {
      onNotice(`Release action failed: ${err.message}`);
    } finally {
      setActionBusyId('');
    }
  };

  const Field = ({ label, name, type = 'text', placeholder = '' }) => <label className="config-field"><span>{label}</span><input required type={type} value={form[name]} placeholder={placeholder} onChange={e=>setForm(v=>({...v,[name]:e.target.value}))}/></label>;
  return <div style={{display:'grid',gap:18}}>
    <section className="panel" style={{padding:22}}>
      <div className="panel-head"><div><h2>OTA Release & Rollback Center</h2><p>Register APK SHA-256 digest, staged rollout (10% / 50% / 100%), Force Update & 1-Click Rollback</p></div><span className="draft-pill">app.primetube</span></div>
      <form onSubmit={submit}>
        <div className="config-grid">
          <Field label="Version name" name="versionName" placeholder="3.1.0" />
          <Field label="APK SHA-256" name="sha256" placeholder="64-character SHA-256" />
          <Field label="Signing certificate SHA-256" name="signingCertificateSha256" placeholder="Preserved release certificate fingerprint" />
          <Field label="GitHub release APK URL (use the github universal APK)" name="downloadUrl" type="url" placeholder="https://github.com/<owner>/<repo>/releases/download/v3.0.0/prime-tube-3.0.0-github-universal.apk" />
          <label className="config-field"><span>Initial rollout percentage (0 / 10 / 25 / 50 / 100)</span><input type="number" min="0" max="100" step="1" value={form.rolloutPercent} onChange={e=>setForm(v=>({...v,rolloutPercent:e.target.value}))}/></label>
        </div>
        <div className="config-warning" style={{marginTop:14}}><ShieldAlert size={17}/> The server stores the hashes supplied here; verify SHA-256 digest and certificate fingerprint before promoting a draft to 10%, 50% or 100% staged rollout.</div>
        {error && <div className="auth-error" role="alert">{error}</div>}
        <div className="config-actions"><button type="button" className="secondary-btn" onClick={load} disabled={loading || busy}><RefreshCw size={14}/> Refresh list</button><button type="submit" className="primary-btn" disabled={busy || isOffline}>{busy?'Saving…':'Save release draft'}</button></div>
      </form>
    </section>
    <section className="panel" style={{padding:22}}><div className="panel-head"><div><h2>Release records & Staged Rollout Controls</h2><p>Server records · Verify SHA-256, promote rollout (10% → 50% → 100%), toggle Force Update or Rollback</p></div></div>
      {loading ? <p>Loading release records…</p> : error ? <p className="auth-error">{error}</p> : releases.length === 0 ? <div className="coming-panel"><h2>No release drafts</h2><p>No release metadata is registered yet. Nothing has been published.</p></div> : <div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse',fontSize:13,textAlign:'left'}}><thead><tr>{['Version','Package','SHA-256','Rollout','Force Update','Status','Controls'].map(x=><th key={x} style={{padding:11,borderBottom:'1px solid var(--line-field)'}}>{x}</th>)}</tr></thead><tbody>{releases.map(r=><tr key={r.id}>
        <td style={{padding:11,borderBottom:'1px solid var(--line-soft)',color:'var(--text-strong)'}}><b>{r.versionName}</b></td>
        <td style={{padding:11,borderBottom:'1px solid var(--line-soft)',color:'var(--text-strong)'}}>{r.packageId}</td>
        <td style={{padding:11,borderBottom:'1px solid var(--line-soft)',color:'var(--text-strong)'}}><code>{(r.sha256 || '').slice(0, 12)}…</code></td>
        <td style={{padding:11,borderBottom:'1px solid var(--line-soft)',color:'var(--text-strong)'}}>{r.rolloutPercent}%</td>
        <td style={{padding:11,borderBottom:'1px solid var(--line-soft)',color:'var(--text-strong)'}}>{r.forceUpdate ? 'REQUIRED' : 'Optional'}</td>
        <td style={{padding:11,borderBottom:'1px solid var(--line-soft)',color:'var(--text-strong)'}}><span className="status-pill">{r.status}</span></td>
        <td style={{padding:11,borderBottom:'1px solid var(--line-soft)',color:'var(--text-strong)'}}>
          <div style={{display:'flex',gap:6,flexWrap:'wrap',alignItems:'center'}}>
            {r.status === 'draft_pending_verification' && (
              <button type="button" className="secondary-btn" disabled={actionBusyId===r.id || isOffline} onClick={()=>runReleaseAction(r.id, { action: 'verify_hashes', sha256: r.sha256, signingCertificateSha256: r.signingCertificateSha256 }, `SHA-256 verified for v${r.versionName}.`)}>
                Verify SHA-256
              </button>
            )}
            {[10, 50, 100].map(pct => (
              <button key={pct} type="button" className="secondary-btn" disabled={actionBusyId===r.id || isOffline || r.status === 'draft_pending_verification'} onClick={()=>runReleaseAction(r.id, { action: 'update_rollout', rolloutPercent: pct }, `Rollout updated to ${pct}% for v${r.versionName}.`)}>
                {pct}%
              </button>
            ))}
            <button type="button" className="secondary-btn" disabled={actionBusyId===r.id || isOffline} onClick={()=>runReleaseAction(r.id, { action: 'toggle_force_update', forceUpdate: !r.forceUpdate }, `Force update ${!r.forceUpdate ? 'enabled' : 'disabled'} for v${r.versionName}.`)}>
              {r.forceUpdate ? 'Disable Force' : 'Force Update'}
            </button>
            <HoldConfirmButton
              label="Hold 3s: Rollback"
              holdingLabel="Rolling back…"
              holdDurationMs={3000}
              disabled={actionBusyId===r.id || isOffline || r.status === 'rolled_back'}
              icon={RotateCcw}
              className="danger-btn"
              onConfirm={()=>runReleaseAction(r.id, { action: 'rollback_release' }, `Release v${r.versionName} rolled back safely.`)}
            />
          </div>
        </td>
      </tr>)}</tbody></table></div>}
    </section>
  </div>;
}

function makeRequestId() {
  return globalThis.crypto?.randomUUID?.().replace(/-/g, "") || `req_${Date.now()}_${Math.random().toString(36).slice(2, 14)}`;
}

export function NotificationModule({ user, onNotice, isOffline = false }) {
  const requestIdRef = useRef(makeRequestId());
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [dispatchBusyId, setDispatchBusyId] = useState('');
  const [error, setError] = useState('');
  const [form, setForm] = useState({ title: '', message: '', audience: 'testers', targetUid: '' });
  const load = React.useCallback(async () => {
    setLoading(true); setError('');
    try { const data = await callAdminFunction(user, 'admin-notifications'); setCampaigns(data.campaigns || []); }
    catch (err) { setError(err.message || 'Unable to load notification drafts'); setCampaigns([]); }
    finally { setLoading(false); }
  }, [user]);
  React.useEffect(() => { load(); }, [load]);
  const submit = async (event) => {
    event.preventDefault();
    if (isOffline) { onNotice('Offline Mode: Cannot save campaign while offline.'); return; }
    setBusy(true); setError('');
    try {
      const data = await callAdminFunction(user, 'admin-notifications', { method: 'POST', body: { title: form.title, message: form.message, audience: form.audience, requestId: requestIdRef.current } });
      if (!data.id || data.status !== 'draft' || data.delivery !== 'not_dispatched') throw new Error('Server did not confirm a non-dispatched draft');
      setForm({ title: '', message: '', audience: 'testers', targetUid: '' });
      requestIdRef.current = makeRequestId();
      onNotice(`Notification draft ${data.id} saved. Use Dispatch below when ready.`);
      await load();
    } catch (err) { setError(err.message || 'Unable to save notification draft'); }
    finally { setBusy(false); }
  };

  const dispatchCampaign = async (campaignId) => {
    if (isOffline) { onNotice('Offline Mode: Dispatch is locked while offline.'); return; }
    setDispatchBusyId(campaignId);
    try {
      const res = await callAdminFunction(user, 'admin-notification-dispatch', {
        method: 'POST',
        body: { id: campaignId, ...(form.targetUid.trim() ? { targetUid: form.targetUid.trim() } : {}) },
      });
      onNotice(`Campaign ${campaignId} status: ${res.delivery}. Target devices: ${res.timeline?.targetDeviceCount ?? 0}.`);
      await load();
    } catch (err) {
      onNotice(`Campaign dispatch failed: ${err.message}`);
    } finally {
      setDispatchBusyId('');
    }
  };

  return <div style={{display:'grid',gap:18}}>
    <section className="panel" style={{padding:22}}><div className="panel-head"><div><h2>Create announcement & FCM broadcast</h2><p>Prepare campaign drafts and track each FCM provider/client state separately</p></div><span className="draft-pill">FCM Pipeline</span></div>
      <form onSubmit={submit} style={{display:'grid',gap:14}}>
        <label className="config-field"><span>Title (1–80 characters)</span><input required maxLength={80} value={form.title} onChange={e=>setForm(v=>({...v,title:e.target.value}))}/></label>
        <label className="config-field"><span>Message (1–500 characters)</span><textarea required maxLength={500} rows={4} value={form.message} onChange={e=>setForm(v=>({...v,message:e.target.value}))}/></label>
        <div className="config-grid">
          <label className="config-field"><span>Audience</span><select value={form.audience} onChange={e=>setForm(v=>({...v,audience:e.target.value}))}><option value="testers">Testers</option><option value="active_30d">Active in 30 days</option><option value="all">All users</option></select></label>
          <label className="config-field"><span>Optional Target Firebase UID (for single-user dispatch)</span><input value={form.targetUid} onChange={e=>setForm(v=>({...v,targetUid:e.target.value}))} placeholder="Leave blank for group audience" /></label>
        </div>
        <div className="config-warning"><ShieldAlert size={17}/> Save creates an audited server-side draft. Dispatch creates a durable queue. Sent, FCM acceptance and Delivered are shown only after provider/client evidence.</div>
        {error && <div className="auth-error" role="alert">{error}</div>}
        <div className="config-actions"><button type="button" className="secondary-btn" onClick={load} disabled={loading || busy}><RefreshCw size={14}/> Refresh drafts</button><button type="submit" className="primary-btn" disabled={busy || isOffline}>{busy?'Saving…':'Save notification draft'}</button></div>
      </form>
    </section>
    <section className="panel" style={{padding:22}}><div className="panel-head"><div><h2>Notification Delivery Timeline (Sent · Delivered · Failed)</h2><p>Server records · explicit delivery state and Android receipt counters</p></div></div>
      {loading ? <p>Loading notification drafts…</p> : campaigns.length === 0 ? <div className="coming-panel"><h2>No notification drafts</h2><p>Nothing has been created or sent.</p></div> : <div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse',fontSize:13,textAlign:'left'}}><thead><tr>{['Title','Audience','Campaign State','FCM State','Queue / Sent / Accepted / Delivered / Failed / Expired','Action'].map(x=><th key={x} style={{padding:11,borderBottom:'1px solid var(--line-field)'}}>{x}</th>)}</tr></thead><tbody>{campaigns.map(c=>{
        const tl = c.timeline || {};
        return <tr key={c.id}>
          <td style={{padding:11,borderBottom:'1px solid var(--line-soft)',color:'var(--text-strong)'}}><b>{c.title}</b></td>
          <td style={{padding:11,borderBottom:'1px solid var(--line-soft)',color:'var(--text-strong)'}}>{c.audience}</td>
          <td style={{padding:11,borderBottom:'1px solid var(--line-soft)',color:'var(--text-strong)'}}>{c.status}</td>
          <td style={{padding:11,borderBottom:'1px solid var(--line-soft)',color:'var(--text-strong)'}}><span className="status-pill">{FCM_STATES.includes(c.delivery) ? fcmStateLabel(c.delivery) : c.status === 'draft' ? 'Draft · not queued' : c.delivery}</span></td>
          <td style={{padding:11,borderBottom:'1px solid var(--line-soft)',color:'var(--text-strong)'}}>
            <div className="timeline-badges">
              <span className="status-pill">Queued: {tl.queuedCount ?? 0}</span>
              <span className="status-pill">Sent to FCM: {tl.sentCount ?? 0}</span>
              <span className="status-pill">Accepted by FCM: {tl.acceptedCount ?? 0}</span>
              <span className="status-pill online">Delivered: {tl.deliveredCount ?? 0}</span>
              <span className="status-pill offline">Failed: {tl.failedCount ?? 0}</span>
              <span className="status-pill">Expired: {tl.expiredCount ?? 0}</span>
            </div>
          </td>
          <td style={{padding:11,borderBottom:'1px solid var(--line-soft)',color:'var(--text-strong)'}}>
            <HoldConfirmButton
              label="Hold 3s: Queue / Dispatch FCM"
              holdingLabel="Dispatching…"
              holdDurationMs={3000}
              disabled={dispatchBusyId === c.id || isOffline || ['sent_to_fcm','accepted_by_fcm','delivered','failed','expired'].includes(c.status)}
              icon={Send}
              className="primary-btn"
              onConfirm={() => dispatchCampaign(c.id)}
            />
          </td>
        </tr>;
      })}</tbody></table></div>}
    </section>
  </div>;
}

export function WorkspaceModule({ active, onNavigate }) {
  const isHelp = active === "Help & Runbooks";
  return <div className="workspace-module-grid">
    <section className="panel workspace-module-main"><div className="eyebrow"><Command size={13}/> ADMIN WORKSPACE</div><h2>{active}</h2><p>{isHelp ? "Practical operating guidance for the Prime Tube control center." : "This workspace is available as a controlled operational surface. Live actions remain disabled until the required integration and evidence are verified."}</p>
      {isHelp ? <div className="runbook-list"><article><b>01 · Secure administrator access</b><span>Use Firebase UID allowlisting and server-side role permissions. Never place Service Account credentials in browser code.</span><button onClick={()=>onNavigate("Security Center")}>Open Security Center <ChevronRight size={14}/></button></article><article><b>02 · Review user and support activity</b><span>Use bounded server queries, inspect only the fields required for the task, and keep sensitive user data out of exports and screenshots.</span><button onClick={()=>onNavigate("Users")}>Open Users <ChevronRight size={14}/></button></article><article><b>03 · Prepare a safe release</b><span>Register release metadata as a draft. Verify APK digest and signing certificate before any distribution workflow is enabled.</span><button onClick={()=>onNavigate("Release Manager")}>Open Release Manager <ChevronRight size={14}/></button></article><article><b>04 · Notification safety</b><span>Drafts are not deliveries. Dispatch requires FCM integration, opt-out enforcement, idempotency and delivery receipts.</span><button onClick={()=>onNavigate("Announcements")}>Open Announcements <ChevronRight size={14}/></button></article><article><b>05 · Android acknowledgement</b><span>Published configuration is not applied configuration. Confirm Received and Applied only from a verified Android acknowledgement.</span><button onClick={()=>onNavigate("Remote Commands")}>Open Remote Commands <ChevronRight size={14}/></button></article><article><b>06 · AI and knowledge governance</b><span>Only published, approved internal sources may ground assistant answers. Provider generation requires explicit data-processing approval and remains tool-free.</span><button onClick={()=>onNavigate("Knowledge Base")}>Open Knowledge Base <ChevronRight size={14}/></button></article><article><b>07 · Automation approval</b><span>Creators cannot approve their own workflow. Approval records a decision only; scheduler and execution workers remain disabled.</span><button onClick={()=>onNavigate("Automation Center")}>Open Automation Center <ChevronRight size={14}/></button></article><article><b>08 · Incident and recovery</b><span>Preserve audit evidence, verify backup/restore evidence and do not claim recovery until a controlled restore drill succeeds.</span><button onClick={()=>onNavigate("Security Center")}>Open Security Center <ChevronRight size={14}/></button></article></div> : <><div className="config-warning"><ShieldAlert size={17}/> No live mutation is available from this page. The system will not report success without server confirmation.</div><div className="workspace-shortcuts"><button onClick={()=>onNavigate("Security Center")}><ShieldCheck size={17}/> Security & readiness</button><button onClick={()=>onNavigate("Diagnostic Center")}><Activity size={17}/> Diagnostic Center</button><button onClick={()=>onNavigate("Audit Logs")}><History size={17}/> Audit history</button><button onClick={()=>onNavigate("Help & Runbooks")}><CircleHelp size={17}/> Operating runbooks</button></div></>}
    </section>
    <aside className="panel workspace-module-side"><div className="side-icon"><Gauge size={20}/></div><h3>Operational guardrails</h3><ul><li>Read-only by default</li><li>Server-side authorization</li><li>Bounded data retrieval</li><li>Audit privileged changes</li><li>Never fabricate success</li></ul><small>Target operating scale: 100–500 users. Scale further only after measured load and cost review.</small></aside>
  </div>;
}

export function Metric({label,value,change,icon:Icon,tone}) {
  return <section className="metric-card"><div className="metric-top"><span>{label}</span><div className={`metric-icon ${tone}`}><Icon size={17}/></div></div><strong>{value}</strong><div className="metric-foot"><span>{change}</span></div></section>;
}


const REMOTE_STATES = ['draft', 'published', 'pending', 'received', 'confirmed', 'rejected', 'timed_out', 'cancelled'];
const FCM_STATES = ['queued', 'sent_to_fcm', 'accepted_by_fcm', 'delivered', 'failed', 'expired'];
const fcmStateLabel = state => ({
  queued: 'Queued', sent_to_fcm: 'Sent to FCM', accepted_by_fcm: 'Accepted by FCM',
  delivered: 'Delivered', failed: 'Failed', expired: 'Expired',
}[state] || state);

export function RemoteCommandsModule({ user, onNotice, isOffline = false }) {
  const [commands, setCommands] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const load = React.useCallback(async () => {
    setLoading(true); setError('');
    try {
      const data = await callAdminFunction(user, 'admin-remote-sync');
      setCommands(data.commands || []);
    } catch (err) { setCommands([]); setError(err.message || 'Unable to load remote command states'); }
    finally { setLoading(false); }
  }, [user]);
  React.useEffect(() => { load(); }, [load]);
  const cancel = async id => {
    if (isOffline) { onNotice('Offline: remote command cancellation is unavailable.'); return; }
    setBusyId(id);
    try {
      const result = await callAdminFunction(user, 'admin-remote-sync', { method: 'PATCH', body: { id, action: 'cancel' } });
      if (result.status !== 'cancelled') throw new Error('Server did not confirm cancellation');
      onNotice(`Remote command ${id} cancelled.`);
      await load();
    } catch (err) { onNotice(`Cancellation failed: ${err.message}`); }
    finally { setBusyId(''); }
  };
  const stateLabel = state => ({ published: 'Published · backend accepted', pending: 'Pending · waiting for Android fetch', received: 'Received · Android fetched', confirmed: 'Confirmed / Applied', rejected: 'Rejected by Android', timed_out: 'Timed out', cancelled: 'Cancelled', draft: 'Draft · not submitted' }[state] || state || 'Unknown');
  return <div style={{display:'grid',gap:18}}>
    <section className="panel" style={{padding:22}}>
      <div className="panel-head"><div><div className="eyebrow">REMOTE COMMANDS</div><h2>Remote command lifecycle</h2><p>Backend acceptance, Android fetch and Android application are independent events.</p></div><button className="secondary-btn" onClick={load} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
      <div className="timeline-badges">{REMOTE_STATES.map(state=><span className="status-pill" key={state}>{stateLabel(state)}</span>)}</div>
      <div className="config-warning" style={{marginTop:14}}>Draft means the current configuration is not yet submitted; the draft remains local until publication. Published means the backend accepted the version; Pending means Android has not fetched it. Only an Android applied acknowledgement becomes Confirmed / Applied.</div>
    </section>
    <section className="panel" style={{padding:22}}>
      <div className="panel-head"><div><h2>Command records</h2><p>Real server records only · no simulated device acknowledgements</p></div></div>
      {loading ? <p>Loading command records…</p> : error ? <div className="auth-error" role="alert">{error}</div> : commands.length === 0 ? <div className="coming-panel"><h2>No remote commands</h2><p>No published remote command records were returned by the backend.</p></div> : <div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse',fontSize:13,textAlign:'left'}}><thead><tr>{['Command','Version','Backend state','Android state','Received / Applied / Rejected','Last acknowledgement','Action'].map(x=><th key={x} style={{padding:11,borderBottom:'1px solid var(--line-field)'}}>{x}</th>)}</tr></thead><tbody>{commands.map(c=><tr key={c.id}>
        <td style={{padding:11,borderBottom:'1px solid var(--line-soft)'}}><b>{c.id}</b><small style={{display:'block',color:'var(--text-soft)'}}>{c.type}</small></td>
        <td style={{padding:11,borderBottom:'1px solid var(--line-soft)'}}>{c.version ?? '—'}</td>
        <td style={{padding:11,borderBottom:'1px solid var(--line-soft)'}}><span className="status-pill">{stateLabel(c.backendState || c.status)}</span></td>
        <td style={{padding:11,borderBottom:'1px solid var(--line-soft)'}}><span className="status-pill">{stateLabel(c.androidState || c.deliveryState || 'pending')}</span></td>
        <td style={{padding:11,borderBottom:'1px solid var(--line-soft)'}}>{c.receivedCount ?? 0} / {c.appliedCount ?? 0} / {c.rejectedCount ?? 0}</td>
        <td style={{padding:11,borderBottom:'1px solid var(--line-soft)'}}>{c.lastAckAt ? new Date(c.lastAckAt).toLocaleString() : 'No Android acknowledgement'}</td>
        <td style={{padding:11,borderBottom:'1px solid var(--line-soft)'}}><button className="danger-btn" disabled={isOffline || busyId===c.id || !['draft','published'].includes(c.backendState || c.status) || !['draft','pending'].includes(c.androidState) || Number(c.receivedCount || 0) > 0} onClick={()=>cancel(c.id)}><Ban size={13}/> {busyId===c.id?'Cancelling…':'Cancel'}</button></td>
      </tr>)}</tbody></table></div>}
    </section>
  </div>;
}

export function AiGovernanceModule({ user, onNotice, isOffline = false }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const load = React.useCallback(async () => {
    setLoading(true); setError('');
    try { const data = await callAdminFunction(user, 'admin-ai-governance'); setItems(data.recommendations || []); }
    catch (err) { setItems([]); setError(err.message || 'Unable to load AI recommendations'); }
    finally { setLoading(false); }
  }, [user]);
  React.useEffect(() => { load(); }, [load]);
  const decide = async (id, decision) => {
    if (isOffline) { onNotice('Offline: approval decisions are unavailable.'); return; }
    setBusyId(id);
    try {
      const result = await callAdminFunction(user, 'admin-ai-governance', { method: 'PATCH', body: { id, decision } });
      if (result.executionStatus !== 'not_authorized') throw new Error('Unexpected execution authorization state');
      onNotice(`Human decision recorded: ${decision}. No action was executed.`);
      await load();
    } catch (err) { onNotice(`Approval decision failed: ${err.message}`); }
    finally { setBusyId(''); }
  };
  return <div style={{display:'grid',gap:18}}>
    <section className="panel" style={{padding:22}}>
      <div className="panel-head"><div><div className="eyebrow">AI GOVERNANCE</div><h2>AI recommendation governance</h2><p>Recommendations are read-only. Human decisions are audited; approval never runs an action.</p></div><button className="secondary-btn" onClick={load} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
      <div className="config-warning"><ShieldAlert size={17}/> Approvals record consent only — nothing executes automatically. Any operational execution requires a separate, explicitly authorized workflow.</div>
    </section>
    <section className="panel" style={{padding:22}}>
      <div className="panel-head"><div><h2>Recommendations</h2><p>Server-provided recommendations only · no illustrative AI output</p></div></div>
      {loading ? <p>Loading recommendations…</p> : error ? <div className="auth-error" role="alert">{error}</div> : items.length===0 ? <div className="coming-panel"><h2>No AI recommendations</h2><p>The AI recommendation producer is not connected or has not stored any recommendations. No sample recommendation is shown.</p></div> : <div style={{display:'grid',gap:12}}>{items.map(item=><article key={item.id} className="panel" style={{padding:16,border:'1px solid var(--line-field)'}}>
        <div className="panel-head"><div><h3>{item.action}</h3><p>{item.explanation}</p></div><span className="status-pill">{item.approvalStatus || 'awaiting_review'}</span></div>
        <p><b>Evidence:</b> {item.sourceWindow || 'Not supplied'}</p><p><b>Impact:</b> {item.impact || 'Not supplied'}</p><p><b>Confidence:</b> {Number.isFinite(Number(item.confidence)) ? `${Math.round(Number(item.confidence)*100)}%` : '—'}</p>
        <p><b>Dry run:</b> {item.dryRun?.status || 'not_run'} · {item.dryRun?.summary || 'No dry-run summary'}</p><p><b>Required approver:</b> {item.requiredApprover || 'super_admin'} · <b>Expires:</b> {item.expiresAt ? new Date(item.expiresAt).toLocaleString() : 'Not supplied'}</p>
        <p><b>Execution:</b> {item.executionStatus === 'not_authorized' || !item.executionStatus ? 'Not authorized' : item.executionStatus} · Auto-execute: No</p>
        <div className="config-actions"><button className="secondary-btn" disabled={isOffline || busyId===item.id || item.approvalStatus==='approved'} onClick={()=>decide(item.id,'approved')}><CheckCircle2 size={14}/> Human approve</button><button className="danger-btn" disabled={isOffline || busyId===item.id || item.approvalStatus==='rejected'} onClick={()=>decide(item.id,'rejected')}><XCircle size={14}/> Reject</button></div>
      </article>)}</div>}
    </section>
  </div>;
}
