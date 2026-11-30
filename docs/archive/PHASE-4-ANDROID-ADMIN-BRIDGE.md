# Phase 4 — Android Admin Bridge (Increment 1)

## Implemented
- Added an optional named Firebase app bootstrap using build-environment values. It does not require committing `google-services.json`.
- Added Firebase Auth, Installations and Play Integrity App Check client SDKs (Firebase BoM 35.2.0).
- Added a diagnostics-consent control in Settings → Diagnostics. The control is disabled until the Admin bridge is enabled in a non-debug build, the Android Firebase app config is present, and a Firebase-authenticated user exists.
- Added a network-constrained WorkManager device registration/heartbeat worker (15-minute minimum cadence; backend uses a 30-minute presence freshness window). It uses Firebase Installation ID (FID), never hardware identifiers.
- Added server-side `consent_revoked` handling that immediately marks the device `consentedDiagnostics=false`, clears online status and sets installation state to `consent_revoked`.
- No worker is scheduled by default. No telemetry is sent without explicit consent, Firebase Auth identity, App Check token and configured API host.

## Data minimization
Only the FID, authenticated Firebase UID (from the verified bearer token), app version, event ID, consent epoch, event type, consent state and push-permission placeholder are sent. Watch history, search history, precise location, crash logs, media and local profile contents are not sent.

## Build configuration
Set these Gradle properties or environment variables in a protected build environment:
- `primeTubeAdminBridgeEnabled=true` / `PRIME_TUBE_ADMIN_BRIDGE_ENABLED=true`
- `primeTubeFirebaseApiKey` / `PRIME_TUBE_FIREBASE_API_KEY`
- `primeTubeFirebaseAppId` / `PRIME_TUBE_FIREBASE_APP_ID` (Android App ID, not Web App ID)
- `primeTubeFirebaseProjectId` / `PRIME_TUBE_FIREBASE_PROJECT_ID`
- `primeTubeFirebaseSenderId` / `PRIME_TUBE_FIREBASE_SENDER_ID`
- `primeTubeAdminApiBaseUrl` / `PRIME_TUBE_ADMIN_API_BASE_URL` (must remain `https://primetube-admin.netlify.app`)

Firebase libraries and bridge runtime are included only in the `githubRelease` flavor; FOSS, debug and nightly variants remain bridge-disabled. The app must be registered in the existing Firebase project with package `app.primetube`; configure SHA-256 signing fingerprints, Firebase Authentication provider, Play Integrity App Check and the Android App ID in Netlify. For GitHub/outside-Play distribution, configure App Check advanced settings to not require `PLAY_RECOGNIZED` or `LICENSED`, and choose an appropriate device-integrity threshold; otherwise sideloaded users can be rejected. Link the same Firebase/Google Cloud project to the Play Integrity API in Play Console. See the official Firebase Play Integrity setup guidance. Do not reuse the Web App ID. The Firebase API key is public client configuration, but restrict it to the Android package and signing certificates.

## Current integration gates
- The supplied Android project has no existing Firebase Auth sign-in flow. The new switch intentionally remains disabled until a real Firebase-authenticated account is available; local DataStore profiles are not identities.
- Firebase Android app registration / Android App ID / signing certificate fingerprints are not supplied in the source archive.
- App Check Play Integrity requires Firebase and Play Console configuration; debug builds deliberately do not initialize this bridge.
- Remote configuration application, FCM token lifecycle and client delivery receipts, OTA package download/signature verification, and end-to-end device testing are subsequent Phase 4 increments.
- The existing package ID, namespace, versionCode, versionName, navigation and release signing configuration were not changed.
