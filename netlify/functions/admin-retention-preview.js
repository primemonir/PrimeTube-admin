import { requireAdmin, response, db, audit } from './lib/firebase-admin.js';
const json = (statusCode, payload) => ({ statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, body: JSON.stringify(payload) });
const daysAgo = days => new Date(Date.now() - days * 86400000);

// Preview-only by design. Deletion is deliberately not implemented until the
// privacy notice, legal basis, retention periods and legal-hold workflow are approved.
export async function handler(event) {
  if (event.httpMethod !== 'GET') return response(405, 'Method not allowed');
  try {
    const auth = await requireAdmin(event, 'retention:preview');
    if (auth.error) return auth.error;
    const policy = [
      { collection: 'analyticsDaily', field: 'date', days: 395 },
      { collection: 'devices', field: 'lastSeenAt', days: 90 },
      { collection: 'crashReports', field: 'createdAt', days: 90 },
      { collection: 'supportTickets', field: 'closedAt', days: 730 },
      { collection: 'auditLogs', field: 'createdAt', days: 365 },
    ];
    const candidates = [];
    for (const rule of policy) {
      const snap = await db.collection(rule.collection).where(rule.field, '<', daysAgo(rule.days)).limit(500).get();
      candidates.push({ collection: rule.collection, retentionDays: rule.days, candidateCount: snap.size, capped: snap.size === 500, action: 'preview_only' });
    }
    await audit({ actorUid: auth.admin.uid, action: 'privacy.retention_previewed', metadata: { collections: candidates.map(x => x.collection), totalCandidates: candidates.reduce((n, x) => n + x.candidateCount, 0) } });
    return json(200, { mode: 'preview_only', deletionEnabled: false, policyRequiresLegalApproval: true, candidates, note: 'No records were deleted or modified.' });
  } catch { return response(500, 'Unable to preview retention candidates'); }
}
