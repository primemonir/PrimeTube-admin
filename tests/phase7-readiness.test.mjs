import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateSystemReadiness } from '../netlify/functions/lib/phase7-readiness.js';

const serviceAccount = JSON.stringify({
  type: 'service_account', project_id: 'prime-tube-bd',
  client_email: 'admin-sdk@prime-tube-bd.iam.gserviceaccount.com',
  private_key: '-----BEGIN PRIVATE KEY-----\nnot-a-real-key\n-----END PRIVATE KEY-----',
});
const configured = {
  FIREBASE_PROJECT_ID: 'prime-tube-bd',
  FIREBASE_SERVICE_ACCOUNT_JSON: serviceAccount,
  ADMIN_UID_ALLOWLIST: 'firebase_uid_123456789',
  ANDROID_INGESTION_ENABLED: 'false',
  ANDROID_APP_CHECK_REQUIRED: 'true',
  ANDROID_FIREBASE_APP_ID: '1:517511455514:android:abcdef123456',
};

test('readiness validates project, service account shape, allowlist and App Check config', () => {
  const result = evaluateSystemReadiness(configured);
  assert.equal(result.checks.firebaseProjectMatchesExpected, true);
  assert.equal(result.checks.serviceAccountJsonValid, true);
  assert.equal(result.checks.serviceAccountProjectMatches, true);
  assert.equal(result.checks.adminAllowlistConfigured, true);
  assert.equal(result.checks.androidAppIdConfigured, true);
  assert.equal(result.productionReady, false);
});

test('rejects wrong Firebase project and mismatched service account project', () => {
  const result = evaluateSystemReadiness({ ...configured, FIREBASE_PROJECT_ID: 'other-project' });
  assert.equal(result.checks.firebaseProjectMatchesExpected, false);
  assert.equal(result.checks.serviceAccountProjectMatches, true);
  assert.ok(result.blockers.includes('firebaseProjectMatchesExpected'));
});

test('rejects malformed, oversized or incomplete service account JSON without exposing it', () => {
  const invalidEmail = { type: 'service_account', project_id: 'prime-tube-bd', client_email: 'attacker@example.com', private_key: '-----BEGIN PRIVATE KEY-----\nnot-a-real-key\n-----END PRIVATE KEY-----' };
  const invalidKey = { type: 'service_account', project_id: 'prime-tube-bd', client_email: 'admin-sdk@prime-tube-bd.iam.gserviceaccount.com', private_key: 'not-a-private-key' };
  for (const raw of ['{bad json', 'x'.repeat(32_769), JSON.stringify({ type: 'authorized_user' }), JSON.stringify(invalidEmail), JSON.stringify(invalidKey)]) {
    const result = evaluateSystemReadiness({ ...configured, FIREBASE_SERVICE_ACCOUNT_JSON: raw });
    assert.equal(result.checks.serviceAccountJsonValid, false);
    assert.equal(JSON.stringify(result).includes('not-a-real-key'), false);
  }
});

test('requires valid UID allowlist entries and keeps ingestion fail-closed', () => {
  const invalidUid = evaluateSystemReadiness({ ...configured, ADMIN_UID_ALLOWLIST: 'uid, bad/uid' });
  assert.equal(invalidUid.checks.adminAllowlistConfigured, false);
  const enabled = evaluateSystemReadiness({ ...configured, ANDROID_INGESTION_ENABLED: 'true' });
  assert.equal(enabled.checks.androidIngestionDisabledByDefault, false);
});

test('never claims manual production gates are complete from environment variables alone', () => {
  const result = evaluateSystemReadiness(configured);
  for (const key of ['firestoreDatabaseAndRegionVerified', 'firestoreTtlPoliciesVerified', 'fcmProviderConfigured', 'androidClientIntegrationVerified', 'apkSignatureVerificationVerified', 'backupRestoreVerified', 'monitoringAndAlertingVerified', 'productionDeploymentVerified']) {
    assert.equal(result.checks[key], false);
  }
  assert.equal(result.productionReady, false);
});
