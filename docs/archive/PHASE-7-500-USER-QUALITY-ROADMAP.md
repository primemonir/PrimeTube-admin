# PRIME TUBE Admin — Phase 7 Product & Engineering Roadmap (100–500 users)

Updated: 2026-11-18  
Target operating range: **100–500 registered users** (not a capacity certification).

## Product direction

Build a premium, calm, high-signal operations console. Prefer a small number of complete, predictable workflows over hundreds of shallow controls. Every visible control must either perform a verified action, navigate to a real module, or be clearly disabled with a reason. Never simulate a successful backend action.

### Experience principles

1. **Information hierarchy:** dashboard first; daily operations (users, support, releases, notifications) next; configuration and governance after that.
2. **One design system:** consistent spacing, typography, gold accent used sparingly, neutral surfaces, semantic success/warning/error states, consistent 42–48px touch targets.
3. **Responsive by content, not device labels:** fluid grids, minmax(0, 1fr), horizontal table containment, no fixed-width content, safe-area-aware mobile dock, sidebar drawer and command palette. Validate at 320, 360, 390, 430, 768, 1024, 1280 and 1440 CSS pixels.
4. **Accessible motion:** short transitions only; keyboard focus visible; Escape closes overlays; `prefers-reduced-motion` disables nonessential animation; no hover-only controls.
5. **Operational honesty:** live, draft, queued, dispatched, received, applied and verified are distinct states. A local draft is never called published.

## Implemented in this engineering slice

- Central navigation registry and route classification so all registered pages resolve to a known module type; unknown pages fall back to Help & Runbooks instead of a blank/module-not-found screen.
- Searchable command palette with Ctrl/Cmd+K and Escape; Quick Actions are honest navigation shortcuts, not fake mutations.
- Mobile bottom navigation for Home, Analytics, Users, Support and More; sidebar remains the full navigation source.
- Touch-target, focus-visible, reduced-motion, safe-area, narrow-screen and command-palette styling.
- Added read-only Administrators directory endpoint, protected by `admins:read`, returning UID/role/status/timestamps only (no email/token fields).
- Connected Audit Logs page to the existing bounded `admin-audit` endpoint.
- User list pagination: maximum 50 records per request, Firestore cursor based on `lastSeenAt` plus document ID, bounded/validated cursor input, next/previous UI and a declared composite index in `firestore.indexes.json`. This avoids downloading the entire user collection for a 100–500 user workspace.
- Refresh action now remounts data/status/release/notification modules to request fresh server data; local-only pages clearly report that they have no server data to refresh.
- Added tests for route registration, quick-action destinations and cursor validation.

## Target architecture for 100–500 users

### Keep the current stack initially

- React + Vite static admin frontend on Netlify.
- Netlify Functions as the only privileged server boundary.
- Firebase Authentication for identity; Firebase Admin SDK only in server functions.
- Existing Firestore project and database; do not create a second database or change immutable region.
- Android client ingestion stays disabled until Auth, App Check, consent and app identity are verified.

This stack is adequate as an initial architecture for a few hundred users if queries are bounded, indexes are deliberate, writes are idempotent, and actual traffic is measured. This statement is an architecture assessment, **not a load-test result or service-level guarantee**.

### Initial operating limits and controls

| Area | Initial control | Reason |
|---|---|---|
| Admin list pages | 25–50 records; cursor pagination | Bound memory, response size and Firestore reads |
| Audit list | 100 maximum per request | Avoid unbounded audit scans |
| Android ingestion | Existing per-UID daily quota; App Check; idempotency | Reduce replay/abuse and duplicate writes |
| Admin API | UID verification + permission per endpoint | Prevent UI-only authorization |
| Expensive actions | Human confirmation, audit, idempotency key | Avoid accidental repeat actions |
| Analytics | Daily aggregates, not raw event scans | Predictable query cost |
| Secrets | Netlify server environment only | Keep Service Account private |
| Monitoring | Function errors, latency, 4xx/5xx, Firestore usage, quota hits | Detect operational regressions |

### Firestore data discipline

- Continue storing daily aggregates in `analyticsDaily`; do not compute dashboard totals by scanning raw events.
- Use deterministic IDs for idempotent event, quota and per-user/day records.
- Use explicit TTL policies only after checking existing data, retention purpose and legal/privacy approval. TTL is asynchronous and is not an exact deletion scheduler.
- Add composite indexes only for real query shapes; deploy index definitions through reviewed source control.
- Avoid one global hot counter. Use sharded counters only if measured write contention justifies the added complexity.
- Add a stable pagination order (timestamp + document ID) for every collection list that may exceed one page.

