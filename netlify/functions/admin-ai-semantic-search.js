import { jsonResponse } from './lib/security-policy.js';
import { requireAdmin, response, db, FieldValue } from './lib/firebase-admin.js';
import { parseJsonBody } from './lib/request-validation.js';
import { validateEmbedding, canReadKnowledgeDocument } from './lib/phase3-platform.js';
import { reserveAiUsageQuota, aiQuotaLimits } from './lib/ai-usage-quota.js';
const json = (statusCode, payload) => jsonResponse(statusCode, payload);
export async function handler(event) {
  if (event.httpMethod !== 'POST') return response(405, 'Method not allowed');
  const auth = await requireAdmin(event, 'ai:read');
  if (auth.error) return auth.error;
  if (process.env.AI_EMBEDDINGS_ENABLED !== 'true' || process.env.AI_DATA_PROCESSING_APPROVED !== 'true' || !process.env.AI_EMBEDDING_API_KEY) return response(503, 'Semantic retrieval is disabled by policy');
  const parsed = parseJsonBody(event, 2048);
  if (parsed.error) return response(400, parsed.error);
  const query = typeof parsed.value?.query === 'string' ? parsed.value.query.trim().slice(0, 1000) : '';
  if (query.length < 2) return response(400, 'Search query is required');
  try {
    const quota = await reserveAiUsageQuota({ uid: auth.admin.uid, db, FieldValue, ...aiQuotaLimits() });
    if (!quota.allowed) return json(429, { error: quota.globalLimitReached ? 'Global daily AI request limit reached' : 'Per-administrator daily AI request limit reached', remaining: quota.remaining });
    const fetchResponse = await fetch('https://api.openai.com/v1/embeddings', { method: 'POST', headers: { Authorization: `Bearer ${process.env.AI_EMBEDDING_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: process.env.AI_EMBEDDING_MODEL || 'text-embedding-3-small', input: query, encoding_format: 'float' }), signal: AbortSignal.timeout(15000) });
    if (!fetchResponse.ok) return response(502, 'Embedding provider request failed');
    const payload = await fetchResponse.json();
    const queryVector = validateEmbedding(payload?.data?.[0]?.embedding);
    if (!queryVector || queryVector.length !== 1536) return response(502, 'Query embedding must contain exactly 1536 dimensions');
    let vectorCollection = db.collection('aiKnowledgeVectors');
    if (auth.admin.role !== 'super_admin') vectorCollection = vectorCollection.where('allowedRoles', 'array-contains', auth.admin.role);
    const nearest = await vectorCollection.findNearest({ vectorField: 'embedding', queryVector, limit: 50, distanceMeasure: 'COSINE', distanceResultField: 'vectorDistance' }).get();
    const candidates = nearest.docs.map(doc => ({ ...doc.data(), distance: doc.get('vectorDistance') })).filter(item => item.status === 'published' && canReadKnowledgeDocument(item, auth.admin) && Number.isFinite(item.distance) && item.distance <= 0.55).slice(0, 8);
    return json(200, { results: candidates.map(({ documentId, title, category, version, chunkIndex, text, distance }) => ({ id: documentId, title, category, version, chunkIndex, excerpt: text, score: 1 - distance / 2, citation: `kb:${documentId}:v${version}` })), retrieval: { mode: 'firestore_knn_cosine', candidateLimit: 50, resultLimit: 8, indexedVectorSearch: true }, remaining: quota.remaining });
  } catch { return response(500, 'Unable to perform semantic search'); }
}
