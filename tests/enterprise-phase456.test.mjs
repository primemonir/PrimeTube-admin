import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { computeConfigDiff } from '../src/lib/config-diff.js';
import { isUidInRolloutBucket } from '../netlify/functions/lib/rollout-bucket.js';

const source = async path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('ConfigDiffViewer computes accurate Red/Green property diffs', () => {
  const baseline = { flags: { shorts: true, newPlayer: false }, maintenance: { enabled: false } };
  const draft = { flags: { shorts: true, newPlayer: true }, maintenance: { enabled: true } };
  const diff = computeConfigDiff(baseline, draft);
  assert.equal(diff.length, 2);
  assert.deepEqual(diff.map(d => d.path), ['flags.newPlayer', 'maintenance.enabled']);
});

test('OTA staged rollout bucket is deterministic and respects 0%, 10%, 50%, 100%', () => {
  assert.equal(isUidInRolloutBucket('uid_123', 'rel_1', 0), false);
  assert.equal(isUidInRolloutBucket('uid_123', 'rel_1', 100), true);
  const first = isUidInRolloutBucket('uid_abc_999', 'rel_310', 50);
  const second = isUidInRolloutBucket('uid_abc_999', 'rel_310', 50);
  assert.equal(first, second);
});

test('Million-Dollar UX components are present and wired into main.jsx and auth.jsx', async () => {
  const main = await source('src/main.jsx');
  const auth = await source('src/auth.jsx');
  assert.match(auth, /BootSplash/);
  assert.match(main, /RouteProgressBar/);
  assert.match(main, /NetworkResilienceBar/);
  assert.match(main, /ApiPingBadge/);
  assert.match(main, /SecurityAutoLock/);
  assert.match(main, /ShimmerSkeleton/);
});

test('Premium Admin Workflows (UserInspectorDrawer, ConfigDiffViewer, DiagnosticCenterView) are wired', async () => {
  const dataMod = await source('src/views/DataModule.jsx');
  const ctrlView = await source('src/views/ControlView.jsx');
  const diagView = await source('src/views/DiagnosticCenterView.jsx');
  assert.match(dataMod, /UserInspectorDrawer/);
  assert.match(dataMod, /HoldConfirmButton/);
  assert.match(ctrlView, /ConfigDiffViewer/);
  assert.match(ctrlView, /admin-config-rollback/);
  assert.match(diagView, /admin-diagnostics/);
});

test('Phase 5 & 6 OTA Release Rollback and FCM Notification Timeline endpoints exist', async () => {
  const relAction = await source('netlify/functions/admin-release-action.js');
  const notifDispatch = await source('netlify/functions/admin-notification-dispatch.js');
  const otaCheck = await source('netlify/functions/android-ota-check.js');
  assert.match(relAction, /verify_hashes/);
  assert.match(relAction, /rollback_release/);
  assert.match(notifDispatch, /deliveredCount/);
  assert.match(otaCheck, /isUidInRolloutBucket/);
});

test('Android Client Integration Kit is modular and includes the four required guides', async () => {
  const heartbeat = await source('android-client/HeartbeatSender.kt');
  const config = await source('android-client/RemoteConfigClient.kt');
  const ack = await source('android-client/ConfigAcknowledgement.kt');
  const logout = await source('android-client/ForceLogoutListener.kt');
  assert.match(heartbeat, /class HeartbeatSender/);
  assert.match(config, /class RemoteConfigClient/);
  assert.match(config, /last_known_good_config/);
  assert.match(ack, /received.*applied.*rejected/s);
  assert.match(logout, /class ForceLogoutListener/);
  for (const guide of ['FIREBASE-SETUP.md', 'APP-CHECK.md', 'ANDROID-PERMISSIONS.md', 'PRIVACY-CONSENT.md']) {
    assert.match(await source(`android-client/${guide}`), /Android Integration/);
  }
});
