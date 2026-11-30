import { androidTest as test, androidRootUrl } from './helpers/android-source.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const pushToken = read('../netlify/functions/android-push-token.js');
const dispatch = read('../netlify/functions/admin-notification-dispatch.js');
const config = read('../netlify/functions/android-config.js');
const ack = read('../netlify/functions/android-remote-ack.js');
const ota = read('../netlify/functions/android-ota-check.js');
const ingest = read('../netlify/functions/android-ingest.js');
const androidRoot = new URL('app/src/github/java/io/github/aedev/flow/', androidRootUrl);
const android = path => readFileSync(new URL(path, androidRoot), 'utf8');

test('FCM token registration requires Firebase Auth, App Check and explicit push consent', () => {
  assert.match(pushToken, /verifyIdToken\(bearerToken, true\)/);
  assert.match(pushToken, /getAppCheck\(\)\.verifyToken/);
  assert.match(pushToken, /body\.pushConsent !== true/);
  assert.match(pushToken, /fcmToken: token/);
});

test('push consent revocation deletes the stored token and marks permission denied', () => {
  assert.match(pushToken, /body\.pushConsent === false/);
  assert.match(pushToken, /fcmToken: FieldValue\.delete\(\)/);
  assert.match(pushToken, /pushPermission: 'denied'/);
  assert.match(pushToken, /pushConsentEpoch/);
});

test('Admin FCM dispatch is data-only so the Android service can acknowledge after display', () => {
  assert.match(dispatch, /data: \{ campaignId, title:/);
  assert.doesNotMatch(dispatch, /notification: \{ title:/);
});

test('stale diagnostics epochs cannot overwrite a newer opt-in or revoke it', () => {
  assert.match(ingest, /compareConsentEpoch\(input\.consentEpoch, currentDevice\.consentEpoch\) < 0/);
  assert.match(ingest, /staleConsentEpoch/);
});

test('remote config fetch requires app identity, consented device and authenticated client', () => {
  assert.match(config, /verifyIdToken\(bearerToken, true\)/);
  assert.match(config, /verifyToken\(appCheck\)/);
  assert.match(config, /consentedDiagnostics !== true/);
  assert.match(config, /configHash/);
});

test('remote command ACK accepts only real received/applied/rejected lifecycle values', () => {
  assert.match(ack, /\['received', 'applied', 'rejected'\]/);
  assert.match(ack, /if \(!receivedSnap\.exists\)/);
  assert.match(ack, /canTransitionRemoteCommand/);
});

test('OTA endpoint returns package, SHA-256 and signer fingerprint under authenticated App Check', () => {
  assert.match(ota, /verifyToken\(appCheck\)/);
  assert.match(ota, /signingCertificateSha256/);
  assert.match(ota, /sha256: d\.sha256/);
  assert.match(ota, /isUidInRolloutBucket/);
});

test('Android remote config persists before received ACK and does not falsely claim applied', () => {
  const source = android('adminbridge/AdminBridgeRemoteConfigWorker.kt');
  assert.match(source, /AdminBridgeRemoteConfigStore\.commit/);
  assert.match(source, /put\("status", "received"\)/);
  assert.doesNotMatch(source.slice(0, source.indexOf('internal object AdminBridgeRemoteConfigPolicy')), /put\("status", "applied"\)/);
  assert.match(source, /pending_ack/);
});

test('OTA download verifies installed signing certificate in addition to APK package and digest', () => {
  const source = android('updater/UpdateDownloadWorker.kt');
  assert.match(source, /hasTrustedSigningCertificate/);
  assert.match(source, /GET_SIGNING_CERTIFICATES/);
  assert.match(source, /KEY_SIGNING_CERT_SHA256/);
});

test('FOSS flavor remains Firebase-free with matching UI adapter stubs', () => {
  const stub = readFileSync(new URL('app/src/foss/java/io/github/aedev/flow/adminbridge/AdminBridgeAccountBridge.kt', androidRootUrl), 'utf8');
  assert.match(stub, /suspend fun signIn/);
  assert.match(stub, /downloadPendingOta/);
});


test('all Android client endpoints use the shared bounded JWT Bearer parser', () => {
  for (const source of [pushToken, config, ack, ota, ingest, read('../netlify/functions/android-notification-ack.js')]) {
    assert.match(source, /extractBearerToken\(event\.headers\)/);
    assert.match(source, /verifyIdToken\(bearerToken, true\)/);
    assert.doesNotMatch(source, /Bearer\\s\+\(\.\+\)/);
  }
});
