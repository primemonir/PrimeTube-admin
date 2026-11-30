# Phase 7 — AI governance, quality gates and production readiness

Updated: 2026-11-18

## Implemented in this source slice

### 1. AI recommendation safety contract
- `netlify/functions/lib/phase7-governance.js` validates recommendation identity, action identifier, evidence window, confidence (0–1), impact, expiry (maximum seven days), dry-run status and required approver.
- Every accepted proposal is marked `approvalRequired: true`, `autoExecute: false`, `executionStatus: not_authorized`.
- Destructive/high-impact action classes are rejected from the generic AI proposal path.
- Operational data redaction removes credential, token, email, phone, IP and device identifier fields recursively and bounds object/array depth and size.
- This is a policy/validation primitive, not a connected AI agent, model integration, approval UI or execution engine.

### 2. Read-only server readiness endpoint
- `GET /.netlify/functions/admin-system-readiness`
- Requires a valid Firebase ID token and `dashboard:read` permission.
- Reports boolean configuration/integration checks only; never returns service-account content, API keys, tokens or environment values.
- Explicitly reports FCM provider, Android client integration and production deployment as unverified/false until those integrations are actually built and tested.
- `productionReady` remains false while any required gate is unresolved.

### 3. Browser security headers
- Adds a restrictive Content Security Policy, Cross-Origin-Opener-Policy compatible with Google sign-in popups, Cross-Origin-Resource-Policy and X-Permitted-Cross-Domain-Policies.
- Existing HSTS, frame denial, MIME sniffing protection, referrer and permissions policies are retained.
- CSP must be verified against the deployed Firebase Auth popup/redirect flow and every external asset before production enforcement; adjust only for documented required origins, never by adding `unsafe-eval` or broad wildcards.

### 4. Continuous quality workflow
- `.github/workflows/quality-gates.yml` runs on pull requests and pushes to `main`/`master`.
- Uses Node 20, runs `npm test`, checks every Netlify Function JavaScript module, and runs the Vite production build.
- Workflow is source only until pushed to the connected GitHub repository and observed passing there.

## Production release checklist — hard blockers

1. **Identity/configuration:** Create a least-privilege Firebase service account; set server-only Netlify secrets; configure actual Admin UID/RBAC; verify Firebase Auth authorized domains and account recovery.
2. **Firestore:** Confirm existing database ID/region and existing data before any rules/index/TTL changes. Validate default-deny client rules in Firebase Emulator. Configure TTL only after checking collection fields and retention/legal requirements.
3. **Android:** Register package `app.primetube`; preserve the existing signing key; integrate Firebase Auth (anonymous telemetry identity if selected), App Check/Play Integrity, consent UX, ingestion client, remote-config cache/rollback and command acknowledgement. Test supported API levels/devices.
4. **Notifications:** Implement FCM token registration/rotation, server-side dispatch, audience authorization, delivery receipts, retry/dead-letter policy, opt-out and abuse/rate controls. Draft creation is not delivery.
5. **Releases:** Implement controlled APK upload/storage, server-side digest and signing-certificate verification against the approved certificate, immutable artifacts, staged rollout, install/update UX and rollback. Metadata registration is not a verified binary release.
6. **AI:** Connect no autonomous execution until a human approval workflow, permission separation, kill switch, audit trail, rate limits, expiry, dry-run and rollback are independently tested. AI must not execute privacy deletion or account/admin privilege changes.
7. **Privacy/retention:** Obtain legal/product approval for purpose, consent, retention schedule and legal holds. Export/deletion fulfilment must have authorization, dual control where appropriate, idempotent execution and verifiable receipts. Preview endpoints do not delete.
8. **Security tests:** Emulator rules tests; Auth/RBAC matrix; CORS/CSRF; replay/idempotency; rate limits; SSRF; XSS/CSP; secret/PII leakage; dependency audit; backup/restore; incident exercise.
9. **Operations:** Monitoring, alerting, structured redacted logs, SLOs, on-call owner, rollback plan and live smoke tests.
10. **Sign-off:** Production build, browser/device matrix, deployment health, real Firebase/Netlify end-to-end test and rollback rehearsal must all pass.

## Current decision

**NOT PRODUCTION READY.** Phase 7 source hardening and local quality checks are in progress. No Firebase/Netlify console changes, secrets, live deployment, Android build, FCM delivery or production integration tests have been performed from this workspace. The readiness endpoint intentionally reports those integrations as unverified.

## 2026-11-18 follow-up engineering slice

### Readiness endpoint hardening
- Extracted `evaluateSystemReadiness()` into a pure module so configuration policy can be unit tested without Firebase credentials.
- Validates the exact existing Firebase project ID (`prime-tube-bd`), Service Account JSON shape/project binding, bounded Admin UID allowlist, Android App ID format, and fail-closed ingestion/App Check settings.
- Reports manual evidence gates separately: Firestore database/region and TTL, FCM provider, Android client integration, APK signature verification, backup/restore, monitoring/alerting, and production deployment. These remain false until independently verified; environment variables cannot self-certify them.
- The endpoint returns booleans and blocker keys only. It never returns credential values or parsed Service Account fields.

### Admin UI
- Security Center now calls the authenticated readiness endpoint and renders PASS/BLOCKED rows, last checked time, and a production-blocked state.
- Network/API failure is shown as an error; it is not converted into a green state.

### Verification
- `npm test`: 27 tests passed, including five readiness policy tests.
- `npm run lint`: 23 Netlify Function modules passed `node --check`.
- `npm install --ignore-scripts --no-audit --no-fund` timed out in this environment. Therefore the Vite production build and browser-level UI tests remain unverified in this run.


## Human approval UI update — 2026-11-18

- Added the `AI Governance` navigation module and `admin-ai-governance` endpoint.
- Recommendations are read-only and sourced only from the `aiRecommendations` collection; no sample AI output is fabricated.
- An authorized human can record approve/reject. The endpoint writes an audit event and always persists `autoExecute=false` and `executionStatus=not_authorized`.
- Approval is not an execution authorization. No action runner or connected AI recommendation producer is included in this source slice.
- The production AI gate remains blocked until a trusted recommendation producer, evidence validation, role review, monitoring and separate approved execution workflow are implemented and tested.
