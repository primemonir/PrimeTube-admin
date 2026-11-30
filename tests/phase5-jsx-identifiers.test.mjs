import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';

/** Names of components/icons used as JSX tags (<Foo …>) that are neither imported nor declared in the file. */
export function undeclaredJsxTags(source) {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  const declared = new Set(['Fragment']);
  for (const m of code.matchAll(/import\s+([\s\S]*?)\s+from\s+['"][^'"]+['"]/g)) {
    for (const part of m[1].replace(/[{}*]/g, ',').split(',')) {
      const name = part.trim().split(/\s+as\s+/).pop().trim();
      if (name) declared.add(name);
    }
  }
  for (const m of code.matchAll(/(?:function\*?|class|const|let|var)\s+([A-Za-z_$][\w$]*)/g)) declared.add(m[1]);
  for (const m of code.matchAll(/(?:const|let|var)\s*\{([^}]*)\}\s*=/g)) for (const part of m[1].split(',')) declared.add(part.split(':').pop().trim().split('=')[0].trim());
  for (const m of code.matchAll(/\(\s*\{([^}]*)\}\s*\)\s*=>|function\s*\w*\s*\(\s*\{([^}]*)\}/g)) for (const part of (m[1] || m[2]).split(',')) declared.add(part.split(':').pop().trim().split('=')[0].trim());
  for (const m of code.matchAll(/\(([^()]*)\)\s*=>/g)) for (const part of m[1].split(',')) declared.add(part.trim().split('=')[0].trim());
  for (const m of code.matchAll(/\(\s*\[([^\]]*)\]\s*\)\s*=>|\(\s*\[([^\]]*)\]\s*,[^)]*\)\s*=>|\[([^\]]*)\]\s*(?:\)|,)/g)) {
    for (const part of (m[1] || m[2] || m[3] || '').split(',')) { const name = part.trim().split('=')[0].trim(); if (/^[A-Za-z_$][\w$]*$/.test(name)) declared.add(name); }
  }
  const missing = new Set();
  for (const m of code.matchAll(/<([A-Z][A-Za-z0-9_$]*)(?=[\s/>.])/g)) if (!declared.has(m[1])) missing.add(m[1]);
  return [...missing];
}

test('the detector would have caught the missing Gauge import (regression for the Dashboard crash)', () => {
  const broken = "import { Command } from 'lucide-react';\nexport default function X(){ return <div><Command size={1}/><Gauge size={2}/></div>; }";
  assert.deepEqual(undeclaredJsxTags(broken), ['Gauge']);
});

test('every JSX tag used in src is imported or declared (no runtime ReferenceError)', async () => {
  const dirs = ['views/', 'components/', ''];
  for (const dir of dirs) {
    for (const entry of await readdir(new URL(`../src/${dir}`, import.meta.url), { withFileTypes: true })) {
      if (!entry.isFile() || !/\.jsx$/.test(entry.name)) continue;
      const source = await readFile(new URL(`../src/${dir}${entry.name}`, import.meta.url), 'utf8');
      assert.deepEqual(undeclaredJsxTags(source), [], `${dir}${entry.name} uses undeclared JSX identifiers`);
    }
  }
});
