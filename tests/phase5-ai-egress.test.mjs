import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

for (const file of ['admin-ai-chat.js', 'admin-ai-embeddings.js']) {
  test(`${file} outbound provider call has a timeout and never follows redirects`, async () => {
    const src = await readFile(new URL(`../netlify/functions/${file}`, import.meta.url), 'utf8');
    const call = src.slice(src.indexOf('await fetch('));
    const statement = call.slice(0, call.indexOf(');') + 2);
    assert.match(statement, /AbortSignal\.timeout\(\d+\)/);
    assert.match(statement, /redirect: 'error'/);
  });
}
