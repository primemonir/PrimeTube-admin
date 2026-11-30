/**
 * The Android app and this Admin project live in SEPARATE repositories.
 * Cross-repository contract tests need a checkout of the Android repo:
 *   - locally: place it next to this repo as ../Prime-Tube-main, or set ANDROID_REPO_PATH
 *   - in CI: the workflow checks it out when the ANDROID_REPOSITORY variable is set
 * When it is missing the tests are reported as SKIPPED (never as passed).
 * Set REQUIRE_ANDROID_SOURCE=true to turn a missing checkout into a hard failure.
 */
import test from 'node:test';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ANDROID_REPO = path.resolve(process.env.ANDROID_REPO_PATH || path.join(here, '..', '..', '..', 'Prime-Tube-main'));
export const androidAvailable = existsSync(path.join(ANDROID_REPO, 'app', 'build.gradle.kts'));
export const androidRootUrl = pathToFileURL(ANDROID_REPO + path.sep);
export const requireAndroid = process.env.REQUIRE_ANDROID_SOURCE === 'true';

export function androidTest(name, fn) {
  if (androidAvailable) return test(name, fn);
  if (requireAndroid) return test(name, () => { throw new Error(`Android repository is required but not found at ${ANDROID_REPO}`); });
  return test(name, { skip: 'Android repository not available (set ANDROID_REPO_PATH or check it out next to this repo)' }, fn);
}
