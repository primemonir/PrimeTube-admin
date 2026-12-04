import { requireAdmin, response, db } from './lib/firebase-admin.js';

// Zero-audit-write health probe for the topbar ping/latency checker.
// Verifies the caller's admin token and measures Firestore latency WITHOUT
// writing an audit entry — audit logs are reserved for real session events.
export async function handler(event) {
  if (event.httpMethod !== 'GET') return response(405, 'Method not allowed');
  try {
    const result = await requireAdmin(event, 'dashboard:read');
    if (result.error) return result.error;
    const started = Date.now();
    let firestoreLatencyMs = null;
    try {
      await db.collection('admins').doc(result.admin.uid).get();
      firestoreLatencyMs = Math.max(0, Date.now() - started);
    } catch { firestoreLatencyMs = null; }
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
      body: JSON.stringify({ ok: true, serverTime: new Date().toISOString(), firestoreLatencyMs, status: firestoreLatencyMs === null ? 'degraded' : 'healthy' }),
    };
  } catch { return response(500, 'Health check failed'); }
}
