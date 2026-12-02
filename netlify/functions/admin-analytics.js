import { requireAdmin, response, db } from './lib/firebase-admin.js';

// Reads only pre-aggregated, privacy-minimized metrics. Raw IP addresses and
// individual viewing histories must never be exposed by this endpoint.
export async function handler(event) {
  if (event.httpMethod !== 'GET') return response(405, 'Method not allowed');
  try {
    const auth = await requireAdmin(event, 'analytics:read');
    if (auth.error) return auth.error;
    const period = ['24h', '7d', '30d', '90d'].includes(event.queryStringParameters?.period)
      ? event.queryStringParameters.period : '7d';
    const snap = await db.collection('analyticsDaily').orderBy('date', 'desc').limit(
      period === '24h' ? 1 : period === '7d' ? 7 : period === '30d' ? 30 : 90
    ).get();
    const days = snap.docs.map(doc => {
      const data = doc.data();
      return {
        date: String(data.date || doc.id).slice(0, 10),
        activeUsers: Number.isSafeInteger(data.activeUsers) ? data.activeUsers : null,
        newUsers: Number.isSafeInteger(data.newUsers) ? data.newUsers : null,
        sessions: Number.isSafeInteger(data.sessions) ? data.sessions : null,
        crashes: Number.isSafeInteger(data.crashes) ? data.crashes : null,
        anrs: Number.isSafeInteger(data.anrs) ? data.anrs : null,
      };
    });
    return { statusCode: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, body: JSON.stringify({ source: 'analyticsDaily', period, days, available: days.length > 0 }) };
  } catch { return response(500, 'Unable to load analytics'); }
}
