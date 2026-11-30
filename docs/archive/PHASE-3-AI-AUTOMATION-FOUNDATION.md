# Phase 3 — AI, Personal Assistant, Bots & Automation Foundation

## Implemented in this batch

- Added Personal Assistant, Automation Center and Bot Management modules to the central admin module registry and navigation.
- Added a guided, read-only PRIME Assistant experience. It uses a small, explicit local knowledge map and does not claim to call an LLM or inspect live data.
- Added `admin-automation` with server-side Firebase Auth verification, RBAC, bounded JSON parsing, allowlisted trigger/action schemas, Firestore transaction writes and audit records.
- Added workflow lifecycle: `draft -> awaiting_approval -> approved|rejected`; an approved workflow may be marked `disabled`.
- All workflow records are persisted with `enabled=false`, `autoExecute=false`, and `executionStatus=not_available`. There is no scheduler, queue worker, webhook executor, or action runner.
- Added a bot catalogue describing intended bot capabilities and permission scopes. It is catalogue-only; no bots run in the background.
- Added tests for schema validation, forbidden execution flags and allowed workflow transitions.

## Security boundaries

- `automation:read` is available to administrator roles that may inspect operational information.
- `automation:write` is available to admin/operator roles for creating and submitting workflow drafts.
- `automation:approve` is restricted to admin/super_admin; the endpoint also enforces an explicit role check for approve/reject decisions.
- The browser cannot authorize execution. The backend always persists execution-disabled values.
- Triggers and action types are allowlisted. Arbitrary JavaScript, URLs, shell commands, arbitrary webhook targets and destructive actions are not accepted.

## Not implemented / external dependencies

- No external LLM provider credentials or live provider request have been configured/tested in this environment; source adapters and a gated server request path are implemented. Embeddings and semantic retrieval are not connected.
- No scheduler (cron/queue), worker, event bus consumer, or automation execution engine is connected.
- No bot runtime, bot credentials, plugin tools, or background agents are enabled.
- No end-to-end Firestore Emulator test or deployed function test was run in this batch.
- Existing Firebase/Netlify environment and IAM setup remains external and unchanged.

## Verification

Run `npm test` and `npm run lint`. Production Vite build and browser visual testing must be completed when dependencies and browser test infrastructure are available. This phase is a safe foundation, not a claim of production-connected AI or automation.

## Phase 3 — Provider and safety architecture batch

- Added `admin-ai-capabilities` (GET, `ai:read`) to report safe capability metadata. It never returns provider credentials. Provider connectivity remains unverified (`connected=false`); `generationEnabled` becomes true only when a supported provider/model/server-only key and both explicit enablement/privacy gates are present.
- Supported provider identifiers are currently limited to `openai`, `anthropic`, and `google`; this is a configuration contract, not a claim that any provider SDK/API is connected.
- Added bounded prompt assembly policy. User questions are capped at 2,000 characters; at most 8 source records and 12,000 aggregate source characters are accepted. Retrieved source content is explicitly classified as untrusted data and cannot authorize tools or actions.
- Added deterministic response-evaluation primitives to flag unsupported claims and unverified action claims. No model-based evaluation or production evaluation dataset is connected; the framework has not been run against a live model.
- Personal Assistant now displays server-reported capability boundaries and falls back to an explicit local-preview warning if the status endpoint is unavailable.

### Remaining Phase 3 work

- Provider SDK integration, secret provisioning, privacy/retention review, model selection and live evaluation remain unimplemented.
- A real knowledge ingestion pipeline, document ACL enforcement, embeddings/vector retrieval, source freshness and citation verification remain unimplemented.
- Scheduler, queue, worker isolation, bot identities and action execution remain disabled. Approval does not execute a workflow.

## Phase 3 — Knowledge Base and retrieval hardening batch

- Added `admin-ai-knowledge` with authenticated `ai:read` access and `ai:write` mutation access. `ai:write` is restricted to `admin` and `super_admin`; operator/viewer roles cannot create, publish, archive or restore knowledge documents.
- Added a manual, admin-only knowledge document registry. New records are always created as `draft`, with `visibility=admin_only`, `sourceType=manual`, and version 1. Publishing and archiving require explicit server-side transitions and are audited.
- Added bounded lexical retrieval over published documents only. Query length is capped at 240 characters, query terms at 12, results at 8, and each excerpt at 420 characters. Results include stable `kb:<documentId>:v<version>` citations.
- Document title is limited to 120 characters, category to 48, and content to 12,000. Active HTML tags are rejected; content is rendered as text, never injected as HTML. Arbitrary URL ingestion and external fetch are intentionally not supported, avoiding SSRF and uncontrolled source imports.
- Audit events store document title/category/length and lifecycle metadata, never the document body. Firestore access remains server-only under default-deny rules.
- Personal Assistant now queries this bounded retrieval endpoint when its deterministic built-in guidance does not match. It displays source excerpts and citations, not generated prose, and clearly states that no LLM was used. No matching source means no answer is invented.
- Added separation-of-duties protection: the creator of an automation workflow cannot approve their own workflow. A different authorized administrator must record approval.

## Phase 3 final scope and acceptance boundary

Implemented in source:
- Assistant guided knowledge map and source-backed lexical retrieval preview.
- Provider configuration inspection without exposing secrets or enabling generation.
- Prompt-injection boundary policy and deterministic answer checks.
- Admin-only knowledge document lifecycle, bounded retrieval, citations and audit metadata.
- Workflow draft/submission/approval/rejection/disable governance, allowlisted triggers/actions, creator-versus-approver separation, and hard-disabled execution flags.
- Bot capability catalogue with least-privilege scope descriptions; no running bot identities or runtime.
- AI capability status and honest UI state; no claim of a live model or live action.

