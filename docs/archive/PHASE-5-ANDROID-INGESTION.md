# Phase 5 — Android ingestion gateway (Admin backend slice)

**Status:** Backend endpoint and validation tests implemented. The current Android source includes a first, consent-gated FID registration/heartbeat increment; Firebase Auth sign-in and live integration remain unverified.

## Endpoint

`POST /.netlify/functions/android-ingest`

The endpoint is deliberately disabled unless both server environment variables are explicitly set:

- `ANDROID_INGESTION_ENABLED=true`
- `ANDROID_APP_CHECK_REQUIRED=true`
- `ANDROID_FIREBASE_APP_ID=<exact Android Firebase App ID>`

It requires:

- Firebase Authentication ID token in `Authorization: Bearer ...` (revocation checked)
- Firebase App Check token in `X-Firebase-AppCheck`
- `Content-Type: application/json`
- Explicit `consent: true` for registration/heartbeat, or `consent: false` only for `consent_revoked`

A valid event body contains only `platform=android`, app version, Firebase Installation ID (FID), random event ID, a per-opt-in `consentEpoch`, event type (`device_register`, `session_start`, `heartbeat` or `consent_revoked`), explicit consent state and push permission state. It does not accept location, advertising ID, watch history, raw logs, email, phone, or arbitrary metadata.

## Safety controls

- Feature flag is off by default; App Check must be explicitly enforced.
- Request body is limited to 16 KiB.
- Firebase ID token revocation is checked.
- App Check token is verified server-side.
- Event IDs are idempotent per Firebase UID.
- Per-UID daily telemetry quota is capped at 2,000 events using a Firestore transaction; consent revocation bypasses this quota so opt-out cannot be blocked.
- Device identity is scoped to the app and Firebase UID; the Android client uses Firebase Installation ID (FID), never hardware identifiers. An explicit `consent_revoked` event sets `consentedDiagnostics=false` server-side and prevents further remote-config fetch/ack operations.
- Consent epochs prevent an old in-flight heartbeat from re-enabling a revoked opt-in and prevent a delayed old revocation from cancelling a later opt-in.
- Device records contain only FID, app version, last-seen time, push permission, installation state, consent epoch and diagnostics-consent state.
- Daily analytics are aggregates; active users are deduplicated per UID per UTC day.
- Errors do not return stack traces or Firestore internals.

## Firestore collections written

- `ingestionEvents/{uid}_{eventId}` — idempotency records, `expiresAt` 7 days
- `ingestionQuotas/{uid}_{YYYY-MM-DD}` — per-user daily quota, `expiresAt` 2 days
- `analyticsDailyUsers/{YYYY-MM-DD}_{uid}` — daily active-user deduplication, `expiresAt` 400 days
- `devices/{uid}_{deviceId}` — minimized device record
- `analyticsDaily/{YYYY-MM-DD}` — daily `sessions` and `activeUsers` aggregates
- `users/{uid}` — app version and last seen only

**TTL is not automatic.** Configure Firestore Time-to-Live policies for `expiresAt` on `ingestionEvents`, `ingestionQuotas`, and `analyticsDailyUsers` before enabling ingestion. Until TTL is configured, expired documents remain stored. TTL deletion is asynchronous.

## Android client requirements before enabling

1. Register the Android app in the existing Firebase project with the exact package `app.primetube`.
2. Integrate Firebase Auth only with a real authenticated account. Existing local profiles are not Firebase identities.
3. Integrate Firebase App Check with Play Integrity; monitor valid traffic before enforcing in production.
4. Obtain user consent before sending diagnostics; do not silently infer consent.
5. Use Firebase Installation ID (FID) as the app-scoped identifier and a cryptographically random event UUID/consent epoch; never use IMEI, Android ID, advertising ID or serial number.
6. Send only the documented payload and retry with the same event ID on transient network failure.
7. Do not ship any service-account credential in the APK.

## Important limitations

- This is an ingestion gateway slice plus the first Android bridge increment, not completed Android integration.
- The endpoint is not safe to enable until Firebase Auth, App Check, Firestore indexes/TTL, IAM and privacy disclosures are configured and verified.
- The daily quota is per authenticated UID, not a global IP-based abuse control. App Check and Firebase Auth are mandatory; add a managed edge rate limiter before broad public rollout.
- No crash logs, ANR traces, user viewing history or notification tokens are accepted.
- No live Android device will appear until a compatible client is released and sends valid events.
