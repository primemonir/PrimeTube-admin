# Phase 6 — Notifications and release management

## Server foundations added
- `admin-notifications`: permission-gated campaign listing and draft creation only. It never dispatches FCM or Web Push.
- `admin-releases`: permission-gated release metadata registration. It validates package ID, semantic version, HTTPS URL, APK SHA-256, signing certificate SHA-256 and rollout percentage. It never uploads, verifies, publishes or distributes an APK.
- Both endpoints write audit records and return explicit non-dispatch/non-publish statuses.

## Still required before production use
- FCM service configuration, Android token registration, token rotation and invalid-token cleanup.
- Web Push VAPID configuration, service-worker subscription lifecycle and permission UX.
- Durable delivery jobs, deduplication keys, TTL/expiry, retries, per-recipient receipts and cancellation.
- APK upload to controlled storage, server-side hash calculation, certificate verification against the preserved release certificate, staged rollout, pause and rollback.
- Android client update/notification handling and end-to-end acknowledgement.

Never mark a campaign as sent or a release as published from a draft record.

## Phase 6 hardening update (2026-11-18)

- Added bounded JSON request parsing for release and notification write endpoints; malformed/non-object/oversized bodies now fail with HTTP 400 instead of falling through as generic server errors.
- Release download URLs must use public HTTPS hosts, contain no embedded credentials, avoid local/private IP hosts, and use the default HTTPS port.
- Duplicate `app.primetube` version registrations are rejected; release metadata and its audit record are committed in one transaction.
- Notification campaign creation and its audit record are committed atomically in one Firestore batch.
- Remote-config publication now uses a Firestore transaction to prevent two concurrent publishers from silently overwriting the same version. It also rejects reuse of an idempotency request ID with a different config hash and validates `expectedVersion`.
- These are backend source hardening changes. They do not implement FCM delivery, APK signature verification, Android config application, or deployment.

## Verified response semantics

- Notification creation returns `status: draft` and `delivery: not_dispatched`.
- Release registration returns `status: draft_pending_verification`; APK signature verification and distribution have not occurred.
- Remote config publication returns `published_pending_android`; it is not an Android `applied` acknowledgement.

## Remaining implementation sequence

1. Build the Release Manager UI against the metadata-only API, with explicit draft/pending states and no fake publish action.
2. Build the Notifications UI as a draft composer/list; keep dispatch controls disabled until FCM/Web Push and recipient receipt pipelines exist.
3. Add durable job/recipient models, idempotency, expiry, retry/backoff, cancellation and delivery receipts before any dispatch endpoint.
4. Add APK upload to controlled storage and server-side verification of APK SHA-256 and signing certificate against the preserved release identity. Never accept a client-provided hash as proof of integrity.
5. Integrate Android update/notification handlers and explicit command/config acknowledgements.

## Admin UI progress

- Release Manager / Build History now loads the protected release metadata API, registers a draft, and labels it `draft_pending_verification`. It explicitly warns that user-entered hashes are not APK verification.
- Announcements now loads and creates notification drafts, and displays `not_dispatched`. There is intentionally no Send/Schedule button.
- UI errors are surfaced without converting them into success states. The modules do not create sample rows.


## Phase 6 reliability hardening update (2026-11-18)

- Release metadata now uses a deterministic SHA-256 document key derived from the fixed package ID and strict SemVer version. This prevents two concurrent requests from registering the same version under separate document IDs. A legacy query also detects prior randomly keyed records.
- SemVer validation rejects leading-zero numeric components and invalid numeric prerelease identifiers.
- Notification draft creation now requires a bounded idempotency request ID. The request ID becomes the campaign document key; retries with the same content return the existing draft, while reuse with different content returns HTTP 409.
- The Announcements UI retains the same request ID after a failed network attempt and rotates it only after the server confirms draft creation. This prevents a user retry from creating duplicate campaigns.
- Added focused unit tests for strict release metadata validation, notification audience/content limits and idempotency payload hashing.

## Final Phase 6 boundary

The Admin source now contains the protected release metadata workflow, protected notification draft workflow, remote-config version publishing, strict input validation, duplicate/retry protection, audit writes and explicit non-success delivery states. This is the complete safe Admin-side Phase 6 foundation.

The following live operations remain intentionally unavailable because their prerequisites are not present or verified: FCM/Web Push dispatch, device token lifecycle, recipient targeting, delivery receipts, APK file upload, server-computed APK digest, signature verification against the preserved production certificate, staged rollout/rollback, and Android-side update/config/notification acknowledgement. These require Android client changes, Firebase/Netlify configuration, the actual preserved signing certificate fingerprint and controlled integration testing. Do not enable or simulate these actions before those prerequisites exist.


## Enterprise state-machine update — 2026-11-18 (supersedes earlier draft-only dispatch notes)

### Remote commands
- `admin-config-draft` persists a backend Draft and audit event.
- `admin-config-publish` transitions that draft to `backendState=published` and `androidState=pending` only after the Firestore transaction succeeds.
- `android-config` records a per-UID/device fetch receipt and moves Android state to `received`.
- `android-remote-ack` accepts `received`, `applied` and `rejected`; only enough `applied` acknowledgements produce `confirmed`.
- Expiry and cancellation are explicit states. Cancellation is rejected after Android has received the command.
- `admin-remote-sync` exposes both state dimensions and supports guarded cancellation.

### FCM
- `admin-notification-dispatch` creates durable recipient records and uses a transaction lease to prevent concurrent duplicate sends.
- If `FCM_DISPATCH_ENABLED` is false or there are no eligible registered tokens, the campaign and recipients remain `queued`.
- When enabled and tokens exist, the backend records `sent_to_fcm` before calling Firebase Admin Messaging. A successful provider response becomes `accepted_by_fcm`; a provider error becomes `failed`.
- Only an authenticated Android client receipt can transition an accepted recipient to `delivered` or client-side `failed`. Campaign/recipient expiry is explicit.
- The `testers` audience requires `devices.isTester=true`; `active_30d` uses last-seen data; `all` still requires notification permission and a valid token.

### Remaining production gates
- The existing Android app still does not register/rotate FCM tokens or send notification receipts; therefore normal fresh installations will not be eligible for FCM dispatch yet.
- Provider credentials/configuration, opt-out and audience policy, managed rate limits, retries/dead-letter handling and end-to-end delivery must be verified before enabling `FCM_DISPATCH_ENABLED`.
- Web Push, APK binary upload/signature verification and production rollout remain separate incomplete work.
