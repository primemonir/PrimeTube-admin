import test from 'node:test';
import assert from 'node:assert/strict';
import { validateKnowledgeDocument, validateKnowledgeTransition, searchKnowledgeDocuments, chunkKnowledgeContent, KNOWLEDGE_LIMITS } from '../netlify/functions/lib/ai-knowledge-policy.js';

test('knowledge document accepts bounded plain text and forces private draft defaults', () => {
  const result = validateKnowledgeDocument({ title: 'Release process', category: 'releases', content: 'Verified release guidance with approval and staged rollout requirements.' });
  assert.equal(result.error, undefined);
  assert.equal(result.value.status, 'draft');
  assert.equal(result.value.visibility, 'admin_only');
  assert.equal(result.value.sourceType, 'manual');
  assert.equal(result.value.version, 1);
});

test('knowledge document rejects malformed, short, unsafe and invalid-category input', () => {
  assert.ok(validateKnowledgeDocument(null).error);
  assert.ok(validateKnowledgeDocument({ title: 'x', content: 'too short' }).error);
  assert.ok(validateKnowledgeDocument({ title: 'Valid title', category: '../secrets', content: 'This content is long enough to pass the minimum length.' }).error);
  assert.ok(validateKnowledgeDocument({ title: 'Valid title', content: '<script>alert(1)</script> this content is long enough.' }).error);
});

test('knowledge lifecycle allows publish, archive and restore only through explicit transitions', () => {
  assert.equal(validateKnowledgeTransition('draft','publish').value, 'published');
  assert.equal(validateKnowledgeTransition('published','archive').value, 'archived');
  assert.equal(validateKnowledgeTransition('archived','restore').value, 'draft');
  assert.ok(validateKnowledgeTransition('draft','restore').error);
  assert.ok(validateKnowledgeTransition('archived','publish').error);
});

test('retrieval searches published input only, ranks title matches and returns stable citations', () => {
  const results = searchKnowledgeDocuments([
    { id: 'doc_release_000001', title: 'Release approval', category: 'releases', content: 'Release process requires a human approval before rollout.', version: 2, status: 'published' },
    { id: 'doc_security_0002', title: 'Security policy', category: 'security', content: 'Use least privilege and audit all administrator changes.', version: 1, status: 'published' },
  ], 'release approval');
  assert.equal(results.length, 1);
  assert.equal(results[0].id, 'doc_release_000001');
  assert.equal(results[0].citation, 'kb:doc_release_000001:v2');
  assert.ok(results[0].score > 0);
});

test('retrieval is bounded and ignores empty or stop-word-only queries', () => {
  const docs = Array.from({ length: 20 }, (_, i) => ({ id: `document_${i}_000000`, title: 'Operations', category: 'ops', content: 'Operations operations operations.', status: 'published' }));
  assert.equal(searchKnowledgeDocuments(docs, 'the and').length, 0);
  assert.ok(searchKnowledgeDocuments(docs, 'operations', 99).length <= KNOWLEDGE_LIMITS.results);
  assert.ok(searchKnowledgeDocuments(docs, 'x'.repeat(500)).length <= KNOWLEDGE_LIMITS.results);
});

test('knowledge limits reject oversized values rather than silently truncating them', () => {
  assert.match(validateKnowledgeDocument({ title: 'x'.repeat(121), content: 'A'.repeat(50) }).error, /120/);
  assert.match(validateKnowledgeDocument({ title: 'Valid title', content: 'A'.repeat(12001) }).error, /12000/);
});

test('retrieval never returns drafts or archived documents even if supplied accidentally', () => {
  const results = searchKnowledgeDocuments([{ id: 'draft_document_0001', title: 'Release approval', category: 'releases', content: 'Release process is private draft content.', status: 'draft' }, { id: 'archived_document_1', title: 'Release policy', category: 'releases', content: 'Archived release policy content.', status: 'archived' }], 'release');
  assert.equal(results.length, 0);
});


test('knowledge retrieval chunks long documents with bounded overlap and stable source identity', () => {
  const content = Array.from({ length: 80 }, (_, index) => `Section ${index} describes the secure release approval workflow and operator responsibilities.`).join('\n');
  const chunks = chunkKnowledgeContent(content, { chunkSize: 420, overlap: 80 });
  assert.ok(chunks.length > 1);
  assert.ok(chunks.length <= KNOWLEDGE_LIMITS.maxChunksPerDocument);
  assert.ok(chunks.every(chunk => chunk.text.length <= 1400 && chunk.start < chunk.end));
  const results = searchKnowledgeDocuments([{ id: 'long_doc_123456', title: 'Operations handbook', category: 'operations', content, version: 3, status: 'published' }], 'operator responsibilities');
  assert.equal(results[0].citation, 'kb:long_doc_123456:v3');
  assert.ok(results[0].excerpt.length <= KNOWLEDGE_LIMITS.chunkSize);
});

test('knowledge chunking safely handles empty content and bounds chunk parameters', () => {
  assert.deepEqual(chunkKnowledgeContent(''), []);
  const chunks = chunkKnowledgeContent('A'.repeat(5000), { chunkSize: 99999, overlap: 99999 });
  assert.ok(chunks.length <= KNOWLEDGE_LIMITS.maxChunksPerDocument);
  assert.ok(chunks.every(chunk => chunk.text.length <= 1400));
});
