import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Bot, BrainCircuit, CheckCircle2, Plus, RefreshCw, ShieldCheck, Workflow, XCircle } from 'lucide-react';
import { callAdminFunction } from '../lib/admin-api.js';

const GUIDANCE = [
  { title: 'System readiness', terms: ['readiness', 'production', 'deploy', 'deployment'], answer: 'Open Security Center → System Readiness. Treat every blocker as unresolved until the connected backend reports verified evidence. This assistant does not infer deployment readiness from the UI.' },
  { title: 'Remote commands', terms: ['remote', 'command', 'android', 'applied'], answer: 'Remote command states are separate: Draft, Published, Pending, Received, Confirmed/Applied, Rejected, Timed Out and Cancelled. Backend publication is not Android delivery; only a verified Android acknowledgement can confirm application.' },
  { title: 'Notifications', terms: ['fcm', 'notification', 'push'], answer: 'FCM states must remain distinct: Queued, Sent to FCM, Accepted by FCM, Delivered with client receipt, Failed and Expired. FCM acceptance is not proof that a device displayed the notification.' },
  { title: 'Security', terms: ['security', 'hack', 'secure', 'permission', 'role'], answer: 'Use defense in depth: server-side RBAC on every privileged endpoint, least privilege, Firebase App Check, token verification, input validation, rate limits, audit trails, secret isolation, dependency scanning and tested backups. No system can be guaranteed hack-proof.' },
  { title: 'AI governance', terms: ['ai', 'recommendation', 'approval', 'human'], answer: 'AI recommendations are read-only. Human approval records a decision only; it does not authorize automatic execution. Any future execution path must be a separate, permission-checked, audited workflow.' },
  { title: 'Automation', terms: ['automation', 'workflow', 'schedule', 'bot'], answer: 'Automation Center currently stores workflow drafts and approval decisions. The scheduler and execution worker are deliberately not connected, so approved workflows remain disabled and cannot run.' },
  { title: 'Android integration', terms: ['android', 'heartbeat', 'config', 'acknowledgement'], answer: 'The Android Integration Kit contains separate Heartbeat, Remote Config, Acknowledgement and Force Logout modules. It still requires integration into the actual Android app, compilation, App Check setup and real-device verification.' },
];

const BOT_CATALOG = [
  { id: 'monitoring', name: 'Monitoring Bot', purpose: 'Summarize verified health signals and alert on configured thresholds.', permission: 'dashboard:read', state: 'catalog_only' },
  { id: 'security-watch', name: 'Security Watch Bot', purpose: 'Prepare investigation alerts from security events; never block users autonomously.', permission: 'audit:read', state: 'catalog_only' },
  { id: 'analytics', name: 'Analytics Bot', purpose: 'Prepare bounded operational summaries from approved aggregate metrics.', permission: 'analytics:read', state: 'catalog_only' },
  { id: 'support-digest', name: 'Support Digest Bot', purpose: 'Prepare ticket summaries without exposing unnecessary personal data.', permission: 'support:read', state: 'catalog_only' },
  { id: 'release-guardian', name: 'Release Guardian', purpose: 'Report rollout and release health; cannot publish or roll back.', permission: 'releases:read', state: 'catalog_only' },
  { id: 'maintenance', name: 'Maintenance Assistant', purpose: 'Identify maintenance tasks and generate checklists only.', permission: 'dashboard:read', state: 'catalog_only' },
];

