import React, { lazy, Suspense, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import ErrorBoundary from "./components/ErrorBoundary.jsx";
import { watchTables } from "./lib/responsive-tables.js";
import {
  Activity, AlertTriangle, Bell, Blocks,
  ChevronDown, ChevronRight, CircleHelp, Command, Cpu,
  BookOpen, ExternalLink, FileClock, Gauge, Globe2,
  LayoutDashboard, LifeBuoy, LockKeyhole, LogOut, Menu,
  PackageCheck, Palette, Play, Plus,
  Radio, RefreshCw, Search, Copy, Settings2, Shield, ShieldCheck,
  Smartphone, Sparkles, Users, X, ShieldAlert, History, Sun, Moon, Bot, Workflow, BrainCircuit
} from "lucide-react";
import "./styles.css";
import { ADMIN_PAGE_NAMES, ADMIN_QUICK_ACTIONS, getAdminPageKind } from "./lib/admin-navigation.js";
import { ADMIN_HUBS, hubForPage, hubById, pageSlug, pageForSlug, PAGE_DESCRIPTIONS } from "./lib/module-registry.js";
import ToastViewport from "./components/ToastViewport.jsx";
import RouteProgressBar from "./components/RouteProgressBar.jsx";
import ShimmerSkeleton from "./components/ShimmerSkeleton.jsx";
import NetworkResilienceBar, { ApiPingBadge, useNetworkAndPing } from "./components/NetworkResilienceBar.jsx";
import SecurityAutoLock from "./components/SecurityAutoLock.jsx";
import BrandLogo from "./components/BrandLogo.jsx";
import { lazyWithRetry } from "./lib/lazyWithRetry.js";
import { callAdminFunction } from "./lib/admin-api.js";
import HoldConfirmButton from "./components/HoldConfirmButton.jsx";
import { SecurityCenterModule, ReleaseManagerModule, NotificationModule, RemoteCommandsModule, AiGovernanceModule, WorkspaceModule } from "./views/OperationalViews.jsx";
import DashboardWorkspace from "./views/DashboardWorkspace.jsx";
import ApprovalInbox from "./views/ApprovalInbox.jsx";
import { PersonalAssistantView, AutomationCenterView, BotManagementView, KnowledgeBaseView } from "./views/AssistantAutomationView.jsx";
import { LiveOperationsView, UpstreamTrackerView, BuildHistoryView } from "./views/OperationsWorkspaceViews.jsx";

const UsersView = lazyWithRetry(() => import("./views/UsersView.jsx"));
const AnalyticsView = lazyWithRetry(() => import("./views/AnalyticsView.jsx"));
const SupportView = lazyWithRetry(() => import("./views/SupportView.jsx"));
const DataWorkspaceView = lazyWithRetry(() => import("./views/DataWorkspaceView.jsx"));
const ControlView = lazyWithRetry(() => import("./views/ControlView.jsx"));
const CHUNK_PREFETCH = { Users: () => import("./views/UsersView.jsx"), Analytics: () => import("./views/AnalyticsView.jsx"), "Support Inbox": () => import("./views/SupportView.jsx"), "Navigation Studio": () => import("./views/ControlView.jsx"), "Feature Flags": () => import("./views/ControlView.jsx"), "Branding Studio": () => import("./views/ControlView.jsx"), "Maintenance Mode": () => import("./views/ControlView.jsx"), Administrators: () => import("./views/DataWorkspaceView.jsx"), Devices: () => import("./views/DataWorkspaceView.jsx") };
const prefetchPage = (name) => { try { CHUNK_PREFETCH[name]?.(); } catch { /* prefetch is best-effort */ } };

const PAGE_ICONS = { Dashboard: LayoutDashboard, "Live Operations": Activity, "Diagnostic Center": Cpu, Analytics: Gauge, "Remote Commands": Radio, "Approval Inbox": ShieldCheck, "AI Governance": Sparkles, "Personal Assistant": BrainCircuit, "Knowledge Base": BookOpen, "App Settings": Settings2, "Navigation Studio": Smartphone, "Branding Studio": Palette, "Feature Flags": Blocks, Announcements: Bell, "Maintenance Mode": AlertTriangle, "Configuration History": History, Users: Users, Administrators: ShieldCheck, Devices: Smartphone, "Crash Reports": AlertTriangle, "Privacy Requests": ShieldAlert, "Retention Preview": History, "Release Manager": PackageCheck, "Build History": FileClock, "Upstream Tracker": Globe2, "Automation Center": Workflow, "Bot Management": Bot, "Security Center": LockKeyhole, "Audit Logs": Shield, "Support Inbox": LifeBuoy, "Help & Runbooks": CircleHelp };
const navGroups = ADMIN_HUBS.map(hub => ({ title: hub.title.toUpperCase(), items: hub.pages.map(page => [page, PAGE_ICONS[page] || LayoutDashboard]) }));


const ADMIN_ACCENTS = { gold: ['#3B82F6', '#2563EB'], blue: ['#67b8f0', '#b8e0ff'], violet: ['#a78bfa', '#d8ccff'], emerald: ['#52cda0', '#b4f0da'] };

const ADMIN_CONFIG_DEFAULTS = {
  theme: "system", accent: "gold", density: "comfortable", radius: "medium", motion: true,
  nav: { user: ["Home", "Shorts", "Music", "Subscriptions", "Library", "Search", "Explore", "Downloads"], defaults: ["Home", "Shorts", "Music", "Subscriptions", "Library", "Search", "Explore", "Downloads"], locked: ["Subscriptions", "Library"] },
  branding: { appName: "Prime Tube", tagline: "Your entertainment, your way", primary: "#2563EB", secondary: "#111111" },
  flags: { shorts: true, music: true, downloads: true, explore: true, newPlayer: false },
  maintenance: { enabled: false, message: "We are improving Prime Tube. Please check back soon.", allowAdmins: true },
  history: [],
};
// A stored draft from an older build can carry malformed sections (e.g. nav
// lists that are not arrays). Merge it over the defaults with type checks so
// a bad draft can never crash a configuration view again.
function sanitizeAdminConfig(raw) {
  const d = ADMIN_CONFIG_DEFAULTS;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ...d };
  const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
  const strArr = (v, fb) => (Array.isArray(v) && v.every(x => typeof x === "string") ? v : fb);
  const nav = obj(raw.nav);
  return {
    ...d, ...raw,
    nav: { user: strArr(nav.user, d.nav.user), defaults: strArr(nav.defaults, d.nav.defaults), locked: strArr(nav.locked, d.nav.locked) },
    branding: { ...d.branding, ...obj(raw.branding) },
    flags: { ...d.flags, ...obj(raw.flags) },
    maintenance: { ...d.maintenance, ...obj(raw.maintenance) },
    history: Array.isArray(raw.history) ? raw.history : [],
  };
}
function loadAdminConfig() {
  try { return sanitizeAdminConfig(JSON.parse(localStorage.getItem("primeTubeAdminConfigDraft") || "{}")); }
  catch { return { ...ADMIN_CONFIG_DEFAULTS }; }
}

