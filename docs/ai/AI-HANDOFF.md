# PRIME TUBE — AI / Developer Handoff Guide

This is the mandatory starting point for any AI coding assistant or new engineer continuing this repository. Read this file, `README.md`, `SECURITY.md`, `docs/phase-4-data-contract.md`, `docs/security/PHASE-2-SETUP.md`, and `docs/configuration/PHASE-3-CONFIGURATION-MODEL.md` before editing.

## Project identity and non-negotiable constraints

- Product: PRIME TUBE Admin Control Center, a separate React + Vite + JavaScript website deployed on Netlify.
- Existing Firebase project: `prime-tube-bd`; do not create a replacement project.
- Existing Android package ID: `app.primetube`; never change it.
- Do not rebuild, replace, delete or casually refactor the existing Android app. Android integration is a later minimal compatibility change only.
- Never regenerate, replace, upload to public Git, or expose the existing Android release keystore/signing identity.
- Never commit Firebase service-account JSON, private keys, ID tokens, passwords, VAPID private keys or `.env` secrets.
- Canonical account identity is Firebase Auth UID. Email/display name/avatar are mutable metadata and must never determine authorization or account merging.
- Do not invent live data, successful deployments, Firebase connections, Android acknowledgements or test results.

## How to work safely

1. Inspect the actual source and current Git diff before editing. Do not assume a previous chat summary describes the current tree.
2. Follow the exact collection names, fields, enum values, endpoints and permissions in `docs/phase-4-data-contract.md`.
3. Keep all privileged Firestore access in Netlify Functions using Firebase Admin SDK. Browser Firestore rules are default-deny.
4. Every privileged function must call `requireAdmin(event, '<permission>')` before reading or writing protected data.
5. Validate HTTP method, JSON body, IDs, enums, string lengths and numeric bounds. Use generic errors; do not return stack traces.
6. Use server timestamps. Audit sensitive reads and all mutations. Audit metadata must never contain message bodies, tokens, passwords, service-account fields, raw IP or unnecessary personal data.
7. For multi-document Firestore changes, prefer a Firestore batch/transaction so the state change and audit record commit together. Firebase Auth and Firestore are separate systems; document and reconcile partial failure explicitly.
8. Use pagination/capped reads. Never fetch an unbounded collection.
9. Treat user/device/crash/support data as sensitive. Minimize response projections. No raw IP, precise location, advertising ID or viewing history in Admin dashboards.
10. Configuration changes are drafts until server publication and Android `applied` acknowledgement exist. Never show green success before the Android client confirms `applied`.
11. Privacy export/deletion and retention deletion are not implemented by preview/queue endpoints. Do not silently turn them into destructive actions; require an approved workflow, legal hold and explicit authorization.
12. Preserve the project's existing UI style and responsive behavior. Keep technical labels consistent with the product.
13. Do not add dependencies without a clear reason. Update package manifests and lockfile when dependencies change.
14. When user requests defer testing, do not claim tests passed. Before production, run the full documented validation and report exact commands/results and any blockers.

## Current architecture map

- `src/main.jsx`: Admin UI shell, configuration modules and data views.
- `src/auth.jsx`: Firebase Google sign-in gate and authenticated session bootstrap.
- `src/lib/firebase.js`: browser Firebase app/auth configuration. Only `VITE_*` public Web App values belong here.
- `netlify/functions/lib/firebase-admin.js`: server-only Firebase Admin initialization, token verification, UID allowlist, role/permission matrix, response helper and audit helper.
- `netlify/functions/admin-*.js`: HTTP function handlers. Keep one domain/workflow per file.
- `firestore.rules`: browser client default-deny rules. Admin SDK bypasses these rules and therefore requires server checks.
- `docs/phase-4-data-contract.md`: normative database/API contract.
- `docs/security/PHASE-2-SETUP.md`: Firebase and Netlify setup.
- `docs/configuration/PHASE-3-CONFIGURATION-MODEL.md`: configuration policy and invariants.
- `docs/PRODUCTION-ROADMAP.md`: later phase boundaries.

## Environment variables

