import { requireAdmin, response, db, FieldValue } from './lib/firebase-admin.js';
import { parseJsonBody } from './lib/request-validation.js';
import { hashConfig } from './lib/canonical-json.js';

const json = (statusCode, payload) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  body: JSON.stringify(payload),
});

function validateDraft(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) return 'Configuration must be an object';
  const serialized = JSON.stringify(config);
  if (Buffer.byteLength(serialized, 'utf8') > 48 * 1024) return 'Configuration exceeds the 48 KB limit';
  if (config.nav) {
    for (const tab of ['Subscriptions', 'Library']) {
      if (!Array.isArray(config.nav.locked) || !config.nav.locked.includes(tab) ||
          !Array.isArray(config.nav.defaults) || !config.nav.defaults.includes(tab) ||
          !Array.isArray(config.nav.user) || !config.nav.user.includes(tab)) {
        return `${tab} must remain visible, enabled by default and locked`;
      }
    }
  }
  return null;
}

export async function handler(event) {
  if (event.httpMethod !== 'POST') return response(405, 'Method not allowed');
  try {
    const auth = await requireAdmin(event, 'config:write');
    if (auth.error) return auth.error;
    const parsed = parseJsonBody(event, 64 * 1024);
    if (parsed.error) return response(400, parsed.error);
    const input = parsed.value;
    const invalid = validateDraft(input.config);
    if (invalid) return response(400, invalid);
    const requestId = String(input.requestId || '').trim();
    if (!/^[A-Za-z0-9_-]{12,80}$/.test(requestId)) return response(400, 'A valid draft requestId is required');
    const configHash = hashConfig(input.config);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const commandRef = db.collection('remoteCommands').doc(requestId);
    const draftRef = db.collection('remoteConfigDrafts').doc(requestId);
    const outcome = await db.runTransaction(async tx => {
      const [commandSnap, draftSnap] = await Promise.all([tx.get(commandRef), tx.get(draftRef)]);
      if (commandSnap.exists && !['draft'].includes(commandSnap.data()?.status)) return { conflict: true, status: commandSnap.data()?.status };
      if (draftSnap.exists && draftSnap.data()?.configHash === configHash) return { duplicate: true };
      const record = {
        type: 'remote_config', status: 'draft', backendState: 'draft', androidState: null,
        requestId, config: input.config, configHash,
        section: typeof input.section === 'string' ? input.section.slice(0, 60) : 'App Settings',
        createdBy: auth.admin.uid, updatedBy: auth.admin.uid,
        createdAt: draftSnap.exists ? draftSnap.data().createdAt : FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        expiresAt,
      };
      tx.set(draftRef, record);
      if (commandSnap.exists) tx.update(commandRef, {
        status: 'draft', backendState: 'draft', androidState: null, configHash,
        updatedBy: auth.admin.uid, expiresAt, updatedAt: FieldValue.serverTimestamp(),
      });
      else tx.create(commandRef, {
        type: 'remote_config', status: 'draft', backendState: 'draft', androidState: null,
        version: null, versionId: requestId, requestId, configHash,
        ackCount: 0, receivedCount: 0, appliedCount: 0, rejectedCount: 0,
        createdBy: auth.admin.uid, createdAt: FieldValue.serverTimestamp(),
        expiresAt,
      });
      tx.create(db.collection('auditLogs').doc(), {
        actorUid: auth.admin.uid, action: 'config.draft_saved', target: requestId,
        outcome: 'success', metadata: { configHash, section: record.section },
        createdAt: FieldValue.serverTimestamp(),
      });
      return { saved: true };
    });
    if (outcome.conflict) return response(409, `Command is already ${outcome.status}; create a new draft`);
    return json(outcome.duplicate ? 200 : 201, { id: requestId, status: 'draft', backendState: 'draft', androidState: null, duplicate: Boolean(outcome.duplicate) });
  } catch {
    return response(500, 'Unable to save remote configuration draft');
  }
}
