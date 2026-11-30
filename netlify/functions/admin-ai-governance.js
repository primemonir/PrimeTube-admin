import { requireAdmin, response, db, FieldValue } from './lib/firebase-admin.js';
import { validateAiProposal, redactOperationalData } from './lib/phase7-governance.js';
import { parseJsonBody } from './lib/request-validation.js';

const json = (statusCode, payload) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  body: JSON.stringify(payload),
});

export async function handler(event) {
  if (!['GET', 'PATCH'].includes(event.httpMethod)) return response(405, 'Method not allowed');
  try {
    if (event.httpMethod === 'GET') {
      const auth = await requireAdmin(event, 'ai:read');
      if (auth.error) return auth.error;
      const snap = await db.collection('aiRecommendations').orderBy('createdAt', 'desc').limit(50).get();
      const recommendations = snap.docs.map(doc => {
        const raw = doc.data();
        const data = redactOperationalData({ ...raw, createdAt: raw.createdAt?.toDate?.()?.toISOString?.() || null, expiresAt: raw.expiresAt?.toDate?.()?.toISOString?.() || raw.expiresAt || null });
        return {
          id: doc.id,
          action: data.action || 'unspecified',
          explanation: data.explanation || '',
          sourceWindow: data.sourceWindow || '',
          confidence: Number.isFinite(Number(data.confidence)) ? Number(data.confidence) : null,
          impact: data.impact || '',
          dryRun: data.dryRun || { status: 'not_run', summary: 'No dry-run evidence' },
          requiredApprover: data.requiredApprover || 'super_admin',
          expiresAt: data.expiresAt || null,
          approvalStatus: data.approvalStatus || 'awaiting_review',
          executionStatus: 'not_authorized',
          autoExecute: false,
          createdAt: data.createdAt || null,
        };
      });
      return json(200, { recommendations, readOnly: true, executionEnabled: false });
    }

    const auth = await requireAdmin(event, 'ai:approve');
    if (auth.error) return auth.error;
    const parsed = parseJsonBody(event, 4 * 1024);
    if (parsed.error) return response(400, parsed.error);
    const body = parsed.value;
    const id = String(body.id || '').trim();
    const decision = body.decision;
    if (!/^[A-Za-z0-9_-]{12,80}$/.test(id) || !['approved', 'rejected'].includes(decision)) {
      return response(400, 'Valid recommendation ID and approved|rejected decision are required');
    }
    const ref = db.collection('aiRecommendations').doc(id);
    const auditRef = db.collection('auditLogs').doc();
    const outcome = await db.runTransaction(async tx => {
      const snap = await tx.get(ref);
      if (!snap.exists) return { missing: true };
      const data = snap.data();
      const validation = validateAiProposal({ ...data, proposalId: data.proposalId || id });
      if (validation.error) return { invalid: validation.error };
      if (data.requiredApprover === 'super_admin' && auth.admin.role !== 'super_admin') return { unauthorized: true };
      if (data.approvalStatus === decision) return { duplicate: true, approvalStatus: decision };
      if (data.approvalStatus && data.approvalStatus !== 'awaiting_review') return { conflict: true, status: data.approvalStatus };
      tx.update(ref, {
        approvalStatus: decision,
        decisionBy: auth.admin.uid,
        decisionAt: FieldValue.serverTimestamp(),
        executionStatus: 'not_authorized',
        autoExecute: false,
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.create(auditRef, {
        actorUid: auth.admin.uid,
        action: decision === 'approved' ? 'ai.recommendation_approved' : 'ai.recommendation_rejected',
        target: id, outcome: 'success',
        metadata: { action: String(data.action || '').slice(0, 80), executionStatus: 'not_authorized' },
        createdAt: FieldValue.serverTimestamp(),
      });
      return { recorded: true, approvalStatus: decision, executionStatus: 'not_authorized', autoExecute: false };
    });
    if (outcome.missing) return response(404, 'AI recommendation not found');
    if (outcome.invalid) return response(409, `Recommendation is not eligible for review: ${outcome.invalid}`);
    if (outcome.unauthorized) return response(403, 'This recommendation requires a super_admin approver');
    if (outcome.duplicate) return json(200, { recorded: true, duplicate: true, approvalStatus: outcome.approvalStatus, executionStatus: 'not_authorized', autoExecute: false });
    if (outcome.conflict) return response(409, `Recommendation already has a decision: ${outcome.status}`);
    return json(200, outcome);
  } catch {
    return response(500, 'Unable to process AI governance request');
  }
}
