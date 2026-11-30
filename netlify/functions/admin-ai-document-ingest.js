import { requireAdmin, response, db, FieldValue } from './lib/firebase-admin.js';
import { parseJsonBody } from './lib/request-validation.js';
import { validateDocumentUpload, extractDocumentText, buildDocumentRevision, canReadKnowledgeDocument } from './lib/phase3-platform.js';

const json = (statusCode, payload) => ({ statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, body: JSON.stringify(payload) });
export async function handler(event) {
  if (event.httpMethod !== 'POST') return response(405, 'Method not allowed');
  const auth = await requireAdmin(event, 'ai:write');
  if (auth.error) return auth.error;
  const parsed = parseJsonBody(event, 6 * 1024 * 1024);
  if (parsed.error) return response(400, parsed.error);
  const upload = validateDocumentUpload(parsed.value);
  if (upload.error) return response(400, upload.error);
  const parentId = typeof parsed.value.parentDocumentId === 'string' ? parsed.value.parentDocumentId : '';
  if (parentId && !/^[A-Za-z0-9_-]{12,80}$/.test(parentId)) return response(400, 'Parent document ID is invalid');
  try {
    const extracted = await extractDocumentText(upload.value);
    const newRef = db.collection('aiKnowledgeDocuments').doc();
    const parentRef = parentId ? db.collection('aiKnowledgeDocuments').doc(parentId) : null;
    const result = await db.runTransaction(async tx => {
      const parentSnap = parentRef ? await tx.get(parentRef) : null;
      if (parentId && !parentSnap.exists) return { missing: true };
      const parent = parentSnap?.data() || null;
      if (parent && !canReadKnowledgeDocument(parent, auth.admin)) return { forbidden: true };
      if (parent && parent.status === 'archived') return { archived: true };
      const rootId = parent ? (parent.parentDocumentId || parentId) : null;
      const rootRef = rootId ? db.collection('aiKnowledgeDocuments').doc(rootId) : null;
      const rootSnap = rootRef && rootId !== parentId ? await tx.get(rootRef) : parentSnap;
      if (rootId && (!rootSnap?.exists || !canReadKnowledgeDocument(rootSnap.data(), auth.admin))) return { forbidden: true };
      const root = rootSnap?.data() || parent;
      const version = parent ? Math.max(Number(root?.latestVersion) || Number(root?.version) || 1, Number(parent.version) || 1) + 1 : 1;
      const revision = buildDocumentRevision({ id: newRef.id, title: parsed.value.title, text: extracted, version, ownerUid: auth.admin.uid, visibility: parent?.visibility || parsed.value.visibility || 'admin_only', allowedRoles: parent?.allowedRoles || parsed.value.allowedRoles });
      if (revision.error) return { invalid: revision.error };
      const data = { ...revision.value, parentDocumentId: rootId, sourceType: 'uploaded_document', originalFileName: upload.value.fileName, mimeType: upload.value.mimeType, fileSha256: upload.value.sha256, createdBy: auth.admin.uid, updatedBy: auth.admin.uid, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), status: 'draft' };
      tx.create(newRef, data);
      if (rootRef) tx.update(rootRef, { latestVersion: version, latestVersionId: newRef.id, updatedAt: FieldValue.serverTimestamp() });
      tx.create(newRef.collection('revisions').doc(`v${data.version}`), { version: data.version, parentDocumentId: data.parentDocumentId, contentHash: data.contentHash, fileSha256: data.fileSha256, extractedLength: data.content.length, chunkCount: data.chunks.length, createdBy: auth.admin.uid, createdAt: FieldValue.serverTimestamp() });
      tx.create(db.collection('auditLogs').doc(), { actorUid: auth.admin.uid, action: 'ai.knowledge_document_ingested', target: newRef.id, outcome: 'success', metadata: { parentDocumentId: data.parentDocumentId, extension: upload.value.extension, bytes: upload.value.bytes.length, version: data.version, chunkCount: data.chunks.length, contentHash: data.contentHash }, createdAt: FieldValue.serverTimestamp() });
      return { id: newRef.id, parentDocumentId: data.parentDocumentId, version: data.version, status: 'draft', extractedCharacters: data.content.length, chunkCount: data.chunks.length, contentHash: data.contentHash };
    });
    if (result.missing) return response(404, 'Parent knowledge document not found');
    if (result.forbidden) return response(403, 'You cannot create a revision for this document');
    if (result.archived) return response(409, 'Archived documents cannot receive new revisions');
    if (result.invalid) return response(400, result.invalid);
    return json(201, result);
  } catch {
    return response(422, 'Document could not be safely parsed. No document was published.');
  }
}