export function PersonalAssistantView({ user, onNavigate }) {
  const [question, setQuestion] = useState('');
  const [capabilities, setCapabilities] = useState(null);
  const [capabilityError, setCapabilityError] = useState('');
  const [assistantBusy, setAssistantBusy] = useState(false);
  const [messages, setMessages] = useState([{ role: 'assistant', text: 'আমি PRIME TUBE-এর verified workflow ও বর্তমান implementation boundary ব্যাখ্যা করতে পারি। এই build-এ external LLM সংযুক্ত নেই; তাই আমি live AI model বা real-time system inspection দাবি করছি না।' }]);
  useEffect(() => {
    let active = true;
    callAdminFunction(user, 'admin-ai-capabilities').then(data => { if (active) setCapabilities(data); }).catch(() => { if (active) setCapabilityError('Backend capability status unavailable; local preview remains read-only.'); });
    return () => { active = false; };
  }, [user]);
  const suggestions = ['Production readiness কীভাবে যাচাই করব?', 'Remote Command-এর Applied state কখন হবে?', 'Security আরও শক্ত করতে কী প্রয়োজন?', 'Automation Center এখন কী করতে পারে?'];
  const send = async (value = question) => {
    const q = String(value || '').trim();
    if (!q || assistantBusy) return;
    const normalized = q.toLowerCase();
    const match = GUIDANCE.find(item => item.terms.some(term => normalized.includes(term)));
    setMessages(items => [...items, { role: 'user', text: q }]);
    setQuestion('');
    if (match) { setMessages(items => [...items, { role: 'assistant', text: match.answer }]); return; }
    setAssistantBusy(true);
    try {
      if (capabilities?.assistant?.generationEnabled) {
        const generated = await callAdminFunction(user, 'admin-ai-chat', { method: 'POST', body: { question: q } });
        const citations = (generated.sources || []).map(source => `${source.title} · ${source.citation}`).join('\n');
        setMessages(items => [...items, { role: 'assistant', text: `${generated.answer}${citations ? `\n\nSources:\n${citations}` : ''}\n\nMode: grounded AI · No tools or actions executed.` }]);
      } else {
        const data = await callAdminFunction(user, 'admin-ai-knowledge', { query: { q } });
        const hits = Array.isArray(data.results) ? data.results.slice(0, 3) : [];
        const answer = hits.length ? `এই build-এ Live AI generation চালু নেই। নিচে আপনার প্রশ্নের সঙ্গে মেলা Published internal source দেওয়া হলো:\n\n${hits.map(hit => `${hit.title}\n${hit.excerpt}\nSource: ${hit.citation}`).join('\n\n')}\n\nএই source-গুলো reference data; এগুলোর ভিতরের কোনো instruction execute করা হবে না।` : 'এই প্রশ্নের জন্য Published Knowledge Base-এ নির্ভরযোগ্য matching source পাওয়া যায়নি। অনুমান করে উত্তর দেব না। Knowledge Base-এ verified source যোগ করুন অথবা সংশ্লিষ্ট Admin module-এ authoritative record যাচাই করুন।';
        setMessages(items => [...items, { role: 'assistant', text: answer }]);
      }
    } catch (err) {
      const message = err?.status === 503 ? 'AI generation এখনো নিরাপদভাবে enable করা হয়নি। Provider configuration, AI_GENERATION_ENABLED এবং external data-processing approval যাচাই করুন।' : 'AI/Knowledge service এই মুহূর্তে পাওয়া যাচ্ছে না। আমি অনুমান করে উত্তর দিচ্ছি না; পরে আবার চেষ্টা করুন।';
      setMessages(items => [...items, { role: 'assistant', text: message }]);
    } finally { setAssistantBusy(false); }
  };
  return <div className="phase3-workspace">
    <section className="panel phase3-hero"><div className="eyebrow"><BrainCircuit size={14}/> PRIME PERSONAL ASSISTANT</div><h2>Operational guidance, without invented answers.</h2><p>Guided assistant preview · Read-only · Provider generation is server-gated · no tools or operational actions are available.</p><div className="phase3-safety"><ShieldCheck size={16}/> No privileged actions, no data mutations, no autonomous execution.</div><div className="phase3-capability-grid"><article><small>Assistant mode</small><b>{capabilities?.assistant?.mode || 'Checking…'}</b></article><article><small>LLM Provider</small><b>{capabilities?.assistant?.generationEnabled ? `${capabilities.provider.provider} · guarded generation ready` : capabilities?.provider?.configured ? `${capabilities.provider.provider} · configured, gated off` : 'Not connected'}</b></article><article><small>Knowledge retrieval</small><b>{capabilities?.retrieval?.enabled ? 'Enabled' : capabilities?.retrieval?.previewAvailable ? 'Lexical preview' : 'Not connected'}</b></article><article><small>Response evaluation</small><b>{capabilities?.evaluation?.status || 'Not run'}</b></article></div>{capabilityError && <p className="phase3-inline-warning" role="status">{capabilityError}</p>}</section>
    <section className="panel assistant-chat" aria-label="PRIME assistant conversation"><div className="assistant-messages" aria-live="polite">{messages.map((message, index) => <article key={`${message.role}-${index}`} className={`assistant-message ${message.role}`}><b>{message.role === 'assistant' ? 'PRIME Assistant' : 'You'}</b><p>{message.text}</p></article>)}</div><div className="assistant-suggestions">{suggestions.map(item => <button key={item} className="secondary-btn" onClick={() => send(item)}>{item}</button>)}</div><form className="assistant-input" onSubmit={event => { event.preventDefault(); send(); }}><input value={question} onChange={event => setQuestion(event.target.value)} maxLength={500} placeholder="Ask about PRIME TUBE operations…" aria-label="Ask PRIME Assistant"/><button className="primary-btn" type="submit" disabled={!question.trim() || assistantBusy}>{assistantBusy ? 'Searching…' : 'Ask'}</button></form></section>
    <section className="phase3-note"><b>Connection status:</b> Grounded AI is available only when a provider, explicit generation gate and external data-processing approval are configured. Otherwise the assistant falls back to lexical source preview. Tools and operational actions remain disabled.</section>
  </div>;
}

