import { jsonResponse } from './lib/security-policy.js';
import { requireAdmin, response, db, FieldValue } from './lib/firebase-admin.js';
import { parseJsonBody } from './lib/request-validation.js';
import { createAutomationJob } from './lib/phase3-platform.js';

const json = (statusCode, payload) => jsonResponse(statusCode, payload);
export async function handler(event) {
  if (!['POST', 'GET'].includes(event.httpMethod)) return response(405, 'Method not allowed');
  const auth = await requireAdmin(event, event.httpMethod === 'GET' ? 'automation:read' : 'automation:write');
  if (auth.error) return auth.error;
  if (event.httpMethod === 'GET') return json(200, { worker: 'scheduled-dry-run', schedulerConnected: false, schedulerConfigured: true, queueConnected: true, concurrency: 1, sideEffectsAllowed: false, executionEnabled: false, isolationDeployed: false });
  const parsed = parseJsonBody(event, 4096);
  if (parsed.error) return response(400, parsed.error);
  const { workflowId, idempotencyKey } = parsed.value || {};
  if (typeof workflowId !== 'string' || !/^[A-Za-z0-9_-]{12,80}$/.test(workflowId)) return response(400, 'Valid workflow ID is required');
  try {
    const workflowRef = db.collection('automationWorkflows').doc(workflowId);
    const existingRef = db.collection('automationJobs').doc(idempotencyKey);
    const outcome = await db.runTransaction(async tx => {
      const [workflowSnap, existing] = await Promise.all([tx.get(workflowRef), tx.get(existingRef)]);
      if (existing.exists) return { existing: true, id: existing.id, status: existing.data().status };
      if (!workflowSnap.exists) return { missing: true };
      const job = createAutomationJob({ workflow: { id: workflowSnap.id, ...workflowSnap.data() }, actorUid: auth.admin.uid, idempotencyKey });
      if (job.error) return { invalid: true };
      tx.create(existingRef, { ...job.value, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      return { id: existingRef.id, status: 'queued', executionMode: 'dry_run', sideEffectsAllowed: false };
    });
    if (outcome.missing) return response(404, 'Workflow not found');
    if (outcome.invalid) return response(409, 'Workflow is not eligible for a dry-run job');
    return json(outcome.existing ? 200 : 202, outcome);
  } catch { return response(500, 'Unable to queue automation dry-run'); }
}
