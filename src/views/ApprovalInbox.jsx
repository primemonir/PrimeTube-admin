import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock3, RefreshCw, ShieldCheck, XCircle } from 'lucide-react';
import { callAdminFunction } from '../lib/admin-api.js';

export default function ApprovalInbox({ user, onNotice, isOffline = false }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('pending');
  const [busyId, setBusyId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await callAdminFunction(user, 'admin-ai-governance');
      setItems(Array.isArray(result.recommendations) ? result.recommendations : []);
    } catch (err) {
      setItems([]);
      setError(err.message || 'Unable to load approval items');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { load(); }, [load]);

  const counts = useMemo(() => ({
    pending: items.filter(item => (item.approvalStatus || 'awaiting_review') === 'awaiting_review').length,
    approved: items.filter(item => item.approvalStatus === 'approved').length,
    rejected: items.filter(item => item.approvalStatus === 'rejected').length,
  }), [items]);

  const visible = useMemo(() => filter === 'all'
    ? items
    : items.filter(item => filter === 'pending'
      ? (item.approvalStatus || 'awaiting_review') === 'awaiting_review'
      : item.approvalStatus === filter), [items, filter]);

  const decide = async (id, decision) => {
    if (isOffline || !id || busyId) return;
    setBusyId(id);
    try {
      const result = await callAdminFunction(user, 'admin-ai-governance', {
        method: 'PATCH', body: { id, decision },
      });
      if (result.executionStatus !== 'not_authorized' || result.autoExecute !== false) {
        throw new Error('Approval response violated the no-execution safety contract');
      }
      onNotice(`Human ${decision} decision recorded. No operational action was executed.`);
      await load();
    } catch (err) {
      onNotice(`Approval decision failed: ${err.message}`);
    } finally {
      setBusyId('');
    }
  };

  return <div className="approval-workspace">
    <section className="panel approval-hero">
      <div className="panel-head">
        <div>
          <div className="eyebrow">GOVERNANCE / HUMAN-IN-THE-LOOP</div>
          <h2>Universal Approval Inbox</h2>
          <p>One review queue for approval sources currently connected to the backend.</p>
        </div>
        <button className="secondary-btn" onClick={load} disabled={loading} aria-label="Refresh approval inbox">
          <RefreshCw size={14}/> Refresh
        </button>
      </div>
      <div className="config-warning"><ShieldCheck size={17}/> Safety boundary: this inbox currently receives AI recommendations only. Approval records a human decision; it never executes an action.</div>
      <div className="approval-stats" aria-label="Approval counts">
        <button className={filter === 'pending' ? 'active' : ''} onClick={() => setFilter('pending')}><b>{counts.pending}</b><span>Pending review</span></button>
        <button className={filter === 'approved' ? 'active' : ''} onClick={() => setFilter('approved')}><b>{counts.approved}</b><span>Approved</span></button>
        <button className={filter === 'rejected' ? 'active' : ''} onClick={() => setFilter('rejected')}><b>{counts.rejected}</b><span>Rejected</span></button>
        <button className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}><b>{items.length}</b><span>All records</span></button>
      </div>
    </section>

    <section className="panel approval-list">
      <div className="panel-head"><div><h2>{filter === 'pending' ? 'Awaiting your review' : filter === 'all' ? 'Approval history' : `${filter[0].toUpperCase()}${filter.slice(1)} decisions`}</h2><p>Server-provided records only · no sample approvals</p></div></div>
      {loading ? <p role="status">Loading approval records…</p>
        : error ? <div className="auth-error" role="alert">{error}</div>
        : visible.length === 0 ? <div className="coming-panel"><Clock3 size={22}/><h2>No approval records</h2><p>{filter === 'pending' ? 'There are currently no recommendations awaiting human review.' : 'No records match this view.'}</p></div>
        : <div className="approval-cards">{visible.map(item => {
          const pending = (item.approvalStatus || 'awaiting_review') === 'awaiting_review';
          return <article className="approval-card" key={item.id}>
            <div className="panel-head">
              <div><span className="eyebrow">AI RECOMMENDATION</span><h3>{item.action || 'Unspecified recommendation'}</h3><p>{item.explanation || 'No explanation supplied.'}</p></div>
              <span className={`status-pill ${pending ? 'status-pending' : ''}`}>{item.approvalStatus || 'awaiting_review'}</span>
            </div>
            <div className="approval-evidence">
              <span><b>Evidence</b>{item.sourceWindow || 'Not supplied'}</span>
              <span><b>Impact</b>{item.impact || 'Not supplied'}</span>
              <span><b>Confidence</b>{Number.isFinite(Number(item.confidence)) ? `${Math.round(Number(item.confidence) * 100)}%` : 'Not supplied'}</span>
              <span><b>Dry run</b>{item.dryRun?.status || 'not_run'} · {item.dryRun?.summary || 'No evidence'}</span>
              <span><b>Required approver</b>{item.requiredApprover || 'super_admin'}</span>
              <span><b>Expires</b>{item.expiresAt ? new Date(item.expiresAt).toLocaleString() : 'Not supplied'}</span>
            </div>
            <div className="approval-safety"><b>Execution:</b> {item.executionStatus === 'not_authorized' || !item.executionStatus ? 'Not authorized' : item.executionStatus} · <b>Auto-execute:</b> No</div>
            {pending && <div className="config-actions">
              <button className="secondary-btn" disabled={isOffline || busyId === item.id || Boolean(busyId)} onClick={() => decide(item.id, 'approved')}><CheckCircle2 size={14}/> Approve decision</button>
              <button className="danger-btn" disabled={isOffline || busyId === item.id || Boolean(busyId)} onClick={() => decide(item.id, 'rejected')}><XCircle size={14}/> Reject</button>
            </div>}
          </article>;
        })}</div>}
    </section>
  </div>;
}
