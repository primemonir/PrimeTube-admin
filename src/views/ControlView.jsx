import React, { useState } from "react";
import { Image, RotateCcw, Save, ShieldAlert, ShieldCheck, SlidersHorizontal, History, RefreshCw, Radio, X } from "lucide-react";
import { callAdminFunction } from "../lib/admin-api.js";
import ConfigDiffViewer from "../components/ConfigDiffViewer.jsx";
import { computeConfigDiff } from "../lib/config-diff.js";
import HoldConfirmButton from "../components/HoldConfirmButton.jsx";

export function ConfigurationModule({ active, config, setConfig, navMode, setNavMode, onNotice, user, isOffline = false, uiTheme = "dark", setUiTheme }) {
  const [draftSaved, setDraftSaved] = useState(false);
  const [draftRequestId, setDraftRequestId] = useState(() => { try { return localStorage.getItem("primeTubeAdminDraftRequestId") || ""; } catch { return ""; } });
  const [draftBackendSaved, setDraftBackendSaved] = useState(false);
  const [remoteState, setRemoteState] = useState(null);
  const [remoteHistory, setRemoteHistory] = useState({ currentConfig: null, versions: [] });
  const [remoteBusy, setRemoteBusy] = useState(false);
  const [publishConfirm, setPublishConfirm] = useState(false);
  const [diffOpen, setDiffOpen] = useState(false);

  const loadRemoteState = React.useCallback(async () => {
    if (!user) return;
    try {
      const [stateData, historyData] = await Promise.all([
        callAdminFunction(user, "admin-config-state"),
        callAdminFunction(user, "admin-config-history").catch(() => ({ currentConfig: null, versions: [] })),
      ]);
      setRemoteState(stateData);
      setRemoteHistory(historyData);
    } catch (error) {
      onNotice(`Android sync state unavailable: ${error.message}`);
    }
  }, [user, onNotice]);

  React.useEffect(() => { if (active !== "App Settings") loadRemoteState(); }, [active, loadRemoteState]);
  React.useEffect(() => {
    if (!user || active === "App Settings") return undefined;
    const timer = window.setInterval(() => {
      callAdminFunction(user, "admin-config-state").then(setRemoteState).catch(() => {});
    }, 15000);
    return () => window.clearInterval(timer);
  }, [user, active]);

  const publishConfig = async () => {
    if (!draftRequestId || !draftBackendSaved || !draftSaved) { onNotice("Save the current configuration as a backend Draft before publishing. If you edited it, save the draft again."); return; }
    if (isOffline) {
      onNotice("Offline Mode: Cannot publish configuration while disconnected.");
      return;
    }
    setRemoteBusy(true);
    try {
      const expectedVersion = Number(remoteState?.version || 0);
      const requestId = draftRequestId || globalThis.crypto?.randomUUID?.().replace(/-/g, "") || `cfg${Date.now()}${Math.random().toString(36).slice(2,12)}`;
      const publishable = config;
      const result = await callAdminFunction(user, "admin-config-publish", { method: "POST", body: { config: publishable, expectedVersion, requestId } });
      if (!result.version || result.backendState !== "published" || !["published", "received", "confirmed", "rejected"].includes(result.status) || !["pending", "received", "confirmed", "rejected"].includes(result.androidState)) throw new Error("Server did not confirm the pending configuration version");
      setRemoteState({ exists: true, version: result.version, versionId: result.versionId, status: result.status, backendState: result.backendState, androidState: result.androidState });
      setDraftRequestId("");
      setDraftBackendSaved(false);
      setDraftSaved(false);
      try { localStorage.removeItem("primeTubeAdminDraftRequestId"); } catch {}
      onNotice(result.androidState === "confirmed" ? `Configuration version ${result.version} is confirmed/applied by Android.` : result.androidState === "rejected" ? `Configuration version ${result.version} was rejected by Android.` : result.androidState === "received" ? `Configuration version ${result.version} was fetched by Android; application is not yet confirmed.` : `Configuration version ${result.version} was accepted by the backend. Android fetch is pending.`);
      setPublishConfirm(false);
      await loadRemoteState();
    } catch (error) { onNotice(`Configuration publish failed: ${error.message}`); }
    finally { setRemoteBusy(false); }
  };

  const rollbackToVersion = async (targetVersion) => {
    if (isOffline || !targetVersion?.versionId) return;
    setRemoteBusy(true);
    try {
      const requestId = globalThis.crypto?.randomUUID?.().replace(/-/g, "") || `rb_${Date.now()}_${Math.random().toString(36).slice(2,10)}`;
      const draft = await callAdminFunction(user, "admin-config-rollback", {
        method: "POST",
        body: { targetVersionId: targetVersion.versionId, requestId },
      });
      if (draft.status !== "draft" || draft.backendState !== "draft" || !draft.config) throw new Error("Server did not create a rollback Draft");
      setConfig(draft.config);
      setDraftRequestId(requestId);
      setDraftSaved(true);
      setDraftBackendSaved(true);
      try { localStorage.setItem("primeTubeAdminDraftRequestId", requestId); } catch {}
      const published = await callAdminFunction(user, "admin-config-publish", {
        method: "POST",
        body: { config: draft.config, expectedVersion: draft.expectedVersion, requestId },
      });
      if (published.backendState !== "published") throw new Error("Rollback Draft was saved but backend publication was not confirmed");
      setRemoteState({
        exists: true, version: published.version, versionId: published.versionId,
        status: published.androidState || "pending", backendState: published.backendState,
        androidState: published.androidState || "pending",
      });
      setDraftRequestId("");
      setDraftSaved(false);
      setDraftBackendSaved(false);
      try { localStorage.removeItem("primeTubeAdminDraftRequestId"); } catch {}
      onNotice(published.androidState === "confirmed"
        ? `Rollback to v${draft.restoredVersion} is confirmed/applied.`
        : `Rollback to v${draft.restoredVersion} was accepted by backend; Android fetch and applied acknowledgement are pending.`);
      await loadRemoteState();
    } catch (error) {
      onNotice(`Configuration rollback failed: ${error.message}. If a Draft was created, it remains visible in Remote Commands and is not yet applied.`);
    } finally {
      setRemoteBusy(false);
    }
  };

  const update = (key, value) => { setConfig(c => ({ ...c, [key]: value })); setDraftSaved(false); setDraftBackendSaved(false); };
  const saveDraft = async () => {
    const name = config.branding?.appName?.trim() || "";
    const hex = /^#[0-9A-Fa-f]{6}$/;
    if (active === "Branding Studio" && (!name || name.length > 40 || !hex.test(config.branding?.primary || "") || !hex.test(config.branding?.secondary || ""))) {
      onNotice("Draft not saved: app name must be 1–40 characters and both colors must be valid #RRGGBB values.");
      return;
    }
    const mandatory = ["Subscriptions", "Library"];
    if (active === "Navigation Studio" && mandatory.some(item => !(config.nav?.locked || []).includes(item) || !(config.nav?.defaults || []).includes(item) || !(config.nav?.user || []).includes(item))) {
      onNotice("Draft not saved: Subscriptions and Library must remain locked, enabled by default and visible to users.");
      return;
    }
    const entry = { id: `draft-${Date.now()}`, section: active, at: new Date().toISOString(), status: "Draft" };
    const existingExpiry = Number(config.maintenance?.expiresAt || 0);
    const next = {
      ...config,
      maintenance: {
        ...config.maintenance,
        ...(config.maintenance?.enabled ? { expiresAt: existingExpiry > Date.now() ? existingExpiry : Date.now() + 24 * 60 * 60 * 1000 } : {}),
      },
      history: [entry, ...(config.history || [])].slice(0, 30),
    };
    setConfig(next);
    try { localStorage.setItem("primeTubeAdminConfigDraft", JSON.stringify(next)); } catch {}
    setDraftSaved(true);
    setDraftBackendSaved(false);
    if (active === "App Settings") { onNotice("Admin Console preferences saved on this browser only. Android app settings are managed separately in the remote configuration workspaces."); return; }
    if (isOffline) {
      onNotice("Draft saved locally only. Reconnect to save the backend Draft state.");
      return;
    }
    const requestId = draftRequestId || globalThis.crypto?.randomUUID?.().replace(/-/g, "") || `cfg${Date.now()}${Math.random().toString(36).slice(2,12)}`;
    setDraftRequestId(requestId);
    try { localStorage.setItem("primeTubeAdminDraftRequestId", requestId); } catch {}
    try {
      const result = await callAdminFunction(user, "admin-config-draft", { method: "POST", body: { config: next, requestId, section: active } });
      if (result.status !== "draft" || result.backendState !== "draft") throw new Error("Backend did not confirm Draft state");
      setDraftBackendSaved(true);
      onNotice(`Backend Draft ${requestId} saved. It is not published to Android.`);
      await loadRemoteState();
    } catch (error) {
      setDraftBackendSaved(false);
      onNotice(`Draft saved locally, but backend Draft failed: ${error.message}`);
    }
  };
  const resetDraft = () => {
    const defaults = {
      "App Settings": { theme: "dark", accent: "gold", density: "comfortable", radius: "medium", motion: true },
      "Navigation Studio": { nav: { user: ["Home", "Shorts", "Music", "Subscriptions", "Library", "Search", "Explore", "Downloads"], defaults: ["Home", "Shorts", "Music", "Subscriptions", "Library", "Search", "Explore", "Downloads"], locked: ["Subscriptions", "Library"] } },
      "Branding Studio": { branding: { appName: "Prime Tube", tagline: "Your entertainment, your way", primary: "#a2a2a2", secondary: "#111111" } },
      "Feature Flags": { flags: { shorts: true, music: true, downloads: true, explore: true, newPlayer: false } },
      "Maintenance Mode": { maintenance: { enabled: false, message: "We are improving Prime Tube. Please check back soon.", allowAdmins: true } },
      "Configuration History": { history: [] },
    };
    const section = defaults[active];
    if (!section) return;
    setConfig(current => {
      const next = { ...current, ...section };
      try { localStorage.setItem("primeTubeAdminConfigDraft", JSON.stringify(next)); } catch {}
      return next;
    });
    setDraftSaved(false); setDraftBackendSaved(false);
    if (active !== "App Settings") { setDraftRequestId(""); try { localStorage.removeItem("primeTubeAdminDraftRequestId"); } catch {} }
    if (active === "App Settings") setUiTheme?.("dark");
    onNotice(`${active} local draft reset to its safe defaults. Existing server history was not deleted.`);
  };
  const Toggle = ({ checked, onChange, label, detail }) => <label className="config-toggle"><span><b>{label}</b>{detail && <small>{detail}</small>}</span><input type="checkbox" checked={!!checked} onChange={e=>onChange(e.target.checked)} /><i/></label>;
  const Field = ({ label, value, onChange, placeholder }) => <label className="config-field"><span>{label}</span><input value={value} placeholder={placeholder || ""} onChange={e=>onChange(e.target.value)} /></label>;
  const navItems = ["Home", "Shorts", "Music", "Subscriptions", "Library", "Search", "Explore", "Downloads"];
  const nav = config.nav || {};
  const current = Array.isArray(nav[navMode]) ? nav[navMode] : [];
  const historyList = Array.isArray(config.history) ? config.history : [];
  const setNav = (next) => update("nav", { ...nav, [navMode]: next });

  return <div className="config-layout">
    <section className="panel config-main">
      <div className="config-title"><div><div className="eyebrow"><SlidersHorizontal size={13}/> CONTROL PLANE / CONFIGURATION</div><h2>{active === "App Settings" ? "Admin Console Preferences" : active}</h2><p>{active === "App Settings" ? "These preferences change this Admin Dashboard only. They are saved locally in this browser and do not change the PRIME TUBE Android application." : "Prepare configuration changes, inspect Red/Green diffs, save a local draft, or publish a versioned server command. Android application is only confirmed after a signed-in App Check-protected client acknowledgement."}</p></div>{active === "App Settings" && <span className="draft-pill">Local preferences</span>}</div>
      {active === "App Settings" && <>
        <h3>Admin panel preferences</h3><div className="config-grid">
          <label className="config-field"><span>Appearance</span><select value={uiTheme} onChange={e=>{ update("theme",e.target.value); setUiTheme?.(e.target.value); }}><option value="dark">Dark</option><option value="light">Light</option></select></label>
          <label className="config-field"><span>Accent preset</span><select value={config.accent} onChange={e=>update("accent",e.target.value)}><option value="gold">Prime Gold</option><option value="blue">Ocean Blue</option><option value="violet">Royal Violet</option><option value="emerald">Emerald</option></select></label>
          <label className="config-field"><span>Interface density</span><select value={config.density} onChange={e=>update("density",e.target.value)}><option value="comfortable">Comfortable</option><option value="compact">Compact</option><option value="spacious">Spacious</option></select></label>
          <label className="config-field"><span>Corner radius</span><select value={config.radius} onChange={e=>update("radius",e.target.value)}><option value="small">Small</option><option value="medium">Medium</option><option value="large">Large</option></select></label>
        </div><Toggle checked={config.motion} onChange={v=>update("motion",v)} label="Motion & transitions" detail="Allow subtle interface animations and reduced-motion aware transitions." />
      </>}
      {active === "Navigation Studio" && <>
        <h3>Android bottom navigation policy</h3><p className="config-note">The current Android source has eight tabs. Subscriptions and Library are mandatory and cannot be hidden.</p>
        <div className="segmented">{[["user","User Controls"],["defaults","Admin Defaults"],["locked","Admin Locked"]].map(([v,l])=><button className={navMode===v?"selected":""} onClick={()=>setNavMode(v)} key={v}>{l}</button>)}</div>
        <div className="nav-policy-list">{navItems.map((item,i)=>{const mandatory=nav.locked?.includes(item);const enabled=current.includes(item);return <div className="nav-policy-row" key={item}><span className="drag-handle">{i+1}</span><b>{item}</b><small>{mandatory?"Mandatory system tab":navMode==="locked"?"Locked by admin policy":"Visibility policy"}</small><input type="checkbox" checked={enabled} disabled={mandatory || navMode==="locked"} onChange={e=>setNav(e.target.checked?[...current,item]:current.filter(x=>x!==item))}/></div>})}</div>
        <div className="config-info"><ShieldCheck size={16}/> Locked tabs override user preferences. User Controls define what users may customize; Admin Defaults define initial settings for new installs.</div>
      </>}
      {active === "Branding Studio" && <>
        <h3>Application identity</h3><div className="config-grid"><Field label="App display name" value={config.branding?.appName||""} onChange={v=>update("branding",{...config.branding,appName:v})}/><Field label="Tagline" value={config.branding?.tagline||""} onChange={v=>update("branding",{...config.branding,tagline:v})}/><label className="config-field"><span>Primary color</span><span className="color-field"><input type="color" value={/^#[0-9a-fA-F]{6}$/.test(config.branding?.primary||"") ? config.branding.primary : "#2563EB"} onChange={e=>update("branding",{...config.branding,primary:e.target.value})} aria-label="Pick primary color" /><input value={config.branding?.primary||""} onChange={e=>update("branding",{...config.branding,primary:e.target.value})} placeholder="#2563EB" aria-label="Primary color hex" /></span></label><label className="config-field"><span>Secondary color</span><span className="color-field"><input type="color" value={/^#[0-9a-fA-F]{6}$/.test(config.branding?.secondary||"") ? config.branding.secondary : "#111111"} onChange={e=>update("branding",{...config.branding,secondary:e.target.value})} aria-label="Pick secondary color" /><input value={config.branding?.secondary||""} onChange={e=>update("branding",{...config.branding,secondary:e.target.value})} placeholder="#111111" aria-label="Secondary color hex" /></span></label></div>
        <div className="brand-preview"><div className="brand-preview-icon" style={{background:config.branding?.primary||"#a2a2a2"}}>P</div><div><b>{config.branding?.appName||"Prime Tube"}</b><small>{config.branding?.tagline||"Your entertainment, your way"}</small></div><span>PREVIEW</span></div>
        <div className="config-info"><Image size={16}/> This preview does not modify Android launcher icons. Android supports a fixed set of built-in icon variants in the supplied source; app-side integration will be handled in Phase 5.</div>
      </>}
      {active === "Feature Flags" && <><h3>Feature rollout controls</h3><p className="config-note">Flags are published as a versioned remote configuration. Android must fetch and acknowledge the version before the dashboard reports it as applied.</p>
        {[["shorts","Shorts"],["music","Music"],["downloads","Downloads"],["explore","Explore"],["newPlayer","New player experience"]].map(([key,label])=><Toggle key={key} checked={config.flags?.[key]} onChange={v=>update("flags",{...config.flags,[key]:v})} label={label} detail={`Proposed availability for ${label}.`}/>)}
      </>}
      {active === "Maintenance Mode" && <><h3>Service availability policy</h3><Toggle checked={config.maintenance?.enabled} onChange={v=>update("maintenance",{...config.maintenance,enabled:v})} label="Maintenance mode" detail="Maintenance mode is a remote kill-switch command. It remains Pending until an Android client acknowledges the applied configuration."/><label className="config-field"><span>Maintenance message</span><textarea className="config-textarea" rows={3} maxLength={300} value={config.maintenance?.message||""} onChange={e=>update("maintenance",{...config.maintenance,message:e.target.value})} placeholder="We are improving Prime Tube. Please check back soon." /></label><div className="config-field"><span>Auto-expire after</span><div className="segmented expiry-chips">{[[1,"1h"],[6,"6h"],[24,"24h"]].map(([h,l])=><button key={h} className={(config.maintenance?.expiresHours||24)===h?"selected":""} onClick={()=>update("maintenance",{...config.maintenance,expiresHours:h})}>{l}</button>)}</div></div><Toggle checked={config.maintenance?.allowAdmins} onChange={v=>update("maintenance",{...config.maintenance,allowAdmins:v})} label="Allow administrator access" detail="Keep admin access available during a planned maintenance window."/><div className="config-warning"><ShieldAlert size={17}/> Saving a draft does not take the app offline. Publishing creates a pending remote command; clients must fetch it and acknowledge application. A 24-hour expiry is attached to enabled maintenance mode.</div>
      </>}
      {active === "Configuration History" && <>
        <h3>Draft & Server Version History</h3>
        <p className="config-note">Compare local draft changes against the active server configuration or perform a 1-click rollback to any prior version.</p>
        {historyList.length===0?<div className="empty-history">No local configuration drafts saved yet.</div>:historyList.map(item=><div className="history-row" key={item.id}><History size={15}/><div><b>{item.section}</b><small>{new Date(item.at).toLocaleString()}</small></div><span>{item.status}</span></div>)}
      </>}

      {active !== "App Settings" && (() => { const changes = computeConfigDiff(remoteHistory.currentConfig || {}, config); return <>
        {changes.length > 0 && !diffOpen && <div className="unsaved-bar" role="status"><span><b>{changes.length}</b> unsaved {changes.length === 1 ? "change" : "changes"}</span><button className="primary-btn" onClick={() => setDiffOpen(true)}>Review &amp; Publish</button></div>}
        {diffOpen && <div className="drawer-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) setDiffOpen(false); }}><section className="diff-sheet" role="dialog" aria-modal="true" aria-label="Review changes before publishing"><div className="diff-sheet-head"><div><h3>Impact &amp; changes</h3><p>Only the keys you changed — old vs new.</p></div><button className="icon-btn" onClick={() => setDiffOpen(false)} aria-label="Close review"><X size={18} /></button></div><ConfigDiffViewer baselineConfig={remoteHistory.currentConfig || {}} draftConfig={config} versions={remoteHistory.versions || []} onRollbackVersion={rollbackToVersion} rollbackBusy={remoteBusy} isOffline={isOffline} /><div className="diff-sheet-actions"><button className="secondary-btn" onClick={() => setDiffOpen(false)}>Keep editing</button><button className="primary-btn" disabled={!user || remoteBusy || isOffline} onClick={() => { setDiffOpen(false); setPublishConfirm(true); }}><Radio size={14} /> Publish to Android</button></div></section></div>}
      </>; })()}

      <div className="config-actions">
        <button className="secondary-btn" onClick={resetDraft}><RotateCcw size={14}/> Reset local draft</button>
        <button className="secondary-btn" onClick={saveDraft}><Save size={14}/> Save draft</button>
        {["Navigation Studio","Feature Flags","Maintenance Mode","Branding Studio","Configuration History"].includes(active) && (
          <button className="primary-btn" onClick={()=>setPublishConfirm(true)} disabled={!user || remoteBusy || isOffline}>
            <Radio size={14}/> Publish to Android
          </button>
        )}
      </div>
      {active !== "App Settings" && <>
        <div className="config-info" style={{marginTop:14,justifyContent:'space-between',flexWrap:'wrap'}}><span><b>Android sync:</b> {((remoteState?.version || 0) === 0 && remoteState?.backendState !== 'published') ? 'Not Published Yet' : remoteState?.androidState === 'confirmed' ? 'Confirmed / Applied' : remoteState?.androidState === 'rejected' ? 'Rejected' : remoteState?.androidState === 'received' ? 'Received (Android Fetched)' : remoteState?.androidState === 'timed_out' ? 'Timed Out' : remoteState?.androidState === 'cancelled' ? 'Cancelled' : remoteState?.androidState === 'pending' ? 'Pending (Awaiting Android Fetch)' : remoteState?.backendState === 'published' ? 'Published (Backend Accepted)' : remoteState?.status || 'Not published'} · Backend: {remoteState?.backendState || 'draft'} · Android: {remoteState?.androidState || 'pending'} · Version {remoteState?.version || 0} · Received {remoteState?.receivedCount || 0} · Applied {remoteState?.appliedCount || 0}/{remoteState?.expectedDeviceCount || 0}</span><button className="secondary-btn" onClick={loadRemoteState} disabled={remoteBusy}><RefreshCw size={13}/> Refresh state</button></div>
        {remoteState?.lastAckAt && <p className="config-note">Last Android acknowledgement: {new Date(remoteState.lastAckAt).toLocaleString()} · UID {remoteState.lastAckUid || '—'}</p>}
      </>}
      {draftSaved && <p className="config-saved">Draft saved locally. Not published.</p>}
      {publishConfirm && <div className="confirm-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setPublishConfirm(false);}}><section className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="publish-config-title"><div className="confirm-icon"><ShieldAlert size={22}/></div><h3 id="publish-config-title">Publish remote configuration?</h3><p>This creates a versioned command for Android. The state will remain Pending until an App Check-verified Android client acknowledges that it applied the version. Enabled maintenance mode expires after 24 hours.</p><div className="confirm-actions"><button className="secondary-btn" onClick={()=>setPublishConfirm(false)}>Cancel</button>{config.maintenance?.enabled ? <HoldConfirmButton label="Hold 3s: Publish Maintenance Kill-Switch" holdingLabel="Publishing…" holdDurationMs={3000} disabled={remoteBusy || isOffline} className="primary-btn" onConfirm={publishConfig} /> : <button className="primary-btn" onClick={publishConfig} disabled={remoteBusy || isOffline}>{remoteBusy?'Publishing…':'Publish pending command'}</button>}</div></section></div>}
    </section>
  </div>;
}

export default ConfigurationModule;