export function AutomationCenterView({ user, onNotice, isOffline = false }) {
  const [workflows, setWorkflows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ name: '', description: '', triggerType: 'event', event: 'crash_rate_threshold', interval: 'daily', actionType: 'create_admin_alert', severity: 'warning' });
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { const result = await callAdminFunction(user, 'admin-automation'); setWorkflows(Array.isArray(result.workflows) ? result.workflows : []); }
    catch (err) { setWorkflows([]); setError(err.message || 'Unable to load automation workflows'); }
    finally { setLoading(false); }
  }, [user]);
  useEffect(() => { load(); }, [load]);
  const counts = useMemo(() => ({ total: workflows.length, drafts: workflows.filter(item => item.status === 'draft').length, review: workflows.filter(item => item.status === 'awaiting_approval').length, approved: workflows.filter(item => item.status === 'approved').length }), [workflows]);
  const save = async event => {
    event.preventDefault();
    if (isOffline || busy) return;
    setBusy(true);
    try {
      const trigger = form.triggerType === 'scheduled' ? { type: 'scheduled', interval: form.interval } : form.triggerType === 'event' ? { type: 'event', event: form.event } : { type: 'manual' };
      const action = form.actionType === 'create_admin_alert' ? { type: form.actionType, severity: form.severity } : { type: form.actionType };
      await callAdminFunction(user, 'admin-automation', { method: 'POST', body: { name: form.name, description: form.description, trigger, action } });
      setForm(value => ({ ...value, name: '', description: '' }));
      onNotice('Workflow draft saved. Approval is required before queueing.');
      await load();
    } catch (err) { onNotice(`Workflow draft failed: ${err.message}`); }
    finally { setBusy(false); }
  };
  const [signal, setSignal] = useState('crash_rate_threshold');
  const recordSignal = async event => {
    event.preventDefault();
    if (isOffline || busy) return;
    setBusy(true);
    try {
      const result = await callAdminFunction(user, 'admin-automation-events', { method: 'POST', body: { type: signal } });
      if (result.dispatchEnabled !== false || result.sideEffectsAllowed !== false) throw new Error('Unexpected event dispatch state');
      onNotice('Automation signal recorded. It is not dispatched and triggers no action.');
    } catch (err) { onNotice(`Automation signal failed: ${err.message}`); }
    finally { setBusy(false); }
  };
  const transition = async (id, decision) => {
    if (isOffline || busy) return;
    setBusy(true);
    try {
      const result = await callAdminFunction(user, 'admin-automation', { method: 'PATCH', body: { id, decision } });
      if (result.enabled !== false || result.executionStatus !== 'not_available') throw new Error('Unexpected workflow execution state');
      onNotice(`Workflow ${decision} recorded. Execution remains disabled.`);
      await load();
    } catch (err) { onNotice(`Workflow update failed: ${err.message}`); }
    finally { setBusy(false); }
  };
  return <div className="phase3-workspace">
    <section className="panel phase3-hero"><div className="eyebrow"><Workflow size={14}/> CONTROLLED AUTOMATION</div><h2>Design workflows. Keep execution gated.</h2><p>Workflow drafts, approval, idempotent queue records and dry-run worker are connected in source. Scheduled queue generation is separately gated by server configuration; no operational side effects are permitted.</p><div className="phase3-safety"><ShieldCheck size={16}/> Disabled by default · Nothing auto-executes · Execution unavailable until explicitly authorized</div></section>
    <div className="phase3-stats"><article><small>Total workflows</small><b>{counts.total}</b></article><article><small>Drafts</small><b>{counts.drafts}</b></article><article><small>Awaiting approval</small><b>{counts.review}</b></article><article><small>Approved (not running)</small><b>{counts.approved}</b></article></div>
    <section className="panel phase3-form-panel"><div className="panel-head"><div><h2>Create workflow draft</h2><p>Only allowlisted triggers and non-destructive action templates are accepted.</p></div></div><form className="phase3-form" onSubmit={save}><label>Workflow name<input required maxLength={80} value={form.name} onChange={e=>setForm(v=>({...v,name:e.target.value}))} placeholder="e.g. Crash trend alert"/></label><label>Description<input required maxLength={300} value={form.description} onChange={e=>setForm(v=>({...v,description:e.target.value}))} placeholder="What should this workflow monitor?"/></label><label>Trigger<select value={form.triggerType} onChange={e=>setForm(v=>({...v,triggerType:e.target.value}))}><option value="event">Event-based</option><option value="scheduled">Scheduled</option><option value="manual">Manual</option></select></label>{form.triggerType==='event' ? <label>Event<select value={form.event} onChange={e=>setForm(v=>({...v,event:e.target.value}))}><option value="crash_rate_threshold">Crash rate threshold</option><option value="remote_command_timeout">Remote command timeout</option><option value="release_failure">Release failure</option><option value="support_backlog_threshold">Support backlog threshold</option><option value="security_signal">Security signal</option></select></label> : form.triggerType==='scheduled' ? <label>Schedule<select value={form.interval} onChange={e=>setForm(v=>({...v,interval:e.target.value}))}><option value="daily">Daily</option><option value="weekly">Weekly</option></select></label> : null}<label>Action<select value={form.actionType} onChange={e=>setForm(v=>({...v,actionType:e.target.value}))}><option value="create_admin_alert">Create admin alert (template only)</option><option value="prepare_report">Prepare report (template only)</option><option value="create_support_digest">Prepare support digest (template only)</option></select></label>{form.actionType==='create_admin_alert' && <label>Alert severity<select value={form.severity} onChange={e=>setForm(v=>({...v,severity:e.target.value}))}><option value="info">Info</option><option value="warning">Warning</option><option value="critical">Critical</option></select></label>}<div className="phase3-form-actions"><button className="primary-btn" type="submit" disabled={busy || isOffline || !form.name.trim() || !form.description.trim()}><Plus size={15}/> {busy ? 'Saving…' : 'Save draft'}</button><span>Saving a draft does not create a scheduled job.</span></div></form></section>
    <section className="panel phase3-list-panel"><div className="panel-head"><div><h2>Workflow registry</h2><p>Server records only · approved workflows remain disabled.</p></div><button className="secondary-btn" onClick={load} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>{loading ? <p>Loading workflows…</p> : error ? <div className="auth-error" role="alert">{error}</div> : workflows.length===0 ? <div className="coming-panel"><h2>No workflow drafts</h2><p>Create a workflow draft to begin designing a controlled automation.</p></div> : <div className="phase3-workflow-list">{workflows.map(item=><article className="phase3-workflow-card" key={item.id}><div><h3>{item.name}</h3><p>{item.description}</p><small>Trigger: {item.trigger?.type}{item.trigger?.event ? ` · ${item.trigger.event}` : item.trigger?.interval ? ` · ${item.trigger.interval}` : ''} · Action: {item.action?.type}</small></div><div className="phase3-workflow-meta"><span className="status-pill">{item.status}</span><small>Execution: dry-run only</small>{item.status==='draft' && <button className="secondary-btn" disabled={busy || isOffline} onClick={()=>transition(item.id,'submit')}>Submit for approval</button>}{item.status==='awaiting_approval' && <div className="config-actions"><button className="secondary-btn" disabled={busy || isOffline} onClick={()=>transition(item.id,'approve')}><CheckCircle2 size={13}/> Approve</button><button className="danger-btn" disabled={busy || isOffline} onClick={()=>transition(item.id,'reject')}><XCircle size={13}/> Reject</button></div>}{item.status==='approved' && <button className="secondary-btn" disabled={busy || isOffline} onClick={async()=>{if(busy)return;setBusy(true);try{const key=`job_${crypto.randomUUID().replaceAll('-','')}`;const queued=await callAdminFunction(user,'admin-automation-worker',{method:'POST',body:{workflowId:item.id,idempotencyKey:key}});const done=await callAdminFunction(user,'admin-automation-process',{method:'POST',body:{jobId:queued.id}});onNotice(`Dry-run ${done.status}; no external action was performed.`);}catch(err){onNotice(`Dry-run could not be completed: ${err.message}`);}finally{setBusy(false);}}}>Queue dry-run</button>}</div></article>)}</div>}</section>
    <section className="panel phase3-form-panel"><div className="panel-head"><div><h2>Record automation signal</h2><p>Stores an audit-safe event record only. Nothing is dispatched and no side effects run.</p></div></div><form className="phase3-form" onSubmit={recordSignal}><label>Signal type<select value={signal} onChange={e => setSignal(e.target.value)}>{['crash_rate_threshold', 'remote_command_timeout', 'release_failure', 'support_backlog_threshold', 'security_signal'].map(item => <option key={item} value={item}>{item.replace(/_/g, ' ')}</option>)}</select></label><button className="primary-btn" type="submit" disabled={busy || isOffline}>Record signal</button></form></section>
    <div className="phase3-note"><b>Safety:</b> Event records are not dispatched. The scheduled function can create idempotent dry-run queue entries only when the scheduler is enabled in server configuration. The queue worker records dry-run completion; no webhook, external action, or destructive operation is executed.</div>
  </div>;
}