Not enabled / external acceptance gates:
- No external LLM SDK/API call, provider contract test, key provisioning, model privacy review, or live model evaluation has been performed.
- No embeddings/vector database or semantic retrieval; current retrieval is bounded lexical matching only.
- No document upload/parser, OCR, malware scanning, document-level ACL beyond admin-only visibility, scheduled source refresh, or external URL ingestion.
- No scheduler, event bus, queue, isolated worker, bot credentials/runtime, action executor, or autonomous operation. Workflow approval is a record only.
- No Firebase Emulator integration test, live Netlify function test, browser visual QA, production Vite build, or deployment was performed in this environment.

Release acceptance requires the external gates above to be implemented and tested in a controlled environment. Do not label Phase 3 as live AI/automation or production-connected until then.

## Guarded provider-call implementation (source)

- `admin-ai-chat` is a POST-only, `ai:generate`-protected endpoint. Only `admin` and `super_admin` have this permission; operators and viewers cannot send internal knowledge content to a model.
- Supported adapters: OpenAI Responses (`/v1/responses`), Anthropic Messages (`/v1/messages`), and Gemini Interactions (`/v1/interactions`). Provider endpoints are fixed constants; no configurable arbitrary host is accepted.
- Generation requires server-only provider settings plus both `AI_GENERATION_ENABLED=true` and `AI_DATA_PROCESSING_APPROVED=true`. Both flags default false. The latter is an explicit owner-controlled data-processing approval gate.
- The endpoint retrieves only published internal documents, refuses to generate without matching evidence, requires exact versioned citation markers from the retrieved set, rejects missing/unknown citation IDs, applies a 64 KiB provider-response limit, per-admin and global daily quotas and a 20-second timeout, and sends no tool definitions. No app actions can be invoked by the model.
- OpenAI Responses and Gemini Interactions requests set `store:false`; Anthropic Messages requests are stateless. Citation checks validate marker integrity, not semantic entailment. Provider live connectivity, contractual privacy approval, semantic evaluation, and real-model red-team tests remain unverified until credentials and approval are supplied.
- Firestore TTL must be configured on `aiUsageDaily.expiresAt` (45 days) before production enablement.

Official provider API references reviewed on 2026-11-18:
- OpenAI Responses migration/API guide: https://developers.openai.com/api/docs/guides/migrate-to-responses
- Anthropic Messages API: https://platform.claude.com/docs/en/api/messages/create
- Gemini Interactions API: https://ai.google.dev/api/interactions-api


## Phase 3 follow-up hardening — 2026-11-18

- Grounded AI responses now require exact versioned citation markers (`[kb:<documentId>:v<version>]`) and the server rejects missing citations, invented/unknown citation IDs, and unverified action claims. The endpoint only returns source records corresponding to verified known citation IDs. This is a structural citation-integrity gate, not a semantic proof that every generated sentence is factually entailed; live model evaluation and red-team testing remain required.
- Provider instructions now require each factual paragraph to cite an exact source marker and forbid invented IDs.
- Provider response bodies are read with a 64 KiB upper bound before JSON parsing; oversized and invalid JSON responses fail closed and do not expose provider response bodies or credentials.
- Regression tests cover missing citations, unknown citations, mixed known/unknown citations, provider citation instructions and bounded provider response handling.
- Validation in this environment: `npm test` (132 tests), `npm run lint` (64 JS modules), JSX/TSX parse (25 files) pass. `npm install` timed out and Vite remains unavailable, so the production build is still unverified.

## Phase 3 completion hardening — bounded chunk retrieval

- Published knowledge retrieval now splits document text into bounded overlapping chunks (default 900 characters, 120-character overlap, at most 24 chunks per document) before lexical ranking. One best matching chunk per document is returned, retaining the document's stable versioned citation.
- AI prompt context now contains the retrieved excerpt rather than the full source document, reducing unnecessary external disclosure and keeping evidence aligned with retrieval.
- Grounded response evaluation now requires a versioned citation marker in every paragraph when citation enforcement is enabled; a cited first paragraph cannot mask an uncited second paragraph.
- This remains bounded lexical chunk retrieval, not semantic RAG. Embeddings/vector search, file upload parsing (PDF/DOCX), malware scanning, document ACLs beyond the current admin-only boundary, and live-provider entailment evaluation remain unimplemented until their storage, parser, vector and test infrastructure are configured.

## Latest completion update — 2026-11-18

The earlier batch status above is historical; subsequent source work added secure PDF/DOCX ingestion, document-level ACL/version lineage, Firestore vector retrieval, deterministic red-team policy checks, bot identity records, gated event/scheduler/queue dry-run worker foundations, Firebase Emulator configuration and CI smoke-test wiring. The current authoritative detail is `docs/phase3/FINAL-COMPLETION-IMPLEMENTATION.md` and `docs/phase3/PHASE-3-ACCEPTANCE-2026-11-18.md`.

The latest hardening also adds shared AI provider-cost quotas, strict DOCX local-header validation, expired automation lease recovery and truthful bot-isolation status. The bot runtime and operational automation executor remain intentionally unavailable; all side effects remain disabled. Production build, Emulator execution, live AI evaluation, vector-index deployment and production integration are not verified in this environment.
