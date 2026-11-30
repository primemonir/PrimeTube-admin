const MAX_TITLE = 120;
const MAX_CATEGORY = 48;
const MAX_CONTENT = 12000;
const MAX_QUERY = 240;
const STOP_WORDS = new Set(['the','and','for','with','from','that','this','are','was','were','you','your','what','how','when','where','কী','কি','এবং','জন্য','থেকে','করে','হবে']);
const clean = (value, max) => typeof value === 'string' ? value.normalize('NFKC').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max) : '';

export function validateKnowledgeDocument(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'Document must be an object' };
  if (typeof input.title !== 'string' || input.title.length > MAX_TITLE) return { error: 'Title must not exceed 120 characters' };
  if (typeof input.category === 'string' && input.category.length > MAX_CATEGORY) return { error: 'Category must not exceed 48 characters' };
  if (typeof input.content !== 'string' || input.content.length > MAX_CONTENT) return { error: 'Content must not exceed 12000 characters' };
  const title = clean(input.title, MAX_TITLE);
  const category = clean(input.category || 'general', MAX_CATEGORY).toLowerCase();
  const content = clean(input.content, MAX_CONTENT);
  if (!title || title.length < 3) return { error: 'Title must contain 3–120 characters' };
  if (!/^[a-z0-9][a-z0-9 _-]{0,47}$/.test(category)) return { error: 'Category contains unsupported characters' };
  if (content.length < 30) return { error: 'Content must contain at least 30 characters' };
  if (/<\/?(script|iframe|object|embed|style)\b/i.test(content)) return { error: 'Active HTML content is not accepted; use plain text' };
  return { value: { title, category, content, status: 'draft', visibility: 'admin_only', sourceType: 'manual', version: 1 } };
}

export function validateKnowledgeTransition(current, decision) {
  const transitions = { draft: { publish: 'published', archive: 'archived' }, published: { archive: 'archived' }, archived: { restore: 'draft' } };
  const next = transitions[current]?.[decision];
  return next ? { value: next } : { error: 'Invalid knowledge document state transition' };
}

export function chunkKnowledgeContent(content, { chunkSize = 900, overlap = 120 } = {}) {
  const text = typeof content === 'string' ? content.trim() : '';
  const size = Math.max(300, Math.min(1400, Number(chunkSize) || 900));
  const shared = Math.max(40, Math.min(240, Number(overlap) || 120));
  if (!text) return [];
  const chunks = [];
  let start = 0;
  while (start < text.length && chunks.length < 24) {
    let end = Math.min(text.length, start + size);
    if (end < text.length) {
      const boundary = Math.max(text.lastIndexOf('\n', end), text.lastIndexOf('. ', end), text.lastIndexOf('।', end));
      if (boundary > start + Math.floor(size * 0.55)) end = boundary + 1;
    }
    const value = text.slice(start, end).trim();
    if (value) chunks.push({ index: chunks.length, start, end, text: value });
    if (end >= text.length) break;
    start = Math.max(start + 1, end - shared);
  }
  return chunks;
}

export function searchKnowledgeDocuments(documents, rawQuery, limit = 5) {
  const query = clean(rawQuery, MAX_QUERY).toLowerCase();
  if (!query) return [];
  const terms = [...new Set(query.split(/[^\p{L}\p{N}_-]+/u).filter(term => term.length > 1 && !STOP_WORDS.has(term)))].slice(0, 12);
  if (!terms.length) return [];
  const ranked = [];
  for (const document of documents) {
    if (document?.status !== 'published') continue;
    const title = String(document.title || '').toLowerCase();
    const category = String(document.category || '').toLowerCase();
    const chunks = chunkKnowledgeContent(document.content);
    for (const chunk of chunks) {
      const text = chunk.text.toLowerCase();
      let score = 0;
      for (const term of terms) {
        if (title.includes(term)) score += 5;
        if (category.includes(term)) score += 2;
        score += Math.min(text.split(term).length - 1, 8) * 2;
      }
      if (score > 0) ranked.push({ document, chunk, score });
    }
  }
  ranked.sort((a,b) => b.score - a.score || a.document.id.localeCompare(b.document.id) || a.chunk.index - b.chunk.index);
  const selected = [];
  const seen = new Set();
  for (const item of ranked) {
    if (seen.has(item.document.id)) continue;
    seen.add(item.document.id);
    selected.push(item);
    if (selected.length >= Math.max(1, Math.min(8, limit))) break;
  }
  return selected.map(({ document, chunk, score }) => ({
    id: document.id,
    title: document.title,
    category: document.category,
    version: document.version || 1,
    score,
    chunkIndex: chunk.index,
    excerpt: chunk.text.slice(0, 900),
    citation: `kb:${document.id}:v${document.version || 1}`,
  }));
}

export const KNOWLEDGE_LIMITS = Object.freeze({ title: MAX_TITLE, category: MAX_CATEGORY, content: MAX_CONTENT, query: MAX_QUERY, results: 8, chunkSize: 900, chunkOverlap: 120, maxChunksPerDocument: 24 });
