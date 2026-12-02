import { requireAdmin, response, db } from './lib/firebase-admin.js';
import { evaluateSystemReadiness } from './lib/phase7-readiness.js';

const json = (statusCode, payload) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  body: JSON.stringify(payload),
});

export async function handler(event) {
  if (event.httpMethod !== 'GET') return response(405, 'Method not allowed');
  const started = Date.now();
  try {
    const auth = await requireAdmin(event, 'dashboard:read');
    if (auth.error) return auth.error;

    const readiness = evaluateSystemReadiness(process.env);
    let firestoreHealthy = false;
    let firestoreLatencyMs = null;
    let remoteConfigState = 'not_published';
    let activeReleaseState = 'none';

    const dbStart = Date.now();
    try {
      const [cfgSnap, relSnap] = await Promise.all([
        db.collection('remoteConfig').doc('current').get(),
        db.collection('appReleaseState').doc('current').get(),
      ]);
      firestoreLatencyMs = Date.now() - dbStart;
      firestoreHealthy = true;
      if (cfgSnap.exists) remoteConfigState = cfgSnap.data()?.status || 'published';
      if (relSnap.exists) activeReleaseState = relSnap.data()?.status || 'registered';
    } catch {
      firestoreHealthy = false;
    }

    const subsystems = [
      {
        id: 'firebase_auth',
        name: 'Firebase Authentication & Admin RBAC',
        status: readiness.checks.serviceAccountJsonValid && readiness.checks.adminAllowlistConfigured ? 'healthy' : 'degraded',
        detail: `Admin role verified as ${auth.admin.role}`,
      },
      {
        id: 'firestore_db',
        name: 'Cloud Firestore & Composite Indexes',
        status: firestoreHealthy ? 'healthy' : 'unreachable',
        detail: firestoreHealthy ? `Read probe succeeded in ${firestoreLatencyMs}ms` : 'Firestore read probe failed',
      },
      {
        id: 'remote_config_sync',
        name: 'Remote Configuration & Android ACK Pipeline',
        status: ['confirmed', 'received', 'pending', 'published'].includes(remoteConfigState) ? 'healthy' : remoteConfigState === 'timed_out' || remoteConfigState === 'rejected' ? 'degraded' : 'standby',
        detail: `Current sync state: ${remoteConfigState}`,
      },
      {
        id: 'android_ingestion',
        name: 'Android Telemetry & Heartbeat Ingestion',
        status: process.env.ANDROID_INGESTION_ENABLED === 'true' ? (readiness.checks.androidAppCheckRequired ? 'healthy' : 'degraded') : 'standby',
        detail: process.env.ANDROID_INGESTION_ENABLED === 'true' ? (readiness.checks.androidAppCheckRequired ? 'Enabled with App Check enforcement' : 'Enabled — App Check enforcement is not required by the current server configuration') : 'Disabled (fail-closed until Android client deployment)',
      },
      {
        id: 'ota_release_manager',
        name: 'OTA Release & Staged Rollout Engine',
        status: activeReleaseState === 'rolled_back' ? 'degraded' : ['active', 'published', 'rolling_out', 'completed'].includes(activeReleaseState) ? 'healthy' : 'standby',
        detail: `Release state: ${activeReleaseState}`,
      },
      {
        id: 'fcm_push_broadcast',
        name: 'FCM Push Notification Dispatch',
        status: process.env.FCM_DISPATCH_ENABLED === 'true' ? 'healthy' : 'standby',
        detail: process.env.FCM_DISPATCH_ENABLED === 'true' ? 'FCM dispatch active' : 'Draft & queue mode active (dispatch disabled)',
      },
    ];

    return json(200, {
      generatedAt: new Date().toISOString(),
      totalDurationMs: Date.now() - started,
      firestoreLatencyMs,
      readiness,
      subsystems,
    });
  } catch {
    return response(500, 'Unable to run diagnostic probe');
  }
}
