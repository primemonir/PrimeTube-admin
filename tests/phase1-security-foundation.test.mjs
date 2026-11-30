import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  API_SECURITY_HEADERS,
  extractBearerToken,
  hasPermission,
  jsonResponse,
  normalizeAdminUidAllowlist,
  sanitizeAuditMetadata,
  validateServiceAccountShape,
} from '../netlify/functions/lib/security-policy.js';
import { PERMISSIONS, ROLES } from '../netlify/functions/lib/rbac-policy.js';
import { ADMIN_MODULES, ADMIN_PAGE_NAMES, FUTURE_MODULE_BLUEPRINTS, getAdminModule } from '../src/lib/module-registry.js';

const validServiceAccount = {
  type: 'service_account',
  project_id: 'prime-tube-bd',
  client_email: 'prime-admin@prime-tube-bd.iam.gserviceaccount.com',
  private_key: '-----BEGIN PRIVATE KEY-----\\nplaceholder\\n-----END PRIVATE KEY-----',
};

test('service account validation requires correct type, project, identity and PEM key', () => {
  assert.equal(validateServiceAccountShape(validServiceAccount, 'prime-tube-bd'), validServiceAccount);
  assert.throws(() => validateServiceAccountShape({ ...validServiceAccount, project_id: 'other' }, 'prime-tube-bd'));
  assert.throws(() => validateServiceAccountShape({ ...validServiceAccount, type: 'authorized_user' }, 'prime-tube-bd'));
  assert.throws(() => validateServiceAccountShape({ ...validServiceAccount, private_key: 'not-a-key' }, 'prime-tube-bd'));
  assert.throws(() => validateServiceAccountShape(null, 'prime-tube-bd'));
});

test('administrator allowlist normalizes, validates and deduplicates UIDs', () => {
  assert.deepEqual(normalizeAdminUidAllowlist(' uid_123456789012345678, bad/uid,uid_123456789012345678,  '), ['uid_123456789012345678']);
  assert.deepEqual(normalizeAdminUidAllowlist(null), []);
});


test('Bearer token extraction accepts only bounded three-part JWTs', () => {
  const token = 'header.payload.signature';
  assert.equal(extractBearerToken({ authorization: `Bearer ${token}` }), token);
  assert.equal(extractBearerToken({ Authorization: `bearer ${token}` }), token);
  for (const headers of [
    {},
    { authorization: 'Basic abc' },
    { authorization: 'Bearer not-a-jwt' },
    { authorization: `Bearer ${'a'.repeat(8193)}.payload.signature` },
    { authorization: ['Bearer header.payload.signature'] },
    null,
  ]) assert.equal(extractBearerToken(headers), null);
});

test('RBAC permission checks fail closed and support explicit wildcard only', () => {
  assert.equal(hasPermission('viewer', 'users:read', PERMISSIONS), true);
  assert.equal(hasPermission('viewer', 'users:delete', PERMISSIONS), false);
  assert.equal(hasPermission('super_admin', 'anything:dangerous', PERMISSIONS), true);
  assert.equal(hasPermission('unknown', 'users:read', PERMISSIONS), false);
  assert.equal(hasPermission('admin', '', PERMISSIONS), false);
  assert.deepEqual([...ROLES].sort(), ['admin', 'operator', 'super_admin', 'support', 'viewer']);
});

test('audit metadata redacts sensitive fields and bounds nested payloads', () => {
  const result = sanitizeAuditMetadata({
    actor: 'admin',
    accessToken: 'do-not-store',
    email: 'private@example.com',
    nested: { apiKey: 'secret', note: 'safe' },
    list: Array.from({ length: 30 }, (_, index) => index),
    longText: 'x'.repeat(500),
  });
  assert.equal(result.accessToken, '[REDACTED]');
  assert.equal(result.email, '[REDACTED]');
  assert.equal(result.nested.apiKey, '[REDACTED]');
  assert.equal(result.nested.note, 'safe');
  assert.equal(result.list.length, 20);
  assert.equal(result.longText.length, 300);
  assert.equal(JSON.stringify(result).includes('do-not-store'), false);
});

test('API JSON responses include consistent no-store security headers', () => {
  const result = jsonResponse(403, { error: 'Denied' });
  assert.equal(result.statusCode, 403);
  assert.equal(result.headers['Cache-Control'], 'no-store, max-age=0');
  assert.equal(result.headers['X-Frame-Options'], 'DENY');
  assert.equal(result.headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(result.headers['Vary'], 'Authorization');
  assert.deepEqual(Object.keys(API_SECURITY_HEADERS).sort(), Object.keys(result.headers).sort());
});

test('module registry keeps active routes unique and future modules explicitly planned', () => {
  assert.equal(new Set(ADMIN_PAGE_NAMES).size, ADMIN_PAGE_NAMES.length);
  assert.equal(ADMIN_MODULES.length, ADMIN_PAGE_NAMES.length);
  assert.equal(getAdminModule('Users').requiredPermission, 'users:read');
  assert.equal(getAdminModule('Not a module'), null);
  assert.ok(FUTURE_MODULE_BLUEPRINTS.every(module => module.status === 'planned'));
});

test('every Admin endpoint contains a server-side requireAdmin guard', async () => {
  const { readdir } = await import('node:fs/promises');
  const dir = new URL('../netlify/functions/', import.meta.url);
  const files = (await readdir(dir)).filter(file => file.startsWith('admin-') && file.endsWith('.js'));
  assert.ok(files.length > 0);
  for (const file of files) {
    const source = await readFile(new URL(file, dir), 'utf8');
    assert.match(source, /requireAdmin\s*\(/, `${file} must enforce server-side administrator authorization`);
  }
});

test('every declared endpoint permission is granted to at least one role', async () => {
  const { readdir } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const dir = new URL('../netlify/functions/', import.meta.url);
  const files = await readdir(dir);
  const endpointFiles = files.filter(file => file.endsWith('.js') && file.startsWith('admin-'));
  for (const file of endpointFiles) {
    const source = await readFile(new URL(file, dir), 'utf8');
    const permissions = [...source.matchAll(/requireAdmin\(event,\s*['"]([^'"]+)['"]\)/g)].map(match => match[1]);
    for (const permission of permissions) {
      assert.ok(ROLES.some(role => hasPermission(role, permission, PERMISSIONS)), `${file} uses ungranted permission ${permission}`);
    }
  }
});

test('Firestore rules remain default-deny and browser cannot read admin/audit records', async () => {
  const rules = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8');
  assert.ok(rules.includes('match /{document=**}'));
  assert.ok(rules.includes('allow read, write: if false;'));
  assert.ok(rules.includes('match /admins/{uid}'));
  assert.ok(rules.includes('match /auditLogs/{logId}'));
});


test('Netlify security policy keeps a restrictive CSP without unsafe-eval or wildcard sources', async () => {
  const config = await readFile(new URL('../netlify.toml', import.meta.url), 'utf8');
  const csp = config.match(/Content-Security-Policy = "([^"]+)"/)?.[1] || '';
  assert.ok(csp.includes("default-src 'self'"));
  assert.ok(csp.includes("object-src 'none'"));
  assert.ok(csp.includes("frame-ancestors 'none'"));
  assert.equal(csp.includes('unsafe-eval'), false);
  assert.equal(/(?:^|\s)\*(?:\s|;|$)/.test(csp), false);
});
