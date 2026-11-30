import { createHash, randomUUID } from 'node:crypto';
import { chunkKnowledgeContent } from './ai-knowledge-policy.js';

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const MIME = Object.freeze({ pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
const clean = (v, n = 160) => typeof v === 'string' ? v.normalize('NFKC').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, n) : '';


export function inspectDocxArchive(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 22) return { error: 'DOCX archive is incomplete' };
  const floor = Math.max(0, bytes.length - 65557);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= floor; i--) if (bytes.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return { error: 'DOCX central directory is missing' };
  const diskNumber = bytes.readUInt16LE(eocd + 4);
  const centralDisk = bytes.readUInt16LE(eocd + 6);
  const diskEntries = bytes.readUInt16LE(eocd + 8);
  const entries = bytes.readUInt16LE(eocd + 10);
  const centralSize = bytes.readUInt32LE(eocd + 12);
  const centralOffset = bytes.readUInt32LE(eocd + 16);
  if (diskNumber !== 0 || centralDisk !== 0 || diskEntries !== entries || !entries || entries > 500 || centralOffset + centralSize > eocd || centralOffset + centralSize !== eocd) return { error: 'DOCX archive structure exceeds safe limits' };
  let cursor = centralOffset; let totalExpanded = 0; let documentParts = 0;
  const localRanges = [];
  for (let i = 0; i < entries; i++) {
    if (cursor + 46 > bytes.length || bytes.readUInt32LE(cursor) !== 0x02014b50) return { error: 'DOCX archive entry is malformed' };
    const flags = bytes.readUInt16LE(cursor + 8);
    const compressionMethod = bytes.readUInt16LE(cursor + 10);
    const crc32 = bytes.readUInt32LE(cursor + 16);
    const localOffset = bytes.readUInt32LE(cursor + 42);
    const externalAttributes = bytes.readUInt32LE(cursor + 38);
    const unixMode = externalAttributes >>> 16;
    const compressed = bytes.readUInt32LE(cursor + 20);
    const expanded = bytes.readUInt32LE(cursor + 24);
    const nameLength = bytes.readUInt16LE(cursor + 28);
    const extraLength = bytes.readUInt16LE(cursor + 30);
    const commentLength = bytes.readUInt16LE(cursor + 32);
    const end = cursor + 46 + nameLength + extraLength + commentLength;
    if (end > bytes.length || !nameLength || (flags & ~(0x0800 | 0x0008 | 0x0006)) || ![0, 8].includes(compressionMethod) || (unixMode & 0o170000) === 0o120000) return { error: 'Encrypted, linked or malformed DOCX entries are not accepted' };
    const nameBytes = bytes.subarray(cursor + 46, cursor + 46 + nameLength);
    const name = nameBytes.toString('utf8');
    if (name.startsWith('/') || name.startsWith('\\') || /^[A-Za-z]:/.test(name) || name.includes('\\') || name.split('/').includes('..') || /vbaProject\.bin$/i.test(name)) return { error: 'Unsafe DOCX archive path or macro payload' };
    if (name === 'word/document.xml') documentParts++;
    if (name.endsWith('/') && expanded !== 0) return { error: 'Invalid DOCX directory entry' };
    if (localOffset + 30 > centralOffset || bytes.readUInt32LE(localOffset) !== 0x04034b50) return { error: 'DOCX local file header is missing or malformed' };
    const localFlags = bytes.readUInt16LE(localOffset + 6);
    const localMethod = bytes.readUInt16LE(localOffset + 8);
    const localCrc = bytes.readUInt32LE(localOffset + 14);
    const localCompressed = bytes.readUInt32LE(localOffset + 18);
    const localExpanded = bytes.readUInt32LE(localOffset + 22);
    const localNameLength = bytes.readUInt16LE(localOffset + 26);
    const localExtraLength = bytes.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressed;
    if (localFlags !== flags || localMethod !== compressionMethod || localNameLength !== nameLength || dataStart > centralOffset || dataEnd > centralOffset || !bytes.subarray(localOffset + 30, localOffset + 30 + localNameLength).equals(nameBytes)) return { error: 'DOCX local and central directory entries do not match' };
    if (!(flags & 0x0008) && (localCrc !== crc32 || localCompressed !== compressed || localExpanded !== expanded)) return { error: 'DOCX local entry sizes are inconsistent' };
    if ((flags & 0x0008) && ((localCrc && localCrc !== crc32) || (localCompressed && localCompressed !== compressed) || (localExpanded && localExpanded !== expanded))) return { error: 'DOCX data descriptor metadata is inconsistent' };
    localRanges.push([localOffset, dataEnd]);
    totalExpanded += expanded;
    if (expanded > 10 * 1024 * 1024 || totalExpanded > 25 * 1024 * 1024 || (compressed === 0 && expanded > 0) || (compressed > 0 && expanded / compressed > 100)) return { error: 'DOCX archive expansion exceeds safe limits' };
    cursor = end;
  }
  if (cursor !== centralOffset + centralSize) return { error: 'DOCX central directory size is inconsistent' };
  localRanges.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < localRanges.length; i++) if (localRanges[i][0] < localRanges[i - 1][1]) return { error: 'DOCX local file entries overlap' };
  return documentParts === 1 ? { valid: true, entries, totalExpanded } : { error: 'DOCX main document part is missing or duplicated' };
}

