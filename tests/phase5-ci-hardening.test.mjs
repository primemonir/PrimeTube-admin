import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { androidTest, androidRootUrl } from './helpers/android-source.mjs';

test('Admin CI requires a committed lockfile, exact install and high-severity dependency audit', async () => {
  const workflow = await readFile(new URL('../.github/workflows/quality-gates.yml', import.meta.url), 'utf8');
  assert.match(workflow, /permissions:\s*\n\s+contents: read/);
  assert.match(workflow, /git ls-files --error-unmatch package-lock\.json/);
  assert.match(workflow, /npm ci --ignore-scripts/);
  assert.match(workflow, /npm audit --audit-level=high/);
  assert.match(workflow, /node scripts\/phase5-static-gate\.mjs/);
});

test('local Phase 5 verification pipeline includes tests, lint, build and static gate', async () => {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.scripts['verify:phase5'], 'npm test && npm run lint && npm run build && node scripts/phase5-static-gate.mjs');
});

test('Netlify CSP keeps scripts same-origin and blocks unsafe execution primitives', async () => {
  const config = await readFile(new URL('../netlify.toml', import.meta.url), 'utf8');
  const line = config.match(/^\s*Content-Security-Policy\s*=\s*"([^"]+)"/m)?.[1];
  assert.ok(line, 'Content-Security-Policy header must be configured');
  const directives = new Map(line.split(';').map(part => {
    const [name, ...values] = part.trim().split(/\s+/);
    return [name, values];
  }));
  // Firebase Auth's signInWithPopup injects https://apis.google.com/js/api.js; without it Google sign-in is blocked.
  // This is the ONLY allowed external script host, and unsafe-inline / unsafe-eval stay forbidden.
  assert.deepEqual(directives.get('script-src'), ["'self'", 'https://apis.google.com']);
  assert.deepEqual(directives.get('object-src'), ["'none'"]);
  assert.deepEqual(directives.get('frame-ancestors'), ["'none'"]);
  assert.ok(!(directives.get('script-src') || []).includes("'unsafe-inline'"));
  assert.ok(!(directives.get('script-src') || []).includes("'unsafe-eval'"));
});

test('Netlify API function routing is ordered before the SPA fallback', async () => {
  const config = await readFile(new URL('../netlify.toml', import.meta.url), 'utf8');
  const api = config.indexOf('from = "/api/*"');
  const spa = config.indexOf('from = "/*"');
  assert.ok(api >= 0 && spa > api, 'API routes must not be swallowed by the SPA fallback');
});

androidTest('Android 12+ cloud backup excludes broad root and shared app directories', async () => {
  const extraction = await readFile(new URL('app/src/main/res/xml/data_extraction_rules.xml', androidRootUrl), 'utf8');
  const cloud = extraction.match(/<cloud-backup>([\s\S]*?)<\/cloud-backup>/)?.[1] || '';
  const transfer = extraction.match(/<device-transfer>([\s\S]*?)<\/device-transfer>/)?.[1] || '';
  assert.ok(cloud && transfer, 'Both Android backup scopes must be explicitly defined');
  assert.doesNotMatch(`${cloud}${transfer}`, /path="\."/);
  assert.doesNotMatch(`${cloud}${transfer}`, /<include[^>]+path="(?:shared_prefs|databases|files)"/);
});

test('CSP remote origins are HTTPS-only and API redirect remains present', async () => {
  const config = await readFile(new URL('../netlify.toml', import.meta.url), 'utf8');
  const line = config.match(/^\s*Content-Security-Policy\s*=\s*"([^"]+)"/m)?.[1] || '';
  const directives = new Map(line.split(';').map(part => {
    const [name, ...values] = part.trim().split(/\s+/);
    return [name, values];
  }));
  for (const name of ['connect-src', 'frame-src']) {
    const sources = directives.get(name) || [];
    assert.ok(sources.length > 0, `${name} must be explicitly configured`);
    assert.ok(sources.every(value => value.startsWith('https://') || value === "'self'"), `${name} must not allow plaintext HTTP`);
  }
  assert.match(config, /from = "\/api\/\*"[\s\S]*?to = "\/.netlify\/functions\/:splat"/);
});
