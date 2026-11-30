import { jsonResponse } from './lib/security-policy.js';
import { requireAdmin, response, db, FieldValue } from './lib/firebase-admin.js';
import { parseJsonBody } from './lib/request-validation.js';
import { validateEmbedding, canReadKnowledgeDocument } from './lib/phase3-platform.js';
import { reserveAiUsageQuota, aiQuotaLimits } from './lib/ai-usage-quota.js';
const json = (statusCode, payload) => jsonResponse(statusCode, payload);
export async function handler(event) {
  if (event.httpMethod !== 'POST') return response(405, 'Method not allowed');
  const auth = await requireAdmin(event, 'ai:write');
  if (auth.error) return auth.error;
  if (process.env.AI_EMBEDDINGS_ENABLED !== 'true' || process.env.AI_DATA_PROCESSING_APPROVED !== 'true' || !process.env.AI_EMBEDDING_API_KEY) return response(503, 'Embeddings are disabled until provider configuration and data-processing approval are complete');
  const parsed = parseJsonBody(event, 2048);
  if (parsed.error) return response(400, parsed.error);
  const id = typeof parsed.value?.documentId === 'string' ? parsed.value.documentId : '';
  if (!/^[A-Za-z0-9_-]{12,80}$/.test(id)) return response(400, 'Valid document ID is required');
  try {
    const ref = db.collection('aiKnowledgeDocuments').doc(id);
    const snap = await ref.get();
    if (!snap.exists || snap.data().status !== 'published') return response(404, 'Published document not found');
    const doc = snap.data();
    if (!canReadKnowledgeDocument(doc, auth.admin)) return response(403, 'You cannot index this knowledge document');
    const chunks = Array.isArray(doc.chunks) ? doc.chunks.slice(0, 24) : [];
    if (!chunks.length) return response(409, 'Document has no indexed chunks');
    const quota = await reserveAiUsageQuota({ uid: auth.admin.uid, db, FieldValue, ...aiQuotaLimits() });
    if (!quota.allowed) return json(429, { error: quota.globalLimitReached ? 'Global daily AI request limit reached' : 'Per-administrator daily AI request limit reached', remaining: quota.remaining });
    const fetchResponse = await fetch('https://api.openai.com/v1/embeddings', { method: 'POST', headers: { Authorization: `Bearer ${process.env.AI_EMBEDDING_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: process.env.AI_EMBEDDING_MODEL || 'text-embedding-3-small', input: chunks.map(chunk => chunk.text), encoding_format: 'float' }), signal: AbortSignal.timeout(20000) , redirect: 'error' });
    if (!fetchResponse.ok) return json(502, { error: 'Embedding provider request failed' });
    const payload = await fetchResponse.json();
    if (!Array.isArray(payload?.data) || payload.data.length !== chunks.length) return response(502, 'Embedding provider returned an invalid result');
    const batch = db.batch();
    for (let i = 0; i < chunks.length; i++) {
      const vector = validateEmbedding(payload.data[i]?.embedding);
      if (!vector || vector.length !== 1536) return response(502, 'Embedding vector must contain exactly 1536 dimensions');
      const chunk = chunks[i];
      batch.set(db.collection('aiKnowledgeVectors').doc(`${id}_${doc.version}_${i}`), { documentId: id, title: doc.title, category: doc.category, version: doc.version, chunkIndex: i, text: chunk.text, embedding: FieldValue.vector(vector), dimensions: vector.length, status: 'published', visibility: doc.visibility || 'admin_only', allowedRoles: doc.allowedRoles || ['admin', 'super_admin'], contentHash: doc.contentHash, updatedAt: FieldValue.serverTimestamp() });
    }
    await batch.commit();
    await db.collection('auditLogs').add({ actorUid: auth.admin.uid, action: 'ai.knowledge_embeddings_created', target: id, outcome: 'success', metadata: { version: doc.version, chunkCount: chunks.length, dimensions: payload.data[0].embedding.length, provider: 'openai' }, createdAt: FieldValue.serverTimestamp() });
    return json(200, { documentId: id, version: doc.version, indexedChunks: chunks.length, dimensions: payload.data[0].embedding.length, vectorStore: 'firestore_knn', nearestNeighborIndex: 'requires_firestore_vector_index', remaining: quota.remaining });
  } catch { return response(500, 'Unable to create document embeddings'); }
}
