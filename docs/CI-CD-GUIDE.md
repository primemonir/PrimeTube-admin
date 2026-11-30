# CI/CD guide (two repositories)

| Repo | Workflow | What it runs |
|---|---|---|
| Android (`Prime-Tube-main`) | `.github/workflows/prime-build.yml` | `node scripts/android-release-gate.mjs` → Gradle unit tests / lint / assemble for both flavors → release signing from GitHub Secrets |
| Admin (`prime-tube-admin-enterprise-complete`) | `.github/workflows/quality-gates.yml` | lockfile check, `npm ci`, tests, lint, dependency audit (high), Vite build, `npm run verify:phase5` |

## Cross-repository checks (Admin repo)
Set repo **variable** `ANDROID_REPOSITORY` (`owner/name`) and **secret** `ANDROID_REPO_READ_TOKEN` (read-only). Then the Android repo is checked out to `android-source/`, `ANDROID_REPO_PATH` points to it and `REQUIRE_ANDROID_SOURCE=true` turns any missing checkout into a failure. Without the variable, Android contract tests are reported **SKIPPED**, never passed.

## Android signing secrets (names only)
`RELEASE_KEYSTORE_BASE64`, `STORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`. The keystore is decoded at build time and never stored in the repo. Keep the **original** signing identity: a new key breaks in-place updates and OTA signer verification.

## Caveats
YAML parsing ≠ a successful Actions run; neither workflow has been executed on GitHub yet. Unsigned builds must not be distributed.
