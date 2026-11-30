import test from 'node:test';
import assert from 'node:assert/strict';
import { reserveAiUsageQuota, aiQuotaLimits } from '../netlify/functions/lib/ai-usage-quota.js';

function fakeDb() {
  const data = new Map();
  const db = {
    collection(name) {
      return { doc(id) { return { id, key: `${name}/${id}` }; } };
    },
    async runTransaction(callback) {
      const tx = {
        async get(ref) { return { data: () => data.get(ref.key) || {} }; },
        set(ref, value, options) { data.set(ref.key, options?.merge ? { ...(data.get(ref.key) || {}), ...value } : value); },
      };
      return callback(tx);
    },
  };
  return { db, data };
}

const FieldValue = { serverTimestamp: () => 'server-time' };

test('AI quota reserves both per-admin and global budget without storing raw UID', async () => {
  const { db, data } = fakeDb();
  const now = new Date('2026-11-18T12:00:00.000Z');
  const first = await reserveAiUsageQuota({ uid: 'firebase-user-secret', db, FieldValue, now, perAdminLimit: 5, globalLimit: 20 });
  assert.deepEqual(first, { allowed: true, remaining: 4, globalRemaining: 19 });
  assert.equal(data.size, 2);
  assert.equal([...data.values()].some(item => JSON.stringify(item).includes('firebase-user-secret')), false);
});

test('AI quota denies over-limit requests and clamps unsafe configuration', async () => {
  const { db } = fakeDb();
  const now = new Date('2026-11-18T12:00:00.000Z');
  for (let i = 0; i < 5; i++) await reserveAiUsageQuota({ uid: 'admin-a', db, FieldValue, now, perAdminLimit: 5, globalLimit: 20 });
  const denied = await reserveAiUsageQuota({ uid: 'admin-a', db, FieldValue, now, perAdminLimit: 5, globalLimit: 20 });
  assert.equal(denied.allowed, false);
  assert.equal(denied.remaining, 0);
  assert.deepEqual(aiQuotaLimits({ AI_MAX_DAILY_REQUESTS: '9999', AI_MAX_GLOBAL_DAILY_REQUESTS: '-1' }), { perAdminLimit: 100, globalLimit: 20 });
});
