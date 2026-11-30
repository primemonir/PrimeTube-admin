# Prime Tube — Phase 5: Final Hardening & Production Readiness

তারিখ: ১৮ নভেম্বর ২০২৬  
অবস্থা: **চলমান — Source hardening batch 1 সম্পন্ন; Production readiness এখনো প্রমাণিত নয়।**

## লক্ষ্য

Phase 1–4-এর Admin Dashboard, backend, Android client, remote operations এবং release workflows-কে একসঙ্গে final audit করে production release-এর আগে security, reliability, privacy, performance, recovery এবং deployment gates বন্ধ করা। কোনো source-only check-কে live integration বা production sign-off বলা যাবে না।

## Workstreams

1. **Security hardening:** Firebase project pinning, service-account validation, bounded auth headers, RBAC, default-deny Firestore rules, CSP, secret/PII leakage checks, dependency audit.
2. **Reliability:** bounded payloads, idempotency, retry/timeout behavior, offline recovery, state-machine consistency, safe failure states.
3. **Data protection:** consent enforcement, minimization, retention/TTL validation, export/deletion approvals, backup/restore and recovery evidence.
4. **Performance & compatibility:** Admin production bundle, route/page smoke tests, responsive/mobile browser matrix, Android API/device matrix, startup/network behavior.
5. **Release engineering:** reproducible dependency installation, signed artifact verification, preserved signing certificate, CI gates, artifact provenance, staged rollout and rollback rehearsal.
6. **Operations:** readiness dashboard, monitoring/alerting, redacted logs, incident runbook, SLO ownership and post-deploy smoke tests.
7. **Final acceptance:** all Phase 1–5 regressions, Firebase Emulator, Android build/lint/unit tests, physical-device E2E, security review and external deployment checks.

## Batch 1 — Implemented in source

- Admin API now extracts only a bounded, structurally valid three-part JWT Bearer token before Firebase verification.
- Firebase Admin initialization is pinned to `prime-tube-bd`; mismatched pre-initialized Admin app bindings are rejected. Service-account JSON is size-bounded and validated for service-account type, exact project, Google service-account email and PEM key shape.
- Readiness checks use the same strict service-account validation, so malformed credential shapes cannot appear configured.
- Added regression tests for malformed/oversized JWTs, incomplete service-account credentials and restrictive CSP policy.
- Added `verify:phase5` pipeline: unit tests → source syntax/lint → Vite production build → static release gate.
- Added static release gate to check default-deny Firestore rules, CSP restrictions, pinned Firebase project, preserved Android application identity, release non-debuggable/R8 settings, explicit backup allowlists, documented DLNA cleartext exception, GitHub signing-secret references and server-secret markers in the built frontend.
- Audited Android manifest backup rules, release build flags, exported components and DLNA cleartext dependencies; risky compatibility behavior is documented rather than changed blindly.
- Admin CI now runs a production dependency audit and the Phase 5 verification pipeline.

## Batch 1 — Verification

- `npm test`: 196 passed, 0 failed, 1 skipped (Firebase Emulator-dependent).
- `npm run lint`: 77 JavaScript modules passed.
- `node --check` for changed server modules and the static gate: passed.
- Vite production build and `verify:phase5` end-to-end: not run successfully yet because Vite dependencies are not installed and npm dependency installation timed out in this environment. A committed `package-lock.json` is also still missing; Admin CI now deliberately requires it and uses `npm ci` so dependency installation is reproducible.
- Android Gradle compile/device QA, Firebase Emulator, GitHub Actions execution and production deployment: not verified in this batch. The Android manifest still permits cleartext for legacy HTTP/DLNA compatibility; this is documented as an open risk, not considered resolved.

## Remaining Phase 5 gates

- Generate and commit a valid dependency lockfile; use deterministic `npm ci` after network/dependency access is available.
- Resolve all high/critical dependency audit findings and record accepted exceptions with expiry.
- Run the Admin production build and static release gate; fix CSP against actual Firebase Auth popup/redirect and browser behavior.
- Run Firebase Auth/Firestore Emulator security and rules tests.
- Run Android GitHub/FOSS Gradle unit tests, lint and release APK assembly; verify signed APK package and certificate fingerprint.
- Perform physical-device matrix tests for sign-in, consent, offline revocation, Remote Config, FCM, OTA installer, process death and rollback.
- Verify backups and restore, monitoring/alerts, retention/TTL, incident response and privacy/legal approval.
- Complete Firebase/Netlify/GitHub external configuration and live deployment smoke tests. Keep ingestion, FCM and OTA publishing disabled until the respective evidence gates pass.

## Release decision

**NOT PRODUCTION READY / NOT VERIFIED.** Phase 5 source hardening is in progress. No production secrets, Firebase/Netlify settings, Play Console configuration or deployment were changed.
