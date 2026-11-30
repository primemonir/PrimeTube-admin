import { requireAdmin, response, db, FieldValue } from './lib/firebase-admin.js';
import { parseJsonBody } from './lib/request-validation.js';
import { inspectAiProviderConfig, buildGroundedPrompt, evaluateAssistantResponse } from './lib/ai-runtime-policy.js';
import { searchKnowledgeDocuments } from './lib/ai-knowledge-policy.js';
import { buildProviderRequest, extractProviderText } from './lib/ai-provider-adapters.js';
import { canReadKnowledgeDocument } from './lib/phase3-platform.js';
import { searchSemanticKnowledge } from './lib/ai-semantic-retrieval.js';
import { reserveAiUsageQuota, aiQuotaLimits } from './lib/ai-usage-quota.js';

const json = (statusCode, payload) => ({ statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, body: JSON.stringify(payload) });

async function readBoundedProviderBody(response, maxBytes = 64 * 1024) {
  const declaredLength = Number(response.headers?.get?.('content-length') || 0);
  if (declaredLength > maxBytes) throw new Error('AI provider response exceeded the configured size limit');
  if (!response.body?.getReader) {
    const text = await response.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) throw new Error('AI provider response exceeded the configured size limit');
    return text;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error('AI provider response exceeded the configured size limit');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock?.();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { merged.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(merged);
}

async function audit(uid, provider, outcome, sourceCount, durationMs) {
  await db.collection('auditLogs').add({ actorUid: uid, action: 'ai.assistant_generation', target: provider || 'unconfigured', outcome, metadata: { provider: provider || 'unconfigured', sourceCount, durationMs, toolsEnabled: false, executionAllowed: false }, createdAt: FieldValue.serverTimestamp() });
}

export async function handler(event) {
  if (event.httpMethod !== 'POST') return response(405, 'Method not allowed');
  const auth = await requireAdmin(event, 'ai:generate');
  if (auth.error) return auth.error;
  const parsed = parseJsonBody(event, 4 * 1024);
  if (parsed.error) return response(400, parsed.error);
  const question = typeof parsed.value?.question === 'string' ? parsed.value.question.trim() : '';
  if (!question || question.length > 2000) return response(400, 'Question must contain 1–2000 characters');

  const provider = inspectAiProviderConfig();
  if (!provider.configured || process.env.AI_GENERATION_ENABLED !== 'true' || process.env.AI_DATA_PROCESSING_APPROVED !== 'true') {
    return response(503, 'AI generation is disabled. Provider configuration, explicit generation enablement and external data-processing approval are all required.');
  }

  const started = Date.now();
  let sourceCount = 0;
  try {
    const quota = await reserveAiUsageQuota({ uid: auth.admin.uid, db, FieldValue, ...aiQuotaLimits() });
    if (!quota.allowed) return json(429, { error: quota.globalLimitReached ? 'Global daily AI request limit reached' : 'Per-administrator daily AI request limit reached', remaining: quota.remaining });

    const snapshot = await db.collection('aiKnowledgeDocuments').orderBy('updatedAt', 'desc').limit(250).get();
    const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })).filter(doc => doc.status === 'published' && canReadKnowledgeDocument(doc, auth.admin));
    let matches = searchKnowledgeDocuments(docs, question, 8);
    let retrievalMode = 'bounded_lexical';
    if (process.env.AI_EMBEDDINGS_ENABLED === 'true' && process.env.AI_DATA_PROCESSING_APPROVED === 'true') {
      const semantic = await searchSemanticKnowledge({ query: question, admin: auth.admin, db });
      if (semantic.results.length) { matches = semantic.results; retrievalMode = semantic.mode; }
    }
    if (!matches.length) {
      await audit(auth.admin.uid, provider.provider, 'no_evidence', 0, Date.now() - started);
      return json(200, { answer: 'এই প্রশ্নের জন্য Published Knowledge Base-এ যথেষ্ট প্রমাণ পাওয়া যায়নি। অনুমান করে উত্তর দিচ্ছি না।', sources: [], evaluation: { passed: true, evidenceAvailable: false }, remaining: quota.remaining, mode: 'grounded_ai' });
    }
    sourceCount = matches.length;
    const prompt = buildGroundedPrompt({ question, sources: matches.map(item => ({ id: item.citation, content: `${item.title}\n${item.excerpt}` })) });
    if (prompt.error) return response(400, prompt.error);
    const request = buildProviderRequest({ provider: provider.provider, model: provider.model, apiKey: process.env.AI_API_KEY, prompt });
    if (request.error) return response(503, request.error);

    const external = await fetch(request.url, { method: 'POST', headers: request.headers, body: JSON.stringify(request.body), signal: AbortSignal.timeout(20000), redirect: 'error' });
    const rawPayload = await readBoundedProviderBody(external);
    let payload;
    try { payload = JSON.parse(rawPayload); } catch {
      await audit(auth.admin.uid, provider.provider, 'invalid_provider_response', sourceCount, Date.now() - started);
      return json(502, { error: 'AI provider returned an invalid response. Provider details and secrets are withheld.' });
    }
    if (!external.ok) {
      await audit(auth.admin.uid, provider.provider, 'provider_error', sourceCount, Date.now() - started);
      return json(502, { error: 'AI provider request failed. Provider details and secrets are withheld.' });
    }
    const answer = extractProviderText(provider.provider, payload).slice(0, 10000);
    const cited = matches.filter(item => answer.includes(item.citation));
    const evaluation = evaluateAssistantResponse({ answer, evidence: matches.map(item => `${item.citation} ${item.title} ${item.excerpt}`), claims: [], allowedCitations: matches.map(item => item.citation), requireCitation: true });
    if (!evaluation.passed || !cited.length || cited.length !== new Set(evaluation.citations).size) {
      await audit(auth.admin.uid, provider.provider, 'evaluation_rejected', sourceCount, Date.now() - started);
      return json(502, { error: 'Generated answer did not pass the grounding and citation checks. Please use the source preview instead.' });
    }
    await audit(auth.admin.uid, provider.provider, 'success', sourceCount, Date.now() - started);
    return json(200, { answer, sources: cited.map(item => ({ id: item.id, title: item.title, category: item.category, version: item.version, citation: item.citation })), evaluation: { passed: true, evidenceAvailable: true, citationCoverage: cited.length, unknownCitations: 0 }, remaining: quota.remaining, mode: 'grounded_ai', retrievalMode, provider: provider.provider, model: provider.model, toolsEnabled: false, executionAllowed: false });
  } catch (error) {
    try { await audit(auth.admin.uid, provider.provider, 'failed', sourceCount, Date.now() - started); } catch { /* Do not mask the primary failure. */ }
    const tooLarge = /exceeded the configured size limit/.test(error?.message || '');
    return json(error?.name === 'TimeoutError' ? 504 : tooLarge ? 502 : 500, { error: error?.name === 'TimeoutError' ? 'AI provider timed out' : tooLarge ? 'AI provider response exceeded the safe size limit' : 'Unable to complete grounded AI request' });
  }
}
