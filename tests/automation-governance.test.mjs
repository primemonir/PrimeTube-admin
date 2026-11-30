import test from 'node:test';
import assert from 'node:assert/strict';
import { validateAutomationDraft, canTransitionAutomation, canApproveAutomation } from '../netlify/functions/lib/automation-governance.js';

const valid = { name: 'Crash alert', description: 'Prepare an alert when crash rate threshold is reached.', trigger: { type: 'event', event: 'crash_rate_threshold' }, action: { type: 'create_admin_alert', severity: 'warning' } };

test('accepts a bounded workflow draft with execution disabled', () => {
  const result = validateAutomationDraft(valid);
  assert.equal(result.error, undefined);
  assert.equal(result.value.status, 'draft');
  assert.equal(result.value.enabled, false);
  assert.equal(result.value.autoExecute, false);
  assert.equal(result.value.executionStatus, 'not_available');
  assert.equal(result.value.approvalRequired, true);
});

test('rejects unsupported trigger, event, action and severity', () => {
  assert.match(validateAutomationDraft({ ...valid, trigger: { type: 'webhook' } }).error, /trigger/);
  assert.match(validateAutomationDraft({ ...valid, trigger: { type: 'event', event: 'delete_everything' } }).error, /event/);
  assert.match(validateAutomationDraft({ ...valid, action: { type: 'delete_users' } }).error, /action/);
  assert.match(validateAutomationDraft({ ...valid, action: { type: 'create_admin_alert', severity: 'catastrophic' } }).error, /severity/);
});

test('rejects attempts to enable or execute a workflow in this phase', () => {
  assert.match(validateAutomationDraft({ ...valid, enabled: true }).error, /not available/);
  assert.match(validateAutomationDraft({ ...valid, autoExecute: true }).error, /not available/);
  assert.match(validateAutomationDraft({ ...valid, executeNow: true }).error, /not available/);
});

test('enforces explicit workflow governance transitions', () => {
  assert.equal(canTransitionAutomation('draft', 'submit'), true);
  assert.equal(canTransitionAutomation('awaiting_approval', 'approve'), true);
  assert.equal(canTransitionAutomation('awaiting_approval', 'reject'), true);
  assert.equal(canTransitionAutomation('approved', 'submit'), false);
  assert.equal(canTransitionAutomation('rejected', 'approve'), false);
  assert.equal(canTransitionAutomation('draft', 'execute'), false);
  assert.equal(canTransitionAutomation('approved', 'disable'), true);
  assert.equal(canTransitionAutomation('disabled', 'approve'), false);
});


test("requires a different administrator to approve the workflow creator draft", () => {
  assert.equal(canApproveAutomation('creator-uid', { createdBy: 'creator-uid' }), false);
  assert.equal(canApproveAutomation('reviewer-uid', { createdBy: 'creator-uid' }), true);
  assert.equal(canApproveAutomation('reviewer-uid', {}), false);
});
