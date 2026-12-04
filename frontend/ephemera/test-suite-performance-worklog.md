# Frontend test-suite performance — resumable work log

## Resume here — 2026-12-04

### Option B executed — optional User Timing boundary

- Second-opinion dispatch accepted the VM root cause and required a concrete disposition. Option B selected: application-owned User Timing calls are optional diagnostics and must not be able to break an interaction or analysis callback when a host lacks `mark` / `measure`.
- **Defect-class type answer:** represent the capability result explicitly as `recorded | unavailable | failed`; a typed `UserTimingMeasureRequest` distinguishes a named-mark interval from a numeric start-time interval. `tryUserTimingMark`, `tryUserTimingMeasure`, and `tryUserTimingNow` validate the runtime capability at the boundary, preserve method receiver, and never propagate telemetry failures.
- **Operational lapse:** production dev harnesses and instrumentation directly assumed that a global named `performance` implemented every User Timing method. Vitest's VM jsdom context disproved that assumption; non-critical telemetry could escape a button click as an unhandled exception.
- The implementation routes all direct application-owned mark/measure callsites through the capability boundary: popover stress harness, shared autonav core, scenario context, first-packet ledger mark, and analysis packet handler measurement/clock. Browser calls retain original names, detail payloads, mark intervals, and start-time measurement semantics when supported. Missing/throwing methods are explicitly reported by the helper outcome, not swallowed by application state/control logic.
- Added Node unit tests for receiver preservation, detail forwarding, missing/throwing mark, both measure request forms, invalid start-time refusal, and optional clock reads.
- These files are **authored but not locally executed by this assistant** (the GitHub-backed editing session has no local worktree). Static CI and user runtime validation remain required. Do not mark the VM pools green until the two single-file tests have zero unhandled errors and Doctor confirms the project candidate.
- User also checked `grep -q 'shouldUpdateComponent\|emitsOptions' /tmp/lengyue-no-isolate-integration.log`; it returned 1 for a 30k-line log. Therefore the latest saved full-project log does **not** contain the previously Doctor-attributed Vue stack. This does not yet establish whether the run passed, failed differently, or the capture command differed; request the concise summary/error lines from that log before assigning a root cause. Keep the shared-state track independent of Option B.
- Option B source + tests were committed in `a31a31f5f2e043a9b5a1e67d304f6ab759ce2c93` (`fix(frontend): make User Timing instrumentation best-effort`). A follow-up commit corrects comments/formatting and refreshes these resume instructions; it does not change the User Timing contract.


### Latest integration Doctor rerun — post-fix, user-supplied

