import { androidTest as test, androidRootUrl } from './helpers/android-source.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const androidRoot = androidRootUrl;
const readAndroid = path => readFile(new URL(path, androidRoot), 'utf8');

test('Android application ID, namespace and release hardening remain stable', async () => {
  const gradle = await readAndroid('app/build.gradle.kts');
  assert.match(gradle, /applicationId = "app\.primetube"/);
  assert.match(gradle, /namespace = "io\.github\.aedev\.flow"/);
  assert.match(gradle, /release\s*\{[\s\S]*?isDebuggable = false[\s\S]*?isMinifyEnabled = true[\s\S]*?isShrinkResources = true/);
});

test('Android cloud backup is constrained to explicit allowlists', async () => {
  const manifest = await readAndroid('app/src/main/AndroidManifest.xml');
  const cloudRules = await readAndroid('app/src/main/res/xml/backup_rules.xml');
  const extraction = await readAndroid('app/src/main/res/xml/data_extraction_rules.xml');
  assert.match(manifest, /android:allowBackup="true"/);
  assert.match(manifest, /android:fullBackupContent="@xml\/backup_rules"/);
  assert.match(manifest, /android:dataExtractionRules="@xml\/data_extraction_rules"/);
  assert.match(cloudRules, /<full-backup-content>/);
  assert.doesNotMatch(cloudRules, /path="\."/);
  assert.match(extraction, /<cloud-backup>/);
  assert.match(extraction, /<device-transfer>/);
  assert.doesNotMatch(extraction, /domain="root"/);
});

test('cleartext networking is recorded as a compatibility exception', async () => {
  const manifest = await readAndroid('app/src/main/AndroidManifest.xml');
  const audit = await readFile(new URL('../docs/PHASE5-ANDROID-SECURITY-AUDIT-BN.md', import.meta.url), 'utf8');
  assert.match(manifest, /android:usesCleartextTraffic="true"/);
  assert.match(audit, /DLNA/);
  assert.match(audit, /cleartext/i);
});

test('network security config scopes cleartext and keeps sensitive hosts HTTPS-only', async () => {
  const manifest = await readAndroid('app/src/main/AndroidManifest.xml');
  const nsc = await readAndroid('app/src/main/res/xml/network_security_config.xml');
  assert.match(manifest, /android:networkSecurityConfig="@xml\/network_security_config"/);
  assert.match(nsc, /<domain-config cleartextTrafficPermitted="false">/);
  for (const host of ['primetubedash.netlify.app', 'googleapis.com', 'firebaseio.com', 'github.com']) assert.ok(nsc.includes(host), host);
  assert.doesNotMatch(nsc, /<certificates src="user"/);
});


test('Android client endpoints share bounded Bearer parsing and bound JSON POST payloads', async () => {
  const files = ['android-ingest.js', 'android-push-token.js', 'android-remote-ack.js', 'android-notification-ack.js'];
  for (const file of files) {
    const source = await readFile(new URL(`../netlify/functions/${file}`, import.meta.url), 'utf8');
    assert.match(source, /extractBearerToken\(event\.headers\)/, `${file} must use the shared bounded JWT parser`);
  }
  for (const file of ['android-push-token.js', 'android-remote-ack.js', 'android-notification-ack.js']) {
    const source = await readFile(new URL(`../netlify/functions/${file}`, import.meta.url), 'utf8');
    assert.match(source, /Buffer\.byteLength\(event\.body(?: \|\| '')?, 'utf8'\) > 8192/, `${file} must reject oversized UTF-8 request bodies`);
  }
});
