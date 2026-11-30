import test from 'node:test';
import assert from 'node:assert/strict';
import { ADMIN_PAGE_NAMES, ADMIN_QUICK_ACTIONS, getAdminPageKind } from '../src/lib/admin-navigation.js';
import { decodeUserCursor, encodeUserCursor } from '../netlify/functions/lib/user-pagination.js';

 test('every registered admin page resolves to an intentional module type', () => {
  assert.ok(ADMIN_PAGE_NAMES.length >= 20);
  for (const page of ADMIN_PAGE_NAMES) assert.notEqual(getAdminPageKind(page), 'not-found', page);
  assert.equal(new Set(ADMIN_PAGE_NAMES).size, ADMIN_PAGE_NAMES.length);
});

test('quick action destinations always resolve to known admin pages', () => {
  for (const action of ADMIN_QUICK_ACTIONS) assert.ok(ADMIN_PAGE_NAMES.includes(action.page), action.page);
});

test('unknown routes fall back to runbook module classification', () => {
  assert.equal(getAdminPageKind('Unexpected Module'), 'help');
});

test('user pagination cursor round-trips a valid bounded cursor', () => {
  const cursor = { lastSeenAt: 1795000000000, uid: 'uid_abc-123' };
  assert.deepEqual(decodeUserCursor(encodeUserCursor(cursor)), cursor);
});

test('user pagination rejects malformed, oversized and unsafe cursors', () => {
  assert.equal(decodeUserCursor('not-base64-json'), null);
  assert.equal(decodeUserCursor('x'.repeat(513)), null);
  assert.equal(encodeUserCursor({ lastSeenAt: -1, uid: 'valid' }), null);
  assert.equal(encodeUserCursor({ lastSeenAt: 1, uid: '../bad' }), null);
  const unsafe = Buffer.from(JSON.stringify({ lastSeenAt: 1000, uid: 'bad/uid' })).toString('base64url');
  assert.equal(decodeUserCursor(unsafe), null);
});

test('every sidebar navigation label is present in the central route registry', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../src/main.jsx', import.meta.url), 'utf8');
  const labels = [...source.matchAll(/\["([^"\n]+)",\s*[A-Z][A-Za-z0-9]*\]/g)].map(match => match[1]);
  for (const label of labels) assert.ok(ADMIN_PAGE_NAMES.includes(label), `Unregistered sidebar page: ${label}`);
  assert.doesNotMatch(source, /This module is being prepared/);
});

test('responsive experience includes narrow viewport, touch and reduced-motion rules', async () => {
  const { readFile } = await import('node:fs/promises');
  const css = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
  for (const rule of ['@media(max-width:760px)', '@media(max-width:420px)', '@media(max-width:340px)', 'touch-action:manipulation', 'prefers-reduced-motion:reduce', 'safe-area-inset-bottom']) {
    assert.ok(css.includes(rule), `Missing responsive/accessibility rule: ${rule}`);
  }
});

test('Firestore pagination composite index is declared in deploy configuration', async () => {
  const { readFile } = await import('node:fs/promises');
  const firebaseConfig = JSON.parse(await readFile(new URL('../firebase.json', import.meta.url), 'utf8'));
  const indexes = JSON.parse(await readFile(new URL('../firestore.indexes.json', import.meta.url), 'utf8'));
  assert.equal(firebaseConfig.firestore.indexes, 'firestore.indexes.json');
  assert.ok(indexes.indexes.some(index => index.collectionGroup === 'users' && index.fields.some(field => field.fieldPath === 'lastSeenAt' && field.order === 'DESCENDING')));
});
