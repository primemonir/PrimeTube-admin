import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('service worker never caches or replays admin API / authenticated requests', async () => {
  const sw = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
  assert.match(sw, /startsWith\('\/\.netlify\/'\)/);
  assert.match(sw, /startsWith\('\/api\/'\)/);
  assert.match(sw, /headers\.has\('authorization'\)/);
  assert.match(sw, /prime-admin-shell-v2/, 'cache name must be bumped so v1 (possibly holding API data) is purged on activate');
  assert.doesNotMatch(sw, /prime-admin-shell-v1'/);
});

test('service worker only stores static build assets in the cache', async () => {
  const sw = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
  assert.match(sw, /startsWith\('\/assets\/'\)/);
  assert.match(sw, /cache\.put\(req, copy\)/);
});
