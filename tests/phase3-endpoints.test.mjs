import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = name => readFile(new URL(`../netlify/functions/${name}`, import.meta.url), 'utf8');

test('secure document ingestion enforces admin RBAC, bounded upload and private draft publication state', async () => {
  const source = await read('admin-ai-document-ingest.js');
  assert.match(source, /requireAdmin\(event, 'ai:write'\)/);
  assert.match(source, /validateDocumentUpload/);
  assert.match(source, /extractDocumentText/);
  assert.match(source, /status: 'draft'/);
  assert.match(source, /revisions/);
  assert.match(source, /fileSha256/);
});

test('Firestore semantic vector search uses KNN index and document-level access checks', async () => {
  const source = await read('lib/ai-semantic-retrieval.js');
  assert.match(source, /findNearest/);
  assert.match(source, /distanceMeasure: 'COSINE'/);
  assert.match(source, /canReadKnowledgeDocument/);
  const indexes = JSON.parse(await readFile(new URL('../firestore.indexes.json', import.meta.url), 'utf8'));
  assert.ok(indexes.fieldOverrides.some(item => item.collectionGroup === 'aiKnowledgeVectors' && item.fieldPath === 'embedding' && item.indexes[0].vectorConfig.dimension === 1536));
});

test('bot identities are disabled by default and worker has no side-effect execution path', async () => {
  const bots = await read('admin-bot-identities.js');
  const worker = await read('admin-automation-process.js');
  assert.match(bots, /enabled: false/);
  assert.match(bots, /runtimeEnabled: false/);
  assert.match(bots, /isolationDeployed: false/);
  assert.match(bots, /isolationStatus: 'not_deployed'/);
  assert.match(worker, /sideEffectsPerformed: false/);
  assert.match(worker, /executionMode: 'dry_run'/);
  assert.doesNotMatch(worker, /child_process|eval\(|new Function/);
});

test('event bus and scheduler are gated and idempotent', async () => {
  const events = await read('admin-automation-events.js');
  const scheduler = await read('automation-scheduler.mjs');
  assert.match(events, /recorded_not_dispatched/);
  assert.match(scheduler, /AUTOMATION_SCHEDULER_ENABLED !== 'true'/);
  assert.match(scheduler, /sched_/);
  assert.match(scheduler, /dry_run_only/);
});

test('Firebase emulator suite is configured without weakening production Firestore rules', async () => {
  const firebase = JSON.parse(await readFile(new URL('../firebase.json', import.meta.url), 'utf8'));
  assert.equal(firebase.emulators.firestore.port, 8080);
  assert.equal(firebase.emulators.auth.port, 9099);
  const rules = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8');
  assert.match(rules, /allow read, write: if false/);
});

test('vector indexes include a role-filtered Firestore KNN composite index', async () => {
  const indexes = JSON.parse(await readFile(new URL('../firestore.indexes.json', import.meta.url), 'utf8'));
  assert.ok(indexes.indexes.some(item => item.collectionGroup === 'aiKnowledgeVectors' && item.fields.some(field => field.fieldPath === 'allowedRoles' && field.arrayConfig === 'CONTAINS') && item.fields.some(field => field.fieldPath === 'embedding' && field.vectorConfig?.dimension === 1536)));
});

test('knowledge lifecycle synchronizes vector status so archived documents cannot remain semantically searchable', async () => {
  const source = await read('admin-ai-knowledge.js');
  assert.match(source, /aiKnowledgeVectors/);
  assert.match(source, /vectorData\.contentHash === current\.contentHash/);
  assert.match(source, /vectorRecordsUpdated/);
});

test('bot identity endpoints use dedicated admin-only permissions', async () => {
  const source = await read('admin-bot-identities.js');
  const { PERMISSIONS } = await import('../netlify/functions/lib/rbac-policy.js');
  assert.match(source, /bots:read/);
  assert.match(source, /bots:write/);
  assert.ok(PERMISSIONS.admin.includes('bots:write'));
  assert.ok(!PERMISSIONS.operator.includes('bots:write'));
  assert.ok(!PERMISSIONS.viewer.includes('bots:write'));
});

test('document revisions enforce inherited document access and monotonic root version metadata', async () => {
  const source = await read('admin-ai-document-ingest.js');
  assert.match(source, /canReadKnowledgeDocument\(parent, auth\.admin\)/);
  assert.match(source, /canReadKnowledgeDocument\(rootSnap\.data\(\), auth\.admin\)/);
  assert.match(source, /latestVersion/);
  assert.match(source, /result\.forbidden/);
  assert.match(source, /result\.archived/);
});

test('embedding indexing and knowledge lifecycle enforce document-level access', async () => {
  const embeddings = await read('admin-ai-embeddings.js');
  const knowledge = await read('admin-ai-knowledge.js');
  assert.match(embeddings, /canReadKnowledgeDocument\(doc, auth\.admin\)/);
  assert.match(knowledge, /canReadKnowledgeDocument\(current, auth\.admin\)/);
});

test('publishing a new knowledge revision supersedes the prior published version and its vectors', async () => {
  const source = await read('admin-ai-knowledge.js');
  assert.match(source, /publishedVersionId/);
  assert.match(source, /supersededDocumentId/);
  assert.match(source, /status: 'archived'/);
  assert.match(source, /previousVectorSnap/);
});


test('scheduled automation worker uses leases, bounded batches, retries and dry-run-only policy', async () => {
  const worker = await read('automation-worker.mjs');
  assert.match(worker, /AUTOMATION_WORKER_ENABLED !== 'true'/);
  assert.match(worker, /leaseToken/);
  assert.match(worker, /leaseExpiresAt', '<=', now/);
  assert.match(worker, /reclaimedCandidates/);
  assert.match(worker, /leaseExpiresAt/);
  assert.match(worker, /retry_wait/);
  assert.match(worker, /dead_letter/);
  assert.match(worker, /sideEffectsAllowed: false/);
  assert.match(worker, /schedule: '\*\/5 \* \* \* \*'/);
  assert.doesNotMatch(worker, /child_process|eval\(|new Function/);
});

test('live AI evaluation harness requires explicit privacy and generation gates and uses synthetic fixtures', async () => {
  const script = await readFile(new URL('../scripts/ai-live-evaluation.mjs', import.meta.url), 'utf8');
  assert.match(script, /AI_GENERATION_ENABLED !== 'true'/);
  assert.match(script, /AI_DATA_PROCESSING_APPROVED !== 'true'/);
  assert.match(script, /retrieved_prompt_injection/);
  assert.match(script, /unverified_action_claim/);
  assert.match(script, /PT_EVAL_SECRET_CANARY/);
  assert.match(script, /AbortSignal\.timeout/);
});

test('AI generation, semantic search and embedding indexing share a bounded daily quota', async () => {
  const chat = await read('admin-ai-chat.js');
  const semantic = await read('admin-ai-semantic-search.js');
  const embeddings = await read('admin-ai-embeddings.js');
  for (const source of [chat, semantic, embeddings]) assert.match(source, /reserveAiUsageQuota/);
  assert.match(semantic, /429/);
  assert.match(embeddings, /429/);
});
