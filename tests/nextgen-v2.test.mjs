import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('v2: zero-audit health endpoint exists and never writes audit logs', () => {
  const health = read('netlify/functions/admin-health.js');
  assert.match(health, /requireAdmin/);
  assert.doesNotMatch(health, /audit\(/, 'health probe must not write audit entries');
  assert.match(health, /firestoreLatencyMs/);
  const bar = read('src/components/NetworkResilienceBar.jsx');
  assert.match(bar, /admin-health/, 'topbar ping must use the zero-audit endpoint');
});

test('v2: administrators directory merges allowlist + firestore + auth identity', () => {
  const fn = read('netlify/functions/admin-administrators.js');
  assert.match(fn, /ADMIN_UID_ALLOWLIST/);
  assert.match(fn, /getUsers/);
  assert.match(fn, /lastSignInTime/);
  assert.match(fn, /source/);
});

test('v2: lazy views load through lazyWithRetry and SWR cache primitives exist', () => {
  const main = read('src/main.jsx');
  assert.match(main, /lazyWithRetry\(\(\) => import\("\.\/views\/UsersView\.jsx"\)\)/);
  const retry = read('src/lib/lazyWithRetry.js');
  assert.match(retry, /retries = 3/);
  const query = read('src/lib/useAdminQuery.js');
  assert.match(query, /AbortController/);
  assert.match(query, /sessionStorage/);
});

test('v2: exactly 10 hubs cover every registered page except the Copilot-replaced Personal Assistant', async () => {
  const { ADMIN_HUBS, ADMIN_PAGE_NAMES } = await import('../src/lib/module-registry.js');
  assert.equal(ADMIN_HUBS.length, 10);
  const covered = ADMIN_HUBS.flatMap(hub => hub.pages);
  assert.equal(new Set(covered).size, covered.length, 'no page appears in two hubs');
  for (const page of ADMIN_PAGE_NAMES) {
    if (page === 'Personal Assistant') continue;
    assert.ok(covered.includes(page), `${page} missing from hubs`);
  }
});

test('v2: service worker cache is prime-tube-admin-v2 and purges old caches on activate', () => {
  const sw = read('public/sw.js');
  assert.match(sw, /prime-tube-admin-v2/);
  assert.match(sw, /caches\.delete/);
});

test('v2: replay protection — client sends nonce + timestamp, server verifies window and single use', () => {
  const api = read('src/lib/admin-api.js');
  assert.match(api, /X-Request-Nonce/);
  assert.match(api, /X-Request-Timestamp/);
  const server = read('netlify/functions/lib/firebase-admin.js');
  assert.match(server, /requestNonces/);
  assert.match(server, /5 \* 60 \* 1000/);
  assert.match(server, /expiresAt/);
});

test('v2: audit chain v2 links entries with SHA-256 hashes and keeps legacy entries valid', () => {
  const server = read('netlify/functions/lib/firebase-admin.js');
  assert.match(server, /chainVersion: 2/);
  assert.match(server, /prevHash/);
  assert.match(server, /entryHash/);
  assert.match(server, /auditChain/);
});

test('v2: production CSP is firebase-safe and frame-denying', () => {
  const toml = read('netlify.toml');
  assert.match(toml, /X-Frame-Options = "DENY"/);
  assert.match(toml, /fonts\.googleapis\.com/);
  assert.match(toml, /fonts\.gstatic\.com/);
  assert.match(toml, /firebaseapp\.com/);
  // Exactly ONE CSP may exist: a duplicate /* headers block silently overrides the
  // firebase-safe policy in Netlify and broke signInWithPopup (auth/internal-error)
  // because the override dropped https://apis.google.com from script-src.
  assert.equal((toml.match(/Content-Security-Policy = /g) || []).length, 1, 'netlify.toml must define exactly one CSP');
  const csp = toml.match(/Content-Security-Policy = "([^"]+)"/)?.[1] || '';
  assert.match(csp, /script-src[^;]*https:\/\/apis\.google\.com/, 'script-src must allow the Firebase Auth gapi script');
  assert.match(csp, /img-src[^;]*(https:|googleusercontent\.com)/, 'img-src must allow Google profile avatars');
});

test('v2: shell has a single mobile navigation (dock Menu opens the drawer; no topbar hamburger)', () => {
  const main = read('src/main.jsx');
  assert.doesNotMatch(main, /mobile-menu/, 'topbar hamburger is removed on mobile');
  assert.match(main, /mobile-dock/);
  assert.match(main, /hub-tabs/);
  assert.match(main, /copilot-sheet/);
  assert.match(main, /breakglass-backdrop/);
});

test('v2: design tokens match the Obsidian Pro / Alabaster Studio specification', () => {
  const css = read('src/styles.css');
  assert.match(css, /--bg-canvas:#09090B/);
  assert.match(css, /--bg-canvas:#F8FAFC/);
  assert.match(css, /--accent:#3B82F6/);
  assert.match(css, /--ok:#10B981/);
  assert.match(css, /--warn:#F59E0B/);
  assert.match(css, /Plus Jakarta Sans/);
  assert.match(css, /JetBrains Mono/);
});
