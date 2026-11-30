import { parseBoundedJson } from './lib/request-validation.js';
import { requireAdmin, response, db, audit, FieldValue } from './lib/firebase-admin.js';
const json = (statusCode, payload) => ({ statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, body: JSON.stringify(payload) });
export async function handler(event) {
  try {
    const permission = event.httpMethod === 'GET' ? 'crashes:detail' : 'crashes:write';
    const auth = await requireAdmin(event, permission);
    if (auth.error) return auth.error;
    const id = event.queryStringParameters?.id || (() => { try { return parseBoundedJson(event).id; } catch { return ''; } })();
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) return response(400, 'Valid crash report id is required');
    const ref = db.collection('crashReports').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return response(404, 'Crash report not found');
    if (event.httpMethod === 'GET') {
      const d = snap.data();
      await audit({ actorUid: auth.admin.uid, action: 'crash.detail_viewed', target: id });
      const diagnostic = typeof d.diagnostic === 'string' ? d.diagnostic.slice(0, 12000)
        .replace(/Bearer\s+[A-Za-z0-9._~+\/-]+=*/gi, '[REDACTED_TOKEN]')
        .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
        .replace(/\b(?:\+?\d[\d .()-]{7,}\d)\b/g, '[REDACTED_PHONE]') : null;
      return json(200, { report: { id, uid: typeof d.uid === 'string' ? d.uid : null, appVersion: typeof d.appVersion === 'string' ? d.appVersion.slice(0, 32) : null, type: ['crash','anr','error'].includes(d.type) ? d.type : 'error', summary: typeof d.summary === 'string' ? d.summary.slice(0, 500) : '', diagnostic, status: d.status || 'new', createdAt: d.createdAt?.toDate?.().toISOString() || null } });
    }
    if (event.httpMethod === 'PATCH') {
      let body;
      try { body = parseBoundedJson(event); } catch { return response(400, 'Invalid JSON body'); }
      if (!['new','investigating','resolved','ignored'].includes(body.status)) return response(400, 'Invalid crash report status');
      const batch = db.batch();
      batch.update(ref, { status: body.status, updatedAt: FieldValue.serverTimestamp(), updatedBy: auth.admin.uid });
      batch.set(db.collection('auditLogs').doc(), { actorUid: auth.admin.uid, action: 'crash.status_updated', target: id, outcome: 'success', metadata: { status: body.status }, createdAt: FieldValue.serverTimestamp() });
      await batch.commit();
      return json(200, { updated: true, id, status: body.status });
    }
    return response(405, 'Method not allowed');
  } catch { return response(500, 'Unable to process crash report'); }
}
