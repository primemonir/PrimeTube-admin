import React, { useEffect, useState } from 'react';
import { Copy, Shield, Smartphone, LifeBuoy, AlertTriangle, UserX, X, RefreshCw, Check } from 'lucide-react';
import { callAdminFunction } from '../lib/admin-api.js';
import HoldConfirmButton from './HoldConfirmButton.jsx';

export default function UserInspectorDrawer({
  inspectedUser,
  authenticatedUser,
  adminRole,
  isOffline = false,
  onClose,
  onQuickAction,
  onNotice,
}) {
  const [inspectorData, setInspectorData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const loadInspector = React.useCallback(async () => {
    if (!inspectedUser?.uid || !authenticatedUser) return;
    setLoading(true);
    try {
      const data = await callAdminFunction(authenticatedUser, 'admin-user-inspector', {
        query: { uid: inspectedUser.uid },
      });
      setInspectorData(data);
    } catch {
      setInspectorData({
        profile: inspectedUser,
        devices: [],
        tickets: [],
        crashes: [],
        auditLogs: [],
      });
    } finally {
      setLoading(false);
    }
  }, [inspectedUser, authenticatedUser]);

  useEffect(() => {
    loadInspector();
  }, [loadInspector]);

  if (!inspectedUser) return null;

  const profile = inspectorData?.profile || inspectedUser;
  const copyUid = async () => {
    try {
      await navigator.clipboard.writeText(profile.uid);
      setCopied(true);
      onNotice?.('User UID copied from Inspector Drawer.');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotice?.('Clipboard access blocked.');
    }
  };

  return (
    <div className="drawer-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className="user-inspector-drawer" role="dialog" aria-modal="true" aria-labelledby="inspector-drawer-title">
        <div className="drawer-head">
          <div>
            <div className="eyebrow">USER INSPECTOR DRAWER</div>
            <h2 id="inspector-drawer-title">{profile.displayName || profile.email || profile.uid}</h2>
            <p>Unified profile, devices, sessions, support and audit history</p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="icon-btn" onClick={loadInspector} disabled={loading} aria-label="Refresh inspector">
              <RefreshCw size={16} />
            </button>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close inspector drawer">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="drawer-body">
          <section className="drawer-section">
            <div className="drawer-badges">
              <span className={`status-pill ${profile.online ? 'online' : 'offline'}`}>
                {profile.online ? '● Online (Heartbeat Active)' : '○ Offline'}
              </span>
              <span className="status-pill">Status: {profile.status || 'active'}</span>
              <span className="status-pill">App Role: {profile.appRole || 'user'}</span>
              <span className="status-pill">Version: {profile.appVersion || '—'}</span>
            </div>

            <div className="drawer-kv-grid">
              <div>
                <small>Firebase UID</small>
                <b className="copy-value">
                  {profile.uid}
                  <button type="button" className="copy-btn" onClick={copyUid}>
                    {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? 'Copied' : 'Copy'}
                  </button>
                </b>
              </div>
              <div>
                <small>Email</small>
                <b>{profile.email || '—'}</b>
              </div>
              <div>
                <small>Last Seen</small>
                <b>{profile.lastSeenAt || '—'}</b>
              </div>
              <div>
                <small>Session Epoch</small>
                <b>{profile.sessionEpoch ?? 0}</b>
              </div>
            </div>
          </section>

          <section className="drawer-section">
            <h3>Quick Security Actions</h3>
            <div className="drawer-actions-row">
              <button
                type="button"
                className="secondary-btn"
                disabled={isOffline}
                onClick={() => onQuickAction?.({ kind: 'status', uid: profile.uid, status: profile.status === 'disabled' ? 'active' : 'disabled' })}
              >
                {profile.status === 'disabled' ? 'Unban Account' : 'Ban Account'}
              </button>
              <HoldConfirmButton
                label="Hold 3s: Force Logout"
                holdingLabel="Revoking…"
                holdDurationMs={3000}
                disabled={isOffline}
                icon={UserX}
                className="secondary-btn"
                onConfirm={() => onQuickAction?.({ kind: 'logout_direct', uid: profile.uid })}
              />
            </div>
          </section>

          {loading ? (
            <div className="skeleton-stack" role="status">
              <div className="skeleton-row" />
              <div className="skeleton-row" />
            </div>
          ) : (
            <>
              <section className="drawer-section">
                <h3><Smartphone size={15} /> Registered Devices ({inspectorData?.devices?.length || 0})</h3>
                {(inspectorData?.devices || []).length === 0 ? (
                  <p className="drawer-empty">No consented Android devices recorded for this UID.</p>
                ) : (
                  <div className="drawer-list">
                    {inspectorData.devices.map(d => (
                      <div className="drawer-list-item" key={d.id}>
                        <b>{d.platform || 'android'} · v{d.appVersion || '—'}</b>
                        <small>Device ID: {d.id} · Push: {d.pushPermission || 'unknown'} · Seen: {d.lastSeenAt || '—'}</small>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="drawer-section">
                <h3><LifeBuoy size={15} /> Recent Support Tickets ({inspectorData?.tickets?.length || 0})</h3>
                {(inspectorData?.tickets || []).length === 0 ? (
                  <p className="drawer-empty">No support tickets submitted by this user.</p>
                ) : (
                  <div className="drawer-list">
                    {inspectorData.tickets.map(t => (
                      <div className="drawer-list-item" key={t.id}>
                        <b>{t.subject || t.id}</b>
                        <small>Status: {t.status} · Priority: {t.priority || 'normal'}</small>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="drawer-section">
                <h3><AlertTriangle size={15} /> Recent Crash Reports ({inspectorData?.crashes?.length || 0})</h3>
                {(inspectorData?.crashes || []).length === 0 ? (
                  <p className="drawer-empty">Zero crash or ANR reports linked to this UID.</p>
                ) : (
                  <div className="drawer-list">
                    {inspectorData.crashes.map(c => (
                      <div className="drawer-list-item" key={c.id}>
                        <b>{c.type || 'crash'} · {c.summary || c.id}</b>
                        <small>v{c.appVersion || '—'} · Status: {c.status}</small>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="drawer-section">
                <h3><Shield size={15} /> User Audit Trail ({inspectorData?.auditLogs?.length || 0})</h3>
                {(inspectorData?.auditLogs || []).length === 0 ? (
                  <p className="drawer-empty">No privileged admin actions recorded on this UID yet.</p>
                ) : (
                  <div className="drawer-list">
                    {inspectorData.auditLogs.map(a => (
                      <div className="drawer-list-item" key={a.id}>
                        <b>{a.action} ({a.outcome})</b>
                        <small>By: {a.actorUid} · {a.createdAt || '—'}</small>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
