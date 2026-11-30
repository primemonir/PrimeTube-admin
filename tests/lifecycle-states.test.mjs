import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REMOTE_COMMAND_STATES, FCM_DELIVERY_STATES,
  canTransitionRemoteCommand, canTransitionFcmDelivery,
  isRemoteCommandTerminal, isFcmDeliveryTerminal,
} from '../netlify/functions/lib/lifecycle-states.js';

test('remote command lifecycle exposes all distinct requested states', () => {
  assert.deepEqual(REMOTE_COMMAND_STATES, ['draft', 'published', 'pending', 'received', 'confirmed', 'rejected', 'timed_out', 'cancelled']);
  assert.equal(canTransitionRemoteCommand('draft', 'published'), true);
  assert.equal(canTransitionRemoteCommand('published', 'pending'), true);
  assert.equal(canTransitionRemoteCommand('pending', 'received'), true);
  assert.equal(canTransitionRemoteCommand('received', 'confirmed'), true);
  assert.equal(canTransitionRemoteCommand('received', 'rejected'), true);
  assert.equal(canTransitionRemoteCommand('published', 'cancelled'), true);
  assert.equal(canTransitionRemoteCommand('pending', 'timed_out'), true);
  assert.equal(canTransitionRemoteCommand('confirmed', 'cancelled'), false);
  assert.equal(isRemoteCommandTerminal('confirmed'), true);
  assert.equal(isRemoteCommandTerminal('pending'), false);
});

test('FCM lifecycle separates queue, provider send, provider acceptance and client receipt', () => {
  assert.deepEqual(FCM_DELIVERY_STATES, ['queued', 'sent_to_fcm', 'accepted_by_fcm', 'delivered', 'failed', 'expired']);
  assert.equal(canTransitionFcmDelivery('queued', 'sent_to_fcm'), true);
  assert.equal(canTransitionFcmDelivery('sent_to_fcm', 'accepted_by_fcm'), true);
  assert.equal(canTransitionFcmDelivery('accepted_by_fcm', 'delivered'), true);
  assert.equal(canTransitionFcmDelivery('accepted_by_fcm', 'failed'), true);
  assert.equal(canTransitionFcmDelivery('queued', 'expired'), true);
  assert.equal(canTransitionFcmDelivery('delivered', 'failed'), false);
  assert.equal(isFcmDeliveryTerminal('expired'), true);
  assert.equal(isFcmDeliveryTerminal('accepted_by_fcm'), false);
});

test('AI governance endpoint records human approval without authorizing execution', async () => {
  const endpoint = await (await import('node:fs/promises')).readFile(new URL('../netlify/functions/admin-ai-governance.js', import.meta.url), 'utf8');
  assert.match(endpoint, /executionStatus: 'not_authorized'/);
  assert.match(endpoint, /autoExecute: false/);
  assert.match(endpoint, /ai:approve/);
  assert.doesNotMatch(endpoint, /sendEachForMulticast|child_process/);
});

test('backend persists Draft before publish and keeps backend and Android states separate', async () => {
  const fs = await import('node:fs/promises');
  const draft = await fs.readFile(new URL('../netlify/functions/admin-config-draft.js', import.meta.url), 'utf8');
  const publish = await fs.readFile(new URL('../netlify/functions/admin-config-publish.js', import.meta.url), 'utf8');
  const poll = await fs.readFile(new URL('../netlify/functions/android-config.js', import.meta.url), 'utf8');
  const sync = await fs.readFile(new URL('../netlify/functions/admin-remote-sync.js', import.meta.url), 'utf8');
  assert.match(draft, /status: 'draft', backendState: 'draft'/);
  assert.match(publish, /backendState: 'published'/);
  assert.match(publish, /androidState: 'pending'/);
  assert.match(poll, /androidState: 'received'/);
  assert.match(sync, /action !== 'cancel'/);
  assert.match(sync, /backendState/);
  assert.match(sync, /androidState/);
});

test('FCM backend distinguishes provider acceptance from authenticated client delivery receipt', async () => {
  const fs = await import('node:fs/promises');
  const dispatch = await fs.readFile(new URL('../netlify/functions/admin-notification-dispatch.js', import.meta.url), 'utf8');
  const receipt = await fs.readFile(new URL('../netlify/functions/android-notification-ack.js', import.meta.url), 'utf8');
  assert.match(dispatch, /status: 'queued'/);
  assert.match(dispatch, /status: 'sent_to_fcm'/);
  assert.match(dispatch, /status: 'accepted_by_fcm'/);
  assert.match(receipt, /verifyIdToken/);
  assert.match(receipt, /verifyToken/);
  assert.match(receipt, /status: receiptStatus/);
  assert.match(receipt, /canTransitionFcmDelivery/);
});

test('AI Governance UI is wired to a read-only recommendation surface', async () => {
  const fs = await import('node:fs/promises');
  const main = await fs.readFile(new URL('../src/main.jsx', import.meta.url), 'utf8');
  const nav = await fs.readFile(new URL('../src/lib/admin-navigation.js', import.meta.url), 'utf8');
  const views = await fs.readFile(new URL('../src/views/OperationalViews.jsx', import.meta.url), 'utf8');
  assert.match(nav, /AI Governance/);
  assert.match(main, /AiGovernanceModule/);
  assert.match(views, /No AI recommendations/);
  assert.match(views, /Human approve/);
  assert.match(views, /No action was executed/);
});