export function validateDocumentUpload(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'Upload payload is invalid' };
  const title = clean(input.title, 120);
  const fileName = clean(input.fileName, 180);
  const mimeType = input.mimeType;
  const encoded = input.base64;
  if (title.length < 3 || !fileName || fileName.includes('/') || fileName.includes('\\')) return { error: 'A valid title and file name are required' };
  const ext = fileName.toLowerCase().split('.').pop();
  if (!['pdf', 'docx'].includes(ext) || mimeType !== MIME[ext]) return { error: 'Only PDF and DOCX files are accepted' };
  if (typeof encoded !== 'string' || encoded.length > Math.ceil(MAX_UPLOAD_BYTES * 4 / 3) + 8 || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded) || encoded.length % 4 !== 0) return { error: 'File payload is invalid or too large' };
  const bytes = Buffer.from(encoded, 'base64');
  if (!bytes.length || bytes.length > MAX_UPLOAD_BYTES) return { error: 'File must be between 1 byte and 4 MiB' };
  const pdf = ext === 'pdf' && bytes.subarray(0, 5).toString('ascii') === '%PDF-';
  const docx = ext === 'docx' && bytes.subarray(0, 2).toString('hex') === '504b';
  if (!pdf && !docx) return { error: 'File signature does not match its declared type' };
  if (docx) { const archive = inspectDocxArchive(bytes); if (archive.error) return archive; }
  return { value: { title, fileName, mimeType, extension: ext, bytes, sha256: createHash('sha256').update(bytes).digest('hex') } };
}

export async function extractDocumentText(file) {
  if (!file?.bytes || !['pdf', 'docx'].includes(file.extension)) throw new Error('Unsupported document');
  if (file.extension === 'pdf') {
    const { PDFParse } = await import('pdf-parse');
    const parser = new PDFParse({ data: file.bytes });
    try { const result = await parser.getText({ first: 1, last: 20 }); return cleanExtracted(result?.text); }
    finally { await parser.destroy?.(); }
  }
  const mammoth = await import('mammoth');
  const result = await mammoth.extractRawText({ buffer: file.bytes });
  return cleanExtracted(result.value);
}

export function cleanExtracted(value) {
  if (typeof value !== 'string') return '';
  return value.normalize('NFKC').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 12000);
}

export function buildDocumentRevision({ id, title, text, version, ownerUid, visibility = 'admin_only', allowedRoles = ['admin', 'super_admin'] }) {
  const content = cleanExtracted(text);
  if (content.length < 80) return { error: 'Document must contain at least 80 characters of extractable text' };
  if (!['admin_only', 'role_scoped'].includes(visibility)) return { error: 'Unsupported document visibility' };
  if (typeof title !== 'string' || title.trim().length < 3 || typeof ownerUid !== 'string' || !ownerUid.trim()) return { error: 'A valid document title and owner are required' };
  if (version !== undefined && (!Number.isSafeInteger(Number(version)) || Number(version) < 1 || Number(version) > 1000000)) return { error: 'Document version is invalid' };
  if (allowedRoles !== undefined && !Array.isArray(allowedRoles)) return { error: 'Document role scope must be an array' };
  const roleInput = Array.isArray(allowedRoles) ? allowedRoles : ['admin', 'super_admin'];
  const validRoles = new Set(['super_admin', 'admin', 'operator', 'support', 'viewer']);
  if (roleInput.some(role => !validRoles.has(role))) return { error: 'Document role scope contains an unsupported role' };
  const roles = [...new Set(roleInput)];
  if (visibility === 'role_scoped' && !roles.length) return { error: 'At least one allowed role is required' };
  const chunks = chunkKnowledgeContent(content).map(chunk => ({ ...chunk, hash: createHash('sha256').update(chunk.text).digest('hex') }));
  return { value: { id: id || randomUUID().replaceAll('-', ''), title: clean(title, 120), content, version: version === undefined ? 1 : Number(version), ownerUid, visibility, allowedRoles: visibility === 'admin_only' ? ['admin', 'super_admin'] : roles, contentHash: createHash('sha256').update(content).digest('hex'), chunks, status: 'draft' } };
}

