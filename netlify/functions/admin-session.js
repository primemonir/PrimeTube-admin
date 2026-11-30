import { requireAdmin, response, audit } from './lib/firebase-admin.js';

export async function handler(event) {
  if (event.httpMethod !== 'GET') return response(405, 'Method not allowed');
  try {
    const result = await requireAdmin(event, 'dashboard:read');
    if (result.error) return result.error;
    await audit({ actorUid: result.admin.uid, action: 'admin.session_verified', target: result.admin.uid, metadata: { role: result.admin.role } });
    return { statusCode: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, body: JSON.stringify({ admin: result.admin }) };
  } catch { return response(500, 'Unable to verify administrator session'); }
}
