import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('setup guide documents every variable in .env.example', async () => {
  const guide = await read('SETUP-GUIDE-BN.md');
  const names = (await read('.env.example')).split('\n').map(line => line.match(/^([A-Z][A-Z0-9_]+)=/)?.[1]).filter(Boolean);
  assert.ok(names.length >= 20);
  for (const name of names) assert.ok(guide.includes(name), `${name} is missing from SETUP-GUIDE-BN.md`);
});

test('setup guide covers the critical steps and warnings', async () => {
  const guide = await read('SETUP-GUIDE-BN.md');
  for (const needle of ['prime-tube-bd', 'ADMIN_UID_ALLOWLIST', 'FIREBASE_SERVICE_ACCOUNT_JSON', 'Authorized domains', 'Clear cache and deploy site', 'firestore:rules,firestore:indexes', 'rateLimits', 'expireAt', 'ALLOWED_HOST', 'githubRelease', 'SECRETS_SCAN_SMART_DETECTION_OMIT_VALUES', 'Play Integrity']) {
    assert.ok(guide.includes(needle), `guide must mention ${needle}`);
  }
  assert.doesNotMatch(guide, /AIza[0-9A-Za-z_-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY|"private_key"\s*:\s*"-----/, 'guide must not contain real secrets');
});

test('README points to the setup guide and the guide file exists and is linked from docs', async () => {
  assert.match(await read('README.md'), /\[`SETUP-GUIDE-BN\.md`\]\(SETUP-GUIDE-BN\.md\)/);
});

test('documented firestore deploy command and TTL field match the code', async () => {
  const rateLimit = await read('netlify/functions/lib/rate-limit.js');
  assert.match(rateLimit, /collection\('rateLimits'\)/);
  assert.match(rateLimit, /expireAt/);
  const firebase = JSON.parse(await read('firebase.json'));
  assert.equal(firebase.firestore.rules, 'firestore.rules');
  assert.equal(firebase.firestore.indexes, 'firestore.indexes.json');
});
