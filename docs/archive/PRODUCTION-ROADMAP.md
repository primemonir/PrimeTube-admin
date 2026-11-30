# PRIME TUBE — Seven-Phase Production Roadmap

This roadmap preserves the agreed sequence. A phase's source foundation does not mean its external Firebase/Netlify/Android integration is live.

## Phase 1 — Foundation & Architecture
- Separate React + Vite Admin Website, Netlify deployment structure, reusable UI foundation and documentation.
- Existing Android application remains separate and untouched.

## Phase 2 — Authentication & Security Backend
- Firebase Auth Google sign-in, UID-based Admin allowlist, server-side RBAC, Firebase Admin SDK, default-deny Firestore rules and audit foundation.
- Requires Firebase Console and Netlify secret configuration before live operation.

## Phase 3 — Admin Control Center & Configuration
- App Settings, Navigation Studio, Branding Studio, Feature Flags, Maintenance Mode and Configuration History.
- Current settings are local drafts; publication/Android acknowledgement is not enabled.

## Phase 4 — Analytics, Users, Devices, Crashes & Support
- Protected read APIs and minimized data contracts for daily analytics, users, app-scoped devices, crash/ANR reports and support tickets.
- User status update, support detail/reply, crash detail/status, privacy request queue and retention preview workflows.
- Trusted Android ingestion, populated live collections, privacy export/deletion fulfilment and destructive retention jobs remain gated by Phase 5 integration, Firebase/Netlify setup and legal/privacy approval.

## Phase 5 — Android App Integration
- Inspect the actual Android source and add the smallest compatible Firebase/telemetry/remote-config integration.
- Admin backend ingestion gateway foundation is implemented but disabled by default; see `docs/PHASE-5-ANDROID-INGESTION.md`.
- Preserve `applicationId` `app.primetube`, all existing app features and release signing identity.
- Add authenticated telemetry ingestion, consent controls, config validation and command acknowledgement (`received`, `applied`, `rejected`, `expired`).

## Phase 6 — Notifications & Release Management
- FCM and PWA Web Push, durable inbox, deduplication, expiry, retries and delivery receipts.
- APK upload, SHA-256 and signing-certificate verification, staged rollout, pause and rollback.

## Phase 7 — AI Automation, Testing & Production Launch
- Server-side anomaly detection and approval-gated automation with dry-run, rate limits and audit logs.
- Full functional, security, privacy, integration, performance, browser and Android compatibility validation.
- Production deployment, monitoring, incident response and backup/restore readiness.

## Release gates

- Never call a local draft a published setting.
- Never call a dispatched command applied without Android acknowledgement.
- Never show live analytics from illustrative/sample values.
- Never enable privacy deletion or retention deletion before approval, legal holds and recovery controls exist.
- Never claim production readiness without actual tests, external configuration and deployment verification.


## Additional source foundations (2026-11-18)
- Phase 5: Android integration contract and preservation checklist documented; a consented, App Check-verified, idempotent and quota-limited ingestion gateway has been added behind disabled-by-default flags. Android client implementation remains pending.
- Phase 6: Added permission-gated remote-config publication endpoint (reports `published_pending_android`), notification campaign draft endpoint (never dispatches), and release metadata draft endpoint (never uploads or publishes APKs).
- Phase 7: Added human-approval governance, strict server readiness policy, Security Center UI, and automated quality gates. Full integration/security audit, browser build, AI approval workflow and launch verification remain pending.


## Enterprise state-machine implementation update (2026-11-18)

### Remote command lifecycle
- Persisted backend Draft records are created by `admin-config-draft` and remain non-executable/non-deliverable.
- Publication changes the command to `published` only after the Firestore transaction commits; the Android side is separately `pending`.
- Authenticated Android fetch records a per-UID/device receipt and changes the Android state to `received`.
- `confirmed` is only reached after enough Android `applied` acknowledgements; a rejection, expiry or pre-fetch cancellation remains distinct.
- `admin-remote-sync` exposes backend and Android states separately and can cancel only commands that have not yet been received.
- The UI has a Remote Commands workspace and labels the evidence boundary for each state.

### FCM delivery lifecycle
- Campaign creation is `draft`; dispatch first creates durable recipient queue records.
- Recipient delivery states are `queued`, `sent_to_fcm`, `accepted_by_fcm`, `delivered`, `failed` and `expired`.
- FCM provider success is only `accepted_by_fcm`; only an authenticated Android client receipt can mark a recipient `delivered`.
- Provider-disabled or tokenless campaigns remain `queued`; no delivery success is fabricated.
- Dispatch uses a short transactional lease to prevent concurrent duplicate sends. Audience targeting is fail-closed; the `testers` audience requires an explicit `isTester` device marker.
- Live FCM still requires the Android app to register and rotate FCM tokens securely and to send authenticated client receipts. The existing Android source has not yet been integrated with FCM.

### Android Integration Kit
- Replaced the monolithic bridge with four Kotlin modules: HeartbeatSender, RemoteConfigClient, ConfigAcknowledgement and ForceLogoutListener.
- Added Firebase Setup, App Check, Android Permissions and Privacy Consent guides.
- The kit is a source template only. It has not been compiled against the existing Android Gradle project or installed in a production APK.

### AI Governance
- Added a read-only AI Recommendations workspace backed by `aiRecommendations`.
- Admins can record approve/reject decisions with audit entries. An approval never executes the proposal; API responses persist `autoExecute=false` and `executionStatus=not_authorized`.
- No AI recommendation producer is connected in this source package; the UI shows an honest empty state until recommendations are written by an approved producer.
