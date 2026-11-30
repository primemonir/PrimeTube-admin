import { jsonResponse } from './lib/security-policy.js';
import { requireAdmin, response, db, FieldValue } from './lib/firebase-admin.js';
import { parseJsonBody } from './lib/request-validation.js';
const EVENTS = new Set(['crash_rate_threshold', 'remote_command_timeout', 'release_failure', 'support_backlog_threshold', 'security_signal']);
const json = (statusCode, payload) => jsonResponse(statusCode, payload);
export async function handler(event) {
  if (event.httpMethod !== 'POST') return response(405, 'Method not allowed');
  const auth = await requireAdmin(event, 'automation:write');
  if (auth.error) return auth.error;
  const parsed = parseJsonBody(event, 2048);
  if (parsed.error) return response(400, parsed.error);
  const type = parsed.value?.type;
  if (!EVENTS.has(type)) return response(400, 'Unsupported event type');
  const eventId = db.collection('automationEvents').doc();
  try {
    await eventId.create({ type, payload: {}, source: 'admin_console', status: 'recorded_not_dispatched', createdBy: auth.admin.uid, createdAt: FieldValue.serverTimestamp() });
    return json(202, { eventId: eventId.id, status: 'recorded_not_dispatched', dispatchEnabled: false, sideEffectsAllowed: false });
  } catch { return response(500, 'Unable to record automation event'); }
}
