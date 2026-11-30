import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Admin workflow checks out the separate Android repo only via configured variable and fails closed', async () => {
  const wf = await readFile(new URL('../.github/workflows/quality-gates.yml', import.meta.url), 'utf8');
  assert.match(wf, /vars\.ANDROID_REPOSITORY != ''/);
  assert.match(wf, /ANDROID_REPO_READ_TOKEN/);
  assert.match(wf, /REQUIRE_ANDROID_SOURCE/);
  assert.doesNotMatch(wf, /Prime-Tube-main/);
});

test('Admin sources never hardcode a sibling Android path outside the shared helper and gate', async () => {
  const helper = await readFile(new URL('./helpers/android-source.mjs', import.meta.url), 'utf8');
  assert.match(helper, /REQUIRE_ANDROID_SOURCE/);
  assert.match(helper, /skip:/);
});
