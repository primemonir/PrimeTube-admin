import { randomUUID } from 'node:crypto';
import { db, FieldValue } from './lib/firebase-admin.js';

export const config = { schedule: '*/5 * * * *' };
const MAX_BATCH = 10;
const LEASE_MS = 60_000;
const ACTIONS = new Set(['create_admin_alert', 'prepare_report', 'create_support_digest']);
const nowDate = () => new Date();

async function claim(ref, workerId, now) {
  return db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists) return null;
    const job = snap.data();
    const due = job.status === 'queued' || (job.status === 'retry_wait' && job.nextAttemptAt?.toDate?.() <= now);
    const expiredLease = job.status === 'running' && job.leaseExpiresAt?.toDate?.() <= now;
    if (!due && !expiredLease) return null;
    const attempts = Number(job.attempts || 0) + 1;
    if (attempts > Number(job.maxAttempts || 3)) {
      tx.update(ref, { status: 'dead_letter', deadLetterReason: 'attempt_limit_exceeded', updatedAt: FieldValue.serverTimestamp() });
      return null;
    }
    const leaseToken = randomUUID();
    tx.update(ref, { status: 'running', attempts, leaseOwner: workerId, leaseToken, leaseExpiresAt: new Date(now.getTime() + LEASE_MS), startedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), executionMode: 'dry_run', sideEffectsAllowed: false });
    return { ...job, id: ref.id, attempts, leaseToken };
  });
}

async function finish(ref, job, result) {
  return db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists) return false;
    const current = snap.data();
    if (current.status !== 'running' || current.leaseToken !== job.leaseToken) return false;
    tx.update(ref, { status: result.ok ? 'succeeded' : 'dead_letter', result: result.ok ? { mode: 'dry_run', actionValidated: true, sideEffectsPerformed: false } : null, deadLetterReason: result.ok ? null : result.reason, leaseOwner: null, leaseToken: null, leaseExpiresAt: null, completedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), sideEffectsAllowed: false });
    tx.create(db.collection('auditLogs').doc(), { actorUid: 'system:automation-worker', action: result.ok ? 'automation.job_dry_run_completed' : 'automation.job_dead_lettered', target: ref.id, outcome: result.ok ? 'success' : 'failed', metadata: { executionMode: 'dry_run', sideEffectsPerformed: false, attempts: job.attempts, reason: result.ok ? null : result.reason }, createdAt: FieldValue.serverTimestamp() });
    return true;
  });
}

async function releaseForRetry(ref, job) {
  await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists) return;
    const current = snap.data();
    if (current.status !== 'running' || current.leaseToken !== job.leaseToken) return;
    const attempts = Number(current.attempts || 1);
    if (attempts >= Number(current.maxAttempts || 3)) {
      tx.update(ref, { status: 'dead_letter', deadLetterReason: 'transient_failure_attempt_limit', leaseOwner: null, leaseToken: null, leaseExpiresAt: null, updatedAt: FieldValue.serverTimestamp() });
      return;
    }
    const delayMs = Math.min(60 * 60_000, 5 * 60_000 * (2 ** Math.max(0, attempts - 1)));
    tx.update(ref, { status: 'retry_wait', nextAttemptAt: new Date(Date.now() + delayMs), lastFailureCode: 'worker_transient_failure', leaseOwner: null, leaseToken: null, leaseExpiresAt: null, updatedAt: FieldValue.serverTimestamp(), sideEffectsAllowed: false });
  });
}

async function processOne(ref, workerId, now) {
  const job = await claim(ref, workerId, now);
  if (!job) return false;
  const safe = job.executionMode === 'dry_run' && job.sideEffectsAllowed === false && ACTIONS.has(job.action?.type) && typeof job.workflowId === 'string';
  try {
    await finish(ref, job, safe ? { ok: true } : { ok: false, reason: 'dry_run_policy_validation_failed' });
  } catch {
    await releaseForRetry(ref, job);
  }
  return true;
}

export async function handler() {
  if (process.env.AUTOMATION_WORKER_ENABLED !== 'true') return { statusCode: 200, body: 'worker_disabled' };
  const now = nowDate();
  const workerId = `dry-run-${randomUUID()}`;
  const [queued, retry, expired] = await Promise.all([
    db.collection('automationJobs').where('status', '==', 'queued').limit(MAX_BATCH).get(),
    db.collection('automationJobs').where('status', '==', 'retry_wait').where('nextAttemptAt', '<=', now).limit(MAX_BATCH).get(),
    db.collection('automationJobs').where('status', '==', 'running').where('leaseExpiresAt', '<=', now).limit(MAX_BATCH).get(),
  ]);
  const unique = new Map([...queued.docs, ...retry.docs, ...expired.docs].map(doc => [doc.id, doc]));
  const refs = [...unique.values()].slice(0, MAX_BATCH).map(doc => doc.ref);
  let claimed = 0;
  for (const ref of refs) if (await processOne(ref, workerId, now)) claimed++;
  await db.collection('automationWorkerRuns').add({ ranAt: FieldValue.serverTimestamp(), inspected: refs.length, reclaimedCandidates: expired.size, claimed, mode: 'dry_run_only', sideEffectsAllowed: false, workerId });
  return { statusCode: 200, body: JSON.stringify({ inspected: refs.length, reclaimedCandidates: expired.size, claimed, mode: 'dry_run_only', sideEffectsAllowed: false }) };
}
