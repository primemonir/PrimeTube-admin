import { db, FieldValue } from './lib/firebase-admin.js';
import { createAutomationJob } from './lib/phase3-platform.js';

export const config = { schedule: '*/15 * * * *' };

function scheduleKey(date, interval) {
  const day = date.toISOString().slice(0, 10);
  if (interval === 'daily') return day;
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((date - yearStart) / 86400000) + yearStart.getUTCDay() + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export async function handler() {
  if (process.env.AUTOMATION_SCHEDULER_ENABLED !== 'true') return { statusCode: 200, body: 'scheduler_disabled' };
  const now = new Date();
  const snapshot = await db.collection('automationWorkflows').where('status', '==', 'approved').limit(50).get();
  let queued = 0;
  for (const doc of snapshot.docs) {
    const workflow = { id: doc.id, ...doc.data() };
    if (workflow.enabled !== false || workflow.autoExecute !== false || workflow.trigger?.type !== 'scheduled') continue;
    const key = scheduleKey(now, workflow.trigger.interval);
    const idempotencyKey = `sched_${doc.id}_${key}`.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 100);
    const job = createAutomationJob({ workflow, actorUid: 'system:scheduler', idempotencyKey });
    if (job.error) continue;
    const ref = db.collection('automationJobs').doc(idempotencyKey);
    try {
      await ref.create({ ...job.value, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), source: 'scheduled_trigger' });
      queued++;
    } catch (error) {
      if (error?.code !== 6 && error?.code !== 'already-exists') throw error;
    }
  }
  await db.collection('automationSchedulerRuns').add({ ranAt: FieldValue.serverTimestamp(), inspected: snapshot.size, queued, mode: 'dry_run_only', sideEffectsAllowed: false });
  return { statusCode: 200, body: JSON.stringify({ inspected: snapshot.size, queued, mode: 'dry_run_only', sideEffectsAllowed: false }) };
}
