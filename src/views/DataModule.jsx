import React, { useState } from "react";
import { Copy, Eye, FileDown, Filter, RefreshCw, Search, Send, UserX, Trash2, SlidersHorizontal, ShieldCheck } from "lucide-react";
import ConfirmDialog from "../components/ConfirmDialog.jsx";
import PaginationControls from "../components/PaginationControls.jsx";
import ShimmerSkeleton from "../components/ShimmerSkeleton.jsx";
import UserInspectorDrawer from "../components/UserInspectorDrawer.jsx";
import HoldConfirmButton from "../components/HoldConfirmButton.jsx";
import { callAdminFunction } from "../lib/admin-api.js";

export function DataModule({ active, user, onNotice, adminRole, isOffline = false }) {
  const [payload, setPayload] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [period, setPeriod] = useState("7d");
  const [cursor, setCursor] = useState(null);
  const [cursorHistory, setCursorHistory] = useState([]);
  const [pageNumber, setPageNumber] = useState(1);
  const [busyId, setBusyId] = useState("");
  const [detail, setDetail] = useState(null);
  const [reply, setReply] = useState("");
  const [detailBusy, setDetailBusy] = useState(false);
  const [privacyUid, setPrivacyUid] = useState("");
  const [privacyType, setPrivacyType] = useState("export");
  const [userSearch, setUserSearch] = useState("");
  const [userStatusFilter, setUserStatusFilter] = useState("all");
  const [confirmUser, setConfirmUser] = useState(null);
  const [inspectedUser, setInspectedUser] = useState(null);
  const [copiedUid, setCopiedUid] = useState("");
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [columnPreferences, setColumnPreferences] = useState(() => {
    try { const value = JSON.parse(localStorage.getItem("primeTubeAdminTableColumns.v1") || "{}"); return value && typeof value === "object" && !Array.isArray(value) ? value : {}; }
    catch { return {}; }
  });
  const [confirmationText, setConfirmationText] = useState("");
  const [collectionSearch, setCollectionSearch] = useState("");
  const [collectionFilter, setCollectionFilter] = useState("all");
  const [indexing, setIndexing] = useState(false);
  const requestSequence = React.useRef(0);
  const endpoint = ({ Analytics: `admin-analytics?period=${period}`, Users: "admin-users?limit=50", Administrators: "admin-administrators?limit=50", Devices: "admin-devices?limit=50", "Support Inbox": "admin-support?limit=50", "Crash Reports": "admin-crashes?limit=50", "Privacy Requests": "admin-privacy", "Retention Preview": "admin-retention-preview", "Audit Logs": "admin-audit?limit=100" })[active];
  const load = React.useCallback(async () => {
    if (!user || !endpoint) return;
    const sequence = ++requestSequence.current;
    setLoading(true); setError("");
    try {
      const [baseName, queryString] = endpoint.split("?");
      const query = Object.fromEntries(new URLSearchParams(queryString || ""));
      let functionName = baseName;
      if (active === "Users") {
        query.status = userStatusFilter;
        if (userSearch.trim()) { functionName = "admin-user-search"; query.q = userSearch.trim(); }
      } else if (["Devices", "Support Inbox", "Crash Reports", "Audit Logs"].includes(active)) {
        if (collectionSearch.trim()) query.q = collectionSearch.trim();
        if (collectionFilter !== "all") query[active === "Audit Logs" ? "outcome" : "status"] = collectionFilter;
      }
      if (cursor) query.cursor = cursor;
      const data = await callAdminFunction(user, functionName, { query });
      if (sequence === requestSequence.current) setPayload(data);
    } catch (err) { if (sequence === requestSequence.current) { setError(err.message || "Unable to load data"); setPayload(null); } }
    finally { if (sequence === requestSequence.current) setLoading(false); }
  }, [user, endpoint, cursor, active, userSearch, userStatusFilter, collectionSearch, collectionFilter]);
  React.useEffect(() => { load(); }, [load]);
  React.useEffect(() => { if (!["Users", "Devices"].includes(active)) return undefined; const timer = window.setInterval(() => load(), 30000); return () => window.clearInterval(timer); }, [active, load]);
  const updateTicket = async (id, status) => {
    if (isOffline) { onNotice("Offline Mode: Ticket updates are locked while offline."); return; }
    setBusyId(id);
    try {
      const data = await callAdminFunction(user, "admin-support", { method: "PATCH", body: { id, status } });
      if (!data.updated) throw new Error("Ticket update was not confirmed");
      onNotice(`Ticket ${id} updated to ${status}.`); await load();
    } catch (err) { onNotice(`Ticket update failed: ${err.message}`); }
    finally { setBusyId(""); }
  };
  const openDetail = async (row) => {
    setDetailBusy(true); setDetail(null);
    try {
      const fn = active === "Support Inbox" ? "admin-support-detail" : "admin-crash-detail";
      const data = await callAdminFunction(user, fn, { query: { id: row.id } });
      setDetail({ kind: active, data });
    } catch (err) { onNotice(`Unable to load details: ${err.message}`); }
    finally { setDetailBusy(false); }
  };
  const sendReply = async () => {
    if (isOffline || !detail?.data?.ticket?.id || !reply.trim()) return;
    setDetailBusy(true);
    try {
      const data = await callAdminFunction(user, "admin-support-detail", { method: "POST", body: { id: detail.data.ticket.id, message: reply.trim() } });
      if (!data.created) throw new Error("Reply was not confirmed");
      setReply(""); onNotice("Support reply saved on the server."); await openDetail({ id: detail.data.ticket.id });
    } catch (err) { onNotice(`Reply failed: ${err.message}`); }
    finally { setDetailBusy(false); }
  };
  const changeUserStatus = async (uid, status) => {
    if (isOffline) { onNotice("Offline Mode: User actions are locked while offline."); return; }
    setBusyId(uid);
    try {
      const data = await callAdminFunction(user, "admin-user-action", { method: "PATCH", body: { uid, status } });
      if (!data.updated) throw new Error("User update was not confirmed");
      onNotice(`User account status updated to ${status}.`); await load();
    } catch (err) { onNotice(`User update failed: ${err.message}`); }
    finally { setBusyId(""); }
  };
  const forceLogoutUser = async (uid) => {
    if (isOffline) { onNotice("Offline Mode: Force logout is locked while offline."); return; }
    setBusyId(uid);
    try { const data = await callAdminFunction(user, "admin-user-force-logout", { method: "POST", body: { uid } }); if (!data.updated || !data.refreshTokensRevoked) throw new Error("Force logout was not confirmed"); onNotice(`Refresh tokens revoked for ${uid}. Android clients must reauthenticate on next token refresh.`); await load(); }
    catch (err) { onNotice(`Force logout failed: ${err.message}`); }
    finally { setBusyId(""); }
  };
  const changeUserRole = async (uid, role) => {
    if (isOffline) { onNotice("Offline Mode: Role changes are locked while offline."); return; }
    setBusyId(uid);
    try { const data = await callAdminFunction(user, "admin-user-role", { method: "PATCH", body: { uid, role } }); if (!data.updated || data.role !== role) throw new Error("Role update was not confirmed"); onNotice(`Application role changed to ${role}.`); await load(); }
    catch (err) { onNotice(`Role change failed: ${err.message}`); }
    finally { setBusyId(""); }
  };
  const permanentlyDeleteUser = async (uid) => {
    if (isOffline) { onNotice("Offline Mode: Account deletion is locked while offline."); return; }
    setBusyId(uid);
    try { const data = await callAdminFunction(user, "admin-user-delete", { method: "DELETE", body: { uid, confirmation: confirmationText } }); if (!data.deleted || !data.firebaseAuthDeleted) throw new Error("Permanent deletion was not confirmed"); onNotice(`Account deleted. ${Object.values(data.deletedRecords || {}).reduce((a,b)=>a+b,0)} related records removed; audit retained.`); setConfirmationText(""); await load(); }
    catch (err) { onNotice(`Account deletion failed: ${err.message}`); }
    finally { setBusyId(""); }
  };
  const runConfirmedUserAction = async () => {
    const action = confirmUser; setConfirmUser(null);
    if (action.kind === "status") await changeUserStatus(action.uid, action.status);
    if (action.kind === "logout") await forceLogoutUser(action.uid);
    if (action.kind === "role") await changeUserRole(action.uid, action.role);
    if (action.kind === "delete") await permanentlyDeleteUser(action.uid);
  };
  const indexExistingUsers = async () => {
    if (isOffline) return;
    setIndexing(true);
    try {
      let pageToken;
      let total = 0;
      do {
        const result = await callAdminFunction(user, "admin-user-index", { method: "POST", body: { ...(pageToken ? { pageToken } : {}) } });
        total += Number(result.processed || 0);
        pageToken = result.nextPageToken || null;
      } while (pageToken && total < 10000);
      onNotice(`Search index updated for ${total} Firebase Auth accounts${pageToken ? "; run again to continue" : "."}`);
      await load();
    } catch (err) { onNotice(`User search indexing failed: ${err.message}`); }
    finally { setIndexing(false); }
  };
  const createPrivacyRequest = async () => {
    if (isOffline) return;
    setDetailBusy(true);
    try {
      const data = await callAdminFunction(user, "admin-privacy", { method: "POST", body: { uid: privacyUid.trim(), type: privacyType } });
      if (!data.created) throw new Error("Privacy request was not queued");
      setPrivacyUid(""); onNotice(`Privacy request queued for approval: ${data.id}`); await load();
    } catch (err) { onNotice(`Privacy request failed: ${err.message}`); }
    finally { setDetailBusy(false); }
  };
  const rawRows = payload?.days || payload?.users || payload?.administrators || payload?.devices || payload?.tickets || payload?.reports || payload?.requests || payload?.candidates || payload?.logs || [];
  const rows = Array.isArray(rawRows) ? rawRows : [];
  const visibleRows = rows;
  const exportRows = (format) => { if (!visibleRows.length) { onNotice("There are no records on this page to export."); return; } const keys = columns; const quote = value => `"${String(value ?? "").replace(/"/g, '""')}"`; const content = format === "json" ? JSON.stringify(visibleRows, null, 2) : [keys.join(","), ...visibleRows.map(row => keys.map(key => quote(row[key])).join(","))].join("\n"); const blob = new Blob([content], { type: format === "json" ? "application/json;charset=utf-8" : "text/csv;charset=utf-8" }); const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = `prime-tube-${active.toLowerCase().replace(/[^a-z0-9]+/g,"-")}-page-${pageNumber}.${format}`; link.click(); URL.revokeObjectURL(url); onNotice(`${visibleRows.length} current-page records exported as ${format.toUpperCase()}.`); };
  const copyUid = async (uid) => { try { await navigator.clipboard.writeText(uid); setCopiedUid(uid); onNotice("User ID copied to clipboard."); window.setTimeout(() => setCopiedUid(""), 1800); } catch { onNotice("Clipboard access was blocked by the browser."); } };
  const goNextPage = () => { if (!payload?.nextCursor) return; setCursorHistory(history => [...history, cursor]); setCursor(payload.nextCursor); setPageNumber(number => number + 1); };
  const goPreviousPage = () => { if (cursorHistory.length === 0) return; const previous = cursorHistory[cursorHistory.length - 1]; setCursorHistory(history => history.slice(0, -1)); setCursor(previous); setPageNumber(number => Math.max(1, number - 1)); };
  const columns = active === "Analytics" ? ["date", "activeUsers", "newUsers", "sessions", "crashes", "anrs"] : active === "Users" ? ["uid", "displayName", "email", "status", "appRole", "online", "appVersion", "createdAt", "lastSeenAt"] : active === "Administrators" ? ["uid", "displayName", "email", "role", "source", "status", "lastSignInTime", "createdAt"] : active === "Audit Logs" ? ["createdAt", "actorUid", "action", "target", "outcome", "chain"] : active === "Devices" ? ["id", "uid", "platform", "appVersion", "pushPermission", "lastSeenAt"] : active === "Support Inbox" ? ["id", "subject", "category", "priority", "status", "createdAt"] : active === "Crash Reports" ? ["id", "type", "summary", "appVersion", "status", "createdAt"] : active === "Privacy Requests" ? ["id", "uid", "type", "status", "requestedAt"] : active === "Retention Preview" ? ["collection", "retentionDays", "candidateCount", "capped", "action"] : [];
  const savedColumns = Array.isArray(columnPreferences[active])
    ? columns.filter(column => columnPreferences[active].includes(column))
    : [];
  const displayedColumns = savedColumns.length ? savedColumns : columns;
  const toggleColumn = (column) => {
    const current = displayedColumns;
    const nextVisible = current.includes(column) ? current.filter(item => item !== column) : columns.filter(item => current.includes(item) || item === column);
    if (nextVisible.length === 0) return;
    const next = { ...columnPreferences, [active]: nextVisible };
    setColumnPreferences(next);
    try { localStorage.setItem("primeTubeAdminTableColumns.v1", JSON.stringify(next)); } catch { /* Current session remains usable. */ }
  };

  const title = active === "Crash Reports" ? "Crash & ANR reports" : active === "Audit Logs" ? "Administrator audit trail" : active;
  return <section className="panel" style={{padding:22}}>
    <div className="panel-head"><div><h2>{title}</h2><p>Live server data only · {payload ? "Connected" : "Connecting…"}{active === "Users" ? ` · Online now: ${payload?.onlineCount ?? "—"}` : ""}</p></div><div style={{display:"flex",gap:8,alignItems:"center"}}>{active === "Analytics" && <div className="segmented range-pills" role="group" aria-label="Analytics range">{[["24h","24h"],["7d","7d"],["30d","30d"],["90d","90d"]].map(([v,l])=><button key={v} className={period===v?"selected":""} onClick={()=>setPeriod(v)}>{l}</button>)}</div>}</div></div>
    {active === "Audit Logs" && payload && !loading && <div className="config-info" style={{marginTop:12}}><ShieldCheck size={15}/><span><b>Tamper-evident chain v2:</b> {rows.filter(r => r.chainVersion === 2).length} of {rows.length} entries on this page are hash-linked to the previous entry. Older entries are marked Legacy (pre-v2) — not tampered.</span></div>}
    {(["Users","Devices","Support Inbox","Crash Reports","Audit Logs"].includes(active)) && !loading && !error && <div className="user-table-tools"><label className="user-search"><Search size={15}/><input value={active === "Users" ? userSearch : collectionSearch} onChange={e=>{setCursor(null);setCursorHistory([]);setPageNumber(1);active === "Users" ? setUserSearch(e.target.value) : setCollectionSearch(e.target.value);}} placeholder={active === "Users" ? "Search all users by name, email or UID" : "Search by UID or exact record ID (where supported)"} aria-label={`Search ${active}`}/></label><label className="user-filter"><Filter size={15}/><select value={active === "Users" ? userStatusFilter : collectionFilter} onChange={e=>{setCursor(null);setCursorHistory([]);setPageNumber(1);active === "Users" ? setUserStatusFilter(e.target.value) : setCollectionFilter(e.target.value);}} aria-label={`Filter ${active}`}><option value="all">All statuses</option>{(active === "Users" ? [["active","Active"],["disabled","Banned / Disabled"],["pending","Pending"],["online","Online"],["offline","Offline"]] : active === "Support Inbox" ? [["open","Open"],["in_progress","In progress"],["resolved","Resolved"],["closed","Closed"]] : active === "Crash Reports" ? [["new","New"],["investigating","Investigating"],["resolved","Resolved"],["ignored","Ignored"]] : active === "Audit Logs" ? [["success","Success"],["failure","Failure"]] : []).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>{active === "Users" && adminRole === "super_admin" && <button className="secondary-btn" onClick={indexExistingUsers} disabled={indexing || isOffline}><RefreshCw size={13}/>{indexing ? "Indexing…" : "Index existing users"}</button>}<button className="secondary-btn columns-btn" onClick={()=>setColumnsOpen(open=>!open)} aria-expanded={columnsOpen}><SlidersHorizontal size={14}/> Columns</button><button className="secondary-btn" onClick={()=>exportRows("csv")}><FileDown size={14}/> CSV</button><button className="secondary-btn" onClick={()=>exportRows("json")}>JSON</button></div>}
    {columnsOpen && columns.length > 0 && <section className="table-column-preferences" aria-label="Table column preferences"><div><b>Visible columns</b><small>Choose which columns appear in this table. Export still includes all standard fields.</small></div><div className="table-column-options">{columns.map(column=><label key={column}><input type="checkbox" checked={displayedColumns.includes(column)} onChange={()=>toggleColumn(column)} disabled={displayedColumns.length===1 && displayedColumns.includes(column)}/><span>{column}</span></label>)}</div><button className="text-btn" onClick={()=>{const next={...columnPreferences};delete next[active];setColumnPreferences(next);try{localStorage.setItem("primeTubeAdminTableColumns.v1",JSON.stringify(next));}catch{} }}>Restore default columns</button></section>}
    {loading ? <ShimmerSkeleton rows={4} label={`Loading ${active} data`} /> : error ? <div className="auth-error" role="alert">{error}</div> : visibleRows.length === 0 ? <div className="coming-panel"><h2>{rows.length ? "No matching records" : "Nothing here yet"}</h2><p>{rows.length ? "Try changing the search text or status filter." : ({ Users: "No app users are registered yet. Users appear here after they sign in to the Android app.", Devices: "No devices have checked in yet.", Administrators: "No administrators found in the allowlist or Firestore.", Analytics: "No telemetry received for this range yet.", "Support Inbox": "No support tickets yet. New tickets from the app will appear here.", "Crash Reports": "No crash reports yet — that is good news.", "Privacy Requests": "No privacy requests are waiting.", "Audit Logs": "No audit entries match this view yet.", "Retention Preview": "No records are near their retention limit." })[active] || "No records yet."}</p>{!rows.length && <button className="secondary-btn" onClick={load}>Refresh</button>}</div> : <div className="data-table-wrap" style={{overflowX:"auto",marginTop:18}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:13,textAlign:"left"}}><thead><tr>{displayedColumns.map(c=><th key={c} style={{padding:11,borderBottom:"1px solid var(--line-field)",color:'var(--gold-text)',whiteSpace:"nowrap"}}>{c}</th>)}{["Support Inbox","Crash Reports","Users"].includes(active) && <th style={{padding:11,borderBottom:"1px solid var(--line-field)"}}>Actions</th>}</tr></thead><tbody>{visibleRows.map((row,i)=><tr key={row.id || row.uid || row.date || i}>{displayedColumns.map(c=><td key={c} style={{padding:11,borderBottom:"1px solid var(--line-soft)",maxWidth:260,overflowWrap:"anywhere",color:'var(--text-strong)'}}>{active === "Users" && c === "uid" ? <span className="copy-value"><button type="button" className="text-btn" onClick={()=>setInspectedUser(row)} title="Open User Inspector Drawer">{row[c] || "—"}</button><button className="copy-btn" onClick={()=>copyUid(row.uid)} aria-label="Copy user ID"><Copy size={13}/>{copiedUid === row.uid ? "Copied" : ""}</button></span> : active === "Users" && c === "online" ? (row.online ? "Online" : "Offline") : c === "chain" ? (row.chainVersion === 2 ? "v2 · hash-linked" : "Legacy") : row[c] == null ? "—" : String(row[c])}</td>)}{["Support Inbox","Crash Reports","Users"].includes(active) && <td style={{padding:11,borderBottom:"1px solid var(--line-soft)",whiteSpace:"nowrap"}}>{active === "Support Inbox" && <><button className="secondary-btn" onClick={()=>openDetail(row)}>Details</button> <select disabled={busyId===row.id || isOffline} value={row.status} onChange={e=>updateTicket(row.id,e.target.value)} style={{background:'var(--field-bg)',color:'var(--text-strong)',border:"1px solid var(--line-field)",padding:7,borderRadius:7}}>{["open","in_progress","resolved","closed"].map(v=><option key={v} value={v}>{v}</option>)}</select></>}{active === "Crash Reports" && <button className="secondary-btn" onClick={()=>openDetail(row)}>Details</button>}{active === "Users" && <div className="user-actions"><button className="secondary-btn" onClick={()=>setInspectedUser(row)} title="Inspect user profile, devices & logs"><Eye size={13}/> Inspect</button><button className="secondary-btn" disabled={busyId===row.uid || isOffline} onClick={()=>{setConfirmationText("");setConfirmUser({kind:"status",uid:row.uid,status:row.status === "disabled" ? "active" : "disabled"});}}>{row.status === "disabled" ? "Unban" : "Ban"}</button><button className="secondary-btn" disabled={busyId===row.uid || isOffline} onClick={()=>setConfirmUser({kind:"logout",uid:row.uid})}><UserX size={13}/> Force logout</button><select aria-label={`Change role for ${row.uid}`} value={row.appRole || "user"} disabled={busyId===row.uid || isOffline} onChange={e=>setConfirmUser({kind:"role",uid:row.uid,role:e.target.value})}><option value="user">User</option><option value="moderator">Moderator</option>{adminRole === "super_admin" && <option value="admin">Admin</option>}</select>{adminRole === "super_admin" && <HoldConfirmButton label="Hold 3s: Delete" holdingLabel="Hold…" holdDurationMs={3000} disabled={busyId===row.uid || isOffline} icon={Trash2} className="secondary-btn danger-btn" onConfirm={()=>{setConfirmationText("");setConfirmUser({kind:"delete",uid:row.uid});}} />}</div>}</td>}</tr>)}</tbody></table></div>}
    {["Users","Devices","Support Inbox","Crash Reports","Audit Logs"].includes(active) && !loading && !error && <PaginationControls page={pageNumber} count={rows.length} hasPrevious={pageNumber > 1} hasNext={Boolean(payload?.nextCursor)} onPrevious={goPreviousPage} onNext={goNextPage} busy={loading}/>}
    {inspectedUser && (
      <UserInspectorDrawer
        inspectedUser={inspectedUser}
        authenticatedUser={user}
        adminRole={adminRole}
        isOffline={isOffline}
        onClose={() => setInspectedUser(null)}
        onNotice={onNotice}
        onQuickAction={(act) => {
          setInspectedUser(null);
          if (act.kind === "logout_direct") {
            forceLogoutUser(act.uid);
          } else {
            setConfirmationText("");
            setConfirmUser(act);
          }
        }}
      />
    )}
    {confirmUser && <ConfirmDialog
      title={confirmUser.kind === "delete" ? "Permanently delete account?" : confirmUser.kind === "logout" ? "Force logout this user?" : confirmUser.kind === "role" ? "Confirm application role change" : `Confirm account ${confirmUser.status === "disabled" ? "ban" : "unban"}`}
      description={confirmUser.kind === "delete" ? "This permanently deletes the Firebase Authentication account and supported Prime Tube profile, device, crash, support and ingestion records. The audit record is retained. This action cannot be undone." : confirmUser.kind === "logout" ? "Firebase refresh tokens will be revoked and the server session epoch updated. Existing ID tokens may remain valid until expiry unless the client/backend checks revocation." : confirmUser.kind === "role" ? `Change this user's application role to ${confirmUser.role}. This does not grant Firebase Console or Admin Dashboard access.` : "This updates Firebase Authentication disabled state and the Prime Tube user profile. The action is audited."}
      code={confirmUser.uid}
      inputLabel={confirmUser.kind === "delete" ? "Type the exact UID to confirm deletion" : undefined}
      inputValue={confirmationText}
      inputPlaceholder={confirmUser.uid}
      onInputChange={setConfirmationText}
      confirmLabel={confirmUser.kind === "delete" ? "Permanently delete" : confirmUser.kind === "logout" ? "Revoke sessions" : confirmUser.kind === "role" ? "Change role" : confirmUser.status === "disabled" ? "Ban user" : "Unban user"}
      disabled={busyId === confirmUser.uid || isOffline || (confirmUser.kind === "delete" && confirmationText !== confirmUser.uid)}
      onCancel={()=>{setConfirmUser(null);setConfirmationText("");}}
      onConfirm={runConfirmedUserAction}
    />}
    {detail && <section className="panel" style={{marginTop:18,padding:20}}><div className="panel-head"><div><h2>{detail.kind === "Support Inbox" ? detail.data.ticket?.subject : detail.data.report?.summary}</h2><p>Protected detail · access logged</p></div><button className="secondary-btn" onClick={()=>setDetail(null)}>Close</button></div>{detail.kind === "Support Inbox" ? <><div style={{maxHeight:260,overflowY:"auto",display:"grid",gap:10,margin:"16px 0"}}>{(detail.data.messages||[]).map(m=><div key={m.id} className="config-info"><b>{m.authorType}</b><span>{m.body}</span><small>{m.createdAt || "—"}</small></div>)}</div><textarea value={reply} onChange={e=>setReply(e.target.value)} maxLength={5000} placeholder="Write an admin reply…" style={{width:"100%",minHeight:90,background:'var(--field-bg)',color:'var(--text-strong)',border:"1px solid var(--line-field)",borderRadius:8,padding:12}}/><button className="primary-btn" disabled={detailBusy || !reply.trim() || isOffline} onClick={sendReply}><Send size={14}/> Send reply</button></> : <><p>{detail.data.report?.type} · {detail.data.report?.appVersion}</p><pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",maxHeight:320,overflowY:"auto",background:'var(--panel-inset)',padding:14,borderRadius:8}}>{detail.data.report?.diagnostic || "No diagnostic detail supplied."}</pre><select disabled={isOffline} value={detail.data.report?.status || "new"} onChange={async e=>{const status=e.target.value;try{await callAdminFunction(user,"admin-crash-detail",{method:"PATCH",body:{id:detail.data.report.id,status}});onNotice("Crash report status updated.");await load();setDetail(null);}catch(err){onNotice(`Crash status update failed: ${err.message}`);}}}>{["new","investigating","resolved","ignored"].map(v=><option key={v}>{v}</option>)}</select></>}</section>}
    {active === "Privacy Requests" && <div className="config-info" style={{marginTop:16,display:"grid",gap:10}}><b>Queue a privacy request</b><input value={privacyUid} onChange={e=>setPrivacyUid(e.target.value)} placeholder="Firebase Auth UID"/><select value={privacyType} onChange={e=>setPrivacyType(e.target.value)}><option value="export">Data export request</option><option value="deletion">Data deletion request</option></select><button className="primary-btn" disabled={detailBusy || isOffline || privacyUid.trim().length < 20} onClick={createPrivacyRequest}>Queue for approval</button><small>Queues only. No export or deletion is performed. Fulfilment requires separate approval and workflow.</small></div>}
    {active === "Retention Preview" && <p className="config-note">Preview only. No records are deleted. Retention periods require legal/privacy approval.</p>}
    {detailBusy && <p role="status">Loading protected details…</p>}
  </section>;
}
