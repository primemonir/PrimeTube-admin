# PRIME TUBE Android Admin Integration Kit

This directory contains a modular Android client template. It is not yet wired into the production Android app.

## Kotlin modules

- `HeartbeatSender.kt` — explicit-consent device registration, session start, heartbeat and server-side consent revocation.
- `InstallationIdentity.kt` — Firebase Installation ID (FID) shared by registration, config and command acknowledgement.
- `RemoteConfigClient.kt` — authenticated fetch, schema checks, apply callback and last-known-good persistence.
- `ConfigAcknowledgement.kt` — explicit `received`, `applied` and `rejected` command acknowledgement.
- `ForceLogoutListener.kt` — handles revoked/invalid Firebase sessions after server 401 responses.

The shared authenticated HTTPS transport is an internal helper in `HeartbeatSender.kt`.

## Required setup guides

1. `FIREBASE-SETUP.md`
2. `APP-CHECK.md`
3. `ANDROID-PERMISSIONS.md`
4. `PRIVACY-CONSENT.md`

## State contract

Remote command: backend accepted (`published`) → waiting for Android (`pending`) → fetched (`received`) → Android `confirmed` only after `applied`; otherwise `rejected`, `timed_out` or `cancelled`.

FCM: `queued` → `sent_to_fcm` → `accepted_by_fcm` → client receipt `delivered` or `failed`; any non-terminal delivery can expire. The Android FCM token registration and receipt receiver still need to be wired into the actual Android app before live delivery is enabled. Every ingestion event must include the same consent epoch for that opt-in cycle; a new opt-in after an unconfirmed revoke must create a fresh epoch.

## Integration cautions

- Keep `applicationId` `app.primetube`, all existing app features and the existing release signing identity.
- Do not replace the app's local profile model with Firebase Auth identities.
- Never embed Service Account JSON or Firebase Admin credentials in the APK.
- The Netlify endpoints remain disabled until Firebase Android registration, App Check, diagnostics consent, device registration and end-to-end testing are complete.
