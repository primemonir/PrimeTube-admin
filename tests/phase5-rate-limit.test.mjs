import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { enforceRateLimit, nextWindowState, rateLimitDocId } from '../netlify/functions/lib/rate-limit.js';

test('window state counts, blocks over the limit and reports Retry-After', () => {
  let state = null;
  for (let i = 1; i <= 3; i += 1) { state = nextWindowState(state, 1000 + i, 3, 60000); assert.equal(state.allowed, true); }
  state = nextWindowState(state, 5000, 3, 60000);
  assert.equal(state.allowed, false);
  assert.equal(state.count, 4);
  assert.equal(state.retryAfterSeconds, 57);
});

test('window resets after expiry and on clock skew', () => {
  const full = { windowStart: 1000, count: 99 };
  assert.deepEqual(nextWindowState(full, 61000, 3, 60000), { allowed: true, windowStart: 61000, count: 1, retryAfterSeconds: 0 });
  assert.equal(nextWindowState(full, 500, 3, 60000).count, 1);
  assert.equal(nextWindowState({ windowStart: 'x', count: 'y' }, 10, 3, 60000).count, 1);
});

test('doc ids are stable, scoped and contain no raw identity', () => {
  const id = rateLimitDocId('admin-api', 'uid-123');
  assert.equal(id, rateLimitDocId('admin-api', 'uid-123'));
  assert.notEqual(id, rateLimitDocId('android-push', 'uid-123'));
  assert.ok(!id.includes('uid-123'));
  assert.match(id, /^[a-z0-9-]+_[a-f0-9]{40}$/i);
});

function fakeDb({ failTransaction = false } = {}) {
  const store = new Map();
  return {
    store,
    collection: () => ({ doc: id => ({ id }) }),
    runTransaction: async fn => {
      if (failTransaction) throw new Error('unavailable');
      return fn({ get: async ref => ({ exists: store.has(ref.id), data: () => store.get(ref.id) }), set: (ref, value) => store.set(ref.id, value) });
    },
  };
}

test('enforceRateLimit blocks the request after the limit within one window', async () => {
  const database = fakeDb();
  const results = [];
  for (let i = 0; i < 4; i += 1) results.push(await enforceRateLimit(database, { scope: 't', identity: 'u1', limit: 3, windowSeconds: 60, now: 10_000 + i }));
  assert.deepEqual(results.map(r => r.allowed), [true, true, true, false]);
  assert.ok(results[3].retryAfterSeconds >= 1);
  assert.equal((await enforceRateLimit(database, { scope: 't', identity: 'u2', limit: 3, windowSeconds: 60, now: 10_000 })).allowed, true);
  const [doc] = [...database.store.values()];
  assert.ok(doc.expireAt instanceof Date);
});

test('enforceRateLimit fails open (degraded) on storage errors and invalid configuration', async () => {
  assert.deepEqual(await enforceRateLimit(fakeDb({ failTransaction: true }), { scope: 't', identity: 'u', limit: 1, windowSeconds: 60 }), { allowed: true, retryAfterSeconds: 0, degraded: true });
  assert.equal((await enforceRateLimit(null, { scope: 't', identity: 'u', limit: 1, windowSeconds: 60 })).degraded, true);
});

test('every Android endpoint and the shared admin guard enforce rate limits after authentication', async () => {
  const dir = new URL('../netlify/functions/', import.meta.url);
  for (const name of (await readdir(dir)).filter(n => /^android-.*\.js$/.test(n))) {
    const src = await readFile(new URL(name, dir), 'utf8');
    assert.match(src, /enforceRateLimit\(db,/, `${name} must rate limit`);
    assert.ok(src.indexOf('verifyIdToken') < src.indexOf('enforceRateLimit(db,'), `${name} must limit after token verification`);
  }
  const guard = await readFile(new URL('lib/firebase-admin.js', dir), 'utf8');
  assert.match(guard, /scope: 'admin-api'/);
  assert.ok(guard.indexOf('hasPermission(role') < guard.indexOf('enforceRateLimit(db'), 'admin limit must run after authorization');
});
