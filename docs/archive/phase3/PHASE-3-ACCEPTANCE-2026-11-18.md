# PRIME TUBE — Phase 3 Acceptance & Handoff (2026-11-18)

## Acceptance scope

This acceptance covers the Phase 3 source implementation and the 31-page Admin source audit. It does not claim a deployed or production-verified service.

## Source capabilities delivered

- Server-side OpenAI Responses, Anthropic Messages and Google Gemini provider adapters with fixed provider URLs, secret-only server configuration, explicit generation/privacy gates, quotas, bounded request/response handling, no tools and no operational action execution.
- Published Knowledge Base retrieval with lexical fallback and optional Firestore KNN retrieval; source-version citation markers are checked against the exact retrieved set.
- PDF/DOCX upload with extension/MIME/signature validation, 4 MiB cap, DOCX central-directory safety checks, bounded text extraction, content/file hashes, private draft state and immutable revision records.
- Document-level `admin_only` and `role_scoped` access checks on retrieval, document state transitions, revision creation and embedding indexing.
- Revision lineage with root-level `latestVersion` metadata updated transactionally to avoid duplicate version numbers when multiple revisions are created concurrently from the same root. Publishing a new revision archives the prior published revision and matching vectors, while preserving its historical record.
- Firestore vector records use 1,536-dimensional vectors and cosine KNN. The target project still needs the corresponding vector index deployed before live queries can work.
- Deterministic red-team and response-policy tests cover untrusted retrieved instructions, fake/unknown/non-terminal citations, missing paragraph citations, secret-disclosure patterns and unverified action claims. A live AI evaluation harness with synthetic canary fixtures is included and fails closed unless provider credentials, generation enablement and privacy approval are present.
- Bot identities use fixed narrow read-only capabilities and remain disabled. No arbitrary code execution, shell, dynamic code construction or general-purpose network tool is exposed.
- Automation event records, a gated 15-minute scheduler, idempotent queue creation and a separate 5-minute scheduled dry-run worker are present. The worker uses transactional leases, bounded batches, retry-wait/backoff and dead-letter states. `sideEffectsAllowed` remains false; this is not a production isolated worker or operational executor.
- Firebase Auth and Firestore Emulator configuration exists; production Firestore rules remain default-deny. A smoke test checks Auth Emulator signup and confirms an authenticated client cannot write through the default-deny Firestore rules; CI is configured to run it through Firebase Emulator Suite.

## Security corrections made during final review

1. Revision creation now verifies access to both the selected parent and lineage root. Archived documents cannot receive child revisions.
2. Root `latestVersion` and `latestVersionId` are updated in the same Firestore transaction that creates the new revision.
3. Embedding indexing now enforces document-level access before sending document text to the external embedding provider.
4. Knowledge publish/archive/restore transitions now enforce document-level access.
5. Malformed `allowedRoles` input fails closed instead of being coerced into an access policy.
6. Publishing a newer revision supersedes the previous published version and archives its matching vector records; the root tracks `publishedVersionId`.
7. DOCX inspection now rejects multi-disk archives, duplicate/missing main document parts, inconsistent central-directory sizes, unsupported compression, symlinks, traversal/absolute paths and macro payloads.
8. Upload size messaging now accurately states the 4 MiB limit.

## Source audit of the 31 Admin pages

The detailed page-by-page status is maintained in `docs/ADMIN-PAGE-AUDIT-2026-11-18.md`. The source audit classifies each page as implemented, partial/gated, or read-only/preview. Several pages remain intentionally gated on Android telemetry/ACK, FCM, APK artifact verification, CI provider history, external AI credentials/privacy approval, or production infrastructure. They must not be presented as fully production-connected.

## Verification performed in this workspace

- `npm test`: 163 passed, 0 failed, 1 skipped (the emulator-only test is skipped without emulator host variables).
- `npm run lint`: 73 JavaScript modules passed syntax checks.
- TypeScript JSX parser: 25 JSX files, 0 syntax errors.
- ZIP integrity: verified after packaging.

## Verification not possible here

- `npm install` failed because the package registry could not resolve (`EAI_AGAIN registry.npmjs.org`). Vite is not installed, so `npm run build` could not execute.
- Firebase CLI is not installed, so the Auth/Firestore Emulator smoke test was skipped locally (1 skipped); CI is configured to start the Emulator Suite and run it.
- No Firebase service account, Netlify secrets, external AI provider credentials, privacy approval, Firestore vector index deployment or production environment access was available.
- No live model benchmark, provider red-team run, production isolated bot runtime, operational automation side effect, browser visual QA or deployment was performed.

## Required owner-side gates before enabling live capabilities

1. Install locked project dependencies in a network-enabled environment; run `npm run build` and browser QA.
2. Run Firebase Auth/Firestore Emulator tests with the project's server functions and verify RBAC, transactions, indexes and rules.
3. Deploy the Firestore KNN vector index and run a small approved test corpus before enabling embeddings.
4. Complete privacy/data-processing approval, set server-only provider credentials and run model evaluation/red-team tests before enabling AI generation or embeddings.
5. Configure Firestore TTL for `aiUsageDaily.expiresAt` before enabling production AI usage.
6. Keep bot identities disabled until a separately reviewed container/microVM runtime, workload identity, resource limits, monitoring and kill switch are deployed.
7. Keep automation in dry-run mode until a separately reviewed isolated executor, outbox/idempotency, approval binding, monitoring and incident controls are implemented and tested. The current worker lease/retry/dead-letter machinery only validates dry-run jobs and performs no operational action.

## Acceptance decision

**Phase 3 source implementation: accepted for handoff.**

**Phase 3 production/live integration: not accepted yet.** The open gates above are explicit and must not be represented as completed. No production deployment or external configuration changes were made in this work round.

## Final acceptance review addendum — 2026-11-18 (latest source)

Additional corrections after the initial handoff:
- Shared transactional daily AI quotas now cover generation, semantic retrieval and embedding indexing. Per-admin/global limits are bounded and usage records persist a UID hash rather than raw UID.
- Bot identity records and APIs explicitly report that isolation is **not deployed**; no bot runtime is claimed. Bot listing uses an allowlisted projection.
- Automation worker status no longer implies a deployed isolated runtime. Expired worker leases are now included in scheduled scans and can be reclaimed with a new transactional lease token; the corresponding composite index is declared.
- DOCX inspection validates local ZIP headers against central-directory metadata and rejects mismatches/overlapping data ranges. Revision construction rejects invalid owner/title/version and malformed role scopes.

Latest source checks: `npm test` — 166 passed, 0 failed, 1 Emulator-only skip; `npm run lint` — 74 JS modules; JSX parser — 25 files, 0 errors. `npm install` still cannot complete in this environment (registry/network timeout), therefore `npm run build` remains unverified. Firebase Emulator, live provider evaluation, deployed vector index, isolated bot runtime, production automation executor, browser visual QA and deployment are still external gates.

**Decision:** Phase 3 source implementation is further hardened and suitable for source handoff. **Phase 3 live/production acceptance is still blocked.** No external credentials, Firebase/Netlify configuration or production deployment were changed.
