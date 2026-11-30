import { readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { existsSync } from 'node:fs';

const root = process.cwd();
const checks = [];
// Android lives in a separate repository. Its authoritative gate is
// Prime-Tube-main/scripts/android-release-gate.mjs; here the Android checks run only
// when a checkout is available (ANDROID_REPO_PATH or ../Prime-Tube-main) and are
// otherwise reported as SKIPPED. REQUIRE_ANDROID_SOURCE=true makes a skip fatal.
const androidRepo = resolve(process.env.ANDROID_REPO_PATH || join(root, '..', 'Prime-Tube-main'));
const androidAvailable = existsSync(join(androidRepo, 'app', 'build.gradle.kts'));
const requireAndroid = process.env.REQUIRE_ANDROID_SOURCE === 'true';
async function readAndroid(path) {
  try { return await readFile(join(androidRepo, path), 'utf8'); }
  catch { return ''; }
}
function androidCheck(name, passed, detail = '') {
  if (!androidAvailable) { checks.push({ name, passed: !requireAndroid, skipped: true, detail: 'Android repository not available' }); return; }
  check(name, passed, detail);
}
function check(name, passed, detail = '') {
  checks.push({ name, passed: Boolean(passed), detail });
}
async function read(path) {
  try { return await readFile(join(root, path), 'utf8'); }
  catch { return ''; }
}
async function walk(path) {
  const output = [];
  let entries;
  try { entries = await readdir(path, { withFileTypes: true }); }
  catch { return output; }
  for (const entry of entries) {
    const full = join(path, entry.name);
    if (entry.isDirectory()) output.push(...await walk(full));
    else if (entry.isFile()) output.push(full);
  }
  return output;
}

const [rules, netlify, firebaseAdmin, androidBuild, androidManifest, backupRules, dataExtractionRules, androidWorkflow, androidAudit, html, networkSecurityConfig] = await Promise.all([
  read('firestore.rules'), read('netlify.toml'), read('netlify/functions/lib/firebase-admin.js'),
  readAndroid('app/build.gradle.kts'), readAndroid('app/src/main/AndroidManifest.xml'),
  readAndroid('app/src/main/res/xml/backup_rules.xml'),
  readAndroid('app/src/main/res/xml/data_extraction_rules.xml'),
  readAndroid('.github/workflows/prime-build.yml'),
  read('docs/PHASE5-ANDROID-SECURITY-AUDIT-BN.md'), read('dist/index.html'),
  readAndroid('app/src/main/res/xml/network_security_config.xml'),
]);
check('production Vite index exists', Boolean(html));
check('Firestore browser rules remain default-deny', rules.includes('match /{document=**}') && /allow read, write: if false;/.test(rules));
const cspLine = netlify.match(/^\s*Content-Security-Policy\s*=\s*\"([^\"]+)\"/m)?.[1] ?? '';
const csp = new Map(cspLine.split(';').map(part => {
  const [name, ...values] = part.trim().split(/\s+/);
  return [name, values];
}).filter(([name]) => name));
const connectSources = csp.get('connect-src') ?? [];
const frameSources = csp.get('frame-src') ?? [];
check('CSP has restrictive default and script policies (self + Firebase Auth script host only)', (csp.get('default-src') ?? []).includes("'self'") && (csp.get('script-src') ?? []).includes("'self'") && (csp.get('script-src') ?? []).every(source => ["'self'", 'https://apis.google.com'].includes(source)));
check('CSP blocks objects and framing', (csp.get('object-src') ?? []).includes("'none'") && (csp.get('frame-ancestors') ?? []).includes("'none'"));
const scriptSources = csp.get('script-src') ?? [];
check('CSP does not enable unsafe script execution', !scriptSources.includes("'unsafe-eval'") && !scriptSources.includes("'unsafe-inline'"));
check('CSP network allowlists use HTTPS only', connectSources.length > 0 && frameSources.length > 0 && [...connectSources, ...frameSources].every(source => source.startsWith('https://') || source === "'self'"));
const apiRedirect = netlify.indexOf('from = \"/api/*\"');
const spaRedirect = netlify.indexOf('from = \"/*\"');
check('API function redirect precedes SPA fallback', apiRedirect >= 0 && spaRedirect > apiRedirect);
check('Firebase Admin project is pinned to Prime Tube', firebaseAdmin.includes("EXPECTED_FIREBASE_PROJECT_ID = 'prime-tube-bd'") && firebaseAdmin.includes('raw.length > 32_768'));
androidCheck('Android application identity is preserved', androidBuild.includes('applicationId = "app.primetube"') && androidBuild.includes('namespace = "io.github.aedev.flow"'));
androidCheck('Android release disables debugging and enables R8/resource shrinking', /release\s*\{[\s\S]*?isDebuggable = false[\s\S]*?isMinifyEnabled = true[\s\S]*?isShrinkResources = true/.test(androidBuild));
androidCheck('Android legacy backup remains explicit allowlist-only', androidManifest.includes('android:allowBackup="true"') && backupRules.includes('<full-backup-content>') && !backupRules.includes('path="."'));
const cloudBackup = dataExtractionRules.match(/<cloud-backup>([\s\S]*?)<\/cloud-backup>/)?.[1] ?? '';
const deviceTransfer = dataExtractionRules.match(/<device-transfer>([\s\S]*?)<\/device-transfer>/)?.[1] ?? '';
const backupIncludes = [...cloudBackup, ...deviceTransfer].join('');
androidCheck('Android 12+ cloud and device backup use explicit non-root allowlists', Boolean(cloudBackup && deviceTransfer) && !backupIncludes.includes('path="."') && !/<include[^>]+path="(?:shared_prefs|databases|files)"/.test(backupIncludes));
androidCheck('Android cleartext exception is documented for DLNA/local streaming', androidManifest.includes('android:usesCleartextTraffic="true"') && androidAudit.includes('DLNA'));
androidCheck('Android network security config keeps sensitive hosts HTTPS-only and trusts system CAs only', androidManifest.includes('android:networkSecurityConfig="@xml/network_security_config"') && /<domain-config cleartextTrafficPermitted="false">/.test(networkSecurityConfig) && networkSecurityConfig.includes('primetubedash.netlify.app') && !networkSecurityConfig.includes('src="user"'));
androidCheck('Android CI consumes signing secrets, not literal passwords', ['RELEASE_KEYSTORE_BASE64', 'STORE_PASSWORD', 'KEY_ALIAS', 'KEY_PASSWORD'].every(name => androidWorkflow.includes(`secrets.${name}`)));

const distFiles = await walk(join(root, 'dist'));
let exposedSecret = false;
const forbidden = [/-----BEGIN (?:RSA )?PRIVATE KEY-----/, /FIREBASE_SERVICE_ACCOUNT_JSON/, /ADMIN_UID_ALLOWLIST/, /RELEASE_KEYSTORE_BASE64/, /STORE_PASSWORD/, /KEY_PASSWORD/];
for (const file of distFiles.filter(file => /\.(?:js|html|css|json|map)$/i.test(file))) {
  const content = await readFile(file, 'utf8');
  if (forbidden.some(pattern => pattern.test(content))) { exposedSecret = true; break; }
}
check('built frontend contains no server credential markers', !exposedSecret);
const assetRefs = [...html.matchAll(/(?:src|href)=\"([^\"]+)\"/g)].map(match => match[1]).filter(value => value.startsWith('/') && !value.startsWith('//'));
const missingAssets = [];
for (const asset of assetRefs) {
  try { await readFile(join(root, 'dist', asset.replace(/^\/+/, ''))); }
  catch { missingAssets.push(asset); }
}
check('built HTML references only present local assets', Boolean(html) && missingAssets.length === 0, missingAssets.join(', '));

const failed = checks.filter(item => !item.passed);
for (const item of checks) process.stdout.write(`${item.skipped ? 'SKIPPED' : item.passed ? 'PASS' : 'BLOCKED'}  ${item.name}${item.detail ? ` — ${item.detail}` : ''}\n`);
if (failed.length) {
  process.stderr.write(`Phase 5 static release gate blocked: ${failed.length}/${checks.length} checks failed.\n`);
  process.exit(1);
}
const skipped = checks.filter(item => item.skipped).length;
process.stdout.write(`Phase 5 static release gate passed: ${checks.length - skipped} checks passed${skipped ? `, ${skipped} Android checks SKIPPED (run the Android repo gate)` : ''}.\n`);
