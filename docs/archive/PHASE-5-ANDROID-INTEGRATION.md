# Legacy Phase 5 — Android integration contract

> Roadmap note: the earlier seven-stage plan called Android Integration “Phase 5”. The current five-phase master roadmap folds this scope into **Phase 4 — Android Integration, Remote Operations & Intelligence**. This file is retained for historical checklist continuity.

## Preservation constraints
- Keep `applicationId` as `app.primetube` and namespace `io.github.aedev.flow`.
- Do not replace, regenerate, export, or copy the existing release keystore.
- Keep existing navigation features and all current app functionality.
- No Firebase Admin credential may be included in the Android APK.

## Current implementation status
The actual Android source now includes the first Phase 4 increment:
1. Github-release-only Firebase Android client dependencies (BoM 35.2.0): Auth, Installations and Play Integrity App Check.
2. Named Firebase app bootstrap driven by build-environment properties; no `google-services.json` or private credential is committed.
3. FID-based device identity, explicit diagnostics consent UI, network-constrained WorkManager registration/heartbeat, and server-side consent revocation.
4. Consent epochs prevent stale in-flight heartbeats from re-enabling a revoked installation and prevent an old revocation from cancelling a later opt-in.
5. FOSS, debug and nightly variants do not initialize or bundle the Admin bridge runtime.

## Remaining Android work
1. Register the Android app in the existing Firebase project and configure SHA-256 signing fingerprints, Play Integrity and Netlify `ANDROID_FIREBASE_APP_ID`.
2. Implement a real Firebase Authentication sign-in flow. Local DataStore profiles must never be treated as Firebase identities. The diagnostics consent switch remains unavailable until this exists.
3. Fetch/apply versioned remote configuration over authenticated transport; validate schema, app version, expiry and mandatory tabs; persist last-known-good config and roll back invalid/expired config.
4. Implement remote command acknowledgements (`received`, `applied`, `rejected`) only after the actual Android-side operation succeeds.
5. Implement FCM token lifecycle, token rotation, message receipt and notification delivery acknowledgements.
6. Implement OTA check/download/signature verification and user-approved installation; never silently install an APK.
7. Add Crashlytics only after privacy disclosure and opt-in/consent requirements are settled.
8. Run Gradle compile, unit/instrumentation tests, Firebase Emulator, Play Integrity/App Check, and real-device end-to-end tests.

## Server configuration gate
See [`PHASE-5-CONFIGURATION-CHECKLIST.md`](./PHASE-5-CONFIGURATION-CHECKLIST.md) for Firebase Android registration, App Check, least-privilege IAM, Firestore TTL policies, controlled rollout and verification steps. Android ingestion remains fail-closed until the client and external prerequisites are verified.

## Modular client kit
`android-client/` contains a reusable template aligned with the current server contract. The actual app integration and template are separate; do not assume that every template feature (remote config, FCM, OTA or command ACK) is already wired into the app.
