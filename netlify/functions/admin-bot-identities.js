import { jsonResponse } from './lib/security-policy.js';
import { requireAdmin, response, db, FieldValue } from './lib/firebase-admin.js';
import { parseJsonBody } from './lib/request-validation.js';
import { createBotIdentity } from './lib/phase3-platform.js';
const json = (statusCode, payload) => jsonResponse(statusCode, payload);
export async function handler(event) {
  if (!['GET', 'POST'].includes(event.httpMethod)) return response(405, 'Method not allowed');
  const auth = await requireAdmin(event, event.httpMethod === 'GET' ? 'bots:read' : 'bots:write');
  if (auth.error) return auth.error;
  if (event.httpMethod === 'GET') {
    const snap = await db.collection('botIdentities').orderBy('createdAt', 'desc').limit(50).get();
    return json(200, { bots: snap.docs.map(doc => { const bot = doc.data(); return { id: doc.id, name: bot.name, type: bot.type, permissions: Array.isArray(bot.permissions) ? bot.permissions : [], createdBy: bot.createdBy, createdAt: bot.createdAt, status: 'disabled', enabled: false, isolated: false, isolationStatus: 'not_deployed' }; }), runtimeEnabled: false, isolationDeployed: false });
  }
  const parsed = parseJsonBody(event, 2048);
  if (parsed.error) return response(400, parsed.error);
  const bot = createBotIdentity({ ...parsed.value, createdBy: auth.admin.uid });
  if (bot.error) return response(400, bot.error);
  try {
    const ref = db.collection('botIdentities').doc();
    await ref.create({ ...bot.value, id: ref.id, createdAt: FieldValue.serverTimestamp(), enabled: false, status: 'disabled' });
    return json(201, { id: ref.id, name: bot.value.name, type: bot.value.type, permissions: bot.value.permissions, status: 'disabled', enabled: false, isolated: false, isolationStatus: 'not_deployed', runtimeEnabled: false, isolationDeployed: false });
  } catch { return response(500, 'Unable to create bot identity'); }
}
