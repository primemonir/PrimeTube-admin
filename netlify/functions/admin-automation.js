import { jsonResponse } from './lib/security-policy.js';
import { requireAdmin, response, db, FieldValue } from './lib/firebase-admin.js';
import { parseJsonBody } from './lib/request-validation.js';
import { validateAutomationDraft, canTransitionAutomation, canApproveAutomation } from './lib/automation-governance.js';
import { sanitizeAuditMetadata } from './lib/security-policy.js';

const json = (statusCode, payload) => jsonResponse(statusCode, payload);

export async function handler(event) {
  if (!['GET', 'POST', 'PATCH'].includes(event.httpMethod)) return response(405, 'Method not allowed');
  try {
    if (event.httpMethod === 'GET') {
      const auth = await requireAdmin(event, 'automation:read');
      if (auth.error) return auth.error;
      const snap = await db.collection('automationWorkflows').orderBy('createdAt', 'desc').limit(50).get();
      const workflows = snap.docs.map(doc => {
        const d = doc.data();
        return { id: doc.id, name: d.name, description: d.description, trigger: d.trigger, action: d.action, status: d.status, enabled: false, autoExecute: false, executionStatus: 'not_available', approvalRequired: true, createdAt: d.createdAt?.toDate?.()?.toISOString?.() || null, updatedAt: d.updatedAt?.toDate?.()?.toISOString?.() || null };
      });
      return json(200, { workflows, executionEnabled: false, schedulerConnected: false });
    }

    const permission = 'automation:write';
    const auth = await requireAdmin(event, permission);
    if (auth.error) return auth.error;
    const parsed = parseJsonBody(event, 8 * 1024);
    if (parsed.error) return response(400, parsed.error);
    const body = parsed.value;

    if (event.httpMethod === 'POST') {
      const validation = validateAutomationDraft(body);
      if (validation.error) return response(400, validation.error);
      const ref = db.collection('automationWorkflows').doc();
      const auditRef = db.collection('auditLogs').doc();
      const record = { ...validation.value, createdBy: auth.admin.uid, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() };
      await db.runTransaction(async tx => {
        tx.create(ref, record);
        tx.create(auditRef, { actorUid: auth.admin.uid, action: 'automation.workflow_created', target: ref.id, outcome: 'success', metadata: sanitizeAuditMetadata({ name: record.name, triggerType: record.trigger.type, actionType: record.action.type, executionStatus: 'not_available' }) || {}, createdAt: FieldValue.serverTimestamp() });
      });
      return json(201, { id: ref.id, status: 'draft', enabled: false, autoExecute: false, executionStatus: 'not_available' });
    }

    const id = typeof body.id === 'string' ? body.id.trim() : '';
    const decision = body.decision;
    if (!/^[A-Za-z0-9_-]{12,80}$/.test(id) || !['submit', 'approve', 'reject', 'disable'].includes(decision)) return response(400, 'Valid workflow ID and decision are required');
    if (decision === 'submit' && !auth.admin.permissions.includes('*') && !auth.admin.permissions.includes('automation:write')) return response(403, 'Workflow submission permission required');
    if (['approve', 'reject', 'disable'].includes(decision) && !['super_admin', 'admin'].includes(auth.admin.role)) return response(403, 'Administrator approval role required');
    const ref = db.collection('automationWorkflows').doc(id);
    const auditRef = db.collection('auditLogs').doc();
    const outcome = await db.runTransaction(async tx => {
      const snap = await tx.get(ref);
      if (!snap.exists) return { missing: true };
      const current = snap.data().status;
      if (!canTransitionAutomation(current, decision)) return { conflict: true, current };
      if (decision === 'approve' && !canApproveAutomation(auth.admin.uid, snap.data())) return { selfApproval: true };
      const next = { submit: 'awaiting_approval', approve: 'approved', reject: 'rejected', disable: 'disabled' }[decision];
      tx.update(ref, { status: next, enabled: false, autoExecute: false, executionStatus: 'not_available', ...(decision === 'approve' || decision === 'reject' ? { decidedBy: auth.admin.uid, decidedAt: FieldValue.serverTimestamp() } : {}), updatedAt: FieldValue.serverTimestamp() });
      tx.create(auditRef, { actorUid: auth.admin.uid, action: `automation.workflow_${decision}`, target: id, outcome: 'success', metadata: { from: current, to: next, enabled: false, executionStatus: 'not_available' }, createdAt: FieldValue.serverTimestamp() });
      return { updated: true, status: next, enabled: false, autoExecute: false, executionStatus: 'not_available' };
    });
    if (outcome.missing) return response(404, 'Workflow not found');
    if (outcome.selfApproval) return response(403, 'Workflow creator cannot approve their own workflow');
    if (outcome.conflict) return response(409, `Workflow cannot transition from ${outcome.current} using ${decision}`);
    return json(200, outcome);
  } catch {
    return response(500, 'Unable to process automation workflow');
  }
}
