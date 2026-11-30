import { validateServiceAccountShape } from './security-policy.js';

const EXPECTED_PROJECT_ID = 'prime-tube-bd';
const UID = /^[A-Za-z0-9_-]{1,128}$/;

function isTrue(value) { return String(value ?? '').trim().toLowerCase() === 'true'; }
function isConfigured(value) { return typeof value === 'string' && value.trim().length > 0; }

/**
 * Evaluate configuration without exposing secret values. Manual integration gates
 * intentionally remain false until a separately verified deployment process exists.
 */
export function evaluateSystemReadiness(env = {}) {
  let serviceAccount = null;
  const rawServiceAccount = env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (typeof rawServiceAccount === 'string' && rawServiceAccount.length <= 32_768) {
    try {
      const parsed = JSON.parse(rawServiceAccount);
      serviceAccount = validateServiceAccountShape(parsed, EXPECTED_PROJECT_ID);
    } catch { serviceAccount = null; }
  }

  const allowlist = String(env.ADMIN_UID_ALLOWLIST || '').split(',').map(value => value.trim()).filter(Boolean);
  const checks = {
    firebaseProjectConfigured: isConfigured(env.FIREBASE_PROJECT_ID),
    firebaseProjectMatchesExpected: env.FIREBASE_PROJECT_ID === EXPECTED_PROJECT_ID,
    serviceAccountJsonValid: Boolean(serviceAccount && serviceAccount.type === 'service_account' && isConfigured(serviceAccount.client_email) && isConfigured(serviceAccount.private_key)),
    serviceAccountProjectMatches: Boolean(serviceAccount && serviceAccount.project_id === EXPECTED_PROJECT_ID),
    adminAllowlistConfigured: allowlist.length > 0 && allowlist.every(uid => UID.test(uid)),
    androidIngestionDisabledByDefault: !isTrue(env.ANDROID_INGESTION_ENABLED),
    androidAppCheckRequired: isTrue(env.ANDROID_APP_CHECK_REQUIRED),
    androidAppIdConfigured: /^1:\d+:android:[a-f0-9]+$/i.test(String(env.ANDROID_FIREBASE_APP_ID || '')),
    firestoreDatabaseAndRegionVerified: false,
    firestoreTtlPoliciesVerified: false,
    fcmProviderConfigured: false,
    androidClientIntegrationVerified: false,
    apkSignatureVerificationVerified: false,
    backupRestoreVerified: false,
    monitoringAndAlertingVerified: false,
    productionDeploymentVerified: false,
  };
  const blockers = Object.entries(checks).filter(([, passed]) => passed !== true).map(([name]) => name);
  return { checks, blockers, productionReady: blockers.length === 0 };
}
