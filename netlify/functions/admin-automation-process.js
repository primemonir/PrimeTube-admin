import { jsonResponse } from './lib/security-policy.js';
import { requireAdmin, response, db, FieldValue } from './lib/firebase-admin.js';
import { parseJsonBody } from './lib/request-validation.js';
import { transitionAutomationJob } from './lib/phase3-platform.js';
const json = (statusCode, payload) => jsonResponse(statusCode, payload);
export async function handler(event) {
  if (event.httpMethod !== 'POST') return response(405, 'Method not allowed');
  const auth = await requireAdmin(event, 'automation:approve');
  if (auth.error) return auth.error;
  const parsed = parseJsonBody(event, 2048);
  if (parsed.error) return response(400, parsed.error);
  const jobId = typeof parsed.value?.jobId === 'string' ? parsed.value.jobId : '';
  if (!/^[A-Za-z0-9_-]{12,120}$/.test(jobId)) return response(400, 'Valid job ID is required');
  try {
    const ref = db.collection('automationJobs').doc(jobId);
    const result = await db.runTransaction(async tx => {
      const snap = await tx.get(ref);
      if (!snap.exists) return { missing: true };
      const job = snap.data();
      if (job.executionMode !== 'dry_run' || job.sideEffectsAllowed !== false) return { denied: true };
      if (job.status !== 'queued') return { conflict: true, status: job.status };
      const running = transitionAutomationJob(job, 'start').value;
      tx.update(ref, { status: running.status, attempts: running.attempts, startedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      return { running: true, job };
    });
    if (result.missing) return response(404, 'Automation job not found');
    if (result.denied) return response(403, 'Only isolated dry-run jobs can be processed');
    if (result.conflict) return response(409, `Job is ${result.status}`);
    // The worker deliberately performs no external side effects. It records a dry-run result only.
    await ref.update({ status: 'succeeded', result: { mode: 'dry_run', actionValidated: true, sideEffectsPerformed: false }, completedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    await db.collection('auditLogs').add({ actorUid: auth.admin.uid, action: 'automation.job_dry_run_completed', target: jobId, outcome: 'success', metadata: { sideEffectsPerformed: false, executionMode: 'dry_run' }, createdAt: FieldValue.serverTimestamp() });
    return json(200, { jobId, status: 'succeeded', executionMode: 'dry_run', sideEffectsPerformed: false });
  } catch { return response(500, 'Unable to process automation dry-run'); }
}
