# Issue #732 — bounded SGF import across Library and setup wizard

**Issue:** [#732](https://github.com/KodBena/LengYue/issues/732)  
**Parent:** #607 — restore reliable automated end-to-end performance testing  
**Branch:** `feat/732-bounded-sgf-import`  
**Base:** `docs/607-performance` at `bd28f33911f91262365472ddb1e7b482914fb598`

## Resume here

- Branch: feat/732-bounded-sgf-import.
- Base: docs/607-performance at bd28f33911f91262365472ddb1e7b482914fb598.
- Latest verified HEAD: a5f4e6dc242864fb3bf0de182f8faaa517b22f521 (worklog-only checkpoint; no implementation changes yet).
- No local checkout is available in this execution environment; edits are committed through the GitHub repository interface.
- Scope: one shared frontend Library import pipeline, used by Library and wizard. Backend pre-decode body protection is separate and tracked by #697/#698.
- Invariants: count- and byte-bounded transient source materialization; bounded concurrent reads; no corpus-wide raw-content or chunk arrays; preserve per-file order/outcomes; bounded result retention; wizard stage/cancel performs zero writes; Finish alone invokes the shared import effect once.
- Type direction: stage source descriptors (name, source path, byte length, deferred read capability), not LibraryImportInput values containing raw content. One bounded consumer admits batches by source count, aggregate source bytes and conservative serialized-request estimate, then enforces the exact UTF-8 request byte cap at the HTTP adapter. Reduce outcomes into aggregate counts and a capped error sample.
- Verification: pure pipeline tests; 20,000 lazy 10 KiB source Node workload under a modest heap; browser synthetic File workload through real Library and wizard surfaces with local POST interception; focused tests plus typecheck/lint/build and hosted CI. RSS must be reported independently from JS heap.
- Next: settle the shared budget constants and exact typed signatures; implement the pipeline and pre-fetch serialized JSON budget; then wire both UIs and add the Node/browser stress witnesses.

**Scope and invariants**

- Replace whole-corpus content materialization with one shared bounded import pipeline, constrained by both in-flight file count and aggregate raw/request bytes.
- Both Library import and setup-wizard Finish must use the same typed import/transport contract.
- The wizard retains file handles and minimal metadata while staging. Stage and cancel perform zero backend writes; Finish imports exactly the staged set once.
- Preserve input order, per-file created/deduplicated/error semantics, progress totals, and the existing stop-on-request-failure/no-automatic-retry behavior.
- Do not introduce a second SGF parser or importer. The current issue's SSOT finding is explicit: both ingress paths already share the read helper and service; the defect is that the shared contract is unbounded.
- Retain only bounded outcome/error detail. Determine actual consumers before changing the service return type.
- Verification uses synthetic data only. No user corpus, real database, engine, or human timing enters either fixture.

**Observed implementation facts**

- `useLibraryImport.filesToInputs` calls `File.text()` for every accepted file via one `Promise.all`, then returns an array retaining every raw-content string.
- The Library UI waits for that array before upload.
- `LibraryService.importGames` first constructs an array containing every 1,000-item chunk, sends sequentially, and accumulates every per-file outcome.
- The wizard reuses the same read helper, but stores every raw string in `StagedImportFile[]` until Finish; its `commit()` then maps the whole plan into another array.
- The Library component does not render `lastOutcomes`; it renders aggregate created/deduplicated/errored counts. The wizard currently consumes only the number of errored outcomes.
- The SGF file list/handle references may remain O(N); the required bounded property is that raw content and serialized request bodies do not scale with total corpus size. The benchmark must report the remaining handle/plan structures rather than imply all memory is O(1).
- The existing issue #733 harness provides a deterministic Node runner, checked-in synthetic SGF fixture conventions, an isolated Chromium BrowserContext, local request interception, and optional CDP attach. #732 needs its own 20,000-file / approximately 200 MB lazy workload; the 9k-node parser fixture is not a substitute.

**Current technical direction (to be verified before implementation)**

Define a single source-handle contract carrying filename, source path, known byte length, and a deferred content-read operation. The wizard stages this descriptor/handle rather than a parsed `LibraryImportInput`. A bounded consumer builds one batch at a time, admits it against both count and byte budgets, limits concurrent reads, submits it, reduces outcomes into a bounded summary plus a capped error sample, then releases the batch before reading the next. The transport boundary must enforce the serialized request-byte budget, not infer it from file count alone.

The precise outcome/result types, batch budgets, oversized-file disposition, and failure-progress semantics remain design obligations; do not code against assumptions before tracing all call sites and tests.

**Verification plan**

- Focused unit tests for the pure bounded producer/consumer: count and byte limits, read concurrency, ordering/cardinality, per-file read and backend outcomes, oversized-file behavior, chunk-level transport failure, and bounded result retention.
- Standalone Node fixture, run under a deliberately modest `--max-old-space-size`, generating 20,000 valid SGF payloads of approximately 10 KiB each only when requested. Record logical payload, peak in-flight raw/request bytes, active reads, batch sizes, outcome retention, and process heap/RSS observations. Do not claim RSS bounds from heap observations alone.
- In-browser synthetic `File` fixture through the real Library and wizard code. Stub the import endpoint locally; exercise Library import, wizard stage/Finish, and wizard stage/cancel. Use the existing isolated-browser harness, including optional `--connect CDP_URL`; never borrow the connected browser's default context or close its pre-existing pages.
- Run focused tests, the prescribed modest-heap Node fixture, browser fixture, `vue-tsc -b`, ESLint, and production build. Since this execution environment has repository-content/commit access but no local checkout or runnable frontend toolchain, do not claim local command execution; use hosted CI and clearly label any unrun local verification.

**Open proof obligations**

- Identify every caller of `LibraryService.importGames`, `filesToInputs`, `collectDroppedFiles`, and `lastOutcomes` before changing or removing a public surface.
- Ensure request-byte accounting matches the exact JSON encoding used by the API client and that request construction does not duplicate large serialization buffers unnecessarily.
- Establish how a partially completed import is represented when a later request fails, without pretending unattempted files were processed.
- Make the browser fixture exercise production entry points rather than a parallel benchmark-only importer.

## Chronological record

### 2026-12-26 — branch creation and initial source survey

- Created `feat/732-bounded-sgf-import` at `bd28f33911f91262365472ddb1e7b482914fb598`, the verified head of `docs/607-performance`.
- Read the issue body and confirmed it expressly rejects a second importer and calls for count-plus-byte bounds, a lazy 20,000-file Node workload, an isolated browser workload, and bounded outcome retention.
- Read the governing root/type contracts (ADR-0000, ADR-0008, ADR-0012) and the frontend/test authoring guidance. ADR-0000's two-question rule and outward-survey obligation apply to the observed unbounded-materialization class; ADR-0012's P1/P2/P8/P9 require one typed contract, one owner, and explicit effects.
- Inspected the Library importer, wizard staging composable, library service, both UI components, setup-wizard owner, their focused tests, the API client, the domain import types, and the existing issue #733 benchmark harness/worklog.
- Confirmed the source-level cause: current 1,000-file request chunking is not a working-set bound. All raw file strings are created before upload, and the wizard retains them until Finish. The service also retains all chunks and outcomes.
- No implementation file has been changed at this checkpoint. No tests/build/lint were run: there is no local repository checkout or frontend runtime in this execution environment. Hosted CI will be the executable verification substrate after commits.
- Next: complete call-site and benchmark-hook survey; settle the typed source/batch/result contracts and byte accounting; then implement and verify in independently reviewable commits.

### 2026-12-26 — outward survey and effect-consumer audit

- Vertical generalization (instance to class): a batch import accepts a fully materialized array of unbounded content strings, so a caller can represent and retain the whole corpus before the first bounded transport operation. The problem is not the observed Promise.all alone; it is the input type and ownership contract requiring content to exist before the consumer can apply a limit.
- Horizontal generalization (class to structural relation): a resource-producing boundary materializes an aggregate of effectful inputs before a downstream consumer applies its batch ceiling. Replacing the current feature or module preserves that relation; the same class can recur whenever deferred external resources are first converted into a whole-corpus value collection and only later passed through a bounded sink.
- Question (a), type/contract answer: stage a source descriptor with validated metadata and an explicit deferred read capability; make the shared importer the only owner of read concurrency, batch admission, byte accounting, transport and outcome reduction. The staged wizard plan carries these source handles, never rawContent. The request adapter accepts only the bounded batch and refuses an over-budget serialized body before fetch.
- Question (b), operational lapse: the initial shared helper and service were correctly reused, but the shared signatures were shaped around eager LibraryImportInput arrays. The frontend count cap was mistaken for a working-set ceiling; service chunk creation and result accumulation reproduced the same all-corpus ownership at later stages. The wizard's Finish-only effect boundary was preserved, but reads were moved earlier than that boundary's staging model required.
- Call-site survey: GitHub code search found filesToInputs only in useLibraryImport.ts and useWizardImportStaging.ts; collectDroppedFiles is called by those two composables and the Library test; LibraryService.importGames production callers are the same two composables. lastOutcomes is exposed only by the Library composable and its test; the Library panel renders aggregate counts, not the outcome array. The setup wizard consumes only the errored count. Thus no caller requires retention of all per-file outcomes.
- Browser harness survey: installSgfLoadBrowserBenchmark is installed through the existing dev-only installPerfScenarios path in frontend/src/composables/perf/scenarios.ts; the existing Playwright driver creates a fresh non-persistent BrowserContext, including on CDP attach. The new browser fixture can extend this hook and driver rather than introduce another bootstrap or weaker isolation.
- Adjacent single-file survey: frontend/src/composables/sgf/useSgfLoader.ts is the only other File.text() consumer found. It creates one board per file and awaits files sequentially; it does not construct an aggregate of raw import contents or call the library import endpoint. Disconfirmed as an instance of this specific bulk-import class.
- Backend boundary disposition: backend/api/routes/library.py receives a Pydantic ImportGamesRequest; the GameLibraryService count cap therefore runs after FastAPI body decoding. That is a distinct ingress-ordering class already covered by canonical GDC #697 (https://github.com/KodBena/LengYue/issues/697) and remediation #698 (https://github.com/KodBena/LengYue/issues/698). It remains open and is not closed or claimed by this frontend task. #732's request-byte cap protects SPA batch construction and transport, not FastAPI's pre-decode allocation.
- Quantification universe at this checkpoint: Library importer, wizard staging/owner, library service, both UIs, domain and transport types, focused tests, all direct callers, benchmark installation/driver, and the other frontend File.text() consumer were inspected. Backend ingress is an explicitly excluded, separately tracked surface as above. No other frontend production caller of the eager bulk helper or import service was found.
- Result-retention disposition: reduce per-file outcomes in input order into counts plus a bounded error sample; no production consumer needs the complete flattened outcome array. Preserve exact per-file created/deduplicated/error accounting and no-retry stop-on-request-failure behavior.
- No implementation code changed in this survey checkpoint. Runtime tests and benchmarks remain unrun because this environment has no checkout or frontend runtime; no performance result is claimed.
- Next: finalize count/byte/concurrency budgets and exact source/summary/transport types, then implement the shared pipeline and exact pre-fetch JSON byte check before wiring the two import surfaces.
