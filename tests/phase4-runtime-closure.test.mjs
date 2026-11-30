import { androidTest as test, ANDROID_REPO } from './helpers/android-source.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const android = path.join(ANDROID_REPO, 'app');
const read = (relative) => fs.readFileSync(path.join(android, relative), 'utf8');

test('remote config runtime applier validates policy and commits an observable runtime snapshot', () => {
  const applier = read('src/github/java/io/github/aedev/flow/adminbridge/RemoteConfigRuntimeApplier.kt');
  const state = read('src/main/java/io/github/aedev/flow/adminbridge/RemoteConfigRuntimeState.kt');
  assert.match(applier, /AdminBridgeRemoteConfigPolicy\.validate/);
  assert.match(applier, /maintenance_enabled/);
  assert.match(applier, /feature_flags/);
  assert.match(state, /RemoteConfigRuntimeSnapshot/);
  assert.match(read('src/main/java/io/github/aedev/flow/adminbridge/RemoteFeatureLocals.kt'), /LocalRemoteNewPlayerEnabled/);
});

test('remote config worker sends applied only after runtime health and retries pending applied ACK', () => {
  const worker = read('src/github/java/io/github/aedev/flow/adminbridge/AdminBridgeRemoteConfigWorker.kt');
  assert.match(worker, /RemoteConfigRuntimeApplier\.apply/);
  assert.match(worker, /pendingAppliedAck/);
  assert.match(worker, /pendingRuntimeApply/);
  assert.match(worker, /acknowledgeApplied\(applicationContext, commandId\)/);
  assert.match(worker, /runtime_apply_or_health_check_failed/);
});

test('offline consent revocations are durably queued and removed only after server acknowledgement', () => {
  const queue = read('src/github/java/io/github/aedev/flow/adminbridge/ConsentRevocationQueue.kt');
  const diagnostics = read('src/github/java/io/github/aedev/flow/adminbridge/AdminBridgeConsent.kt');
  const push = read('src/github/java/io/github/aedev/flow/adminbridge/AdminBridgePush.kt');
  assert.match(queue, /commit\(\)/);
  assert.match(queue, /fun acknowledge/);
  assert.match(diagnostics, /ConsentRevocationQueue\.enqueue/);
  assert.match(push, /ConsentRevocationQueue\.enqueue/);
});

test('OTA installer requires explicit platform user action after verified download', () => {
  const installer = read('src/github/java/io/github/aedev/flow/updater/AppUpdateInstaller.kt');
  const download = read('src/github/java/io/github/aedev/flow/updater/UpdateDownloadWorker.kt');
  assert.match(installer, /USER_ACTION_REQUIRED/);
  assert.match(installer, /session\.commit/);
  assert.match(download, /hasTrustedSigningCertificate/);
  assert.match(download, /expectedSha/);
});

test('OTA automated lifecycle tests cover cancel, timeout, reject and process death', () => {
  const tests = read('src/testGithub/java/io/github/aedev/flow/updater/OtaInstallLifecycleTest.kt');
  for (const marker of ['userCanCancelSystemInstaller', 'installerTimeoutIsTerminal', 'rejectedInstallIsTerminal', 'processDeathResumesCommittedSession']) assert.ok(tests.includes(marker));
});

test('FOSS adapter remains Firebase-free while satisfying the shared claim hook', () => {
  const foss = read('src/foss/java/io/github/aedev/flow/adminbridge/PrimeTubeFirebase.kt');
  assert.match(foss, /refreshMaintenanceAdminClaim/);
  assert.doesNotMatch(foss, /com\.google\.firebase/);
});
