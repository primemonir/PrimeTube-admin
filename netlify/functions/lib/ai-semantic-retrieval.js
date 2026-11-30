import { canReadKnowledgeDocument, validateEmbedding } from './phase3-platform.js';

export async function searchSemanticKnowledge({ query, admin, db, env = process.env, fetchImpl = fetch }) {
  if (env.AI_EMBEDDINGS_ENABLED !== 'true' || env.AI_DATA_PROCESSING_APPROVED !== 'true' || !env.AI_EMBEDDING_API_KEY) return { enabled: false, results: [] };
  const response = await fetchImpl('https://api.openai.com/v1/embeddings', { method: 'POST', headers: { Authorization: `Bearer ${env.AI_EMBEDDING_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: env.AI_EMBEDDING_MODEL || 'text-embedding-3-small', input: query.slice(0, 1000), encoding_format: 'float' }), signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error('Embedding request failed');
  const payload = await response.json();
  const vector = validateEmbedding(payload?.data?.[0]?.embedding);
  if (!vector || vector.length !== 1536) throw new Error('Embedding vector invalid');
  let vectorCollection = db.collection('aiKnowledgeVectors');
  if (admin.role !== 'super_admin') vectorCollection = vectorCollection.where('allowedRoles', 'array-contains', admin.role);
  const nearest = await vectorCollection.findNearest({ vectorField: 'embedding', queryVector: vector, limit: 50, distanceMeasure: 'COSINE', distanceResultField: 'vectorDistance' }).get();
  const results = nearest.docs.map(doc => ({ ...doc.data(), distance: doc.get('vectorDistance') })).filter(item => item.status === 'published' && canReadKnowledgeDocument(item, admin) && Number.isFinite(item.distance) && item.distance <= 0.55).map(item => ({ id: item.documentId, title: item.title, category: item.category, version: item.version, score: 1 - item.distance / 2, chunkIndex: item.chunkIndex, excerpt: item.text.slice(0, 900), citation: `kb:${item.documentId}:v${item.version}` })).slice(0, 8);
  return { enabled: true, results, mode: 'firestore_knn_cosine', candidateLimit: 50 };
}
