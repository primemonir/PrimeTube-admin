import { jsonResponse } from './lib/security-policy.js';
import { requireAdmin, response, db, FieldValue } from './lib/firebase-admin.js';
import { parseJsonBody } from './lib/request-validation.js';
import { validateKnowledgeDocument, validateKnowledgeTransition, searchKnowledgeDocuments } from './lib/ai-knowledge-policy.js';
import { sanitizeAuditMetadata } from './lib/security-policy.js';
import { canReadKnowledgeDocument } from './lib/phase3-platform.js';

const json = (statusCode, payload) => jsonResponse(statusCode, payload);
const serialize = doc => { const d = doc.data(); return { id: doc.id, title: d.title, category: d.category, status: d.status, visibility: 'admin_only', sourceType: 'manual', version: d.version || 1, content: d.content, createdAt: d.createdAt?.toDate?.()?.toISOString?.() || null, updatedAt: d.updatedAt?.toDate?.()?.toISOString?.() || null }; };

export async function handler(event) {
  if (!['GET','POST','PATCH'].includes(event.httpMethod)) return response(405, 'Method not allowed');
  try {
    if (event.httpMethod === 'GET') {
      const auth = await requireAdmin(event, 'ai:read');
      if (auth.error) return auth.error;
      const query = String(event.queryStringParameters?.q || '').trim();
      const snap = await db.collection('aiKnowledgeDocuments').orderBy('updatedAt','desc').limit(100).get();
      const docs = snap.docs.map(doc => ({ ...serialize(doc), ...doc.data(), id: doc.id })).filter(doc => canReadKnowledgeDocument(doc, auth.admin)).map(doc => ({ id: doc.id, title: doc.title, category: doc.category, status: doc.status, visibility: doc.visibility || 'admin_only', sourceType: doc.sourceType || 'manual', version: doc.version || 1, parentDocumentId: doc.parentDocumentId || null, content: doc.content || '', createdAt: doc.createdAt?.toDate?.()?.toISOString?.() || null, updatedAt: doc.updatedAt?.toDate?.()?.toISOString?.() || null }));
      const published = docs.filter(doc => doc.status === 'published');
      const results = query ? searchKnowledgeDocuments(published, query, 8) : [];
      return json(200, { documents: docs.map(({content, ...doc}) => ({...doc, contentPreview: content.slice(0,180)})), results, retrieval: { mode: 'bounded_lexical', enabled: true, semanticEmbeddings: false, externalFetch: false, resultLimit: 8 }, access: 'admin_only' });
    }

    const auth = await requireAdmin(event, 'ai:write');
    if (auth.error) return auth.error;
    const parsed = parseJsonBody(event, 16 * 1024);
    if (parsed.error) return response(400, parsed.error);
    const body = parsed.value;

    if (event.httpMethod === 'POST') {
      const validation = validateKnowledgeDocument(body);
      if (validation.error) return response(400, validation.error);
      const ref = db.collection('aiKnowledgeDocuments').doc();
      const auditRef = db.collection('auditLogs').doc();
      await db.runTransaction(async tx => {
        tx.create(ref, { ...validation.value, createdBy: auth.admin.uid, updatedBy: auth.admin.uid, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
        tx.create(auditRef, { actorUid: auth.admin.uid, action: 'ai.knowledge_created', target: ref.id, outcome: 'success', metadata: sanitizeAuditMetadata({ title: validation.value.title, category: validation.value.category, contentLength: validation.value.content.length, status: 'draft' }) || {}, createdAt: FieldValue.serverTimestamp() });
      });
      return json(201, { id: ref.id, status: 'draft', version: 1, visibility: 'admin_only' });
    }

    const id = typeof body.id === 'string' ? body.id.trim() : '';
    const decision = body.decision;
    if (!/^[A-Za-z0-9_-]{12,80}$/.test(id) || !['publish','archive','restore'].includes(decision)) return response(400, 'Valid document ID and decision are required');
    const ref = db.collection('aiKnowledgeDocuments').doc(id);
    const auditRef = db.collection('auditLogs').doc();
    const outcome = await db.runTransaction(async tx => {
      const snap = await tx.get(ref);
      if (!snap.exists) return { missing: true };
      const current = snap.data();
      if (!canReadKnowledgeDocument(current, auth.admin)) return { forbidden: true };
      const transition = validateKnowledgeTransition(current.status, decision);
      if (transition.error) return { conflict: true, status: current.status };

      const rootId = current.parentDocumentId || id;
      const rootRef = db.collection('aiKnowledgeDocuments').doc(rootId);
      const rootSnap = rootId === id ? snap : await tx.get(rootRef);
      if (!rootSnap.exists || !canReadKnowledgeDocument(rootSnap.data(), auth.admin)) return { forbidden: true };
      const root = rootSnap.data();
      const previousPublishedId = root.publishedVersionId || (root.status === 'published' ? rootId : null);
      const previousRef = decision === 'publish' && previousPublishedId && previousPublishedId !== id
        ? db.collection('aiKnowledgeDocuments').doc(previousPublishedId) : null;
      const previousSnap = previousRef ? await tx.get(previousRef) : null;
      if (previousSnap?.exists && !canReadKnowledgeDocument(previousSnap.data(), auth.admin)) return { forbidden: true };
      const vectorSnap = await tx.get(db.collection('aiKnowledgeVectors').where('documentId', '==', id));
      const previousVectorSnap = previousSnap?.exists && previousSnap.data().status === 'published'
        ? await tx.get(db.collection('aiKnowledgeVectors').where('documentId', '==', previousPublishedId)) : null;

      const rootPatch = {};
      if (decision === 'publish') Object.assign(rootPatch, { publishedVersionId: id, latestVersion: Math.max(Number(root.latestVersion) || Number(root.version) || 1, Number(current.version) || 1), updatedAt: FieldValue.serverTimestamp() });
      if (decision === 'archive' && root.publishedVersionId === id) Object.assign(rootPatch, { publishedVersionId: null, updatedAt: FieldValue.serverTimestamp() });
      const currentPatch = { status: transition.value, updatedBy: auth.admin.uid, updatedAt: FieldValue.serverTimestamp(), ...(decision === 'publish' ? { publishedBy: auth.admin.uid, publishedAt: FieldValue.serverTimestamp() } : {}), ...(decision === 'archive' ? { archivedBy: auth.admin.uid, archivedAt: FieldValue.serverTimestamp() } : {}) };
      if (rootRef.id === ref.id) Object.assign(currentPatch, rootPatch);
      tx.update(ref, currentPatch);
      for (const vectorDoc of vectorSnap.docs) {
        const vectorData = vectorDoc.data();
        if (vectorData.version === (current.version || 1) && vectorData.contentHash === current.contentHash) tx.update(vectorDoc.ref, { status: transition.value, updatedAt: FieldValue.serverTimestamp() });
      }
      let supersededVectorRecords = 0;
      if (previousSnap?.exists && previousSnap.data().status === 'published') {
        const previousPatch = { status: 'archived', archivedBy: auth.admin.uid, archivedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() };
        if (previousRef.id === rootRef.id) Object.assign(previousPatch, rootPatch);
        tx.update(previousRef, previousPatch);
        for (const vectorDoc of previousVectorSnap.docs) {
          const vectorData = vectorDoc.data();
          if (vectorData.version === (previousSnap.data().version || 1) && vectorData.contentHash === previousSnap.data().contentHash) {
            tx.update(vectorDoc.ref, { status: 'archived', updatedAt: FieldValue.serverTimestamp() });
            supersededVectorRecords++;
          }
        }
      }
      if (rootRef.id !== ref.id && !(previousRef && previousSnap?.exists && previousRef.id === rootRef.id) && Object.keys(rootPatch).length) tx.set(rootRef, rootPatch, { merge: true });
      tx.create(auditRef, { actorUid: auth.admin.uid, action: `ai.knowledge_${decision}`, target: id, outcome: 'success', metadata: { from: current.status, to: transition.value, version: current.version || 1, vectorRecordsUpdated: vectorSnap.size + supersededVectorRecords, supersededDocumentId: previousSnap?.exists ? previousPublishedId : null }, createdAt: FieldValue.serverTimestamp() });
      return { updated: true, status: transition.value, version: current.version || 1, supersededDocumentId: previousSnap?.exists ? previousPublishedId : null };
    });
    if (outcome.missing) return response(404, 'Knowledge document not found');
    if (outcome.forbidden) return response(403, 'You cannot change this knowledge document');
    if (outcome.conflict) return response(409, `Cannot ${decision} document from ${outcome.status}`);
    return json(200, outcome);
  } catch {
    return response(500, 'Unable to process AI knowledge request');
  }
}