### Netlify Functions discipline

- Keep handlers short and stateless; no in-memory session or lock assumptions across invocations.
- Validate HTTP method, payload size, schema, UID, role and permission before data access.
- Use transactions for coupled writes; idempotency for retried requests.
- Apply managed edge rate limiting before public ingestion or notification dispatch is broadly enabled. Per-UID quota alone is not an IP/edge abuse control.
- Do not log credentials, tokens, email, phone, raw diagnostics or user-generated message bodies by default.
- Set explicit timeout/retry policies and avoid unbounded fan-out.

## Feature roadmap — ranked by value

### P0 — must complete before production

- All navigation destinations have intentional modules and no dead-end placeholders.
- Real server refresh and clear loading/empty/error/permission-denied states.
- Cursor pagination for Users, Devices, Support, Crashes and Audit Logs.
- Admin role matrix UI (read-only first); dual approval for privilege changes.
- Search and filters with server-side validation; never fetch all users to filter in browser.
- Diagnostic Center: Firebase/Auth/Firestore/Functions/FCM/Android/Release checks, timestamps, evidence source and actionable remediation. Readiness booleans alone are not a complete diagnostic system.
- Audit log filters (actor/action/outcome/date) and export with PII minimization.
- Error boundary, request cancellation, retry controls and stale-response protection.
- Firebase Emulator Rules/RBAC tests, endpoint contract tests, dependency audit, production build and browser test matrix.
- Backup/restore rehearsal, monitoring/alerts and rollback runbook.

### P1 — high-value for a 500-user workspace

- Saved dashboard views and date presets.
- Support inbox filters, priority/SLA aging, assignment and internal notes (with audited server writes).
- User detail drawer with safe profile, device summary, app version and support history; sensitive fields masked by default.
- Release checklist, staged rollout percentage, pause/rollback controls (only after APK signature verification exists).
- Notification audience preview, opt-out preview, send-window guard and delivery receipt timeline (only after FCM integration exists).
- Configuration diff viewer, approval record, expiry and rollback version.
- Diagnostic export with redaction and short-lived download links.

### P2 — later, after usage evidence

- Advanced AI anomaly summaries and recommendation ranking.
- Automated incident grouping, trend forecasting and cohort analysis.
- Multi-project / multi-environment workspaces.
- Fine-grained custom roles, delegated scopes and organization-level SSO.
- Event streaming, warehouse/BI integration and distributed cache only when measured scale warrants them.

## Smart Assistant & Diagnostic Center contract

The assistant should first be read-only. It may summarize approved metrics and logs, explain likely causes with citations to internal evidence, and propose a runbook. It must:

- redact tokens, secrets, email, phone, IP and device identifiers before model input;
- state data window, source and confidence; mark missing telemetry as unknown;
- never invent metrics or claim a diagnosis without evidence;
- create a proposal, not execute a privileged operation;
- require human approval, expiry, dry-run, permission check and audit for any later action;
- have a global kill switch and a complete audit trail.

## Quality and release gates

1. Static checks and unit tests pass.
2. Vite production build passes on Node 20 with lockfile and reproducible install.
3. Firebase Emulator tests pass for Firestore Rules, Auth and each role/permission pair.
4. Browser test matrix passes at 320/360/390/430/768/1024/1280/1440 widths; keyboard-only and reduced-motion checks pass.
5. API contract tests cover malformed input, expired token, revoked token, insufficient role, duplicate request, cursor tampering, empty data and backend outage.
6. Performance budget: no unbounded collection reads; route-level JS split where it materially reduces initial load; measure LCP/INP/CLS on real devices before setting final budgets.
7. Load test with realistic read/write mix at 5x expected peak concurrent admins and ingestion traffic, then review Firestore read/write cost and function latency. Do not call 500-user support proven until this test passes.
8. Deploy to preview, run smoke tests, confirm alerts, perform rollback rehearsal, then obtain explicit production sign-off.

## Current blockers and truth status

- The source has not been deployed from this workspace.
- Firebase/Netlify console variables and Service Account are not configured here.
- Android Firebase Auth/App Check/consent/telemetry integration is not complete; ingestion remains fail-closed.
- FCM delivery and APK binary/signature verification are not complete.
- Browser/device visual testing and load testing have not been run in this environment.
- A production build must be run after dependencies are installed from a lockfile. No lockfile/build pass is claimed in this slice.

**Decision:** optimize for a clean, bounded 100–500-user operating model now. Do not introduce Redis, a separate backend service, Kubernetes, event streaming or microservices until measured bottlenecks justify them.
