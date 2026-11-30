import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);

async function sources(dir, pattern) {
  const out = [];
  for (const entry of await readdir(new URL(dir, root), { withFileTypes: true })) {
    if (entry.isDirectory()) out.push(...await sources(`${dir}${entry.name}/`, pattern));
    else if (pattern.test(entry.name)) out.push({ name: `${dir}${entry.name}`, text: await readFile(new URL(`${dir}${entry.name}`, root), 'utf8') });
  }
  return out;
}

test('every admin function called by the UI exists as a Netlify function', async () => {
  const functions = new Set((await readdir(new URL('netlify/functions/', root))).filter(n => /^admin-.*\.m?js$/.test(n)).map(n => n.replace(/\.m?js$/, '')));
  const ui = await sources('src/', /\.jsx?$/);
  const called = new Set();
  for (const file of ui) {
    for (const match of file.text.matchAll(/[`'"](admin-[a-z0-9-]+)(?=[?`'"])/g)) called.add(match[1]);
  }
  assert.ok(called.size >= 15, `expected many UI callers, found ${called.size}`);
  for (const name of called) assert.ok(functions.has(name), `UI calls missing function ${name}`);
});

test('every registered admin page has a render route', async () => {
  const { ADMIN_MODULES } = await import('../src/lib/module-registry.js');
  const { getAdminPageKind } = await import('../src/lib/admin-navigation.js');
  assert.equal(ADMIN_MODULES.length, 31);
  for (const module of ADMIN_MODULES) assert.ok(getAdminPageKind(module.page), `${module.page} has no page kind`);
});

test('sidebar / 3-line menu lists exactly the registered pages (none unreachable, none unknown)', async () => {
  const { ADMIN_PAGE_NAMES } = await import('../src/lib/module-registry.js');
  const main = await readFile(new URL('src/main.jsx', root), 'utf8');
  const nav = main.slice(main.indexOf('const navGroups'), main.indexOf('const ADMIN_ACCENTS'));
  const inNav = [...nav.matchAll(/\["([^"]+)",\s*[A-Z]/g)].map(match => match[1]);
  assert.equal(new Set(inNav).size, inNav.length, 'duplicate sidebar entries');
  assert.deepEqual(ADMIN_PAGE_NAMES.filter(page => !inNav.includes(page)), [], 'registered pages missing from the sidebar');
  assert.deepEqual(inNav.filter(page => !ADMIN_PAGE_NAMES.includes(page)), [], 'sidebar entries that are not registered pages');
});
