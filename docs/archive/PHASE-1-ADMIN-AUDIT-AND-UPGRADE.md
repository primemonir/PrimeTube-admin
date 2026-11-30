# Prime Tube Admin — Audit & Upgrade Phase 1

Date: 2026-11-18

## Scope

This phase upgrades the existing Admin UI without replacing the React/Vite/Firebase/Netlify architecture or pretending unavailable Android integrations exist. Existing navigation, authentication, server permission checks, audit records, pagination, release drafts, notification drafts, and readiness gates are preserved.

## Verified current capabilities

| Area | Current behavior | Boundary |
|---|---|---|
| Admin sign-in | Firebase Auth + server-side UID/role checks | Requires Firebase/Netlify secrets and deployment to operate live |
| User listing | Firestore-backed, bounded 50-row cursor pagination | Search/filter/export in this UI applies to the loaded page, not every user in Firestore |
| Ban/unban | Updates Firebase Auth `disabled` and Firestore user status; audit record | Cross-service partial failure requires operator reconciliation; not a hard delete |
| Force logout | Not implemented | Requires session/revocation strategy and Android token refresh handling |
| Role changes | Not implemented for ordinary app users | Must define app-role claims/schema separately from Admin RBAC |
| Account deletion | Not implemented | Requires approved privacy workflow, dependency cleanup, retention policy and irreversible-action controls |
| IP / live session / login history | Not collected by the current Android client | Do not infer or fabricate; IP collection needs privacy/legal review |
| App version / last seen | Available only when trusted Android ingestion is connected | Android ingestion remains disabled by default |
| Analytics | Reads server aggregates if present | No telemetry aggregation scheduler/client integration is active |
| OTA / feature flags | Versioned remote config can be stored as `published_pending_android` | No Android fetch/cache/rollback/applied acknowledgement yet |
| Maintenance mode | Draft configuration only until published and acknowledged | No verified kill-switch on installed clients yet |
| Broadcast notifications | Server-side draft creation/listing | No FCM dispatch, token lifecycle, delivery receipts or retries |
| Releases | Release metadata draft registration | No APK upload, signing verification, distribution or staged rollout |
| Crash/support | Protected server data workflows | Depends on Android crash/support submissions and deployed backend |

## UI improvements in this phase

- Replaced the inline notice with an accessible, auto-dismissing toast; errors and successful server confirmations have distinct visual states.
- Added an explicit confirmation dialog before ban/unban; the server action still executes only after confirmation and reports success only after the endpoint confirms it.
- Added current-page user search across UID, display name and app version.
- Added current-page filters for Active, Disabled/Banned and recently active within five minutes. “Recently active” is a UI heuristic over `lastSeenAt`, not a server-confirmed session count.
- Added one-click copy for Firebase UID.
- Added CSV and JSON export for the currently loaded/filtered page only; exports do not fetch or silently dump the full user database.
- Added skeleton loading rows and improved no-match state.
- Added responsive layouts for the toolbar, toast and confirmation dialog; reduced-motion preferences are respected.

## Security / correctness notes

- The current user list API returns only UID, display name, status, creation/last-seen timestamps and app version. It does not return IP address, email, phone, raw auth tokens or device fingerprint.
- Firebase Auth `disabled` prevents future sign-in/token refresh but does not guarantee immediate invalidation of every already-issued client token. Sensitive APIs must continue verifying revocation and checking account status.
- “Recently active” is not a true online-presence service. A reliable online count needs client heartbeats, TTL/expiry, server aggregation and a defined timeout policy.
- CSV/JSON export is intentionally page-scoped and should be treated as personal data. Restrict export permissions before broad admin access.
- Browser-local configuration drafts remain local-only; server-published config and Android-applied config are different states.

## Next phases (ranked)

1. **Phase 2 — Admin UX & API contracts:** server-side search/filter cursors; consistent action modal framework; RBAC matrix for every operation; idempotency and audit coverage; user-role model definition.
2. **Phase 3 — Android identity & presence:** Firebase Android app registration, Auth identity, consent UI, App Check, heartbeat/session model, app version/device registration and privacy notice.
3. **Phase 4 — Remote control acknowledgement:** Android remote-config fetch/cache/expiry/rollback; maintenance and feature-flag enforcement; command IDs and applied/rejected/timeout acknowledgements.
4. **Phase 5 — Push delivery:** FCM token lifecycle, consent/opt-out, audience resolution, dispatch worker, retries, deduplication and delivery receipts.
5. **Phase 6 — OTA & destructive workflows:** signed APK upload verification against the preserved release certificate, staged rollout/rollback, force-update policy, approved account deletion and privacy fulfilment.
6. **Phase 7 — Production validation:** Firebase Emulator + integration tests, browser/mobile matrix, dependency/security audit, load tests at 100/500 users, backup/restore drill, monitoring and deployment evidence.

## Verification in this phase

- Node unit suite: run with `npm test`.
- Server module syntax checks: run with `npm run lint`.
- JSX parse: TypeScript transpile parser check.
- Production Vite build and visual browser/device tests must still be run after dependencies are installed. No Firebase/Netlify deployment or live Android integration is claimed by this document.
- Added a persisted dark/light appearance toggle. This is an Admin UI preference only and does not change Android app theme settings.
