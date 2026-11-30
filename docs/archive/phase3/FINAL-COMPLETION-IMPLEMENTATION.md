# PRIME TUBE Phase 3 — Final Completion Implementation

## Scope delivered in source

### 1. PDF/DOCX ingestion
- `admin-ai-document-ingest` is an Admin-RBAC-only server endpoint.
- Accepts PDF and DOCX only, checks extension + declared MIME + file signature, caps the binary at 4 MiB, checks DOCX central-directory paths/entry counts/expansion ratios, extracts up to the first 20 PDF pages or DOCX text server-side (`pdf-parse`, `mammoth`), strips control characters and caps extracted text at 12,000 characters.
- Uploads always become private drafts. Parsing failure never publishes content.
- Content hash, file hash, chunk hashes and revision metadata are recorded. Published documents cannot be overwritten in place.
- The Knowledge Base page now exposes PDF/DOCX upload and an explicit semantic-index action.

### 2. Embeddings and Firestore vector search
- OpenAI `text-embedding-3-small` embeddings use a separate server-only `AI_EMBEDDING_API_KEY` (not the chat-provider key) and are generated only when `AI_EMBEDDINGS_ENABLED=true` and `AI_DATA_PROCESSING_APPROVED=true`.
- The implementation requires exactly 1,536 dimensions and stores Firestore VectorValue fields in `aiKnowledgeVectors`. Retrieval uses Firestore KNN `findNearest` with a pre-filter on `allowedRoles` for non-super-admins.
- Retrieval uses Firestore KNN `findNearest` with COSINE distance and a 50-candidate bounded result window, then applies published-state and document-role checks before returning excerpts.
- `firestore.indexes.json` includes a 1,536-dimension vector index override. The index must still be deployed/created in the target Firestore project before KNN queries can run. Firestore vector search requires an index and does not generate embeddings itself: https://firebase.google.com/docs/firestore/vector-search
- Embeddings are not generated automatically on publish; an Admin explicitly requests indexing. This avoids silently sending internal documents to an external provider.

### 3. Document access and versions
- `admin_only` and `role_scoped` visibility are supported by a server-side deny-by-default policy.
- Retrieval and the Assistant apply document-level role checks after candidate retrieval.
- Each ingested draft records content/file hashes, chunk metadata and revision metadata. A published document is immutable through the ingestion endpoint. The upload UI can select a parent document; each upload creates a new child record with incremented version metadata and a parent lineage reference.

### 4. Evaluation and red-team checks
- Deterministic evaluation rejects missing/unknown/non-terminal citation markers, unsafe secret-disclosure instructions, and unverified action-completion claims.
- Red-team tests cover retrieved prompt injection, fake citations, non-terminal citations, missing paragraph citations and fabricated operational success.
- These are deterministic policy tests, not a live model benchmark. Live model evaluation requires approved provider credentials and test data, neither of which is present in this workspace.

### 5. Bot identity and isolation
- Dedicated bot identity records have allowlisted read-only scopes by bot type, no user-supplied code, no secret reference and disabled-by-default state.
- No arbitrary code, `eval`, dynamic function construction, shell, or general network tool is exposed to a bot.
- A production container/microVM runtime, workload identity, resource quotas and external kill switch are not deployed here. Bots remain disabled; this source implements identity and policy isolation, not a live agent fleet.

### 6. Automation event bus, scheduler, queue and worker
- Event endpoint accepts an allowlist of operational event types and records events as `recorded_not_dispatched`.
- Netlify scheduled function runs every 15 minutes when `AUTOMATION_SCHEDULER_ENABLED=true`, and creates idempotent scheduled queue records only for approved scheduled workflows.
- Queue creation is idempotent. Worker transitions jobs through queued/running/succeeded and records dry-run outcomes only.
- `sideEffectsAllowed=false` is invariant. This is not a production side-effect worker; real operations require a separately authorized executor, idempotency/outbox, monitoring and incident controls.

### 7. Firebase Emulator and production build verification
- `firebase.json` configures Auth Emulator on 9099 and Firestore Emulator on 8080; Firestore rules remain default-deny.
- Emulator Suite was not run in the authoring environment because Firebase CLI is not installed and dependency installation timed out.
- Vite production build was attempted but could not start because `vite` is not installed. `npm install` timed out. Do not interpret source tests as a production build or emulator pass.

