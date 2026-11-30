import test from 'node:test';
import assert from 'node:assert/strict';
import { validateAiProposal, redactOperationalData } from '../netlify/functions/lib/phase7-governance.js';

const now = 1_800_000_000_000;
const valid = {
  proposalId: 'proposal_20261118_001', action: 'raise_cache_ttl',
  explanation: 'Cache hit rate declined across the measured window.',
  sourceWindow: 'analyticsDaily: previous 7 complete UTC days',
  confidence: 0.82, impact: 'May reduce repeated read load; no user data is changed.',
  expiresAt: now + 60_000,
  dryRun: { status: 'passed', summary: 'No schema or permission changes required.' },
  requiredApprover: 'super_admin',
};

test('accepts a bounded AI recommendation but never authorizes execution', () => {
  const result = validateAiProposal(valid, now);
  assert.equal(result.error, undefined);
  assert.equal(result.value.approvalRequired, true);
  assert.equal(result.value.autoExecute, false);
  assert.equal(result.value.executionStatus, 'not_authorized');
});

test('rejects expired and excessively long-lived proposals', () => {
  assert.match(validateAiProposal({ ...valid, expiresAt: now }, now).error, /expiry/);
  assert.match(validateAiProposal({ ...valid, expiresAt: now + 8 * 86400000 }, now).error, /expiry/);
});

test('rejects unsafe destructive or privileged action classes', () => {
  for (const action of ['delete_user_data', 'send_notification', 'change_admin_role']) {
    assert.match(validateAiProposal({ ...valid, action }, now).error, /cannot be proposed/);
  }
});

test('requires evidence window, impact, approver and dry-run summary', () => {
  assert.match(validateAiProposal({ ...valid, sourceWindow: '' }, now).error, /required/);
  assert.match(validateAiProposal({ ...valid, dryRun: { status: 'passed', summary: '' } }, now).error, /dry-run/);
});

test('redacts sensitive operational fields recursively and bounds arrays', () => {
  const clean = redactOperationalData({ uid: 'uid-public', email: 'private@example.com', nested: { apiKey: 'secret', status: 'ok' }, rows: Array.from({ length: 60 }, (_, i) => i) });
  assert.equal(clean.uid, '[redacted]');
  assert.equal(clean.uid, '[redacted]');
  assert.equal(clean.email, '[redacted]');
  assert.equal(clean.nested.apiKey, '[redacted]');
  assert.equal(clean.nested.status, 'ok');
  assert.equal(clean.rows.length, 50);
});
