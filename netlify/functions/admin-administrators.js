import { requireAdmin, response, db } from './lib/firebase-admin.js';

// Read-only, bounded administrator directory. No email addresses or auth tokens are returned.
export async function handler(event) {
  if (event.httpMethod !== 'GET') return response(405, 'Method not allowed');
  try {
    const auth = await requireAdmin(event, 'admins:read');
    if (auth.error) return auth.error;
    const limit = Math.min(Math.max(Number(event.queryStringParameters?.limit) || 25, 1), 50);
    const snap = await db.collection('admins').orderBy('createdAt', 'desc').limit(limit).get();
    const administrators = snap.docs.map(doc => {
      const data = doc.data() || {};
      return {
        uid: doc.id,
        role: ['super_admin', 'admin', 'operator', 'support', 'viewer'].includes(data.role) ? data.role : 'invalid',
        status: data.active === false ? 'disabled' : data.active === true ? 'active' : 'unverified',
        createdAt: data.createdAt?.toDate?.().toISOString() || null,
        updatedAt: data.updatedAt?.toDate?.().toISOString() || null,
      };
    });
    return { statusCode: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, body: JSON.stringify({ administrators, count: administrators.length, source: 'admins' }) };
  } catch {
    return response(500, 'Unable to load administrator directory');
  }
}