## Required environment gates

- `AI_DATA_PROCESSING_APPROVED=true` only after documented data-processing/privacy approval.
- `AI_EMBEDDINGS_ENABLED=true` only after the Firestore vector index exists and provider usage is approved; set `AI_EMBEDDING_API_KEY` as a separate server-only secret.
- `AUTOMATION_SCHEDULER_ENABLED=true` only when scheduled dry-run queue generation is desired.
- `AI_GENERATION_ENABLED` remains separate from embedding enablement. AI generation and embeddings remain disabled by default.

## Verification commands

```bash
npm install
npm test
npm run lint
npm run build
npx firebase-tools emulators:exec --only auth,firestore "npm test"
```

For Firestore KNN, create/deploy the vector index described in `firestore.indexes.json` and verify a small test corpus before enabling embeddings in any shared environment.

## Final source hardening follow-up — 2026-11-18

- Revision creation checks access to both parent and lineage root; archived parents cannot receive revisions. Root `latestVersion` / `latestVersionId` are updated transactionally.
- Publishing a newer revision archives the prior published version and its matching vectors, preserving history while ensuring only one published version in a lineage is eligible for retrieval. Root `publishedVersionId` tracks the active version.
- Embedding indexing and knowledge lifecycle changes enforce document-level ACLs before external processing or mutation.
- DOCX archive validation rejects multi-disk/inconsistent central directories, duplicate or missing main document parts, unsupported compression, symlinks, unsafe paths and macro payloads.
- Automation now includes a separate scheduled dry-run worker with transactional leases, bounded batches, exponential retry wait and dead-letter handling. It has no side-effect path and remains disabled by default (`AUTOMATION_WORKER_ENABLED=false`).
- Added a synthetic live-model evaluation harness (`npm run eval:ai`) that requires server-only credentials, explicit generation enablement and privacy approval; it was not run because those owner-side gates are not configured.
- Added an Auth/Firestore Emulator smoke test and CI invocation. It was skipped locally because Firebase CLI/emulator hosts were unavailable.
- Final source tests: 163 passed, 0 failed, 1 emulator-only test skipped; lint: 73 modules; JSX parse: 25 files, 0 errors.
- Production build remains unverified because dependency installation failed with npm registry DNS error (`EAI_AGAIN`) and Vite is not installed.

## Final acceptance hardening addendum — 2026-11-18 (latest)

- Added a shared transactional AI usage quota for model generation, semantic search queries and embedding-index operations. Per-admin and global daily limits are bounded; usage documents store only a one-way UID hash, expire after 45 days, and return HTTP 429 when exhausted. Configure Firestore TTL on `aiUsageDaily.expiresAt` before production use.
- Corrected bot capability reporting: bot identities are explicitly `isolated=false`, `isolationStatus=not_deployed`, and `runtimeEnabled=false` until a separately reviewed container/microVM runtime actually exists. Bot list responses now use a bounded field projection instead of spreading arbitrary stored fields.
- Corrected automation worker reporting so it does not claim an isolated runtime or a connected production scheduler. Scheduler configuration and actual deployment remain distinct.
- Scheduled dry-run worker now discovers expired running leases, reclaims them transactionally with fresh lease tokens, deduplicates candidate jobs and uses unique worker run IDs. Added the matching Firestore composite index for expired-lease scans.
- Hardened DOCX ZIP inspection to validate local file headers against central-directory names, flags, compression methods, CRC/size metadata and data boundaries; overlapping local file ranges are rejected. Revision builders now reject invalid owner/title/version and malformed role-scope inputs.
- Added regression tests for quota accounting/privacy, expired lease recovery, truthful bot isolation state, DOCX local-header consistency and the shared quota on every provider-cost path.

Latest local verification: `npm test` — 166 passed, 0 failed, 1 Emulator-only test skipped; `npm run lint` — 74 JavaScript modules; TypeScript parser — 25 JSX files, 0 syntax errors. These are source-level checks only. The Vite production build and Firebase Emulator execution remain blocked by unavailable dependency installation / Firebase CLI in this environment.
