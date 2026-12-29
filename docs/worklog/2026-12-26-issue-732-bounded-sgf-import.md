# Issue #732 — bounded SGF import across Library and setup wizard

**Issue:** [#732](https://github.com/KodBena/LengYue/issues/732)  
**Parent:** #607 — restore reliable automated end-to-end performance testing  
**Branch:** `feat/732-bounded-sgf-import`  
**Base:** `docs/607-performance` at `bd28f33911f91262365472ddb1e7b482914fb598`

## Resume here

- **Branch:** `feat/732-bounded-sgf-import`
- **Base:** `docs/607-performance` at `bd28f33911f91262365472ddb1e7b482914fb598`
- **Latest verified HEAD before this checkpoint:** `31449f6dd08c36bf2727685c4de3a9e2b2173043`
- **Git state:** append-only commits; no history was rewritten. Updates were made via the GitHub repository interface because this execution environment has no local checkout.
- **PR:** [#737](https://github.com/KodBena/LengYue/pull/737), targeting `docs/607-performance`.
- **Scope:** one shared frontend Library import pipeline used by Library import and setup-wizard Finish. Backend pre-decode request-body protection remains separate under #697/#698.
- **Source contract:** `LibraryImportSource` contains one native immutable `File` handle. The same object owns the filename, byte length, optional `webkitRelativePath`, and deferred `text()` reader. The wizard plan stores only these handles; it never stores `LibraryImportInput.rawContent`.
- **Single pipeline:** `library-import-planner.ts` admits ordered batches by file count, `File.size`, and conservative JSON expansion estimate. `library-import-pipeline.ts` owns at most four concurrent reads, materializes only the current admitted batch, sends it, reduces outcomes, and proceeds to the next batch.
- **Budget SSOT:** `library-import-budget.ts`: 1,000 files, 8 MiB source bytes per batch, 64 MiB exact serialized JSON bytes per request, four concurrent reads, 20 retained error samples, 512 characters per message. The API adapter serializes once, counts exact UTF-8 bytes, and refuses an over-budget body before `fetch`.
- **Bounded result:** callers receive aggregate created/deduplicated/errored counts, a capped error sample, completed/read counts, and peak working-set metrics; the complete corpus-wide outcome list is no longer retained. Read errors are clipped before entering the per-batch failure array.
- **Wizard lifecycle:** stage/cancel does not call `File.text()` or the import service. Finish is the only import trigger and clears staged File handles in `finally`, including on a failed request.
- **Stress witnesses:** `npm run perf:sgf-import` creates 20,000 lazy native File handles of 10 KiB each under a 192 MiB V8 heap cap; it verifies source order, per-file error counts, response cardinality, capped samples, batch/request/read limits, and reports heap and RSS separately. `npm run perf:sgf-import:browser` mounts the production Library and wizard SFCs in the existing isolated Playwright context and locally stubs the import endpoint.
- **Verification:** the corrected typecheck passed in CI. The full Vitest suite then reported 2 failures in `library-import-pipeline.test.ts`; the failures are being corrected as invalid test fixtures (byte budget inconsistent with the tested count, and a synthetic File whose declared size did not match its reader payload). No local suite, lint, build, Node stress, or browser stress result is claimed.
- **Next:** re-run PR CI after this fixture correction; then run the explicit Node and browser stress commands in a real frontend runtime and inspect their reports before treating #732 as complete.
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

## Implemented contract

The implementation is no longer provisional design. The source handle is a native `File` value, not separate size/read/path fields; missing or empty `webkitRelativePath` is normalized to `null` at the planner boundary. The planner, budget and execution state machine are separate modules (183, 34 and 296 source lines respectively, within the frontend's soft size budgets). The service adapter maps only one bounded batch to the wire and the API client checks the serialized UTF-8 request size before transport. The wizard retains handles until Finish/Cancel, and Finish drops them after the one commit attempt. The browser stress witness mounts both production SFCs rather than only calling their underlying composables.

## Verification plan

Run from `frontend/` in a real checkout:

```sh
npm run test:run -- tests/unit/services/library-import-pipeline.test.ts tests/unit/services/library-service.test.ts tests/integration/api-client-isolation.test.ts tests/integration/library/useLibraryImport.test.ts tests/integration/library/useWizardImportStaging.test.ts tests/integration/useSetupWizard.test.ts
npm run build
npm run lint
npm run perf:sgf-import
# With the Vite development server available at http://localhost:5173:
npm run perf:sgf-import:browser
```

The browser command accepts the existing harness options, including `--connect CDP_URL`; it always creates its own non-persistent BrowserContext and closes only that context. Both import endpoint responses are local synthetic responses. The Node runner reports V8 heap, RSS, external and ArrayBuffer observations separately; do not treat heap as a substitute for RSS.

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


### 2026-12-26 — shared bounded contract and implementation

- Replaced eager content-bearing import input at the producer boundary with `LibraryImportSource`, which contains one native `File` handle. This prevents a caller from supplying a small declared byte count alongside an unrelated, larger content reader. `webkitRelativePath` is read from the same File handle and missing/empty values map to null.
- Added the single budget registry: maximum 1,000 files, 8 MiB of source bytes, 64 MiB of exact JSON request bytes, four concurrent reads, 20 error samples and 512 characters per retained error message.
- Added a pure ordered batch planner. It uses `File.size` and a conservative six-by source-byte JSON expansion ceiling plus exact serialized metadata. Oversized files are rejected before reading; a pending earlier batch is flushed before an oversized-file outcome so input order is preserved.
- Added the shared pipeline. It reads through a fixed worker pool, preserves source order despite concurrent completion, submits one batch, reduces per-file outcomes into counts plus a bounded error sample, and stops on request-level failure without retrying or claiming unconfirmed items completed.
- The API adapter serializes the request body once, computes its exact UTF-8 length without a second body-sized byte array, and rejects an over-budget request before `fetch`. The library service is the single transport adapter for both UI paths.
- The Library UI now supplies deferred File handles and displays request/file-confirmation progress. Wizard staging stores those same handles without reading; only Finish calls the shared import service, and Finish clears the plan in `finally`. Cancel clears the plan without reads or import calls.
- Added focused tests for batch count/byte admission, concurrent read limits, source ordering, request-level failure, oversize refusal before read, exact request serialization, capped per-file errors, Library import, wizard stage/commit/cancel and Finish handle release.
- Added the standalone 20,000 × 10 KiB lazy-file Node witness. Its transport injects deterministic per-file errors every 997th source, verifies strict ordering/cardinality, checks aggregate error counts and capped/omitted samples, and reports observed memory channels separately. The package script caps V8 heap at 192 MiB.
- Extended the existing isolated Playwright driver. It locally fulfills only the import endpoint, mounts the real `LibraryImportPanel` and `WizardStepSgfImport`, drives Library import, wizard Finish and wizard Cancel, and checks their rendered/ownership behavior plus actual request counts and body sizes. The existing fresh-context and CDP isolation rules are retained.
- Split planner, budget and execution into separate files to meet the frontend file-size posture; added all three to `frontend/FILES.md`.
- Outward survey/disposition remains as recorded above: the only other frontend `File.text()` caller is the single-file board loader, which is not an aggregate import instance; backend pre-decode request-body limits remain #697/#698 and are not solved by this change.
- No local tests, build, lint or stress workloads were run: this execution environment has no checkout or frontend runtime. The branch's code has been inspected through the repository interface, but executable verification remains outstanding. Do not mark the work complete or close #732 until hosted CI and both stress witnesses have been inspected.


### 2026-12-26 — second hosted CI finding: fixture contracts matched to native File

- Corrected the pipeline unit-test source factory to construct a Blob-backed `File` with actual byte length `sizeBytes`, then override only `text()` for deterministic reads/failures. This keeps the test source internally consistent with the production source contract: `File.size` and `File.text()` describe the same resource.
- Corrected the concurrency test's budget to admit ten one-byte Files in the same planned batch while isolating the independent three-reader concurrency bound. Its prior eight-byte ceiling correctly split the ten-file input into 8+2; the assertion for a ten-file batch was inconsistent with the budget.
- Corrected the request-level-failure test's two source sizes to five bytes to match the five-character `first` and `later` payloads. Previously the pipeline rightly rejected those malformed test sources before reaching the injected transport failure.
- These are test-fixture contract corrections only; the production guard that rejects content inconsistent with `File.size` remains intact.
- Verification evidence before this correction: PR CI run `51891696606` on commit `31449f6dd08c36bf2727685c4de3a9e2b2173043` passed `vue-tsc -b`, `vmThreads`, `vmForks`, request-counter, and Intlify VM teardown checks; the full configured Vitest suite reported 4,335 passed, 8 skipped, 2 failed (both in the new pipeline test file). Lint/build were skipped by workflow dependency after the suite failure.
- Operational lapse: this fixture mismatch was not caught before PR creation because no local frontend runner was available and the hosted suite was the first executable test of the change. The worklog preserves this as a verification-process defect; do not claim clean tests until the next run passes.


### 2026-12-26 — browser fixture's API stub strengthened

- The isolated Playwright driver now imports `LIBRARY_IMPORT_BUDGET` from its source-of-truth module and validates every synthetic import request before returning outcomes: games array shape and count, each `raw_content` string, nullable/string `source_path`, aggregate source bytes, exact serialized body bytes, and per-file response cardinality.
- The driver now identifies the backend origin via `--api-origin` (defaulting to the same `VITE_API_BASE_URL` / `http://localhost:8764` fallback as the SPA). All requests to that origin are either explicitly stubbed or refused locally: unknown reads return a deterministic 404 and non-import mutations are aborted. The benchmark does not pass unmodeled backend traffic through to a real backend.
- This change strengthens fixture isolation; it does not change the production import pipeline.
- The browser workload remains unexecuted in this environment. It must still be run against the Vite dev server and its report inspected before issue closure.


### 2026-12-26 — PR #737 review remediation

- (a) Type/contract answer — duplicated UTF-8 accounting: utf8ByteLength now has one domain-neutral home in frontend/src/lib/utf8-byte-length.ts. Both the exact request transport check and planner estimate import that function. The planner exposes its conservative request-byte estimate so a regression test compares it with the exact serialized body for control characters, quote/backslash escaping, U+2028/U+2029, astral characters and unpaired surrogates.
- (b) Operational lapse: the estimator and transport helper were independently copied, and no parity witness covered the adversarial string cases where their byte units must remain identical.
- (a) Type/contract answer — malformed per-file source metadata: the ordered planner already has the discriminated PlannedWork = PlannedBatch | RejectedSource result. Every source-admission exception is now translated into that file's RejectedSource, after flushing any earlier batch, rather than escaping the generator and aborting the import. The existing per-file outcome reducer accounts for it and continues in order.
- (b) Operational lapse: sourcePathOf was allowed to throw from an estimator called outside the per-source failure boundary; tests covered read failures but not malformed native-handle metadata at planning time.
- (a) Type/contract answer — staged-list cardinality: the wizard staging contract now exposes WizardImportStagingView, not the complete File-handle array. The view carries total count, at most 100 filename strings, an omitted count and an oversized-file count. The renderer cannot iterate the corpus through the public staging interface.
- (b) Operational lapse: a CSS max-height/scroll container was mistaken for a bound on DOM node creation. The browser fixture's 20,000-file case did not previously assert a bounded preview projection.
- Read-progress events are now published after each successful File.text() completion, preserving the existing Reading X / N interaction instead of waiting for an entire batch. A delayed second-read regression witness holds the batch open while asserting that the first completion is visible.
- Removed the unused IMPORT_MAX_FILES_PER_BATCH service export; count-limit tests now read LIBRARY_IMPORT_BUDGET.maxFilesPerBatch, the sole budget owner.
- Removed the obsolete wizard.sgfImport.reading key from all four locale catalogs and corrected staging failure copy in each catalog. Added localized bounded-preview and early oversized-file warning messages.
- The wizard computes a size warning from the same LIBRARY_IMPORT_BUDGET.maxSourceBytesPerBatch value used by the planner. Oversized files remain in the staged selection so Finish still produces the canonical per-file rejection; the user is warned before committing.
- Separate multi-user ingress risk: canonical GDC #697 and remediation #698 remain open. The browser's request-byte ceiling does not bound FastAPI allocations before body decoding, and this frontend PR must not claim that protection. Direct-backend exposure and cross-route ASGI boundary work remain a separately tracked release concern.
- Remaining memory observation: the six-times source estimate can still produce up to 48 million UTF-16 code units for control-character-heavy inputs under an 8 MiB source cap. A two-byte-per-code-unit representation would be about 96 MiB; the runtime may use a more compact representation for ASCII. This remains bounded per batch but is not a measured RSS ceiling. No tighter process-memory budget is introduced without a measured runtime envelope; no RSS bound is claimed.
- Verification: this execution environment has repository API access but no local checkout or frontend runtime. No local Vitest, typecheck, lint, build, Node stress or browser stress result is claimed. Hosted PR CI must validate the exact commit; the two prescribed stress commands remain required before #732 closure.

### 2026-12-26 — staging-view consumer audit correction

- Hosted typecheck exposed two further consumers of the removed public staging plan: SetupWizardModal passed the staged count into the Finish step, and useSetupWizard.finish used the plan length as its empty-plan guard. Both now consume the count-only WizardImportStagingView; the Finish-step source comment was updated. The previously missed SetupWizardModal consumer was an incomplete call-site survey before the first hosted typecheck. No raw File handles are re-exposed to the render tree.

### 2026-12-26 — consumer-audit provenance and progress callback boundary

- Provenance correction for the preceding staging-view entry: the source consumer sweep found the useSetupWizard.finish() empty-plan guard before hosted typecheck; the first hosted typecheck specifically exposed the remaining SetupWizardModal.vue staged-count binding. Both production consumers were migrated to WizardImportStagingView. WizardStepFinish.vue's source comment was updated as well.
- Per-read progress notification runs outside the File.text() error-classification boundary. A subscriber exception is retained as a fatal orchestration error; workers stop admitting subsequent reads, already-started reads settle, and the original subscriber exception is propagated. It is not converted into a per-file file-read error. A regression test verifies the later source is not read and transport is not called.
- The first hosted typecheck failed on the missed SetupWizardModal plan reference; the follow-up commit corrected it and the subsequent hosted typecheck passed. No test-suite, lint or build result is implied by that typecheck result.

### 2026-12-26 — planner boundary precision and exact verification

- Precision to the earlier planner entry: the per-file `RejectedSource` translation is specifically for malformed optional `webkitRelativePath` metadata (including a throwing getter). The declared core input contract (`LibraryImportSource.file` is a native `File`, with a usable name, text reader and safe size) is validated before that metadata catch. A violation of the core File-handle contract is refused as a caller-contract failure; it is not represented as a `RejectedSource` carrying an invalid object that the outcome reducer would need to dereference. The malformed-path rejection therefore retains a valid native File and safe filename for the error sample.
- The catch is deliberately scoped to path extraction / request-estimate construction after native File validation. On failure it flushes the earlier accepted batch, emits this source's rejection, and continues the ordered plan.
- The first full Vitest run exposed a malformed test fixture: the ordering witness returned `before` / `after` strings (6 / 5 code units) while its mock File handles declared size 1. The pipeline correctly refused the forged read result. The fixture was corrected to declare sizes 6 and 5; no production validation was weakened.
- Exact PR-head verification: commit `2e9801c5606bbbb122103a81e6cb3ecf5e3bf1ae`, GitHub Actions run `51949344232` (`frontend-static-ci`) completed successfully. Typecheck, vmThreads and vmForks timing regressions, request-counter contract, Intlify VM teardown witness, full configured Vitest (364 files passed, 3 skipped; 4,343 tests passed, 8 skipped), ESLint, and production build all passed.
- This remains frontend/client-side protection only. GDC #697 and remediation #698 remain open; the GDC's outward survey names `library.py::import_games` as a confirmed pre-decode candidate. The ASGI byte-counting boundary must refuse streamed/raw request bytes before FastAPI/Pydantic constructs DTOs. No multi-user server-side request-memory isolation or pre-decode guarantee is claimed by this PR.
- The review's 96 MiB worst-case UTF-16 serialized-string observation remains a caveat, not a measured RSS cap. The current guarantee is bounded per batch and independent of corpus size; a tighter heap/RSS contract requires measured decoder/string amplification and a supported runtime memory envelope.

### 2026-12-26 — PR #737 browser benchmark consumer correction

- **(a) Type/contract answer — runtime consumer outside the checked interface:** the browser benchmark embedded a large consumer of `SetupWizard` inside a serialized `page.evaluate()` callback in an `.mjs` driver. The callback was not part of either TypeScript project; after `WizardImportStaging.plan` was removed, typechecked production consumers failed correctly, but this runtime-only consumer remained stale. The scenario now lives in `src/benchmarks/sgf-import-browser-scenario.ts`, inside `tsconfig.app.json`'s checked `src/**/*.ts` universe. It consumes `useSetupWizard()`'s declared `SetupWizard` / `WizardImportStaging` return contract, so a future reference to the removed `plan` member is a compile-time error. The Node Playwright driver only loads the typed scenario module from the Vite dev server.
- **(b) Operational lapse:** the initial outward consumer survey covered source-level TypeScript/Vue call sites but did not quantify the separate runtime-evaluated JavaScript surface. The browser benchmark's `page.evaluate()` callback was an untyped island and no browser benchmark run followed the public staging-view change.
- Replaced all four removed-`plan` dereferences with `view.value.totalFiles`; renamed the cancellation report metric to `stagedAfterCancel`.
- Strengthened the browser witness itself: for a 20,000-file selection it asserts the typed preview is capped at 100, the omitted count is correct, and the mounted wizard DOM contains exactly the bounded number of staged list items. Finish and Cancel both assert that the staged count returns to zero without residual rendered names; Cancel must not read file content or invoke the service.
- **Verification:** the scenario is now within the application TypeScript project, and the Node driver delegates rather than reimplementing its contract. Hosted CI must typecheck this module on the exact commit. The Playwright browser stress command `npm run perf:sgf-import:browser` remains a separate runtime witness; it has not been run in this repository-API-only execution environment, so no browser execution result is claimed.


### 2026-12-26 — PR #737 browser scenario type-check verification

- Exact code-bearing commit: `0069739377bc186dfcc6aa9ea684b273108cd405`.
- GitHub Actions `frontend-static-ci`, run [51954017272](https://github.com/KodBena/LengYue/actions/runs/51954017272), completed successfully: workspace-document contract, TypeScript typecheck, vmThreads and vmForks timing regressions, request-counter contract, Intlify VM teardown witness, full configured Vitest, ESLint, and production build all passed.
- The 20,000-file browser scenario itself was not executed in this repository-API-only session. The PR's runtime witness remains `npm run perf:sgf-import:browser`; its execution result must be recorded separately before the #732 browser-stress closure gate is discharged.


### 2026-12-26 — 20,000-file browser stress execution

- The isolated browser stress command completed successfully from a working tree whose terminal prompt identified `feat/732-bounded-sgf-import`. The captured terminal output does not include the checked-out source SHA; do not infer one from the artifact-only commit.
- Output provenance: artifact commit [`d6a06bb08cd15def1e91709370217e8870c81889`](https://github.com/KodBena/LengYue/commit/d6a06bb08cd15def1e91709370217e8870c81889), which adds the raw [terminal output](https://github.com/KodBena/LengYue/blob/d6a06bb08cd15def1e91709370217e8870c81889/frontend/ephemera/import/stdio.txt) and [browser report](https://github.com/KodBena/LengYue/blob/d6a06bb08cd15def1e91709370217e8870c81889/frontend/ephemera/import/browser.json). These files remain on the artifact-only `eph-bench-1` branch; they are not production source inputs.
- Workload: 20,000 synthetic 10,240-byte Files per import path (204,800,000 logical source bytes / 195.3125 MiB), with generated content read lazily. Library and Wizard Finish each completed all 20,000 files: 20,000 created, zero deduplicated and zero errored, with 25 requests per path. The browser transport recorded 50 locally fulfilled `/library/games/import` requests and 40,000 files total; no real import request was sent to the backend.
- Working-set/request observations: peak batch 819 files; peak source bytes 8,386,560 / 8,388,608-byte budget; peak raw string bytes 16,773,120 (within the 2× source-byte bound); peak serialized request 8,417,723 / 67,108,864-byte budget; peak concurrent reads 4 / 4.
- Wizard stage/Finish/Cancel assertions all completed: the source scenario throws unless the 20,000-file staging view is reduced to 100 preview names and 19,900 omitted, the mounted list has exactly 100 items, staging itself reads no content, Finish clears the staged view, and Cancel clears all handles without reads or another service call. The report records 20,000 staged before Cancel, zero after, and unchanged reads (40,000) and service calls (2).
- Browser heap samples were 77,975,838 bytes before, 281,382,375 bytes peak, and 220,512,866 bytes after. These are Chromium JS-heap observations only; they are not RSS measurements or post-GC retained-heap evidence.
- Diagnostic qualification: the report contains eight console diagnostics. The harness blocked the unauthenticated `/auth/token` and `/auth/register` mutations locally; its unmodeled `/resources/visit-distribution` read received the harness's deterministic 404. The import scenarios nevertheless completed. This run is evidence for the bounded-import witness, not a clean-console/bootstrap witness.
- **Gate disposition:** the browser stress witness is now executed and passed. The separate `npm run perf:sgf-import` Node witness (20,000 lazy Files under the 192 MiB V8 heap cap, with heap and RSS reported independently) was not included in this artifact commit and remains outstanding. Do not close #732 until that Node report is inspected as well.


### 2026-12-26 — Node 26 V8 heap-limit contract correction

- **(a) Type/contract answer — resource-dimension conflation:** the original witness compared one scalar named `heapLimitMiB` from `v8.getHeapStatistics().heap_size_limit` (the aggregate V8 heap limit) to a ceiling that had been calibrated as though `--max-old-space-size=192` constrained that same aggregate. These are different resource dimensions. The corrected contract gives `V8OldSpaceLimitMiB`, `V8SemiSpaceLimitMiB`, and `V8TotalHeapLimitMiB` distinct branded types. The launch configuration has one owner; its typed launcher derives both V8 flags from it, and the witness validates the configured per-space caps separately from the measured aggregate limit. A per-generation value can no longer be substituted for the total-heap value at the typed contract boundary.
- **(b) Operational lapse:** the initial runner assumed that a 192 MiB old-space setting would keep `heap_size_limit` below 256 MiB, without executing the actual package command on the supported Node 26 runtime or testing the two measurements independently. The user's Node v26.13.1 execution disproved that assumption: it reported a 288 MiB total heap limit. Hosted CI did not run the standalone stress command, so the miscalibrated runtime guard escaped that suite.
- Retained the intended 192 MiB old-space ceiling and explicitly set each V8 semi-space to 16 MiB. Node documents the young generation as three times the semi-space size; this constrains the aggregate heap as well. The observed total remains independently required to be <=256 MiB. The benchmark report now labels old-space, semi-space and total-heap limits separately.
- Added a typed launcher and one shared branded memory contract; the launcher derives its child-process flags from the contract. The benchmark refuses missing or mismatched flags, invalid V8 statistics, or an aggregate heap above the total ceiling.
- Added regression tests for the expected 192/16/256 configuration, missing or mismatched per-space settings, the exact 288 MiB aggregate-limit failure, and invalid heap statistics.
- Verification: hosted `frontend-static-ci` run [51956908100](https://github.com/KodBena/LengYue/actions/runs/51956908100) completed successfully on code commit [`d804d507`](https://github.com/KodBena/LengYue/commit/d804d507b7a8d88ade0104a5322a6e1fd7fdd23c): TypeScript typecheck, targeted VM/request/Intlify regressions, full configured Vitest, ESLint and production build all passed. This CI run did not execute the 20,000-file Node witness.
- **Outstanding runtime verification:** rerun `npm run perf:sgf-import` under the user's Node 26.13.1 runtime and inspect the resulting `.benchmarks/sgf-import/node-memory-witness.json`. The standalone Node witness remains outstanding; no #732 closure claim is made by this correction.


### 2026-12-26 — Node 26 runtime heap-contract regression witness

- Extended the heap-contract test beyond synthetic inputs: it now spawns the actual Node runtime with the configured `--max-old-space-size` and `--max-semi-space-size` flags, reads `v8.getHeapStatistics().heap_size_limit` in that child, and asserts the measured aggregate does not exceed 256 MiB. The test sources both option values from the same typed budget as the production benchmark launcher.
- This test runs in the frontend CI job's Node 26 environment. It passed together with the complete configured Vitest suite on [`8c5205da`](https://github.com/KodBena/LengYue/commit/8c5205da66b671ddf8c35f66ff05dcaddc522651).
- GitHub Actions [`frontend-static-ci` run 51957205668](https://github.com/KodBena/LengYue/actions/runs/51957205668) completed successfully: workspace contract, TypeScript typecheck, targeted VM/request/Intlify regressions, full Vitest suite (including the real Node child-process heap-limit assertion), ESLint, and production build all passed.
- This is a runtime configuration regression test, not the full corpus workload. The standalone `npm run perf:sgf-import` 20,000-file Node witness still needs to be run and its JSON report inspected before #732 can close.


### 2026-12-26 — 20,000-file Node memory witness execution

- The Node stress command completed successfully under Node v26.13.1 / V8 14.6.202.34-node.40 on Linux x64. The terminal capture identifies the source checkout as `feat/732-bounded-sgf-import`; it does not print the exact source SHA, so the exact tested checkout SHA is not asserted here.
- Artifact provenance: the artifact-only [`eph-bench-1` commit `02848bff`](https://github.com/KodBena/LengYue/commit/02848bff33f6056ad3723f4f81b3173c370f23d8) adds the [Node terminal output](https://github.com/KodBena/LengYue/blob/02848bff33f6056ad3723f4f81b3173c370f23d8/frontend/ephemera/perf-sgf-import/stdio.txt) and [full JSON report](https://github.com/KodBena/LengYue/blob/02848bff33f6056ad3723f4f81b3173c370f23d8/frontend/ephemera/perf-sgf-import/node-memory-witness.json). The branch remains a data-only landing place; neither artifact is a production source change.
- Workload: 20,000 native File handles × 10,240 bytes = 204,800,000 logical source bytes (195.3125 MiB). Each SGF payload was generated inside `File.text()`; the corpus contents were not preloaded. The one expected corpus-sized input collection is the 20,000 lightweight File handles and their metadata.
- Pipeline completion and semantic witness: all 20,000 files were read and completed in input order. The deterministic transport returned 19,979 created and 21 intentionally injected per-file errors (indices 0, 997, …, 18,943); zero deduplications. The run produced and accounted for exactly 20,000 outcomes, with the next expected source index reaching 20,000. It retained the first 20 error samples and counted the remaining one as omitted.
- Working-set and request maxima: 819 files per batch; 8,386,560 source bytes against 8,388,608 (8 MiB); 16,773,120 raw-string bytes against the 16,777,216 (2× source-byte) witness bound; 8,417,710 serialized request bytes against 67,108,864 (64 MiB); four simultaneous reads against the limit of four. The transport was called 25 times. At most 819 response outcome records existed in one response; no all-corpus chunk list or flattened outcome collection was retained. Progress emitted 20,075 events.
- V8 configuration: old-space limit 192 MiB, each semi-space 16 MiB, aggregate V8 heap limit 240 MiB (251,658,240 bytes), below the 256 MiB aggregate ceiling. Peak observed JS heap use was 126,914,648 bytes (about 121.0 MiB); before/after samples were 58,102,504 / 99,155,600 bytes.
- Process memory is reported separately: RSS before 355,635,200 bytes (about 339.2 MiB), peak 443,695,104 bytes (about 423.1 MiB), after 443,695,104 bytes. The V8 old-space cap is not an RSS cap; this run makes no claim that process RSS is limited to 192 MiB. External and ArrayBuffer observations are present in the JSON report as separate channels.
- All 14 machine-readable checks are `true`: complete/read cardinality, created/error counts, outcome cardinality and order, source/raw/request byte bounds, count bound, read concurrency, bounded error samples and omitted count, per-response outcome retention, and transport/batch count parity.
- Cross-runtime comparison with the previously recorded browser witness: both exercise 20,000 × 10 KiB lazy sources, four concurrent reads, 819-file / 8,386,560-byte peak batches, 16,773,120 raw-string bytes, and 25 batches per import path. The Node witness deliberately injects 21 errors to exercise per-file error semantics; the browser stub returns 20,000 successful outcomes on each of Library and Wizard Finish. These distinct outcomes are intentional fixture designs, not a discrepancy.
- Browser heap samples remain page-JavaScript observations, while this Node report includes process RSS. They are different process/runtime memory channels and are not directly interchangeable.
- **Gate disposition:** both prescribed 20,000-file stress witnesses are now executed and their reports inspected. Alongside the hosted CI success on code-bearing commit [`8c5205da`](https://github.com/KodBena/LengYue/commit/8c5205da66b671ddf8c35f66ff05dcaddc522651) (run [51957205668](https://github.com/KodBena/LengYue/actions/runs/51957205668)), the #732 verification gates are satisfied. The remaining client-side bounds do not alter the separately tracked FastAPI pre-decode ingress boundary in #697/#698.


## 2026-12-26 — Large singleton import admission clarification

The original admission rule treated the 8 MiB source-byte ceiling as an
absolute per-file limit. Review of the measured 64 MiB request envelope showed
that interpretation was unnecessarily restrictive for large annotated SGFs.
The contract is now explicit and shared by the planner and isolated browser
transport:

- A multi-file batch may contain at most 8 MiB aggregate source bytes.
- A single-file batch may exceed 8 MiB, provided its conservative JSON-escaped
  request estimate fits the 64 MiB serialized request ceiling. The exact
  transport measurement still enforces that ceiling before the request is
  issued.
- The 8 MiB working-set witness from the 20,000 × 10 KiB stress run remains
  unchanged; that workload uses multi-file batches and still peaks at 8,386,560
  source bytes. This exception is not a relaxation of the multi-file bound.

The initial worklog entries above remain the historical record of the original
rule and stress evidence; this addendum records the superseding singleton
exception without rewriting that history.


## 2026-12-26 — Standalone memory witness follows singleton admission

The standalone Node memory benchmark now removes its stale per-file 8 MiB
rejection and preflights a synthetic source handle through
`planLibraryImportBatches`. It therefore exercises the exact conservative
request-byte admission used by Library and Wizard imports before beginning the
stress run. Its batch-source and raw-string witness ceilings now admit either
the 8 MiB multi-file aggregate or the explicitly selected singleton size; a
multi-file batch larger than 8 MiB still fails the witness.