function AdminApp({ authenticatedUser, admin, onSignOut }) {
  const [active, setActive] = useState(() => { try { const raw = decodeURIComponent(window.location.hash.replace(/^#\/?/, "")); const [hubPart, queryPart] = raw.split("?"); const tabSlug = new URLSearchParams(queryPart || "").get("tab"); return (tabSlug && pageForSlug(tabSlug)) || pageForSlug(hubPart) || hubById(hubPart)?.pages[0] || "Dashboard"; } catch { return "Dashboard"; } });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");
  const [noticeKind, setNoticeKind] = useState("success");
  const [themePref, setThemePref] = useState(() => { try { const saved = localStorage.getItem("primeTubeAdminTheme"); if (saved === "light" || saved === "dark" || saved === "system") return saved; const draft = JSON.parse(localStorage.getItem("primeTubeAdminConfigDraft") || "{}"); return draft.theme === "light" ? "light" : "dark"; } catch { return "dark"; } });
  const [systemDark, setSystemDark] = useState(() => typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)").matches : true);
  React.useEffect(() => { if (!window.matchMedia) return; const mq = window.matchMedia("(prefers-color-scheme: dark)"); const onChange = (e) => setSystemDark(e.matches); mq.addEventListener?.("change", onChange); return () => mq.removeEventListener?.("change", onChange); }, []);
  const uiTheme = themePref === "system" ? (systemDark ? "dark" : "light") : themePref;
  const setUiTheme = (value) => setThemePref(value === "light" || value === "dark" || value === "system" ? value : "dark");
  const [privacyBlur, setPrivacyBlur] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState("");
  const [moduleRefreshKey, setModuleRefreshKey] = useState(0);
  const [manualLockTrigger, setManualLockTrigger] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [copilotQuery, setCopilotQuery] = useState("");
  const [copilotLog, setCopilotLog] = useState([]);
  const [breakGlassOpen, setBreakGlassOpen] = useState(false);
  const [breakGlassBusy, setBreakGlassBusy] = useState(false);

  const handleAutoSync = React.useCallback(() => {
    setModuleRefreshKey(v => v + 1);
  }, []);

  const { isOnline, pingMs, pingStatus, reconnectedAt, measurePing } = useNetworkAndPing(authenticatedUser, handleAutoSync);

  const [config, setConfig] = useState(loadAdminConfig);
  const [navMode, setNavMode] = useState("user");
  React.useEffect(() => watchTables(), []);
  React.useEffect(() => { if ("serviceWorker" in navigator && import.meta.env.PROD) navigator.serviceWorker.register("/sw.js").catch(() => {}); }, []);
  React.useEffect(() => {
    let gPending = false; let gTimer = 0;
    const onKeyDown = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setCommandOpen(true); setCommandQuery(""); }
      if (event.key === "Escape") { setCommandOpen(false); setSidebarOpen(false); setShowProfile(false); }
      const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "") || document.activeElement?.isContentEditable;
      if (typing || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "/") { event.preventDefault(); setCommandOpen(true); setCommandQuery(""); return; }
      if (gPending && (event.key === "d" || event.key === "D")) { gPending = false; window.clearTimeout(gTimer); go("Dashboard"); return; }
      if (gPending && (event.key === "u" || event.key === "U")) { gPending = false; window.clearTimeout(gTimer); go("Users"); return; }
      if (event.key === "g" || event.key === "G") { gPending = true; window.clearTimeout(gTimer); gTimer = window.setTimeout(() => { gPending = false; }, 700); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  React.useEffect(() => { try { localStorage.setItem("primeTubeAdminTheme", themePref); } catch {} }, [themePref]);
  React.useEffect(() => { const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.setAttribute("content", uiTheme === "light" ? "#F8FAFC" : "#09090B"); document.documentElement.dataset.theme = uiTheme; }, [uiTheme]);
  React.useEffect(() => { document.documentElement.dataset.density = config.density || "comfortable"; document.documentElement.dataset.radius = config.radius || "medium"; document.documentElement.dataset.motion = config.motion === false ? "off" : "on"; }, [config.density, config.radius, config.motion]);
  React.useEffect(() => { document.body.style.overflow = sidebarOpen ? "hidden" : ""; return () => { document.body.style.overflow = ""; }; }, [sidebarOpen]);
  React.useEffect(() => { window.scrollTo(0, 0); if (document.documentElement) document.documentElement.scrollTop = 0; }, [active]);
  React.useEffect(() => { const target = `#${hubForPage(active).id}?tab=${pageSlug(active)}`; if (window.location.hash !== target) history.pushState(null, "", target); }, [active]);
  React.useEffect(() => { const onHash = () => { const raw = decodeURIComponent(window.location.hash.replace(/^#\/?/, "")); const [hubPart, queryPart] = raw.split("?"); const tabSlug = new URLSearchParams(queryPart || "").get("tab"); const match = (tabSlug && pageForSlug(tabSlug)) || pageForSlug(hubPart) || hubById(hubPart)?.pages[0]; if (match) { setActive(match); setSidebarOpen(false); } }; window.addEventListener("hashchange", onHash); return () => window.removeEventListener("hashchange", onHash); }, []);
  // Single-overlay mutex: opening any overlay closes the others.
  React.useEffect(() => { if (sidebarOpen) { setShowProfile(false); setCommandOpen(false); } }, [sidebarOpen]);
  React.useEffect(() => { if (commandOpen) { setShowProfile(false); setSidebarOpen(false); } }, [commandOpen]);
  React.useEffect(() => { if (showProfile) setSidebarOpen(false); }, [showProfile]);
  React.useEffect(() => { if (!showProfile) return; const onDown = (event) => { if (!event.target.closest(".profile-wrap")) setShowProfile(false); }; document.addEventListener("pointerdown", onDown); return () => document.removeEventListener("pointerdown", onDown); }, [showProfile]);
  const pageTitle = active === "Dashboard" ? "Command center" : active === "App Settings" ? "Admin Console Preferences" : active;
  const accent = ADMIN_ACCENTS[config.accent] || ADMIN_ACCENTS.gold;
  const shellStyle = { "--gold": accent[0], "--gold2": accent[1], "--surface-radius": config.radius === "small" ? "7px" : config.radius === "large" ? "16px" : "11px" };
  const shellDensity = config.density === "compact" ? "density-compact" : config.density === "spacious" ? "density-spacious" : "density-comfortable";
  const filtered = useMemo(() => navGroups.map(g => ({
    ...g, items: g.items.filter(([label]) => label.toLowerCase().includes(search.toLowerCase()))
  })).filter(g => g.items.length), [search]);

  const go = (name) => { if (!ADMIN_PAGE_NAMES.includes(name)) { setActive("Help & Runbooks"); setNotice(`Unknown page: ${name}. Opened Help & Runbooks instead.`); } else { setActive(name); setNotice(""); } setSidebarOpen(false); setCommandOpen(false); setCommandQuery(""); };
  const action = (message) => { setNoticeKind(/failed|error|unable|blocked|offline/i.test(message) ? "error" : "success"); setNotice(message); };
  React.useEffect(() => { if (!notice) return; const timer = window.setTimeout(() => setNotice(""), 5200); return () => window.clearTimeout(timer); }, [notice]);
  const copilotSay = (text) => setCopilotLog(log => [...log.slice(-5), text]);
  const runCopilotCommand = (raw) => {
    const q = String(raw || "").trim().toLowerCase();
    if (!q) return;
    setCopilotQuery("");
    if (/banned|ban\b|নিষিদ্ধ/.test(q)) { go("Users"); copilotSay("Opened Users. Use the status filter and choose “Banned / Disabled” to see banned users."); return; }
    if (/ota|release|রিলিজ/.test(q)) { go("Release Manager"); copilotSay("Opened Release Manager (OTA releases)."); return; }
    if (/health|diagnostic|স্বাস্থ্য/.test(q)) { measurePing(); go("Diagnostic Center"); copilotSay("Opened Diagnostic Center and refreshed the live health probe."); return; }
    if (/lock|লক/.test(q)) { setCopilotOpen(false); setManualLockTrigger(true); copilotSay("Console locked."); return; }
    if (/light|লাইট/.test(q)) { setThemePref("light"); copilotSay("Switched to light mode."); return; }
    if (/dark|ডার্ক/.test(q)) { setThemePref("dark"); copilotSay("Switched to dark mode."); return; }
    if (/audit|অডিট/.test(q)) { go("Audit Logs"); copilotSay("Opened Audit Logs."); return; }
    if (/support|ticket|সাপোর্ট/.test(q)) { go("Support Inbox"); copilotSay("Opened Support Inbox."); return; }
    const page = ADMIN_PAGE_NAMES.find(name => q.includes(name.toLowerCase().replace(/ & /g, " ")) || q.includes(name.toLowerCase()));
    if (page) { go(page); copilotSay(`Opened ${page}.`); return; }
    copilotSay("I can open any page by name, show banned users, open OTA, run a health check, switch theme, or lock the console.");
  };
  const breakGlassMaintenance = async () => {
    setBreakGlassBusy(true);
    try {
      const [stateData, historyData] = await Promise.all([
        callAdminFunction(authenticatedUser, "admin-config-state"),
        callAdminFunction(authenticatedUser, "admin-config-history").catch(() => ({ currentConfig: null })),
      ]);
      const current = historyData?.currentConfig;
      if (!current) { action("Break-glass: no published configuration exists to base emergency maintenance on."); return; }
      const emergency = { ...current, maintenance: { ...(current.maintenance || {}), enabled: true, message: "Emergency maintenance in progress. We will be back shortly." } };
      const requestId = globalThis.crypto?.randomUUID?.().replace(/-/g, "") || `bg${Date.now()}`;
      const draft = await callAdminFunction(authenticatedUser, "admin-config-draft", { method: "POST", body: { config: emergency, requestId, section: "Maintenance Mode" } });
      if (draft.status !== "draft") throw new Error("Server did not confirm the emergency draft");
      const result = await callAdminFunction(authenticatedUser, "admin-config-publish", { method: "POST", body: { config: emergency, expectedVersion: Number(stateData?.version || 0), requestId } });
      if (!result.version) throw new Error("Server did not confirm publishing");
      action(`Emergency maintenance published as configuration version ${result.version}. Android fetch is pending.`);
      setBreakGlassOpen(false);
    } catch (error) { action(`Emergency maintenance failed: ${error.message}`); }
    finally { setBreakGlassBusy(false); }
  };
  const breakGlassRollback = async () => {
    setBreakGlassBusy(true);
    try {
      const data = await callAdminFunction(authenticatedUser, "admin-releases");
      const list = data.releases || [];
      const target = list.find(r => r.status === "active" || r.status === "published") || list[0];
      if (!target?.id) { action("Break-glass: no release found to roll back."); return; }
      await callAdminFunction(authenticatedUser, "admin-release-action", { method: "PATCH", body: { id: target.id, action: "rollback_release" } });
      action(`Release ${target.versionName ? `v${target.versionName}` : target.id} rolled back.`);
      setBreakGlassOpen(false);
    } catch (error) { action(`Release rollback failed: ${error.message}`); }
    finally { setBreakGlassBusy(false); }
  };
  const refreshCurrent = () => {
    measurePing();
    const kind = getAdminPageKind(active);
    if (["dashboard", "status", "data", "release", "notifications", "configuration", "automation"].includes(kind)) setModuleRefreshKey(value => value + 1);
    else action("This page contains a local draft or runbook and has no server data to refresh.");
  };

  return <div className={`app-shell ${uiTheme === "light" ? "theme-light" : ""} ${shellDensity} ${config.motion === false ? "motion-disabled" : ""} ${privacyBlur ? "privacy-blur" : ""}`} style={shellStyle}>
    <RouteProgressBar activePage={active} refreshKey={moduleRefreshKey} />
    <SecurityAutoLock user={authenticatedUser} admin={admin} onSignOut={onSignOut} lockedExternal={manualLockTrigger} onLockChange={v => { if (!v) setManualLockTrigger(false); }} />

    <aside className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`}>
      <div className="brand">
        <div className="brand-mark"><BrandLogo size={38} radius={10} /></div>
        <div className="brand-copy"><strong>PRIME <em>TUBE</em></strong><small>CONTROL CENTER</small></div>
        <button className="icon-btn sidebar-close" onClick={() => setSidebarOpen(false)} aria-label="Close menu"><X size={18}/></button>
      </div>
      <div className="workspace"><div className="workspace-avatar"><BrandLogo size={30} radius={8} /></div><div><b>Prime Tube</b><small>Production workspace</small></div><ChevronDown size={15}/></div>
      <div className="nav-search"><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Find a page..." aria-label="Filter navigation" /><button type="button" className="shortcut-hint" onClick={()=>{setCommandOpen(true);setCommandQuery("");}} aria-label="Open command menu">⌘ K</button></div>
      <nav className="navigation">
        {filtered.map(group => <section className="nav-group" key={group.title}>
          <p>{group.title}</p>
          {group.items.map(([label, Icon]) => <button key={label} className={`nav-item ${active===label?"active":""}`} onClick={()=>go(label)} onMouseEnter={()=>prefetchPage(label)} onTouchStart={()=>prefetchPage(label)}>
            <Icon size={17}/><span>{label}</span>{label==="Security Center" && <i className="nav-dot"/>}
          </button>)}
        </section>)}
      </nav>
      <div className="sidebar-bottom">
        <div className="help-card"><div className="help-icon"><CircleHelp size={17}/></div><b>Need a hand?</b><span>Explore setup guidance and security notes.</span><button onClick={()=>go("Help & Runbooks")}>Open help <ExternalLink size={12}/></button></div>
        <div className="sidebar-user">{authenticatedUser?.photoURL ? <img className="avatar avatar-photo" src={authenticatedUser.photoURL} alt="" referrerPolicy="no-referrer" /> : <div className="avatar">PM</div>}<div className="user-meta"><b>{admin?.displayName || authenticatedUser?.email || "Administrator"}</b><small>{admin?.role || "Verified admin"}</small></div><button className="icon-btn" onClick={onSignOut} aria-label="Sign out"><LogOut size={17}/></button></div>
      </div>
    </aside>

    {sidebarOpen && <button className="scrim" onClick={()=>setSidebarOpen(false)} aria-label="Close navigation"/>}
    <main className="main-area">
      <header className="topbar">
        <div className="top-left"><span className="mobile-brand"><BrandLogo size={30} radius={8} /><b className="mobile-hub-name">{active}</b></span><div className="breadcrumb"><span className="crumb-root">Workspace <ChevronRight size={13}/> </span><b>{active}</b></div></div>
        <div className="top-actions">
          <ApiPingBadge isOnline={isOnline} pingMs={pingMs} pingStatus={pingStatus} onRefreshPing={measurePing} />
          <button className="icon-btn" onClick={()=>setManualLockTrigger(true)} aria-label="Lock session now" title="Lock console session (Auto-locks after 10m idle)"><LockKeyhole size={17}/></button>
          <button className="icon-btn theme-toggle" onClick={()=>setUiTheme(value=>value === "dark" ? "light" : "dark")} aria-label={`Switch to ${uiTheme === "dark" ? "light" : "dark"} theme`} title={`Switch to ${uiTheme === "dark" ? "light" : "dark"} theme`}>{uiTheme === "dark" ? <Sun size={18}/> : <Moon size={18}/>}</button><button className="icon-btn top-search" onClick={()=>document.querySelector(".nav-search input")?.focus()} aria-label="Search"><Search size={18}/></button>
          <button className="icon-btn notification-btn" onClick={()=>go("Announcements")} aria-label="Open notification campaigns"><Bell size={18}/></button>
          <div className="profile-wrap"><button className="profile-button" onClick={()=>setShowProfile(!showProfile)}>{authenticatedUser?.photoURL ? <img className="avatar avatar-photo" src={authenticatedUser.photoURL} alt="" referrerPolicy="no-referrer" /> : <div className="avatar">{(authenticatedUser?.displayName || authenticatedUser?.email || "A").slice(0,1).toUpperCase()}</div>}<ChevronDown size={14}/></button>
          {showProfile && <div className="profile-menu"><div className="profile-head">{authenticatedUser?.photoURL ? <img className="avatar avatar-photo" src={authenticatedUser.photoURL} alt="" referrerPolicy="no-referrer" /> : <div className="avatar">{(authenticatedUser?.displayName || authenticatedUser?.email || "A").slice(0,1).toUpperCase()}</div>}<div><b>{authenticatedUser?.displayName || "Administrator"}</b><small>{authenticatedUser?.email}</small></div><span className="role-badge">{admin?.role || "admin"}</span></div><button className="profile-row" onClick={()=>{ try { navigator.clipboard?.writeText(authenticatedUser?.uid || ""); action("Admin UID copied."); } catch { action("Copy failed on this device."); } }}><Copy size={14}/> Copy my UID <span className="mono-sm">{(authenticatedUser?.uid || "").slice(0,6)}…{(authenticatedUser?.uid || "").slice(-4)}</span></button><div className="profile-row profile-toggle"><span>Privacy blur</span><button className={`mini-switch ${privacyBlur?"on":""}`} role="switch" aria-checked={privacyBlur} onClick={()=>setPrivacyBlur(v=>!v)}><i/></button></div><div className="profile-row"><span>Theme</span><span className="theme-seg"><button className={themePref==="dark"?"selected":""} onClick={()=>setThemePref("dark")}>Dark</button><button className={themePref==="light"?"selected":""} onClick={()=>setThemePref("light")}>Light</button><button className={themePref==="system"?"selected":""} onClick={()=>setThemePref("system")}>System</button></span></div><button className="profile-row" onClick={()=>{ setShowProfile(false); setManualLockTrigger(true); }}><LockKeyhole size={14}/> Lock console</button><button className="profile-row danger-row" onClick={()=>{ setShowProfile(false); setBreakGlassOpen(true); }}><ShieldAlert size={14}/> Emergency controls (Break-Glass)</button><button onClick={onSignOut}><LogOut size={14}/> Sign out</button></div>}</div>
        </div>
      </header>

      <div className="content">
        <NetworkResilienceBar isOnline={isOnline} reconnectedAt={reconnectedAt} onManualSync={refreshCurrent} />

        <div className="page-heading">
          <div><div className="eyebrow"><Sparkles size={13}/> PRIME TUBE / ADMIN</div><h1>{pageTitle}<span className="heading-period">.</span></h1><p>{PAGE_DESCRIPTIONS[active] || "Secure workspace."}</p></div>
          <div className="heading-actions"><button className="secondary-btn" onClick={refreshCurrent}><RefreshCw size={15}/> Refresh</button><button className="primary-btn" onClick={()=>{setCommandOpen(true);setCommandQuery("");}}><Plus size={16}/> Quick actions</button></div>
        </div>

        <ToastViewport notice={notice} kind={noticeKind} onDismiss={()=>setNotice("")} />
        {hubForPage(active).pages.length > 1 && <nav className="hub-tabs" aria-label={`${hubForPage(active).title} sections`}>{hubForPage(active).pages.map(page => <button key={page} className={page === active ? "selected" : ""} onClick={() => go(page)} onMouseEnter={() => prefetchPage(page)}>{page}</button>)}</nav>}

        <ErrorBoundary scope="page" resetKey={`${active}-${moduleRefreshKey}`} onHome={()=>go("Dashboard")}>
        {active==="Dashboard" ? <DashboardWorkspace user={authenticatedUser} refreshKey={moduleRefreshKey} isOnline={isOnline} pingMs={pingMs} pingStatus={pingStatus} onNavigate={go} onRefresh={refreshCurrent} onOpenCommand={()=>{setCommandOpen(true);setCommandQuery("");}} /> : active === "Live Operations" ? <LiveOperationsView key={`${active}-${moduleRefreshKey}`} user={authenticatedUser} /> : active === "Upstream Tracker" ? <UpstreamTrackerView key={`${active}-${moduleRefreshKey}`} user={authenticatedUser} /> : active === "Build History" ? <BuildHistoryView key={`${active}-${moduleRefreshKey}`} user={authenticatedUser} /> : getAdminPageKind(active) === "status" ? <SecurityCenterModule key={`${active}-${moduleRefreshKey}`} user={authenticatedUser} mode={active} onNotice={action} /> : getAdminPageKind(active) === "configuration" ? <Suspense fallback={<ShimmerSkeleton rows={3} label="Loading control workspace…" />}><ControlView key={`${active}-${moduleRefreshKey}`} active={active} config={config} setConfig={setConfig} navMode={navMode} setNavMode={setNavMode} onNotice={action} user={authenticatedUser} isOffline={!isOnline} uiTheme={uiTheme} setUiTheme={setUiTheme} /></Suspense> : getAdminPageKind(active) === "data" ? <Suspense fallback={<ShimmerSkeleton rows={4} label="Loading data workspace…" />}>{active === "Users" ? <UsersView key={`${active}-${moduleRefreshKey}`} user={authenticatedUser} adminRole={admin?.role} onNotice={action} isOffline={!isOnline} /> : active === "Analytics" ? <AnalyticsView key={`${active}-${moduleRefreshKey}`} user={authenticatedUser} onNotice={action} isOffline={!isOnline} /> : active === "Support Inbox" ? <SupportView key={`${active}-${moduleRefreshKey}`} user={authenticatedUser} onNotice={action} isOffline={!isOnline} /> : <DataWorkspaceView key={`${active}-${moduleRefreshKey}`} active={active} user={authenticatedUser} onNotice={action} isOffline={!isOnline} />}</Suspense> : getAdminPageKind(active) === "release" ? <ReleaseManagerModule key={moduleRefreshKey} user={authenticatedUser} onNotice={action} isOffline={!isOnline} /> : getAdminPageKind(active) === "notifications" ? <NotificationModule key={moduleRefreshKey} user={authenticatedUser} onNotice={action} isOffline={!isOnline} /> : getAdminPageKind(active) === "remote" ? <RemoteCommandsModule key={moduleRefreshKey} user={authenticatedUser} onNotice={action} isOffline={!isOnline} /> : getAdminPageKind(active) === "ai" ? <AiGovernanceModule key={moduleRefreshKey} user={authenticatedUser} onNotice={action} isOffline={!isOnline} /> : getAdminPageKind(active) === "approvals" ? <ApprovalInbox key={moduleRefreshKey} user={authenticatedUser} onNotice={action} isOffline={!isOnline} /> : getAdminPageKind(active) === "assistant" ? <PersonalAssistantView user={authenticatedUser} onNavigate={go} /> : getAdminPageKind(active) === "knowledge" ? <KnowledgeBaseView user={authenticatedUser} onNotice={action} isOffline={!isOnline} /> : getAdminPageKind(active) === "automation" ? (active === "Bot Management" ? <BotManagementView user={authenticatedUser} onNotice={action} isOffline={!isOnline} /> : <AutomationCenterView user={authenticatedUser} onNotice={action} isOffline={!isOnline} />) : <WorkspaceModule active={active} onNavigate={go} />}
        </ErrorBoundary>

        {commandOpen && <div className="command-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setCommandOpen(false);}}><section className="command-dialog" role="dialog" aria-modal="true" aria-labelledby="command-title" onKeyDown={event=>{if(event.key!=="Tab")return;const nodes=Array.from(event.currentTarget.querySelectorAll('button:not([disabled]),input:not([disabled]),[href],[tabindex]:not([tabindex="-1"])'));if(!nodes.length)return;const first=nodes[0],last=nodes[nodes.length-1];if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}}><div className="command-head"><div><div className="eyebrow"><Command size={13}/> WORKSPACE COMMAND</div><h2 id="command-title">Where would you like to go?</h2></div><button className="icon-btn" onClick={()=>setCommandOpen(false)} aria-label="Close command menu"><X size={18}/></button></div><label className="command-search"><Search size={17}/><input autoFocus value={commandQuery} onChange={e=>setCommandQuery(e.target.value)} onKeyDown={e=>{ if(e.key==="Enter"){ const first=ADMIN_PAGE_NAMES.find(name=>name.toLowerCase().includes(commandQuery.toLowerCase())); if(first){ e.preventDefault(); go(first); } } }} placeholder="Search modules, approvals, users, settings…" aria-label="Search commands"/><kbd>ESC</kbd></label><div className="command-results">{ADMIN_PAGE_NAMES.filter(name=>name.toLowerCase().includes(commandQuery.toLowerCase())).map(name=><button key={name} className="command-result" onClick={()=>go(name)}><span><b>{name}</b><small>{getAdminPageKind(name)==="data"?"Live data module":getAdminPageKind(name)==="configuration"?"Configuration workspace":getAdminPageKind(name)==="status"?"System diagnostics":"Admin workspace"}</small></span><ChevronRight size={15}/></button>)}{!ADMIN_PAGE_NAMES.some(name=>name.toLowerCase().includes(commandQuery.toLowerCase())) && <p className="command-empty">No matching page. Try a different search.</p>}</div><div className="command-foot"><span>Quick actions</span>{ADMIN_QUICK_ACTIONS.filter(item=>!commandQuery || item.label.toLowerCase().includes(commandQuery.toLowerCase()) || item.description.toLowerCase().includes(commandQuery.toLowerCase())).slice(0,4).map(item=><button key={item.page} onClick={()=>go(item.page)}>{item.label}</button>)}</div></section></div>}
        <button className="copilot-fab" onClick={() => { setCopilotOpen(true); setSidebarOpen(false); setShowProfile(false); setCommandOpen(false); }} aria-label="Open Copilot assistant"><Sparkles size={19}/><span>Copilot</span></button>
        {copilotOpen && <div className="drawer-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) setCopilotOpen(false); }}><section className="copilot-sheet" role="dialog" aria-modal="true" aria-label="Copilot assistant"><div className="diff-sheet-head"><div><h3>Copilot</h3><p>Plain-language commands — বাংলা or English.</p></div><button className="icon-btn" onClick={() => setCopilotOpen(false)} aria-label="Close Copilot"><X size={18}/></button></div><div className="copilot-chips">{["Show banned users", "Open OTA", "Run health check", "Lock session", "Switch to light mode"].map(chip => <button key={chip} className="secondary-btn" onClick={() => runCopilotCommand(chip)}>{chip}</button>)}</div>{copilotLog.length > 0 && <div className="copilot-log">{copilotLog.map((line, i) => <p key={i}>{line}</p>)}</div>}<form className="copilot-form" onSubmit={e => { e.preventDefault(); runCopilotCommand(copilotQuery); }}><input value={copilotQuery} onChange={e => setCopilotQuery(e.target.value)} placeholder="Try: open audit logs, show banned users, lock session…" aria-label="Copilot command" autoFocus /><button className="primary-btn" type="submit">Run</button></form></section></div>}
        {breakGlassOpen && <div className="confirm-backdrop breakglass-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) setBreakGlassOpen(false); }}><section className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="breakglass-title"><div className="confirm-icon"><ShieldAlert size={22}/></div><h3 id="breakglass-title">Emergency controls</h3><p>Break-glass actions take effect immediately and are audited. Hold a button for 3 seconds to confirm.</p><div className="breakglass-actions"><HoldConfirmButton label="Hold 3s: Enable Emergency Maintenance" holdingLabel="Publishing…" holdDurationMs={3000} disabled={breakGlassBusy} className="primary-btn" onConfirm={breakGlassMaintenance} /><HoldConfirmButton label="Hold 3s: Roll Back Last Release" holdingLabel="Rolling back…" holdDurationMs={3000} disabled={breakGlassBusy} className="secondary-btn danger-btn" onConfirm={breakGlassRollback} /><button className="secondary-btn" onClick={() => setBreakGlassOpen(false)}>Cancel</button></div></section></div>}
        <nav className="mobile-dock" aria-label="Primary mobile navigation"><button className={active==="Dashboard"?"active":""} onClick={()=>go("Dashboard")}><LayoutDashboard size={18}/><span>Home</span></button><button className={active==="Users"?"active":""} onClick={()=>go("Users")}><Users size={18}/><span>Users</span></button><button className={["Feature Flags","Navigation Studio","Branding Studio","Maintenance Mode","Configuration History","App Settings"].includes(active)?"active":""} onClick={()=>go("Feature Flags")}><Settings2 size={18}/><span>Control</span></button><button className={active==="Security Center"?"active":""} onClick={()=>go("Security Center")}><ShieldCheck size={18}/><span>Health</span></button><button onClick={()=>setSidebarOpen(true)}><Menu size={18}/><span>Menu</span></button></nav>

        <footer className="footer"><span>© 2026 PRIME TUBE</span><span><i/> Live data where connected · privileged actions gated</span><span>Built for clarity & control</span></footer>
      </div>
    </main>
  </div>;
}

import("./auth")
  .then(({ AuthGate }) => createRoot(document.getElementById("root")).render(<ErrorBoundary scope="app"><AuthGate><AdminApp /></AuthGate></ErrorBoundary>))
  .catch(error => {
    // Never leave a blank screen: surface start-up failures (bad build, blocked script, stale cache).
    window.__primeBootError = String(error?.message || error).slice(0, 300);
    window.dispatchEvent(new Event("prime:boot-failed"));
  });
