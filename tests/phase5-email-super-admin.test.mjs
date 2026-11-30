import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { BUILT_IN_SUPER_ADMIN_EMAILS, isAllowlistedAdminEmail, normalizeAdminEmailAllowlist } from '../netlify/functions/lib/security-policy.js';

const OWNER = 'primemonir45@gmail.com';
const google = (email, extra = {}) => ({ email, email_verified: true, firebase: { sign_in_provider: 'google.com' }, ...extra });

test('the owner email is a built-in bootstrap super admin', () => {
  assert.ok(BUILT_IN_SUPER_ADMIN_EMAILS.includes(OWNER));
  assert.ok(normalizeAdminEmailAllowlist('').includes(OWNER));
  assert.ok(Object.isFrozen(BUILT_IN_SUPER_ADMIN_EMAILS));
});

test('ADMIN_EMAIL_ALLOWLIST adds addresses, normalises case, dedupes and drops invalid entries', () => {
  const list = normalizeAdminEmailAllowlist(' Second.Admin@Example.com , primemonir45@gmail.com,not-an-email,,a@b,x@@y.com ');
  assert.deepEqual(list, [OWNER, 'second.admin@example.com']);
  assert.equal(normalizeAdminEmailAllowlist(undefined).length, 1);
  assert.equal(normalizeAdminEmailAllowlist(Array.from({ length: 40 }, (_, i) => `u${i}@example.com`).join(',')).length, 20);
});

test('a Google-verified exact match is accepted (case-insensitive)', () => {
  const list = normalizeAdminEmailAllowlist('');
  assert.equal(isAllowlistedAdminEmail(google(OWNER), list), true);
  assert.equal(isAllowlistedAdminEmail(google('PrimeMonir45@Gmail.com'), list), true);
});

test('unverified emails, other sign-in providers and lookalike addresses are rejected', () => {
  const list = normalizeAdminEmailAllowlist('');
  assert.equal(isAllowlistedAdminEmail(google(OWNER, { email_verified: false }), list), false);
  assert.equal(isAllowlistedAdminEmail(google(OWNER, { email_verified: 'true' }), list), false);
  assert.equal(isAllowlistedAdminEmail({ email: OWNER, email_verified: true, firebase: { sign_in_provider: 'password' } }, list), false);
  assert.equal(isAllowlistedAdminEmail({ email: OWNER, email_verified: true }, list), false);
  for (const email of ['primemonir45@gmail.com.evil.com', 'xprimemonir45@gmail.com', 'prime.monir45@gmail.com', 'primemonir45@gmail.co', 'primemonir45@gmail.com ,evil@x.com', '']) {
    assert.equal(isAllowlistedAdminEmail(google(email), list), false, email);
  }
});

test('malformed inputs never throw and never match', () => {
  for (const decoded of [null, undefined, {}, { email: 5 }, { email: OWNER }, 'x']) assert.equal(isAllowlistedAdminEmail(decoded, ['a@b.co']), false);
  assert.equal(isAllowlistedAdminEmail(google(OWNER), null), false);
});

test('requireAdmin grants allowlisted emails through the same record checks as UID allowlisting', async () => {
  const src = await readFile(new URL('../netlify/functions/lib/firebase-admin.js', import.meta.url), 'utf8');
  assert.match(src, /isAllowlistedAdminEmail\(decoded, emailAllowlist\)/);
  assert.match(src, /process\.env\.ADMIN_EMAIL_ALLOWLIST/);
  // a disabled admin record must still win over any allowlist
  assert.ok(src.indexOf("record?.active === false") > src.indexOf('const isAllowlisted'));
  assert.ok(src.indexOf('Administrator account is disabled') > src.indexOf('const isAllowlisted'));
});

test('ADMIN_EMAIL_ALLOWLIST is documented', async () => {
  assert.match(await readFile(new URL('../.env.example', import.meta.url), 'utf8'), /^ADMIN_EMAIL_ALLOWLIST=/m);
  assert.match(await readFile(new URL('../SETUP-GUIDE-BN.md', import.meta.url), 'utf8'), /ADMIN_EMAIL_ALLOWLIST/);
});