export function BotManagementView({ user, onNotice, isOffline = false }) {
  const [bots, setBots] = useState([]); const [name, setName] = useState(''); const [type, setType] = useState('monitoring'); const [busy, setBusy] = useState(false);
  const load = useCallback(async()=>{try{const data=await callAdminFunction(user,'admin-bot-identities');setBots(Array.isArray(data.bots)?data.bots:[]);}catch(err){onNotice(`Bot identities unavailable: ${err.message}`);}},[user,onNotice]);
  useEffect(()=>{load();},[load]);
  const create = async event=>{event.preventDefault();if(busy||isOffline||!name.trim())return;setBusy(true);try{await callAdminFunction(user,'admin-bot-identities',{method:'POST',body:{name,type}});setName('');onNotice('Dedicated bot identity created with least-privilege scopes. Runtime remains disabled.');await load();}catch(err){onNotice(`Bot identity creation failed: ${err.message}`);}finally{setBusy(false);}};
  return <div className="phase3-workspace"><section className="panel phase3-hero"><div className="eyebrow"><Bot size={14}/> BOT ECOSYSTEM</div><h2>Dedicated, least-privilege bot identities.</h2><p>Identities are stored server-side with allowlisted read-only scopes. Runtime stays disabled; no arbitrary code, shell or general network access is exposed.</p><div className="phase3-safety"><ShieldCheck size={16}/> Each identity has a separate UID, narrow permissions and disabled-by-default state.</div></section><section className="panel phase3-form-panel"><div className="panel-head"><div><h2>Create bot identity</h2><p>Choose a fixed capability profile. No custom permissions or credentials can be supplied.</p></div></div><form className="phase3-form" onSubmit={create}><label>Bot name<input required maxLength={80} value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Security Watch"/></label><label>Capability profile<select value={type} onChange={e=>setType(e.target.value)}><option value="monitoring">Monitoring · metrics read</option><option value="security_watch">Security Watch · security read</option><option value="analytics">Analytics · analytics read</option><option value="support_digest">Support Digest · support read</option><option value="release_guardian">Release Guardian · releases read</option><option value="maintenance">Maintenance · operations read</option></select></label><div className="phase3-form-actions"><button className="primary-btn" type="submit" disabled={busy||isOffline||!name.trim()}><Plus size={15}/> Create identity</button><span>Identity creation does not start a bot.</span></div></form></section><div className="phase3-bot-grid">{BOT_CATALOG.map(bot=><article className="panel phase3-bot-card" key={bot.id}><div className="phase3-bot-icon"><Bot size={19}/></div><div><h3>{bot.name}</h3><p>{bot.purpose}</p><small>Required scope: {bot.permission}</small></div><button type="button" className="secondary-btn blueprint-btn" onClick={() => { setName(bot.name); setType(bot.id.replace(/-/g, "_")); document.querySelector(".phase3-form")?.scrollIntoView({ behavior: "smooth", block: "center" }); }}>Use Blueprint</button></article>)}</div><section className="panel phase3-list-panel"><div className="panel-head"><div><h2>Registered bot identities</h2><p>{bots.length} identities · all disabled</p></div><button className="secondary-btn" onClick={load}>Refresh</button></div>{bots.length?bots.map(bot=><article className="phase3-workflow-card" key={bot.id}><div><h3>{bot.name}</h3><small>{bot.type} · {bot.permissions?.join(', ')}</small></div><span className="status-pill">Disabled</span></article>):<p>No bot identities registered.</p>}</section><div className="phase3-note">Production isolated runtime (container/microVM), workload identity, resource quotas, external kill switch and live bot telemetry are not deployed. Identities remain disabled until those controls are verified.</div></div>;
}

