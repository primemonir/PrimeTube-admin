# PRIME TUBE — Phase 4 Status & Remaining Work

Date: 2026-11-18

## Executive status

Phase 4 is **in progress**, not production complete. Source implementation now covers the principal Android/Admin bridge paths: Google identity, FID registration, consent/revocation, config fetch/receipt, FCM token lifecycle and delivery receipt, and OTA manifest/download verification. Several operations deliberately remain staged or disabled until runtime wiring and external Firebase/Play Console setup are complete.

## Architecture ideas and why each exists

| Capability | Idea / purpose | Current implementation | Remaining |
|---|---|---|---|
| Firebase identity | Give Admin a stable verified identity without treating local profiles as accounts | Explicit Credential Manager Google sign-in to a separate Firebase app | Register Android app, OAuth Web Client ID, SHA fingerprints, real sign-in test |
| Device identity | Identify one app installation without invasive hardware IDs | Firebase Installation ID (FID), scoped to UID | Verify actual FID behavior and registration on devices |
| Diagnostics consent | Let user opt in/out of minimal device presence | Settings toggle, periodic heartbeat, monotonic consent epoch and server revoke | Firebase/App Check live test and privacy QA |
| Push consent | Separate notification permission from diagnostics consent | Settings toggle, runtime permission gate, FCM token registration/rotation and server token deletion | Real FCM token / push delivery / revoke tests |
| Remote Config | Deliver bounded settings, not arbitrary code | Authenticated fetch, version cursor, schema + hash validation, local LKG, receipt ACK | Apply navigation/maintenance/feature flags in runtime; call applied ACK only after application; test rollback |
| Remote Commands | Track server accepted vs Android actually received/applied/rejected | Existing backend lifecycle plus Android received ACK and applied hook | Runtime apply implementation, rejection scenarios, timeout/cancel E2E |
| OTA | Controlled releases with staged rollout and integrity checks | Manifest check, UID rollout, URL/package/hash/signer validation, existing download path, Android install confirmation | Connect actual Firebase release metadata, test certificate fingerprints and install/rollback on devices |
| Security | Prevent unauthorized API calls and spoofed app clients | Firebase ID token + App Check on Android endpoints; strict API host allowlist | Configure App Check and test valid/invalid tokens, rate limiting and abuse |
| Reliability | Recover from network failure without false ACK | WorkManager retry, pending ACK persistence, idempotent server receipts | Offline/online and process-death tests |

## Work completed in this continuation

1. Added a real Google Credential Manager → Firebase Auth sign-in path and Settings UI connect/disconnect actions.
2. Added safe sign-out ordering: server-side push and diagnostics grants must be revoked before Firebase sign-out; failure keeps the account connected for retry.
3. Added FCM token registration endpoint `android-push-token`, including explicit opt-in and server-side token deletion with monotonic push-consent epochs.
4. Added Android FCM messaging service and data-only Admin push dispatch; client delivery ACK occurs after the local notification is rendered.
5. Added remote-config fetch worker, bounded allowlisted schema, hash check, last-known-good persistence, pending receipt retry, local rollback and truthful `received` ACK. It does not claim `applied` before runtime integration.
6. Added OTA check worker, manifest validation and explicit user-triggered download entry point.
7. Hardened the existing APK downloader to compare APK signing certificate with the currently installed app, and optionally with the server-published certificate fingerprint.
8. Added matching FOSS flavor stubs so Firebase/Google SDK types do not leak into the FOSS source set.
9. Added source contract tests for the Android/backend integration boundaries.
10. Added canonical JSON hashing shared by Admin config draft/publish/rollback and Android config verification.
11. Hardened diagnostics and push consent epochs against stale heartbeat/revocation races; account switching now requires explicit disconnect.

## Current completion estimate (engineering scope, not a claim of production readiness)

- Identity + consent + device registration: **source implemented; external configuration and device tests pending**.
- FCM registration/rotation/revocation + client receipt: **source implemented; actual provider delivery not tested**.
- Remote Config transport/validation/LKG/receipt: **transport implemented; runtime application and automatic rollback trigger remain**.
- Remote command ACK: **backend lifecycle exists; Android currently truthfully acknowledges receipt; applied ACK awaits runtime application**.
- OTA: **manifest and signer verification path implemented; release metadata and device installation tests pending**.
- Production verification: **not complete** (Android Gradle build, Firebase Emulator, Play Integrity, FCM live delivery, real-device E2E, signed release and deployment not run).

## Exact external gates

- Firebase Console: add Android app `app.primetube` to existing project; retrieve Android App ID; configure Google Sign-In provider.
- OAuth: provide Web Client ID as `PRIME_TUBE_GOOGLE_WEB_CLIENT_ID`.
- Signing: provide SHA-256 certificate fingerprint for the actual release signing key; do not upload the keystore.
- App Check: enable/link Play Integrity and set `ANDROID_FIREBASE_APP_ID`; decide supported Play vs GitHub distribution verdict policy only after device testing.
- Netlify: set `ANDROID_INGESTION_ENABLED`, `ANDROID_APP_CHECK_REQUIRED`, `ANDROID_FIREBASE_APP_ID`; keep FCM dispatch disabled until token tests pass.
- Build environment: install dependencies / obtain Gradle 9.6.1 distribution; run `:app:assembleGithubRelease`, `:app:assembleFossRelease`, unit/instrumentation tests.
- Device QA: Google sign-in, revoke while online/offline, FID registration, config receive/apply/reject/rollback, FCM receive/ack, OTA hash/signature mismatch and user-approved installation.

## Known limitations to close next

1. Runtime application of `nav`, `maintenance`, and `featureFlags` Remote Config values is not wired to app navigation / feature gates. Until this is done, commands stay `received`, not `applied`.
2. Remote Config local rollback is exposed but no automatic health-check failure trigger is connected.
3. Admin OTA check/download is available through the Diagnostics workflow, but the final UI handoff to the existing installer state / install prompt needs end-to-end QA.
4. FCM token refresh and data-only message delivery are source-integrated but unverified with Firebase Console credentials and a real installation.
5. Play Integrity App Check can reject sideloaded GitHub builds depending on verdict policy; actual distribution channel must be chosen and tested.
6. Google sign-in requires the correct OAuth Web Client ID and Firebase provider setup.

## Verification to run

- `npm test`
- `npm run lint`
- `node --check netlify/functions/android-push-token.js`
- `./gradlew :app:assembleGithubRelease :app:assembleFossRelease`
- Android unit + instrumentation tests
- Firebase Emulator Auth/Firestore tests
- Physical device App Check + FCM + remote config + OTA tests

## Verification performed in this source round

- Admin Node suite: **184 total / 183 passed / 0 failed / 1 skipped** (Firebase Emulator test skipped because Emulator was not running).
- Admin lint: **77 JavaScript modules passed**.
- `node --check`: Android push-token endpoint, Android ingest endpoint and canonical JSON helper passed.
- Android source parser scan: **0 Kotlin syntax diagnostics** across modified source/test files. This is a parser scan only; unresolved Android/Firebase dependencies mean it is not a Kotlin/Gradle compile.
- Android Gradle compile attempted: `bash gradlew :app:compileGithubReleaseKotlin --offline`; wrapper attempted to fetch Gradle 9.6.1 and failed with `UnknownHostException: services.gradle.org`.
- Android XML manifests / strings parsed successfully; Gradle version catalog TOML parsed successfully.
- ZIP integrity and secret-file exclusion checked before handoff.

No Firebase/Netlify console settings or production deployment were changed by this source-only work.