- The user reran `npx vitest doctor --project integration` on the updated branch after source commit `5251f5092769f1afda1069e3ac2912d7aedb8fa3`.
- Baseline `threads + isolate:true`: **48.13 s** (minimum of two runs). `vmThreads`, `vmForks`, and `isolate:false` all failed; no alternative candidate is accepted.
- Both VM pools now report the **same active call path**: `Proxy.toggle` in `src/composables/useAutoPopoverPerf.ts:92`, called by the `DebugMenu.vue:130` button handler, through jsdom's click dispatch. The last test reported before the error was `clicking while connected flips the label to the explicit "On" state, not hue alone` in `DebugMenu-popover-stress-disabled.test.ts`.
- **Full single-file reproducer supplied:** both `npx vitest run --project integration --pool=vmThreads tests/integration/DebugMenu-popover-stress-disabled.test.ts --reporter=verbose` and the corresponding `--pool=vmForks` command produce the exact same exception: `TypeError: performance.mark is not a function` at `start src/composables/useAutoPopoverPerf.ts:74:17`. All three test assertions report passed, but each run has **1 unhandled error**; these are failures, not green runs. The error occurs synchronously when the third test deliberately clicks the enabled stress button and `start()` tries to emit `popover:stress-start`. This directly identifies the missing runtime capability in both VM candidates; the wrapper teardown hypothesis is irrelevant to this error path.
- Source inspection establishes the exercised path: that test deliberately clicks the enabled stress button; `toggle()` calls `start()`; `start()` calls `performance.mark('popover:stress-start', { detail: { target: id } })` synchronously. The single-file reproductions now prove the actual failure is **`TypeError: performance.mark is not a function`** in both VM pools. This is a missing runtime capability on the VM/jsdom global, not an unsupported `detail` argument and not a teardown watcher. Do not mask the error with a test-only no-op: the VM candidate must either receive a correctly typed/owned Performance-mark capability or remain rejected. The bracketed wrapper/unmount repair remains a valid independent fixture-lifetime correction.
- The previous VM report had a different `vmThreads` path through `SyncService.sendSync` / Vue I18n and a teardown-related `vmForks` attribution. The current report no longer shows those excerpts; the service lifetime correction may have removed that earlier path, but Doctor's abbreviated output is not enough to claim every consequence has been eliminated.
- `isolate:false` still fails with Vue's `shouldUpdateComponent` reading null `emitsOptions`, but Vitest now attributes it to `TreeWidget.default-layout-overflow.test.ts`, not the formerly reported `store-mutators.test.ts`. This disproves the earlier *specific* attribution to a stale DebugMenu instance crossing into `store-mutators`; a wider shared-renderer/component-lifecycle issue remains possible but unproven.
- **New source-level lifecycle lead for the TreeWidget attribution (not yet confirmed as the Vue exception's cause):** `TreeWidget.vue` watches `nodeList` immediately and calls `useNodePositionHashes().requestHashFill()`. That owner keeps a module-scope `perBoard` map containing pending sets and 150 ms timers. `useNodePositionHashes.ts` registers a board-close handler that cancels/removes one board's pending work, but it does **not** register a workspace-reset handler. Separately, `node-position-hashes.ts` registers a workspace-reset handler for the hash cache itself. `resetWorkspace()` runs workspace-reset handlers and replaces `store.boards`; it does not call `closeBoard()` for each board. Therefore a pending fill scheduled by a mounted TreeWidget can survive the test's `resetWorkspace()`, fire against its captured old `BoardState`, and repopulate the cache after the cache's reset purge. This is a concrete lifecycle gap and a plausible source of asynchronous shared-state contamination; it is not yet proven to be the null-`emitsOptions` stack. The current TreeWidget test's wrapper unmount does not own/cancel this module-level timer.
- **Second shared-environment leak in the same test fixture (also not yet proven to cause the Vue exception):** `tests/integration/render-count/jsdom-stubs.ts` conditionally installs a no-op `globalThis.ResizeObserver` and `Element.prototype.scrollTo`, but `removeRenderEnvStubs()` restores only the CSS custom properties. It never removes/restores the two globals it installed. The TreeWidget test's `afterEach` calls that incomplete cleanup; with `isolate:false`, the shims remain visible to later files in the same worker. The TreeWidget test also does not reset the workspace in `afterEach`: it resets only in `beforeEach`, so the last test's board and its scheduled hash-fill timer can survive into the next file. Finally, each TreeWidget wrapper is manually unmounted only at the successful tail of its test, not in `finally`; this is another failure-path ownership weakness, but no evidence yet shows an assertion failure caused this Doctor run.
- The VM exception header is recovered exactly (`performance.mark is not a function`) and traced to Vitest 5.1.2's jsdom `setupVM()` path. Option B is now implemented through the typed User Timing boundary documented at the top. The no-isolation track is still unresolved; the user's latest grep found no `shouldUpdateComponent` / `emitsOptions` line in the captured 30k-line log. Obtain the actual test summary and other failures before concluding that candidate's status.
- Before authoring a fix for the queue/reset gap, apply the two-part defect reflex: **type/contract:** the module-scoped fill owner needs a typed lifecycle contract that requires both per-board close and whole-workspace reset (rather than a request-only handle / independently optional registrations); queued work must be invalid once its workspace epoch ends. **Operational lapse:** the owner registered only board-close cancellation while its sibling cache registered workspace-reset purge, so the owner-resource census missed the pending timer/map.
- **No pool/isolation configuration change and no Happy DOM experiment.** Option B is implemented; runtime proof is pending. The shared-state failure has no matching stack in the latest supplied log and needs summary-level clarification.

### Repository, branch and PRs

- Repository: KodBena/LengYue.
- Active branch: `perf/test-suite-environment-setup`, based on `main`.
- Last substantive source commit: `a31a31f5f2e043a9b5a1e67d304f6ab759ce2c93` — `fix(frontend): make User Timing instrumentation best-effort`. The following checkpoint is comment/formatting + documentation only.
- Last verified branch HEAD before this documentation/formatting checkpoint: `a31a31f5f2e043a9b5a1e67d304f6ab759ce2c93`. Re-read the live ref on resumption.
- PR #519: [Speed up frontend tests with isolated threads and a Node-first test matrix](https://github.com/KodBena/LengYue/pull/519), targeting `main`; open. No merge was attempted.
- PR #520: [Correct frontend test-tier and environment guidance](https://github.com/KodBena/LengYue/pull/520), a separate stacked PR on `docs/frontend-test-tier-guidance`. Keep it separate from #519.
- Hosted `frontend-static-ci` run [#87](https://github.com/KodBena/LengYue/actions/runs/47234700566) passed on source commit `5251f5092769f1afda1069e3ac2912d7aedb8fa3`. Documentation-only runs [#88](https://github.com/KodBena/LengYue/actions/runs/47235220748), [#89](https://github.com/KodBena/LengYue/actions/runs/47235405334), [#90](https://github.com/KodBena/LengYue/actions/runs/47237399070), [#91](https://github.com/KodBena/LengYue/actions/runs/47238285836), and [#92](https://github.com/KodBena/LengYue/actions/runs/47240281933) passed. #92 predates Option B. CI for `a31a31f` and its checkpoint is still pending; no test/Doctor runtime evidence is available from the earlier static runs.
- The GitHub-backed editing session does not expose a local worktree, so dirty/clean local status is not observable.

### Current execution design

- Vitest 5.1.2; pool = `threads`; `globals: false`.
- Root-level `isolate: true`; project-level `unit-node` overrides it with `isolate: false` after the project-scoped Doctor validation below. `integration` and `e2e-node` inherit `isolate: true`.
- Three disjoint projects: `unit-node` (124 unit modules, default Node, 11 jsdom directives), `integration` (178 modules, default jsdom, 15 Node directives), `e2e-node` (3 Node modules). Current effective matrix: 131 Node + 174 jsdom.
- The 15 renderless integration tests use `tests/integration/with-setup.ts`, based on Vue's public `createRenderer` API and a typed in-memory host tree. This supplies Vue component lifecycle semantics, not DOM/layout emulation.
- `SyncService.connect()` now returns a typed `SyncServiceConnection` disposal handle. It owns the auth/store watcher stop handles, pending debounce cancellation, and invalidation of late hydration. `useAppBootstrap` owns the production handle for the App lifetime; test fixtures use `withSetupAndDispose`.
- `DebugMenu-popover-stress-disabled.test.ts` now uses a bracketed callback fixture that unmounts the wrapper in `finally`; no `VueWrapper` escapes the fixture lifetime.
- Benchmark selection remains `npm run perf:test-suite` for the whole suite and `npm run perf:test-suite -- --project unit-node|integration|e2e-node` for one configured project.

### Latest full-suite evidence

- User supplied the mixed-isolation full-suite result: 302 files passed, 3 skipped; 3,696 tests passed, 8 skipped; zero unhandled errors.
- Vitest duration: 55.27 s. Benchmark process wall: **55.86 s** across 305 files / 3,704 tests.
- Compared with the immediately preceding full-suite process wall of 65.05 s, this is 9.19 s / **14.1% lower**. It is an observed one-run comparison, not a fully isolated attribution to one setting.
- Duration shares: environment 57%, import 17%, tests 15%, transform 9%, setup 1%, worker 1%.
- Summed parallel-worker phases: environment 83.37 module-s; collection/imports 38.70; tests/hooks 22.59; setup files 1.35; runner preparation 0.97. These overlap across workers and are not additive wall time.
- Raw report path on the user's machine: `frontend/.vitest/test-suite-benchmark/2026-12-03T22-06-00-581Z-50271.json`. It was not uploaded; the transcript omitted `git rev-parse HEAD`, so exact revision provenance is not established.

### Integration Doctor failures and source-root-cause response

- User ran `npx vitest doctor --project integration`. Baseline was `threads` + `isolate: true`, 48.00 s (minimum of two runs). `vmThreads`, `vmForks`, and `isolate: false` failed.
- The traces' file attribution is not treated as exact resource ownership. The vmThreads trace showed `SyncService.sendSync` under a timeout and failed while translating an error through Vue I18n; Vitest attributed it to `useBoardMoveRouting.test.ts`. The service had no explicit connection disposal: Vue watchers were stopped by the renderless host, but its debounced `pendingTimer` was not part of that effect scope. A late save could outlive the fetch stub that its fixture installed.
- The vmForks trace ended at `performance.mark(..., { detail })` inside `useAutoPopoverPerf.stop()`, attributed to `DebugMenu-popover-stress-disabled.test.ts`. The fixture returned mounted wrappers without unmounting them; its `afterEach` changed `store.engine.status` while the component watcher was still live. The active stress harness could therefore be stopped during teardown.
- The `isolate: false` trace showed Vue's renderer reading null `emitsOptions` during `store-mutators.test.ts`. The leaked DebugMenu wrapper is a plausible cross-file Vue instance left mounted in shared-state execution; this remains a hypothesis until the rerun.
- Source correction committed as `5251f5092769f1afda1069e3ac2912d7aedb8fa3`:
  - `SyncServiceConnection` is an explicit typed lifetime handle; `dispose()` is idempotent and stops all three watchers, cancels the debounce timer, invalidates late hydration, and releases the connection state.
  - App bootstrap owns and disposes that handle on unmount, with a guard against completing auth startup after the owner has unmounted.
  - `withSetupAndDispose` binds a non-Vue `dispose()` resource to the temporary Vue host's unmount.
  - SyncService integration fixtures use that helper; a regression test pins cancellation of a queued save and absence of later observations.
  - DebugMenu's fixture now encloses the `VueWrapper` in `try/finally` and unmounts before its test returns / the `afterEach` mutates the store.
- These source-backed mechanisms are fixes, but not yet proven to explain all three VM/shared-state failures. **Required next validation:** rerun `npx vitest doctor --project integration` on this branch and retain the complete output including the exception headers, not only the final 15 stack lines. Determine which candidates now pass and inspect any remaining failure to its actual thrown exception and owner.
- Do not install Happy DOM yet. The earlier proposal to do a temporary package swap is superseded until the three failure paths are re-tested after these ownership corrections. Do not change project pool/isolation speculatively.
- Neither VM candidate passes in the post-fix rerun. Next isolate the direct DebugMenu click under each VM pool to obtain the untruncated exception; then reproduce the shared-isolation renderer error with the full integration project and inspect the failing TreeWidget test plus cross-file owners. Do not select another environment/pool or fold/de-scope on the basis of these abbreviated traces.

### Documentation and process disposition

- The prior README accumulated execution history and a proposed Happy DOM experiment. This was the wrong locus. The README now contains only stable contributor guidance and points to `frontend/ephemera/` for measurement history; experiment output and chronology remain in the worklog and benchmark analysis.
- Adversarial review response: `docs/dispatch/frontend-to-frontend-adr0013-response-integration-env-cost-2026-12-04.md`. The original rebuke remains an open review artifact until the integration Doctor rerun validates the root-cause corrections.
- No local tests, benchmarks, or Doctor runs were executed by this assistant session. The user has now supplied the post-fix integration Doctor run: baseline 48.13 s; all three alternatives fail. Hosted static CI #87 passed typecheck, lint, and production build on the source commit; documentation CI #88/#89 passed. Runtime candidate validation remains unresolved. Do not report any VM candidate as fixed.

### Objective and invariants

Optimize the configured frontend Vitest suite without changing test assertions, test selection, retry semantics, or regression thresholds. Keep per-file isolation by default; relax it only within a project that has passed shuffled shared-state validation and shown a material measured improvement. Treat measurements as evidence with explicit scope, not as proof for unrelated projects or every possible execution order. Preserve failed/inconclusive experiment records. Do not repeat a benchmark merely to regenerate a result already established on the same code and machine; first establish that the candidate or question is materially different.

### Current implementation

The current frontend/vite.config.ts uses:

- pool = threads;
- root isolate = true, with a project-level isolate = false override only for unit-node;
- integration and e2e-node inherit isolate = true;
- globals = false;
- three disjoint Vitest projects covering tests/**/*.test.ts:
  - unit-node: tests/unit/**/*.test.ts, default Node;
  - integration: tests/integration/**/*.test.ts, default jsdom;
  - e2e-node: tests/e2e/**/*.test.ts, default Node.

The current checked-in tree has 305 modules: 124 unit, 178 integration, and 3 E2E. Eleven unit files retain jsdom directives because they require actual DOM/SFC/window/theme behavior. Fifteen integration files opt into Node because they use renderless composable/service lifecycle, not DOM behavior. tests/integration/with-setup.ts uses Vue's public createRenderer API with a typed in-memory host tree: it preserves component setup, mounted/unmounted hooks, and effect-scope disposal, but is not a DOM emulator. The current matrix therefore classifies 131 modules as Node and 174 as jsdom. Unit-node uses shared module state after its passing project-scoped Doctor validation; integration and e2e-node retain per-file isolation.

The fifteen Node integration candidates are:
- useCardTreeData.test.ts
- useEngineUriEditor.test.ts
- useIntervalSummary.test.ts
- useForestNavigation.test.ts
- useAnalysisProjection.test.ts
- useMoveDeltaAnnotation.test.ts
- workspace-load-gate.test.ts
- use-pv-animation-manual-preview.test.ts
- useIntervalSummary-kernel-witness.test.ts
- useForestBrowsePolicy.test.ts
- useStencilCoverAnnotation.test.ts
- workspace-save-gate.test.ts
- useAnalysisTimeline-branch-range-memory.test.ts
- auth-lifecycle.test.ts
- sync-service-future-version.test.ts

The eleven jsdom unit exceptions are documented in the benchmark baseline report and, in the stacked documentation PR, frontend/tests/AGENTS.md. Do not infer the host from the test's directory alone; the project default plus per-file directives determine it.

### Established measurements — do not conflate these runs

1. Original benchmark baseline:
   - Raw report: frontend/ephemera/2026-12-03T14-58-15-762Z-34586.json.
   - 92.634 s wall time; 303 modules; 3,693 tests (3,685 passed, 8 skipped); zero failures, unhandled errors, collection errors, flaky tests, or retries.
   - Effective environment attribution was later corrected: 300 modules jsdom, 3 Node (the Node files were entirely skipped in that run).

2. Pure-engine Node pilot:
   - Raw report: frontend/ephemera/2026-12-03T19-09-29-696Z-37893.json.
   - Candidate code revision c401c507606048dc038b6aeac4df5e94c5490657; 90.082 s wall time; 304 modules; 3,697 tests (3,689 passed, 8 skipped); zero failures or runtime/collection errors.
   - For the 20 changed engine modules, summed environment setup fell from 10,437.589 ms to 7.028 ms. The observed whole-suite wall-time difference was 2.75% in one run and is explicitly inconclusive; concurrent per-module phase sums are not wall-clock components.

3. Vitest Doctor pool comparison on Vitest 5.1.2:
   - forks + isolation: 84.62 s, passed.
   - threads + isolation: 72.85 s, passed (13.9% faster than Doctor's own baseline).
   - vmThreads and vmForks failed at useAutoPopoverPerf.ts around performance.mark(..., { detail }); the supplied trace omitted the actual exception, so the precise incompatibility remains unclassified.
   - isolate: false failed with an unhandled Vue runtime rejection during unmount in autonomous-srs.test.ts. This is not a passing candidate and must not be hidden with retries or assertion changes.
   - The selected threads pool preserves per-file isolation. These Doctor timings are a distinct measurement from the custom-reporter runs above and must not be mixed into one comparison.

4. Environment-split setup-cost estimate:
   - In the earlier full-suite report at c401c507..., 91 newly Node-compatible unit modules summed to 48,114.234 ms of jsdom environment setup; the 15 renderless integration candidates added 8,070.721 ms. The combined 56,184.955 ms is accumulated module diagnostic time, not removable wall time or a wall-time prediction.



5. Latest user-supplied full-matrix run (raw report not uploaded):
   - Local report: .vitest/test-suite-benchmark/2026-12-03T21-41-25-011Z-47902.json.
   - 65.05 s process wall time; 305 modules; 3,704 tests; 0 unhandled errors.
   - Summed module phases: environment setup 85.96 s; runner preparation 1.59 s; setup files 2.36 s; module collection/imports 44.07 s; tests/hooks 24.04 s.
   - These aggregate to 158.02 module-seconds and overlap across workers. Environment setup plus collection/imports account for 130.03 module-seconds (82.3% of the aggregate diagnostic time), not 130.03 seconds of removable wall time.
   - The current tree has 174 jsdom files and 131 Node files. 85.96 s / 174 = approximately 494 ms of environment setup per jsdom file on average, closely matching the earlier measured jsdom per-file setup distribution. This strongly points to per-file jsdom setup as the largest environment cost, but does not establish a wall-time saving from changing isolation.
   - The 44.07 s collection/import sum is the next target: with isolate=false, Vitest can retain evaluated modules within a reused worker, avoiding repeated evaluation of shared module graphs. The actual savings depend on overlap between files assigned to the same worker.
   - Runner preparation (1.59 s) and setup files (2.36 s) are much smaller aggregate targets. Tests/hooks (24.04 s) are execution cost and are not directly removed by worker reuse.
   - This report was supplied as terminal output only; the raw JSON and its per-file module records are not accessible in this session.


The detailed interpretation and corrections are in [test-suite-benchmark-baseline-2026-12-03.md](./test-suite-benchmark-baseline-2026-12-03.md). That report and its raw JSON artifacts are the measurement record; this file is the execution/resumption log.

### Verification status and next proof obligation

- Static frontend CI was green at the resumed branch head (run #47195406932).
- The complete suite has not yet been recorded at the final combined configuration of isolated threads plus the 3-project Node/jsdom matrix. PR #519 explicitly leaves this as pending.
- No local test or benchmark was run during this recovery session: this execution environment had no LengYue checkout. Remote repository state was inspected through GitHub. Do not describe this session as having run the suite.
- A full run on the final matrix would be new evidence, not a repetition of the known Doctor pool comparison or the earlier 20-file Node pilot. However, do not automatically repeat any unchanged benchmark whose performance is already known. First check whether the maintainer has supplied a result from the final head. If that final-matrix run is still genuinely absent and is required for acceptance, the command is npm run perf:test-suite from frontend/. It runs the configured selection once and emits a machine-local report under frontend/.vitest/test-suite-benchmark/. Preserve the report and distinguish this run from all prior measurements.
- Do not merge PR #519 until the correctness/verification gate has an explicit disposition. PR #520 remains dependent on #519.

### Remaining runtime capture

**Option B / VM pools:** the application-owned User Timing callsites now use `src/utils/user-timing.ts`. Re-run the two small reproductions from `frontend/` to verify that both have **zero unhandled errors** after this source change:

```sh
npx vitest run --project integration --pool=vmThreads tests/integration/DebugMenu-popover-stress-disabled.test.ts --reporter=verbose
npx vitest run --project integration --pool=vmForks tests/integration/DebugMenu-popover-stress-disabled.test.ts --reporter=verbose
```

If both are clean, run `npx vitest doctor --project integration` once on the current branch. Record the baseline and candidate times; no pool is accepted until Doctor reports a clean candidate and the improvement is material. If either short run still fails, retain the first exception and do not infer success from passing assertions alone.

**Shared-state / `isolate:false` track:** the user reports that the 30k-line `/tmp/lengyue-no-isolate-integration.log` has no `shouldUpdateComponent` or `emitsOptions` string (`grep` returned 1). Before rerunning the whole project, extract whether that existing run passed or failed and any alternative error:

```sh
grep -nE 'Test Files|Tests |Errors|Unhandled|Uncaught|FAIL|Error:|Vue warn' /tmp/lengyue-no-isolate-integration.log | tail -n 100
tail -n 80 /tmp/lengyue-no-isolate-integration.log
```

The previous Doctor attribution is not considered reproduced by this file. A single-file TreeWidget run may also hide a cross-file trigger, so preserve the entire project's run if another error is found. Keep this track independent of the VM/User Timing disposition.


### Important files

- Configuration: frontend/vite.config.ts.
- Benchmark entry point: frontend/scripts/test-suite-benchmark.mjs.
- Typed reporter: frontend/scripts/vitest-benchmark-reporter.ts.
- Effective-environment parser and tests: frontend/scripts plus frontend/tests/unit/scripts/vitest-benchmark-environment.test.ts.
- Node compatibility setup: frontend/tests/setup.ts.
- Renderless lifecycle helper: frontend/tests/integration/with-setup.ts.
- Detailed report: frontend/ephemera/test-suite-benchmark-baseline-2026-12-03.md.
- Raw baseline and pilot reports: the two JSON paths listed above.
- Project guidance update: PR #520, frontend/tests/AGENTS.md.

### Executable resume sequence

1. Read this file and the detailed benchmark baseline report before changing the performance branch.
2. Verify the current remote branch head and PR #519 status; do not assume the recorded SHA is still HEAD.
3. Check whether a final-matrix suite result already exists (maintainer-provided report or a later committed report). Do not rerun an already-known measurement.
4. Review the current code/configuration and any new CI results against the invariants above. If the final-matrix full-suite run is still the sole unmet acceptance condition, coordinate its single execution on the exact current head and retain its raw report.
5. Update this worklog after each material step and before ending the session. Keep PR #519 and the dependent #520 relationship explicit.

## Chronological log

### 2026-12-04 — exact VM exception recovered

- User ran the single-file DebugMenu regression test under both VM pools with `--reporter=verbose`.
- Both `vmThreads` and `vmForks` reproduce exactly: `TypeError: performance.mark is not a function`, thrown synchronously at `useAutoPopoverPerf.ts:74` from the third test's deliberate click of the enabled Popover Stress button.
- Each process reports 3 test assertions passed **and 1 unhandled error**. That is not a passing test run. The same failure under both VM pools and in a single-file invocation proves this is not caused by cross-file teardown or the earlier SyncService timer.
- The concrete VM candidate defect is now traced to Vitest 5.1.2's jsdom environment adapter. In the regular `setup()` path, `populateGlobal(global, dom.window)` only copies keys that are not already present on Node's global or are explicitly in the key list; lowercase `performance` is absent from `jsdom-keys.ts`, so Node's native `globalThis.performance` (which has `mark`) is retained. In the `setupVM()` path, Vitest instead returns `dom.getInternalVMContext()` directly and does not inject Node's performance object. Thus the VM test's global is jsdom's `window.performance`, whose `mark` is absent as observed. The VM worker adds a few Node globals (`process`, `global`, `setImmediate`) but not `performance`. This is a specific Vitest/jsdom VM-adapter gap, not an application timer/teardown defect. Sources: [Vitest 5.1.2 jsdom environment](https://github.com/vitest-dev/vitest/blob/v5.1.2/packages/vitest/src/integrations/env/jsdom.ts), [global population/key rules](https://github.com/vitest-dev/vitest/blob/v5.1.2/packages/vitest/src/integrations/env/utils.ts) and [jsdom global keys](https://github.com/vitest-dev/vitest/blob/v5.1.2/packages/vitest/src/integrations/env/jsdom-keys.ts), [VM worker context setup](https://github.com/vitest-dev/vitest/blob/v5.1.2/packages/vitest/src/runtime/workers/vm.ts).
- Do not change the application composable to swallow the call, add a broad optional-chain/no-op, or merely weaken the harness. If preserving the VM candidate is worth an explicit compatibility experiment, the type answer is a validated `PerformanceMarkSink` capability at the environment boundary—not an assumption that any global named `performance` implements the DOM Performance API. A project-level VM setup adapter could deliberately provide Node's `perf_hooks.performance` (same runtime API retained by the regular Vitest jsdom setup), but it must be scoped to the VM test environment, restore any previous descriptor, and have a focused test pinning `mark` behavior and detail semantics. Operational lapse: the VM/jsdom candidate was evaluated without verifying the browser instrumentation capability required by the suite. Until such an adapter is implemented and verified, both VM pools remain rejected.
- No source change has been made for this issue. No repeat of either VM command is needed until a candidate source/configuration change exists.
- Updated the resume section above with the exact exception and the distinction between passed assertions and the unhandled runtime error.
- Inspected the pinned upstream Vitest v5.1.2 source. The regular jsdom `setup()` uses `populateGlobal(global, dom.window)`; because Node's global already has lowercase `performance` and that property is not in the Vitest jsdom override key list, the Node Performance object remains installed. The VM-specific `setupVM()` instead returns the JSDOM internal VM context directly, and the VM worker only injects `process`, `global`, `setImmediate`, and `clearImmediate` before setting up the module runner—it does not inject Node's `performance`. This accounts for the observed missing method in both VM pool variants. Source links are in the resume section above.
- The first two candidates are therefore blocked by the specific upstream jsdom VM environment adapter behavior in the pinned Vitest release. A narrowly scoped test-environment adapter using Node's `perf_hooks.performance` is a possible experiment; no application-code no-op or assertion weakening is acceptable, and no such adapter has yet been implemented.

### 2026-12-04 — post-fix integration Doctor rerun

- User ran `npx vitest doctor --project integration` on the updated branch and supplied the terminal result.
- Baseline threads + isolation: 48.13 s (minimum of two runs); vmThreads, vmForks, and isolate:false all failed.
- vmThreads and vmForks now fail at the same direct interaction: the third DebugMenu regression test clicks the enabled stress control; `useAutoPopoverPerf.toggle()` enters `start()` and calls `performance.mark('popover:stress-start', { detail })`. This is a material change from the preceding source-level theories (SyncService timer and DebugMenu teardown watcher). The DebugMenu bracketed fixture did not remove this direct-click failure.
- Exception header is still unavailable. Required next evidence: one-file VM-pool runs for the DebugMenu test under vmThreads and vmForks, preserving the full first exception line.
- isolate:false now attributes the null-emitsOptions Vue patch failure to `TreeWidget.default-layout-overflow.test.ts`, not the previously implicated `store-mutators.test.ts`. The specific stale-DebugMenu-to-store-mutators hypothesis is no longer supported. Capture a full integration-project no-isolation run because a single-file run may not preserve the shared-state trigger.
- Source review of TreeWidget found an unowned module-scope async resource: `useNodePositionHashes.ts` retains per-board pending sets/timers and registers only board-close cleanup, whereas `resetWorkspace()` executes workspace-reset handlers (including the cache purge in `node-position-hashes.ts`) but does not call board-close handlers. The pending fill can therefore outlive reset and write cache entries against its captured old board. Recorded as a plausible shared-state contaminant, not asserted as the confirmed source of Vue's null-`emitsOptions` exception. No code change was made; type/lifecycle contract and operational lapse are stated above before any repair.
- The same TreeWidget integration fixture exposes further teardown gaps: its shared jsdom helper leaves the no-op `ResizeObserver` and `Element.prototype.scrollTo` globals installed after cleanup; its final test does not reset the workspace in `afterEach`; and wrapper unmount is not protected by `finally`. These are concrete isolation/cleanup lapses, though the exact `emitsOptions` throw still needs its full exception context.
- No configuration changes, no retry/skip/assertion changes, and no Happy DOM experiment. No local execution was performed by this assistant.
- Updated the resume section above immediately so a new session can continue from these exact observations and commands.


### 2026-12-03 — recovery after conversation/harness loss

- Reconstructed the active work from GitHub rather than assuming the chat transcript was complete.
- Confirmed PR #519 is open on perf/test-suite-environment-setup; latest code/documentation head before this checkpoint was cbf1f741d51e691260fa8c1b261bca39aad25c98.
- Confirmed PR #520 is a separate open documentation correction stacked on #519.
- Inspected the latest branch commits, current Vitest configuration, benchmark baseline analysis, changed-file list, and hosted workflow result.
- Found that prior performance measurements were already written into the detailed baseline report, but there was no dedicated resumable worklog.
- No test/benchmark was rerun. No code/configuration behavior was changed during this recovery.
- Added the repository-wide session-continuity worklog rule to root AGENTS.md and created this branch-resident worklog so a later session can resume from the repository itself.


### 2026-12-03 — granular project benchmark selection

- User clarified that the prior session had been planning test separation for more granular performance, and pointed to PR #520 as the new test-authoring guidance.
- Reconstructed the distinction:
  - The configured Vitest projects are already disjoint: unit-node, integration, e2e-node.
  - The guidance on PR #520 separates test-subject scope (unit, integration, component-facing contracts, E2E) from execution host (Node/jsdom); component-facing tests are not a separate Vitest project by design.
  - The benchmark runner still invoked `vitest run` with no project filter, so every benchmark report covered all configured projects together. Per-file diagnostics did not provide independent process wall times per project.
- Confirmed Vitest's `--project` CLI option supports project selection; the wrapper will expose only one validated project per invocation so the resulting wall time has an unambiguous scope.
- Type/contract design: `BenchmarkSelection` is a discriminated union of `full-suite` and `single-project`. Project names are a closed union derived from the exact configured project-name tuple. The parser rejects unknown names, malformed flags, and multiple selectors rather than forwarding ambiguous selection to Vitest.
- Implemented:
  - `frontend/scripts/vitest-benchmark-selection.ts`: closed project vocabulary, selection union, and fail-closed CLI parser.
  - `frontend/scripts/test-suite-benchmark.mjs`: preserves no-argument aggregate behavior; accepts one `--project` selector; reports selected project(s), exact Vitest arguments, and schema version 3.
  - `frontend/tests/unit/scripts/vitest-benchmark-selection.test.ts`: tests default/full, valid selectors, and malformed/unknown/multiple selectors.
  - `frontend/tsconfig.node.json`: strict typecheck includes the selection contract.
  - `frontend/README.md`: documents aggregate and independent per-project invocations and explains why project wall times are not summed as suite wall time.
- Not run: the benchmark itself and the full Vitest suite. This workspace has remote GitHub editing capability but no local LengYue checkout/runtime; repeating established measurements is also not justified. The new parser tests are committed for the maintainer's normal suite run; static CI will verify typecheck/lint/build when it runs on this commit.
- Next: verify static CI for the new head; review the reported changes and the test selection contract; then the maintainer can run each selected project on the exact candidate revision to establish per-project timings, without re-running known Doctor/full-suite baselines.



### 2026-12-03 — project vocabulary single-source correction

- Review of the first single-project selector implementation found that the benchmark parser maintained its own project-name literals separately from `vite.config.ts`. This made the CLI's accepted vocabulary capable of drifting from the configured project set.
- Defect class: independently maintained copies of a closed configuration vocabulary can diverge, producing project selectors that are stale or fail to expose newly configured projects.
- Type/discipline: a shared canonical `VITEST_PROJECT_NAMES` value object supplies each literal name; `VitestProjectName` is derived from its values. The Vite configuration and the CLI parser both import that source. The selector's full-project list is derived with `Object.values`; no project-name list is repeated in the parser.
- Operational lapse: the initial implementation focused on making the CLI argument discriminated and forgot to trace ownership of project identity to the Vite config. The review caught it before the new feature was accepted.
- Also aligned the JSON's `vitestArguments` with the actual reporter argument by using one relative reporter path in both the process invocation and the report.
- Static CI #68 passed on the first implementation commit `af18db1` (typecheck, lint, build). The shared-name correction is a new commit and requires its own CI result.
- No Vitest suite or performance benchmark was run. The parser unit tests remain pending normal suite execution.



### 2026-12-03 — static verification and test typecheck coverage

- frontend-static-ci run [#69](https://github.com/KodBena/LengYue/actions/runs/47208815308) completed successfully on `5ed282e710cf5ba35dc7f548f969ace78c8143f5`.
- Review found the TypeScript build references only `tsconfig.app.json` and `tsconfig.node.json`; the app project includes `src/**` only. Benchmark contract tests under `tests/unit/scripts/` would therefore execute in Vitest but not be checked by `vue-tsc -b`.
- Added the existing benchmark-environment attribution test and the new benchmark-selection test to the strict Node-side project. Both explicitly import Vitest's test functions and are Node-hosted; no global test API or DOM types are needed.
- This is typecheck coverage only; it does not execute the tests. The full suite and project-specific performance runs remain unexecuted.
- The resulting commit's static CI is the next verification gate.



### 2026-12-03 — final checkpoint: static CI green

- The latest branch head is `1df8bea6d20225aea3f15823652a9a27d56deb8f` on `perf/test-suite-environment-setup`.
- frontend-static-ci run [#70](https://github.com/KodBena/LengYue/actions/runs/47210166418) completed successfully: locked install, strict Vue/TypeScript build-mode typecheck (including both benchmark contract tests), ESLint, and production build.
- PR #519 is open and GitHub reports it mergeable against `main`. Its description now includes the project-scoped benchmark commands, the shared project-name contract, the measurement limitations, and the worklog link. PR #520 remains the separate stacked documentation-guidance review on `docs/frontend-test-tier-guidance`; it should remain a separate PR and follow #519.
- No complete Vitest run was executed at the final Node/jsdom matrix, and no per-project benchmark was executed. This is intentional: previously established measurements were not repeated, and this environment cannot run the maintainer's local checkout. The per-project selector is now available for genuinely new measurements.
- The exact commands, each to be run as a separate process, are:
  - `npm run perf:test-suite -- --project unit-node`
  - `npm run perf:test-suite -- --project integration`
  - `npm run perf:test-suite -- --project e2e-node`
- The full-suite aggregate remains `npm run perf:test-suite`. Do not sum project wall times and call the result full-suite wall time.
- Next acceptance decision: determine whether the final matrix full-suite run is still required on the exact candidate head; otherwise use the new project-selective reports for the next measurement question. No merge was performed.



### 2026-12-03 — worklog-only handoff checkpoint

- Current branch head at this checkpoint: `b74f9d5d305e20c1681eda5a5145252c548d3028` on `perf/test-suite-environment-setup`.
- This commit updates only the worklog's Resume section so it distinguishes the current branch head from the last code-bearing revision validated by frontend-static-ci #70. No source, configuration, or test implementation changes follow `1df8bea`.
- Local worktree status remains unobservable from the GitHub-backed editing environment. No Vitest tests or performance measurements were run.



### 2026-12-03 — PR description and handoff synchronized

- Last observed branch head before this worklog update: `fbf3a377b570c94bbc24724ebf042cf0c57f71ca` on `perf/test-suite-environment-setup`; the code-bearing revision remains `1df8bea`, verified by static CI #70.
- Updated PR [#519](https://github.com/KodBena/LengYue/pull/519) to describe project-specific benchmark selection, the shared typed project-name vocabulary, schema versioning, the exact commands, and the fact that per-project performance results have not yet been measured.
- Added the resumable worklog link to the PR description. PR #519 remains open and mergeable; no merge was performed.
- PR [#520](https://github.com/KodBena/LengYue/pull/520) remains a distinct stacked review of test-authoring guidance, based on the performance branch. It documents the subject-scope/host-environment distinction; it does not add project-specific benchmark reporting.
- No source or test changes were made in this entry. No Vitest suite or performance benchmark was run.



### 2026-12-03 — isolation cost and scoped validation

- User supplied the latest full-matrix run: 65.05 s wall time, 305 modules, 3,704 tests, zero unhandled errors; environment setup 85.96 s, runner preparation 1.59 s, setup files 2.36 s, collection/imports 44.07 s, tests/hooks 24.04 s (all phase values are sums across parallel modules, not sequential wall time).
- Current test-tree census from the branch: 124 unit + 178 integration + 3 E2E = 305 modules. Effective host matrix: 131 Node and 174 jsdom (11 unit files and 163 integration files on jsdom; 15 integration files on Node).
- The environment phase is approximately 494 ms per jsdom module (85.96 s / 174). This matches the earlier per-file jsdom setup measurements and identifies repeated DOM environment construction as a major cost. It is not a wall-time savings estimate.
- Collection/import is 44.07 aggregate module-seconds. Vitest 5.1.2 source confirms that isolate=true resets the worker's evaluated module registry before each file, while isolate=false retains the worker module graph; mock restoration/reset still occurs at the end of each file. Source: https://github.com/vitest-dev/vitest/blob/v5.1.2/packages/vitest/src/runtime/runBaseTests.ts.
- Reconstructed the prior blanket no-isolation failure: it occurred in frontend/tests/integration/autonomous-srs.test.ts. That is in the integration project, so it does not prove that unit-node also requires per-file isolation.
- Vitest 5.1.2's own vitest doctor accepts --project, measures a selected project, tests the isolate=false candidate, and runs two shuffled file-order validation passes with distinct seeds. Source: https://github.com/vitest-dev/vitest/blob/v5.1.2/packages/vitest/src/node/cli/doctor.ts; CLI documentation: https://github.com/vitest-dev/vitest/blob/v5.1.2/docs/guide/cli.md.
- A static conflict graph is deferred. Shared imports alone are not conflicts; a useful graph needs edges for shared mutable state and global side effects, including dynamic imports and mock factories. The project-scoped Doctor experiment is a stronger first approximation because it executes the candidate and checks two shuffled orders.
- Next experiment, from frontend/: npx vitest doctor --project unit-node. This scopes the isolation candidate away from the integration project and its known failure. The command should be run on a quiet machine; retain its baseline, isolate=false wall time, pass/fail, shuffled validation verdict, and worker-count recommendations.
- Do not change the checked-in isolate=true settings yet. Only consider disabling isolation on unit-node if Doctor reports a green shuffle verdict and a material improvement. Do not transfer that recommendation to integration or E2E. If the unit candidate fails, inspect the failing test(s); then build a conflict graph around the actual mutable dependencies and partition only if a defensible edge relation can be established.
- No source/configuration change to the isolation setting was made in this session. The latest benchmark report was not uploaded, so per-file cost and worker assignments could not be inspected.



### 2026-12-03 — isolation experiment documented and PR synchronized

- Current branch head before this worklog-only checkpoint: `5c54eb3dfc7199001d79f73cfb3882bdb4842925`.
- Updated frontend/README.md with a scoped isolation-cost experiment using `npx vitest doctor --project unit-node`. The doc explains that Doctor measures isolate=false for the selected project and validates the candidate under two shuffled file orders.
- Updated PR #519 with the latest user-provided 65.05 s / 305 module / 3,704 test run and the phase decomposition. The PR now explicitly leaves isolation enabled until the unit-only Doctor experiment returns both a green shuffle verdict and a material improvement.
- PR #519 remains open. PR #520 remains the separate stacked test-guidance PR.
- No isolation setting changed. No conflict graph or CP-SAT model was added: the next experiment is the built-in project-scoped randomized validation, which is more direct than a static graph built from incomplete import data.
- No tests or benchmarks were executed by this session. User's raw JSON was not uploaded. The latest code-bearing revision validated by static CI remains `1df8bea` (run #70); subsequent commits in this branch are documentation-only.
- Next executable command, from frontend/: `npx vitest doctor --project unit-node`. Retain baseline, isolate=false timing, shuffled-order verdict, and worker-count recommendation. If this candidate fails, inspect the exact failing files before constructing a mutable-state conflict graph.



### 2026-12-03 — authoritative resume header refreshed

- Current branch HEAD before this worklog-only checkpoint: `fff6f35dfb159084cee90a43f83e8dccd517179e`.
- Replaced stale duplicate recovery-era head/status lines with one authoritative Resume section: current branch tip, last code-bearing CI-verified revision, current 305-module host matrix, latest user-supplied benchmark, isolation decision, and the exact Doctor command.
- No source, configuration, or test implementation changed. No tests or benchmark were run.


### 2026-12-03 — scoped unit-node isolation decision

- User supplied the output of `npx vitest doctor --project unit-node` (Vitest 5.1.2). Doctor measured the baseline (`threads`, `isolate: true`) at 9.63 s and `isolate: false` at 4.74 s, minimum of three runs each: 50.8%, reported as 51%, faster.
- Doctor reports that the candidate passed twice with shuffled file orders and recommends `isolate: false`. Scope is only `unit-node`; the project includes its 11 test files with explicit jsdom overrides, and Doctor selected the entire project.
- Type/configuration decision: keep root `isolate: true` and add a project-level `isolate: false` only to `unit-node`. Integration and E2E retain the inherited isolated behavior. This avoids conflating the previous whole-suite shared-state failure in `integration/autonomous-srs.test.ts` with the empirically validated unit project.
- Committed the configuration as `25819a3f8472f89abbd0f2042221f68bcbd38554` (`perf(frontend): scope shared module reuse to unit-node`). No assertions, selection, retries, or thresholds changed.
- Updated the README, benchmark analysis and PR description to record the scoped evidence and its limits. The Doctor output is a terminal transcript, not an uploaded raw report.
- Doctor separately warned that `vite.config.ts` uses an extensionless import that will be unsupported by Vite's planned native config loader. The warning did not fail the command and is independent of test isolation; no unrelated loader-migration change was bundled here.
- The full configured suite has not yet been run on the committed mixed-isolation config. Run `npm run perf:test-suite` once from `frontend/` and retain the generated JSON. Hosted static CI for the new configuration commit also needs inspection.
- This assistant did not run tests, benchmarks, or typecheck; all runtime measurements above came from the user's terminal output.



### 2026-12-03 — Vite native config-loader warning resolved separately

- The Doctor transcript warned that the extensionless relative import in `frontend/vite.config.ts` would be unsupported under Vite's planned `configLoader: 'native'`.
- Inspected `frontend/tsconfig.node.json`: it explicitly sets `allowImportingTsExtensions: true`, so an explicit `.ts` suffix is compatible with the project's strict TypeScript configuration.
- Updated the import to `./scripts/vitest-project-names.ts` in separate commit `503252dd108e45c05d90cbbe9da68cf8a79e7fd9`. This is a forward-compatibility cleanup only; no test behavior or isolation semantics changed.
- At the time of this checkpoint, no hosted workflow run or check was yet visible for that latest commit. Do not claim CI validation until a run appears and passes.
- No local typecheck or tests were run by this assistant.



### 2026-12-03 — final handoff checkpoint

- Verified branch `perf/test-suite-environment-setup` at HEAD `dc6cace5faebff735af35307257d47aacaf4a9b9`.
- Hosted CI: run #78 passed on the isolation configuration commit; run #79 passed on the first documentation checkpoint; run #80 was still in progress on the explicit `.ts` Vite config import at the time of this checkpoint.
- PR #519 remains open. GitHub was recalculating mergeability after the latest branch update; no merge was attempted.
- Outstanding correctness proof: a complete `npm run perf:test-suite` execution on the current mixed-isolation configuration. The user-supplied Doctor run validates only `unit-node`; integration and E2E remain isolated.
- No local checkout, clean/dirty status, or local test execution was available to this session.



### 2026-12-03 — CI result and final checkpoint

- Rechecked hosted workflow [frontend-static-ci #80](https://github.com/KodBena/LengYue/actions/runs/47213206037): completed successfully for `503252d`, including the explicit TypeScript extension import.
- Therefore the isolation config commit (#78), the result-documentation checkpoint (#79), and the native-loader compatibility commit (#80) all have successful hosted static CI.
- The complete test suite has still not been run on the mixed-isolation config. The outstanding command remains `npm run perf:test-suite` from `frontend/`.
- PR #519 is still open; GitHub returned `mergeable: null` / `mergeable_state: unknown` while recalculating after the last update. No merge was attempted.
- The previously verified branch head before this worklog-only refresh was `7363e9caa313d2e2e0589566039d880c8901e832`. This refresh appends only the handoff record; verify the live branch ref on resumption.



### 2026-12-03 — full-suite mixed-isolation verification and next candidate

- User supplied a full-suite result after the scoped `unit-node isolate: false` change: 302 files passed, 3 skipped; 3,696 tests passed, 8 skipped; zero unhandled errors. Vitest duration 55.27 s; benchmark process wall time 55.86 s; 305 files / 3,704 tests.
- Compared with the previous user-supplied 65.05 s process-wall result, the latest observed run is 9.19 s faster (14.1%). This is a one-run before/after comparison. Do not claim the entire delta is causally attributable to the isolation override, although the separate three-run unit Doctor result supports that optimization independently.
- New reporter sums: environment setup 83.37 s; collection/imports 38.70 s; tests/hooks 22.59 s; setup files 1.35 s; runner preparation 0.97 s. These are parallel-worker aggregate module seconds, not additive wall time. Terminal duration attributed 57% to environment, 17% import, 15% tests, 9% transform, and 2% setup/worker.
- Report path is local: `frontend/.vitest/test-suite-benchmark/2026-12-03T22-06-00-581Z-50271.json`. Raw report not uploaded. The transcript did not identify the exact local Git HEAD; verify before relying on it as an immutable revision-bound test record.
- Assessed the next opportunity. The environment remains the largest measured phase and 163 of 178 integration files still use jsdom. Vitest 5.1.2 `vmThreads` is specifically intended to create the DOM environment once per worker while preserving a fresh VM context/window per file.
- The earlier full-suite VM-pool failure site is isolated in `tests/unit/useAutoPopoverPerf-disconnect-autostop.test.ts`, which is outside the integration project. Therefore an integration-only Doctor run is a distinct, high-value experiment, not a repetition of the known failure.
- Next: from `frontend/`, run `npx vitest doctor --project integration`. Capture per-candidate results and exact failures. Do not change integration pool until VM candidate correctness and material performance benefit are established; if adopted, run the complete suite on the new project-pool configuration.
- No config change was made for this hypothesis. No tests/benchmarks were run by this assistant; all run evidence is user-supplied.



### 2026-12-03 — integration Doctor result and Happy DOM candidate

- User supplied `npx vitest doctor --project integration` output. Baseline `threads` + `isolate: true` measured 48.00 s (minimum of two runs). `vmThreads`, `vmForks`, and `isolate: false` all failed; Doctor reported no candidate more than 10% faster and recommended retaining the current config.
- Preserved the three reported failures without reclassifying asynchronous attribution as exact root cause:
  - `vmThreads`: trace through `vue-i18n` and `SyncService.sendSync` timer; error attributed by Vitest to `useBoardMoveRouting.test.ts`.
  - `vmForks`: `performance.mark(..., { detail })` trace through `useAutoPopoverPerf.ts`; attributed by Vitest to `DebugMenu-popover-stress-disabled.test.ts`.
  - `isolate: false`: Vue renderer null `emitsOptions` during patch; attributed to `store-mutators.test.ts`.
- No code, configuration, assertions, retry behavior, or test selection changed in response.
- Investigated the remaining environment alternative. Vitest 5.1.2 Doctor has a `happy-dom` candidate when the package is resolvable. The package is not currently a project dependency. `happy-dom@21.0.4` publishes substantially lower import/parse costs than jsdom, but the DOMParity probe measured its `getComputedStyle()` at 1/3 checks vs jsdom's 3/3. Repo integration contracts read actual stylesheet rules and computed style; this makes a temporary empirical test worthwhile but forbids assuming equivalence or patching assertions to accommodate it.
- Next and only justified experiment: temporary no-save/no-lockfile installation of `happy-dom@21.0.4`, followed by `npx vitest doctor --project integration`; uninstall it after the run. Do not commit the dependency or change environment config unless the result passes and then withstands explicit review of CSSOM-sensitive tests plus a complete suite run.
- The earlier proposed VM-pool experiment has now been completed and failed; its planned step is superseded. The user had authorized continuing if a further candidate existed; Happy DOM is such a bounded candidate, but it is not adopted.
- The test and Doctor outputs were user-supplied. No local test run or dependency install was performed by this assistant.



### 2026-12-04 — ADR-0013 dispatch response: resource ownership defects repaired; validation pending

- Reviewed the full second-opinion dispatch and the actual ADR-0013 / ADR-0009 text. The prior response improperly treated Doctor's recommendation as a stopping verdict and placed transient experiment status in the contributor README. Neither was an authorized disposition. No optimization search is declared complete.
- Inspected the actual source behind the integration failures. `SyncService.connect()` registered three Vue watchers but discarded their stop handles and exposed no teardown contract for its own one-second debounce timer. `withSetup` stops the temporary Vue scope; it cannot cancel a timeout scheduled by the service. A timeout surviving the test can run `sendSync()` after the test has uninstalled its fetch stub, and its catch path uses Vue I18n to create the surfaced system message.
- Inspected `useAutoPopoverPerf` and the failing DebugMenu fixture. The test fixture returned a mounted `VueWrapper` and never unmounted it; `afterEach` changed the watched engine status while that component was still live. The composable's watcher can call `stop()`, which clears its timer and emits the failing `performance.mark(..., { detail })` call. The unowned component can also survive into another file when isolation is disabled. The supplied exception header was omitted, so a separate VM API incompatibility is not excluded.
- Defect class / type answer (service): an external resource whose lifetime is detached from its Vue owner can outlive that owner and operate on retired dependencies. The service now returns `SyncServiceConnection`; its idempotent `dispose()` owns watcher stops, debounce cancellation, and late-hydration invalidation. The production App owns the handle for the App lifetime; tests use generic `ScopeDisposable` / `withSetupAndDispose`.
- Defect class / type answer (component test): a mounted component escaped the scope that created it. The fixture API is now bracketed: it passes the wrapper only to a callback and guarantees unmount in `finally`, so the wrapper cannot escape the fixture's lifetime.
- Operational lapses: the resource audit accounted for Vue effect-scope disposal but not the non-Vue debounce timer; the component fixture did not own wrapper cleanup, and test teardown mutated shared state before unmounting the live component.
- Added a SyncService lifetime regression test that schedules a save then disposes before the debounce, verifies no PUT, then mutates again and verifies the stopped watchers schedule no work; calls `dispose()` again to pin idempotence.
- Source commit: `5251f5092769f1afda1069e3ac2912d7aedb8fa3`. Changed nine source/test files. No assertions were weakened, no retries added, no VM workaround or environment substitution committed, no pool/isolation setting changed.
- These are source-confirmed ownership defects and their structural corrections. They are **not yet proven to explain the full Doctor failures**. Rerun `npx vitest doctor --project integration` with full exception headers; inspect remaining errors before choosing any further change. The Happy DOM proposal is superseded until this rerun.
- Moved experiment history back to `frontend/ephemera/` and removed the transient Happy DOM / fold proposal from `frontend/README.md`; README now states only the stable project-isolation and fixture-lifetime guidance.
- No local tests, typecheck, build, Doctor run, or package install was performed by this assistant. All earlier measurements and error traces were user-supplied. Static CI for this source commit remains to be checked.