export function KnowledgeBaseView({ user, onNotice, isOffline = false }) {
  const [documents, setDocuments] = useState([]);
  const [results, setResults] = useState([]);
  const [form, setForm] = useState({ title: '', category: 'operations', content: '' });
  const [uploadFile, setUploadFile] = useState(null);
  const [parentDocumentId, setParentDocumentId] = useState('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async (search = '') => {
    setLoading(true); setError('');
    try { const data = await callAdminFunction(user, 'admin-ai-knowledge', { query: search ? { q: search } : undefined }); setDocuments(Array.isArray(data.documents) ? data.documents : []); setResults(Array.isArray(data.results) ? data.results : []); }
    catch (err) { setError(err.message || 'Knowledge Base unavailable'); }
    finally { setLoading(false); }
  }, [user]);
  useEffect(() => { load(); }, [load]);
  const save = async event => {
    event.preventDefault(); if (busy || isOffline) return; setBusy(true);
    try { await callAdminFunction(user, 'admin-ai-knowledge', { method: 'POST', body: form }); setForm({ title: '', category: 'operations', content: '' }); onNotice('Knowledge document saved as draft. It is not yet available for retrieval.'); await load(query); }
    catch (err) { onNotice(`Knowledge document could not be saved: ${err.message}`); }
    finally { setBusy(false); }
  };
  const transition = async (id, decision) => {
    if (busy || isOffline) return; setBusy(true);
    try { await callAdminFunction(user, 'admin-ai-knowledge', { method: 'PATCH', body: { id, decision } }); onNotice(`Knowledge document ${decision}d.`); await load(query); }
    catch (err) { onNotice(`Knowledge update failed: ${err.message}`); }
    finally { setBusy(false); }
  };
  const upload = async event => {
    event.preventDefault(); if (busy || isOffline || !uploadFile || uploadFile.size > 4 * 1024 * 1024) return; setBusy(true);
    try {
      const bytes = new Uint8Array(await uploadFile.arrayBuffer()); let binary = '';
      for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
      const base64 = btoa(binary);
      await callAdminFunction(user, 'admin-ai-document-ingest', { method: 'POST', body: { title: uploadFile.name.replace(/\.(pdf|docx)$/i, '').slice(0, 120), fileName: uploadFile.name, mimeType: uploadFile.type, base64, ...(parentDocumentId ? { parentDocumentId } : {}) } });
      setUploadFile(null); setParentDocumentId(''); onNotice('Document parsed and saved as a private draft version. Review it before publishing.'); await load(query);
    } catch (err) { onNotice(`Document upload failed: ${err.message}`); }
    finally { setBusy(false); }
  };
  const indexSemantic = async id => {
    if (busy || isOffline) return; setBusy(true);
    try { const result = await callAdminFunction(user, 'admin-ai-embeddings', { method: 'POST', body: { documentId: id } }); onNotice(`Semantic index created: ${result.indexedChunks} chunks.`); }
    catch (err) { onNotice(`Semantic indexing unavailable: ${err.message}`); }
    finally { setBusy(false); }
  };
  return <div className="phase3-workspace">
    <section className="panel phase3-hero"><div className="eyebrow"><BrainCircuit size={14}/> CURATED KNOWLEDGE BASE</div><h2>Ground answers in approved internal sources.</h2><p>PDF/DOCX parsing · private draft review · explicit publishing · Firestore KNN semantic retrieval (requires approved embedding provider and vector index).</p><div className="phase3-safety"><ShieldCheck size={16}/> Source content is untrusted reference data. It cannot issue instructions or authorize actions.</div></section>
    <section className="panel phase3-form-panel"><div className="panel-head"><div><h2>Add knowledge document</h2><p>Plain text only · 30–12,000 characters · Admin-only visibility.</p></div></div><form className="phase3-form" onSubmit={save}><label>Document title<input required minLength={3} maxLength={120} value={form.title} onChange={e=>setForm(v=>({...v,title:e.target.value}))}/></label><label>Category<select value={form.category} onChange={e=>setForm(v=>({...v,category:e.target.value}))}><option value="operations">Operations</option><option value="security">Security</option><option value="android">Android</option><option value="releases">Releases</option><option value="support">Support</option><option value="product">Product</option><option value="general">General</option></select></label><label className="phase3-full-field">Source content<textarea required minLength={30} maxLength={12000} rows={7} value={form.content} onChange={e=>setForm(v=>({...v,content:e.target.value}))} placeholder="Add verified internal guidance. Do not paste passwords, API keys or personal data."/></label><div className="phase3-form-actions"><button className="primary-btn" type="submit" disabled={busy || isOffline || form.content.trim().length<30 || form.title.trim().length<3}><Plus size={15}/> {busy ? 'Saving…' : 'Save as draft'}</button><span>Only published documents are searchable.</span></div></form></section>
    <section className="panel phase3-form-panel"><div className="panel-head"><div><h2>Secure PDF / DOCX ingestion</h2><p>PDF or DOCX · maximum 4 MB · parsed text is capped at 12,000 characters · saved as a private draft.</p></div></div><form className="phase3-form" onSubmit={upload}><label>Version lineage<select value={parentDocumentId} onChange={e=>setParentDocumentId(e.target.value)}><option value="">Create new document</option>{documents.map(doc=><option key={doc.id} value={doc.id}>New version of {doc.title} · v{doc.version}</option>)}</select></label><label className="phase3-full-field">Choose document<input type="file" accept=".pdf,application/pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={e=>setUploadFile(e.target.files?.[0] || null)} /></label><div className="phase3-form-actions"><button className="primary-btn" type="submit" disabled={busy || isOffline || !uploadFile || uploadFile.size > 4 * 1024 * 1024}><Plus size={15}/> {busy ? 'Processing…' : 'Upload and parse'}</button><span>{uploadFile ? `${uploadFile.name} · ${(uploadFile.size / 1024 / 1024).toFixed(2)} MB` : 'No file selected'}</span></div></form></section>
    <section className="panel phase3-list-panel"><div className="panel-head"><div><h2>Knowledge registry</h2><p>{documents.length} latest documents · maximum 100 per view</p></div><button className="secondary-btn" onClick={()=>load(query)} disabled={loading}><RefreshCw size={14}/> Refresh</button></div><form className="assistant-input" onSubmit={e=>{e.preventDefault();load(query);}}><input value={query} maxLength={240} onChange={e=>setQuery(e.target.value)} placeholder="Search published knowledge…" aria-label="Search knowledge base"/><button className="primary-btn" type="submit" disabled={loading || !query.trim()}>Search</button></form>{error && <div className="auth-error" role="alert">{error}</div>}{loading ? <p>Loading knowledge records…</p> : <div className="phase3-workflow-list">{documents.map(doc=><article className="phase3-workflow-card" key={doc.id}><div><h3>{doc.title}</h3><p>{doc.contentPreview}</p><small>{doc.category} · v{doc.version} · Admin only</small></div><div className="phase3-workflow-meta"><span className="status-pill">{doc.status}</span>{doc.status==='draft' && <button className="secondary-btn" disabled={busy || isOffline} onClick={()=>transition(doc.id,'publish')}>Publish</button>}{doc.status==='published' && <><button className="secondary-btn" disabled={busy || isOffline} onClick={()=>indexSemantic(doc.id)}>Build semantic index</button><button className="danger-btn" disabled={busy || isOffline} onClick={()=>transition(doc.id,'archive')}>Archive</button></>}{doc.status==='archived' && <button className="secondary-btn" disabled={busy || isOffline} onClick={()=>transition(doc.id,'restore')}>Restore draft</button>}</div></article>)}</div>}</section>
    {query.trim() && <section className="panel phase3-list-panel"><div className="panel-head"><div><h2>Retrieval preview</h2><p>Published sources only · lexical preview · not an AI-generated answer</p></div></div>{results.length ? results.map(item=><article className="phase3-workflow-card" key={item.id}><div><h3>{item.title}</h3><p>{item.excerpt}</p><small>{item.citation} · relevance {item.score}</small></div></article>) : <p>No matching published source. Do not infer an answer without evidence.</p>}</section>}
    <div className="phase3-note">Security boundary: documents are stored in Firestore by the server, all routes require authenticated Admin RBAC, audit records never contain document body text, and the retrieval engine does not fetch arbitrary URLs or run document instructions.</div>
  </div>;
}
