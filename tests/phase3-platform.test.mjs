import test from 'node:test';
import assert from 'node:assert/strict';
import { validateDocumentUpload, inspectDocxArchive, cleanExtracted, buildDocumentRevision, canReadKnowledgeDocument, cosineSimilarity, validateEmbedding, createBotIdentity, createAutomationJob, transitionAutomationJob, PHASE3_LIMITS } from '../netlify/functions/lib/phase3-platform.js';

test('document upload accepts only bounded signature-verified PDF and DOCX payloads', () => {
  const pdf = Buffer.from('%PDF-1.7 test payload').toString('base64');
  assert.equal(validateDocumentUpload({ title: 'Policy file', fileName: 'policy.pdf', mimeType: 'application/pdf', base64: pdf }).value.extension, 'pdf');
  assert.ok(validateDocumentUpload({ title: 'Policy file', fileName: 'policy.pdf', mimeType: 'application/pdf', base64: Buffer.from('not pdf').toString('base64') }).error);
  assert.ok(validateDocumentUpload({ title: 'Policy file', fileName: '../policy.pdf', mimeType: 'application/pdf', base64: pdf }).error);
  assert.ok(validateDocumentUpload({ title: 'Policy file', fileName: 'policy.exe', mimeType: 'application/octet-stream', base64: pdf }).error);
});

test('document extraction normalization strips controls and caps content', () => {
  assert.equal(cleanExtracted(' A\r\n\u0000B  '), 'A\nB');
  assert.equal(cleanExtracted('x'.repeat(13000)).length, 12000);
});

test('document revision records content integrity, chunks and access policy', () => {
  const result = buildDocumentRevision({ title: 'Operations policy', text: 'A'.repeat(1200), version: 2, ownerUid: 'admin-1', visibility: 'role_scoped', allowedRoles: ['support', 'viewer'] });
  assert.equal(result.value.version, 2);
  assert.ok(result.value.contentHash.length === 64);
  assert.ok(result.value.chunks.length > 1);
  assert.deepEqual(result.value.allowedRoles, ['support', 'viewer']);
  assert.equal(buildDocumentRevision({ title: 'x', text: 'short', ownerUid: 'a' }).error !== undefined, true);
});

test('document-level access is deny-by-default and super admin can inspect', () => {
  const doc = { visibility: 'role_scoped', allowedRoles: ['support'] };
  assert.equal(canReadKnowledgeDocument(doc, { uid: 's', role: 'support' }), true);
  assert.equal(canReadKnowledgeDocument(doc, { uid: 'v', role: 'viewer' }), false);
  assert.equal(canReadKnowledgeDocument(doc, { uid: 'r', role: 'super_admin' }), true);
  assert.equal(canReadKnowledgeDocument(doc, null), false);
});

test('vector helpers validate dimensions and calculate cosine similarity', () => {
  assert.equal(cosineSimilarity([1, 0], [1, 0]), 1);
  assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);
  assert.equal(cosineSimilarity([1], [1, 2]), 0);
  assert.equal(validateEmbedding(Array(16).fill(0.1)).length, 16);
  assert.equal(validateEmbedding([NaN, 1]), null);
});

test('bot identities have narrow capability sets and remain disabled', () => {
  const bot = createBotIdentity({ name: 'Security Watch', type: 'security_watch', createdBy: 'admin-1' }).value;
  assert.deepEqual(bot.permissions, ['security:read']);
  assert.equal(bot.enabled, false);
  assert.equal(bot.isolated, false);
  assert.equal(bot.isolationStatus, 'not_deployed');
  assert.ok(createBotIdentity({ name: 'Unrestricted', type: 'root', createdBy: 'admin-1' }).error);
});

