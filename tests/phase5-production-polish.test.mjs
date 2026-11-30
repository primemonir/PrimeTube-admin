import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('console is not indexable (meta, robots.txt and header)', async () => {
  assert.match(await read('index.html'), /<meta name="robots" content="noindex/);
  assert.match(await read('public/robots.txt'), /Disallow: \//);
  assert.match(await read('netlify.toml'), /X-Robots-Tag = "noindex/);
});

test('cache policy: immutable assets, revalidated shell/service worker, uncached API', async () => {
  const toml = await read('netlify.toml');
  assert.match(toml, /for = "\/assets\/\*"[\s\S]*?immutable/);
  assert.match(toml, /for = "\/index\.html"[\s\S]*?no-cache/);
  assert.match(toml, /for = "\/sw\.js"[\s\S]*?no-cache/);
  assert.match(toml, /for = "\/\.netlify\/functions\/\*"[\s\S]*?no-store/);
  assert.match(toml, /NODE_VERSION = "22"/);
});

test('app is wrapped in error boundaries so a failing view cannot blank the console', async () => {
  const main = await read('src/main.jsx');
  assert.match(main, /<ErrorBoundary scope="app">/);
  assert.match(main, /<ErrorBoundary scope="page" resetKey=/);
  const boundary = await read('src/components/ErrorBoundary.jsx');
  assert.match(boundary, /getDerivedStateFromError/);
  assert.match(boundary, /getDerivedStateFromProps/);
  assert.doesNotMatch(boundary, /fetch\(|sendBeacon/, 'error details must not be sent over the network');
});

test('production build never ships source maps and uses safe default chunking', async () => {
  const vite = await read('vite.config.js');
  assert.match(vite, /sourcemap: false/);
  assert.doesNotMatch(vite, /manualChunks/, 'unverified manual chunking can create circular chunks and a blank page; keep default chunking');
  assert.match(vite, /process\.env\.E2E === "1"/);
});

test('package metadata is production-clean', async () => {
  const pkg = JSON.parse(await read('package.json'));
  assert.equal(pkg.private, true);
  assert.ok(pkg.description);
  assert.ok(pkg.engines.node);
  assert.equal((await read('.nvmrc')).trim(), '22');
});

test('archived history is separated from maintained docs', async () => {
  assert.match(await read('docs/archive/README.md'), /Historical|Archive/i);
  const env = await read('.env.example');
  assert.doesNotMatch(env, /screenshot/i);
});

test('views use theme variables, not hardcoded dark-theme grays, for inline text colors', async () => {
  for (const file of ['views/OperationalViews.jsx', 'views/DataModule.jsx', 'views/DiagnosticCenterView.jsx']) {
    const source = await read(`src/${file}`);
    assert.doesNotMatch(source, /color:\s*['"]#(?:ddd|eee|aaa|999|888)['"]/i, `${file} hardcodes a dark-theme gray`);
    assert.doesNotMatch(source, /border(?:Bottom)?:\s*['"]1px solid #(?:292929|343434|2a2a2a|2b2b2b)['"]/i, `${file} hardcodes a dark-theme border`);
  }
  const css = await read('src/styles.css');
  assert.match(css, /--text-strong:#ddd/);
  assert.match(css, /theme-light\{[^}]*--text-strong:#1f2937/);
});

test('mobile top bar hides secondary controls instead of overlapping', async () => {
  const css = await read('src/styles.css');
  assert.match(css, /@media\(max-width:560px\)[\s\S]*?\.crumb-root\{display:none\}/);
  assert.match(css, /\.notification-btn\{display:none\}/);
});

test('every CSS variable that has a dark fallback is defined for both themes (no dark-on-dark controls in light mode)', async () => {
  const css = await read('src/styles.css');
  const light = css.match(/\.app-shell\.theme-light\{([^}]*)\}/)?.[1] ?? '';
  for (const name of [...css.matchAll(/var\((--[a-z0-9-]+),#[0-9a-fA-F]{3,6}\)/g)].map(m => m[1]).filter(n => n !== '--warning' && n !== '--line')) {
    assert.ok(light.includes(`${name}:`), `${name} must be redefined in .app-shell.theme-light`);
  }
  for (const name of ['--field-bg', '--card-inset', '--panel-inset', '--gold-text', '--line-field', '--text-strong', '--text-soft', '--line-soft']) {
    assert.ok(light.includes(`${name}:`), `${name} missing from light theme`);
  }
});

test('Netlify secret scanning is told the public Firebase web config may appear in the bundle', async () => {
  const toml = await read('netlify.toml');
  for (const key of ['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_APP_ID', 'VITE_FIREBASE_MESSAGING_SENDER_ID']) {
    assert.match(toml, new RegExp(`SECRETS_SCAN_OMIT_KEYS = "[^"]*${key}`), key);
  }
  assert.doesNotMatch(toml, /SECRETS_SCAN_ENABLED\s*=\s*"?false/i, 'never disable secret scanning globally');
  assert.doesNotMatch(toml, /FIREBASE_SERVICE_ACCOUNT_JSON/, 'server secrets must not be listed as omitted or defined in netlify.toml');
});