### Browser build-time (public; not secrets)
- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN` (for this project: `prime-tube-bd.firebaseapp.com`)
- `VITE_FIREBASE_PROJECT_ID` (must be `prime-tube-bd`)
- `VITE_FIREBASE_APP_ID` (existing Web App ID supplied in `.env.example`)
- `VITE_FIREBASE_MESSAGING_SENDER_ID` (project number)

### Netlify server-only
- `FIREBASE_PROJECT_ID=prime-tube-bd`
- `FIREBASE_SERVICE_ACCOUNT_JSON` (complete service-account JSON; Netlify environment only)
- `ADMIN_UID_ALLOWLIST` (comma-separated Firebase Auth UIDs; never emails)
- `ANDROID_INGESTION_ENABLED=true` (only after Android integration review)
- `ANDROID_APP_CHECK_REQUIRED=true`
- `ANDROID_FIREBASE_APP_ID` (exact registered Android Firebase App ID)

Do not use a `VITE_` prefix for any server secret. The `.env.example` contains placeholders/public values only.

## Adding a new API feature — required checklist

- [ ] Define purpose, threat model, data minimization and role permission.
- [ ] Add/extend exact schema in `docs/phase-4-data-contract.md`.
- [ ] Add permission to the central role matrix with least privilege.
- [ ] Implement Netlify Function with method check, token verification, role check, validation, bounded queries and generic errors.
- [ ] Audit sensitive reads and every mutation; keep metadata minimal.
- [ ] Update UI to show loading, empty, error and success states based only on server response.
- [ ] Update this guide, README and API catalogue.
- [ ] Add automated tests and run production build during final validation; do not claim results without running them.
- [ ] Verify deploy configuration, required indexes, environment variables and rollback plan.

## Commands

```bash
npm install
npm run dev
npm run test
npm run build
npm run preview
```

`npm run lint` runs `scripts/check-source.mjs` and syntax-checks all Netlify Function JavaScript modules; it is not a full ESLint/static-analysis suite. Do not describe it as ESLint. Production readiness also requires Firebase Console setup, Netlify secrets, Firestore indexes where needed, trusted Android ingestion, privacy/legal review and end-to-end testing. Production readiness also requires Firebase Console setup, Netlify secrets, Firestore indexes where needed, trusted Android ingestion, privacy/legal review and end-to-end testing.

## Known not-yet-connected items

- Firebase Web API key still must be supplied/configured in Netlify build environment.
- Firebase Google provider and authorized domains must be enabled in Console.
- A real initial Admin UID and service account must be configured securely in Netlify.
- Android telemetry ingestion gateway exists at `netlify/functions/android-ingest.js` but is disabled by default. It requires Firebase Auth + verified App Check + exact `ANDROID_FIREBASE_APP_ID`, explicit consent, idempotent event IDs and per-UID daily quota. Android client integration is partial: the first Phase 4 increment adds FID-based, consent-gated device registration/heartbeat and server-side consent revocation; Auth sign-in, FCM, remote-config application, OTA and end-to-end verification remain pending.
- Privacy requests are queued, not fulfilled. Retention endpoint is preview-only.
- No production deployment or live data has been verified by this repository snapshot.


## Current continuation note (2026-11-18)

The backend ingestion gateway remains disabled by default. Read `docs/PHASE-5-ANDROID-INGESTION.md`, `docs/PHASE-5-CONFIGURATION-CHECKLIST.md` and `docs/PHASE-4-ANDROID-ADMIN-BRIDGE.md` before changing it. The actual Android app now contains the first FID-based, consent-gated presence integration and server-side consent epoch/revocation protection. Do not infer Firebase Auth from local profiles; do not send telemetry without explicit revocable consent; do not add service-account secrets to Android. Firebase Android app registration and a real Firebase Auth sign-in flow are still absent. Keep the overall Android integration incomplete until remote-config application/rollback, FCM lifecycle, OTA verification, command acknowledgements and real-device tests are implemented.

The prior Auth hardening patch is now merged into `src/auth.jsx` and `src/styles.css`; preserve its stale-response protection, server UID consistency check, login busy guard and safe sign-out handling.

## Phase 6 continuation note (2026-11-18)

Phase 6 backend hardening has started. Review `docs/PHASE-6-NOTIFICATIONS-RELEASES.md`. Notification API remains draft-only; release API remains metadata-only; remote config remains `published_pending_android`. Never show a sent/published/applied state without a trusted receipt from the actual target. `admin-config-publish.js` uses a Firestore transaction with expected-version checking and config-hash idempotency. `admin-releases.js` and `admin-notifications.js` use bounded JSON parsing and atomic audit writes. Continue with explicit UI states and then durable dispatch/verification pipelines; do not bypass the missing Android integration gates.


## Phase 7 readiness follow-up (2026-11-18)
- `netlify/functions/lib/phase7-readiness.js` is the pure readiness policy source; extend it with tests before changing gates.
- `admin-system-readiness.js` is authenticated and returns booleans/blocker keys only. Do not expose environment values.
- Security Center in `src/main.jsx` renders the endpoint report. Keep API failures and unknown states non-green.
- Manual gates must remain false until evidence from real Firestore, Android, FCM, signing, backup/restore, monitoring and deployment verification exists.
- Latest verified checks for this source slice: 27 `node --test` tests and 23 server-module syntax checks. Vite build remains unverified because dependency installation timed out.

## Phase 7 UX and 100–500 user continuation (2026-11-18)

- Read `docs/PHASE-7-500-USER-QUALITY-ROADMAP.md` before adding features. Optimize for bounded operations and complete workflows, not feature count.
- `src/lib/admin-navigation.js` is the central admin route/quick-action registry. Keep every sidebar route registered and add a route test when introducing a module. Unknown routes must not become blank screens.
- `src/main.jsx` now has Ctrl/Cmd+K command palette, Escape dismissal, mobile dock and explicit module classification. Quick actions are navigation shortcuts unless they invoke a real protected server action.
- `admin-users.js` uses a bounded 50-row cursor page ordered by `lastSeenAt` and document ID; the composite index is declared in `firestore.indexes.json` and referenced from `firebase.json`. Deploy reviewed indexes with the Firebase CLI before enabling this query in production. Preserve cursor validation and add equivalent stable pagination before allowing other growing lists to exceed one page.
- `admin-administrators.js` is read-only and requires `admins:read`; it intentionally omits emails and credentials.
- `Audit Logs` uses `admin-audit`. Do not add audit metadata containing message bodies, credentials or unnecessary PII.
- Keep responsive CSS touch-first and reduced-motion aware. Verify 320–1440px widths and keyboard access in a real browser before release.
- Do not claim the 100–500 target is load-tested. Add a realistic 5x expected peak load test and review Firestore/function costs before capacity certification.

## Latest continuation — Phase 2 / Phase 3 foundation

Start from the current project tree, not older ZIPs. Phase 2/3 source update adds modular lazy-loaded views and components, user search/index backfill, ban/unban, refresh-token force logout, application roles, super-admin-only permanent deletion, cursor pagination for Devices/Support/Crashes/Audit, heartbeat presence and App Check-protected remote-config acknowledgements.

Key files:
- `src/views/{UsersView,AnalyticsView,SupportView,ControlView,DataModule,DataWorkspaceView}.jsx`
- `src/components/{ConfirmDialog,PaginationControls,ToastViewport}.jsx`
- `netlify/functions/admin-user-search.js`, `admin-user-index.js`, `admin-user-force-logout.js`, `admin-user-role.js`, `admin-user-delete.js`
- `netlify/functions/android-config.js`, `android-remote-ack.js`, `admin-config-state.js`, `admin-remote-sync.js`
- `netlify/functions/lib/{collection-pagination,search-pagination}.js`
- `docs/PHASE-2-USER-MANAGEMENT.md`, `docs/PHASE-3-ANDROID-SYNC-AND-PRESENCE.md`

Before production: deploy `firestore.indexes.json`; run user search index backfill as super_admin; configure App Check and keep ingestion disabled until Android integration is shipped; verify Android heartbeats/config acknowledgement; test user deletion against every newly added user-owned collection; perform Firebase Emulator and browser tests. Do not claim production readiness or universal OTA application based on this Admin-only source update.