export function canReadKnowledgeDocument(document, admin) {
  if (!document || !admin?.uid || !admin?.role) return false;
  if (admin.role === 'super_admin') return true;
  if (document.visibility === 'admin_only') return ['admin'].includes(admin.role);
  return Array.isArray(document.allowedRoles) && document.allowedRoles.includes(admin.role);
}

export function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || !a.length || a.length !== b.length || a.length > 4096) return 0;
  let dot = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) {
    if (!Number.isFinite(a[i]) || !Number.isFinite(b[i])) return 0;
    dot += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i];
  }
  return aa && bb ? dot / (Math.sqrt(aa) * Math.sqrt(bb)) : 0;
}

export function validateEmbedding(vector) {
  return Array.isArray(vector) && vector.length >= 8 && vector.length <= 4096 && vector.every(Number.isFinite) ? vector : null;
}

const BOT_CAPABILITIES = Object.freeze({ monitoring: ['metrics:read'], security_watch: ['security:read'], analytics: ['analytics:read'], support_digest: ['support:read'], release_guardian: ['releases:read'], maintenance: ['operations:read'] });
export function createBotIdentity({ name, type, createdBy }) {
  const safeName = clean(name, 80);
  if (!safeName || !Object.hasOwn(BOT_CAPABILITIES, type) || !createdBy) return { error: 'Invalid bot identity' };
  return { value: { id: randomUUID(), name: safeName, type, createdBy, permissions: [...BOT_CAPABILITIES[type]], status: 'disabled', enabled: false, isolated: false, isolationStatus: 'not_deployed', secretRef: null, createdAt: new Date().toISOString() } };
}

const QUEUE_ACTIONS = new Set(['create_admin_alert', 'prepare_report', 'create_support_digest']);
export function createAutomationJob({ workflow, actorUid, idempotencyKey }) {
  if (!workflow || workflow.status !== 'approved' || workflow.enabled !== false || workflow.autoExecute !== false) return { error: 'Only approved, disabled workflows may be queued for an explicit dry-run' };
  if (!QUEUE_ACTIONS.has(workflow.action?.type) || !actorUid || typeof idempotencyKey !== 'string' || !/^[A-Za-z0-9_-]{12,100}$/.test(idempotencyKey)) return { error: 'Invalid job request' };
  return { value: { id: randomUUID(), workflowId: workflow.id, action: workflow.action, requestedBy: actorUid, idempotencyKey, status: 'queued', attempts: 0, maxAttempts: 3, executionMode: 'dry_run', sideEffectsAllowed: false, createdAt: new Date().toISOString() } };
}

export function transitionAutomationJob(job, event) {
  const allowed = { queued: ['start', 'cancel'], running: ['succeed', 'retry', 'dead_letter'], retry_wait: ['start', 'dead_letter'], succeeded: [], failed: [], dead_letter: [], cancelled: [] };
  if (!allowed[job?.status]?.includes(event)) return { error: 'Invalid job state transition' };
  const next = { start: 'running', cancel: 'cancelled', succeed: 'succeeded', retry: 'retry_wait', dead_letter: 'dead_letter' }[event];
  return { value: { ...job, status: next, attempts: event === 'start' ? job.attempts + 1 : job.attempts, sideEffectsAllowed: false } };
}

export const PHASE3_LIMITS = Object.freeze({ uploadBytes: MAX_UPLOAD_BYTES, supportedExtensions: ['pdf', 'docx'], maxExtractedChars: 12000, vectorDimensions: [8, 4096], workerConcurrency: 1, workerExecutionMode: 'dry_run', sideEffectsAllowed: false });