test('automation jobs require approval, idempotency and remain dry-run only', () => {
  const workflow = { id: 'workflow_123456', status: 'approved', enabled: false, autoExecute: false, action: { type: 'prepare_report' } };
  const job = createAutomationJob({ workflow, actorUid: 'admin-2', idempotencyKey: 'job_key_123456' }).value;
  assert.equal(job.status, 'queued');
  assert.equal(job.sideEffectsAllowed, false);
  assert.equal(job.executionMode, 'dry_run');
  assert.ok(createAutomationJob({ workflow: { ...workflow, status: 'draft' }, actorUid: 'a', idempotencyKey: 'job_key_123456' }).error);
  const running = transitionAutomationJob(job, 'start').value;
  assert.equal(running.status, 'running');
  assert.equal(running.attempts, 1);
  assert.equal(transitionAutomationJob(running, 'succeed').value.status, 'succeeded');
  assert.ok(transitionAutomationJob(running, 'cancel').error);
});

test('phase 3 execution limits remain fail-safe', () => {
  assert.equal(PHASE3_LIMITS.sideEffectsAllowed, false);
  assert.equal(PHASE3_LIMITS.workerExecutionMode, 'dry_run');
  assert.equal(PHASE3_LIMITS.uploadBytes, 4 * 1024 * 1024);
});

test('document revision builder safely handles malformed role input without widening access', () => {
  const result = buildDocumentRevision({ title: 'Restricted policy', text: 'R'.repeat(120), ownerUid: 'admin-1', visibility: 'role_scoped', allowedRoles: 'admin' });
  assert.ok(result.error);
  assert.ok(buildDocumentRevision({ title: 'Null roles', text: 'D'.repeat(120), ownerUid: 'admin-1', visibility: 'role_scoped', allowedRoles: null }).error);
  const fallback = buildDocumentRevision({ title: 'Default policy', text: 'D'.repeat(120), ownerUid: 'admin-1' });
  assert.deepEqual(fallback.value.allowedRoles, ['admin', 'super_admin']);
});


test('DOCX archive inspection validates local headers, central directory, duplicate parts and traversal', () => {
  const makeArchive = (names) => {
    const locals = [];
    const records = [];
    let localOffset = 0;
    for (const name of names) {
      const nameBytes = Buffer.from(name);
      const local = Buffer.alloc(30 + nameBytes.length);
      local.writeUInt32LE(0x04034b50, 0);
      local.writeUInt16LE(20, 4);
      local.writeUInt16LE(0, 6);
      local.writeUInt16LE(0, 8);
      local.writeUInt16LE(0, 18);
      local.writeUInt32LE(0, 22);
      local.writeUInt16LE(nameBytes.length, 26);
      nameBytes.copy(local, 30);
      locals.push(local);
      const record = Buffer.alloc(46 + nameBytes.length);
      record.writeUInt32LE(0x02014b50, 0);
      record.writeUInt16LE(20, 4);
      record.writeUInt16LE(20, 6);
      record.writeUInt16LE(0, 8);
      record.writeUInt16LE(0, 10);
      record.writeUInt32LE(0, 20);
      record.writeUInt32LE(0, 24);
      record.writeUInt16LE(nameBytes.length, 28);
      record.writeUInt32LE(localOffset, 42);
      nameBytes.copy(record, 46);
      records.push(record);
      localOffset += local.length;
    }
    const localData = Buffer.concat(locals);
    const central = Buffer.concat(records);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(names.length, 8);
    end.writeUInt16LE(names.length, 10);
    end.writeUInt32LE(central.length, 12);
    end.writeUInt32LE(localData.length, 16);
    return Buffer.concat([localData, central, end]);
  };
  assert.equal(inspectDocxArchive(makeArchive(['word/document.xml'])).valid, true);
  assert.ok(inspectDocxArchive(makeArchive(['word/document.xml', 'word/document.xml'])).error);
  assert.ok(inspectDocxArchive(makeArchive(['word/document.xml', '../evil.xml'])).error);
  const inconsistent = makeArchive(['word/document.xml']);
  inconsistent.writeUInt32LE(1, inconsistent.length - 10);
  assert.ok(inspectDocxArchive(inconsistent).error);
  const mismatched = makeArchive(['word/document.xml']);
  mismatched.writeUInt32LE(8, 30 + Buffer.byteLength('word/document.xml') + 8);
  assert.ok(inspectDocxArchive(mismatched).error);
});
