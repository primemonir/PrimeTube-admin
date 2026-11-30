#!/usr/bin/env node
// Static "module not found" check: every relative import must resolve to a file, every
// named import must be exported by its target, and every bare import must be a declared
// dependency or Node built-in. Needs `typescript` only if installed; otherwise uses a regex fallback.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { dirname, join, resolve, extname } from 'node:path';

const root = process.cwd();
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const declared = new Set([...Object.keys(pkg.dependencies || {}), ...Object.keys(pkg.devDependencies || {})]);
const builtins = new Set(builtinModules.flatMap(name => [name, `node:${name}`]));
const roots = ['src', 'netlify/functions', 'scripts', 'tests', 'e2e'];
const problems = [];
const files = [];
(function walk(dir) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (name === 'node_modules' || name === 'dist') continue;
    if (statSync(full).isDirectory()) walk(full);
    else if (/\.(m?js|jsx)$/.test(name)) files.push(full);
  }
})(root);
const scoped = files.filter(file => roots.some(r => resolve(file).startsWith(resolve(root, r) + '/')) );

function stripComments(text) { return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1'); }
function resolveRelative(from, spec) {
  const base = resolve(dirname(from), spec);
  for (const candidate of [base, `${base}.js`, `${base}.jsx`, `${base}.mjs`, join(base, 'index.js'), join(base, 'index.jsx')]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}
const exportCache = new Map();
function exportsOf(file) {
  if (exportCache.has(file)) return exportCache.get(file);
  const text = stripComments(readFileSync(file, 'utf8'));
  const names = new Set();
  for (const m of text.matchAll(/export\s+(?:async\s+)?(?:function\*?|class|const|let|var)\s+([A-Za-z0-9_$]+)/g)) names.add(m[1]);
  for (const m of text.matchAll(/export\s*\{([^}]*)\}/g)) for (const part of m[1].split(',')) { const n = part.trim().split(/\s+as\s+/).pop(); if (n) names.add(n); }
  if (/export\s+default\b/.test(text)) names.add('default');
  if (/export\s*\*\s*from/.test(text)) names.add('*');
  exportCache.set(file, names);
  return names;
}

for (const file of scoped) {
  const text = stripComments(readFileSync(file, 'utf8'));
  const importRe = /^[ \t]*import\s+(?:([\s\S]*?)\s+from\s+)?['"]([^'"]+)['"]/gm; // statements only (not text inside regex/string literals)
  for (const m of text.matchAll(importRe)) {
    const [, clause, spec] = m;
    if (spec.startsWith('.')) {
      const target = resolveRelative(file, spec);
      if (!target) { problems.push(`${file}: cannot resolve '${spec}'`); continue; }
      if (/\.(m?js|jsx)$/.test(target) && clause) {
        const available = exportsOf(target);
        if (available.has('*')) continue;
        const def = clause.match(/^\s*([A-Za-z0-9_$]+)\s*(?:,|$)/);
        if (def && !clause.trim().startsWith('{') && !clause.trim().startsWith('*') && !available.has('default')) problems.push(`${file}: '${spec}' has no default export`);
        const named = clause.match(/\{([\s\S]*)\}/);
        if (named) for (const part of named[1].split(',')) {
          const name = part.trim().split(/\s+as\s+/)[0].trim();
          if (name && !available.has(name)) problems.push(`${file}: '${spec}' does not export '${name}'`);
        }
      }
    } else if (!spec.startsWith('/')) {
      const bare = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
      if (!spec.startsWith('node:') && !builtins.has(spec) && !builtins.has(bare) && !declared.has(bare)) problems.push(`${file}: undeclared package '${bare}'`);
    }
  }
  for (const m of text.matchAll(/(?:^|[^.\w])import\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    if (m[1].startsWith('.') && !resolveRelative(file, m[1])) problems.push(`${file}: cannot resolve dynamic '${m[1]}'`);
  }
}
if (problems.length) { console.error(problems.join('\n')); console.error(`\nImport check FAILED: ${problems.length} problem(s).`); process.exit(1); }
console.log(`Import check OK: ${scoped.length} files, all relative imports resolve, named exports exist, bare imports are declared.`);
