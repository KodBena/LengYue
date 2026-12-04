# Frontend test-suite benchmark — 2026-12-03

This is a postprocessed analysis of the immutable [raw benchmark report](./2026-12-03T14-58-15-762Z-34586.json). It records one successful full-suite run; it is a baseline, not a before/after comparison.

## Run identity and validity

| Field | Value |
|---|---|
| Run | 2026-12-03 14:58:15.766–14:59:48.400 UTC |
| Code revision executed | `845f1dc57bad97875505498d81b37c3a91c66d53` |
| Branch / working tree | `fix/vitest-benchmark-reporter-contract` / clean |
| Invocation | `vitest run`; configured `tests/**/*.test.ts`; no config overrides |
| Wall time | **92.634 s** |
| Machine | Intel Core i5-6600 @ 3.30 GHz; Linux x86_64; 4 logical CPUs / available parallelism 4; 10.36 GB RAM |
| Runtime | Node 26.13.1; npm 11.20.0 |
| Relevant dependencies | Vitest 5.1.2; Vite 8.4.0; jsdom 31.0.1; Vue 3.5.46; @vue/test-utils 2.6.0 |

The invocation exited with status 0, Vitest reported `passed`, and the custom reporter produced its report. The 303 module paths are unique; their test totals and state totals exactly reconcile with the suite summary; the five reported phase sums exactly reconcile with the per-module records.

| Outcome | Count |
|---|---:|
| Test modules | 303 |
| Tests | 3,693 |
| Passed | 3,685 |
| Skipped | 8 |
| Failed | 0 |
| Unhandled / collection errors | 0 / 0 |
| Flaky / retried tests | 0 / 0 |

~~All 303 modules used jsdom.~~ Correction: 300 modules used jsdom and 3 used Node via per-file directives. All 3 Node modules were entirely skipped. The 8 skipped tests occur in those 3 modules plus skipped cases in otherwise-running modules. Directory mix: 122 unit modules / 2,554 tests; 178 integration modules / 1,135 tests; 3 e2e modules / 4 tests.

## Module lifecycle timings

These are sums of per-module elapsed phase diagnostics across concurrently executing modules. They are **not wall-clock components** and must not be added as though they were sequential phases. Their sum is 233.0 module-seconds while the process wall time was 92.634 seconds. The percentage column is each phase's share of the 233.0-second aggregate only.

| Phase | Aggregate | Aggregate share | Per-module median | Per-module p95 | Largest module |
|---|---:|---:|---:|---:|---:|
| Environment setup | 155.91 s | 66.9% | 515.0 ms (jsdom only) | 563.0 ms (jsdom only) | 804.0 ms |
| Module collection and imports | 47.86 s | 20.5% | 126.4 ms | 295.0 ms | 4,875.2 ms |
| Tests and hooks | 25.58 s | 11.0% | 34.1 ms | 248.4 ms | 2,514.4 ms |
| Setup files | 2.18 s | 0.9% | 6.2 ms | 12.8 ms | 36.8 ms |
| Runner preparation | 1.44 s | 0.6% | 4.7 ms | 5.3 ms | 7.8 ms |

### Highest aggregate per-module costs

The total below sums the five lifecycle phases for each module. It is an attribution measure, not that file's contribution to wall time; module work overlaps.

| Test module | Environment | Collection/import | Tests/hooks | Sum |
|---|---:|---:|---:|---:|
| `tests/integration/lyt-root-split-live.test.ts` | 492.8 ms | 4,875.2 ms | 1,047.4 ms | 6,427.5 ms |
| `tests/integration/App-library-cards-promotion.test.ts` | 571.8 ms | 1,163.1 ms | 2,514.4 ms | 4,267.6 ms |
| `tests/integration/settings-live-opening.test.ts` | 491.4 ms | 935.8 ms | 1,407.7 ms | 2,846.1 ms |
| `tests/integration/App-boot.test.ts` | 536.7 ms | 985.3 ms | 959.4 ms | 2,491.5 ms |
| `tests/integration/sync-service-future-version.test.ts` | 488.5 ms | 250.8 ms | 902.9 ms | 1,651.7 ms |
| `tests/integration/WizardStepDemoBoard-pv.test.ts` | 543.1 ms | 305.8 ms | 679.6 ms | 1,543.2 ms |
| `tests/integration/useReviewSession.test.ts` | 520.9 ms | 893.9 ms | 90.8 ms | 1,527.0 ms |
| `tests/integration/forest-directory-two-col-narrow-guard.test.ts` | 583.3 ms | 765.9 ms | 80.6 ms | 1,442.2 ms |
| `tests/unit/analysis-tabs-reorder-column.test.ts` | 522.6 ms | 770.1 ms | 47.3 ms | 1,353.4 ms |
| `tests/integration/sync-session-version.test.ts` | 538.7 ms | 294.7 ms | 488.2 ms | 1,333.4 ms |

The jsdom-only environment-setup distribution is notably flat: its median is 515.0 ms and p95 is 563.0 ms across 300 modules. That points to a broad per-module setup cost, rather than a small number of environment-setup outliers. It does **not** imply that 66.9% of wall time can be removed: the aggregate includes overlapping module work and gives no safe speedup estimate by itself.

Collection/import work has a more concentrated tail. `lyt-root-split-live.test.ts` alone records 4.88 s in that phase; the next two largest collection values are 1.26 s (`review-session-harness.test.ts`, skipped) and 1.16 s (`App-library-cards-promotion.test.ts`). The skipped module is not evidence of slow executed tests: its tests/hooks duration is zero.

## Slowest individual tests

Individual test durations sum to 24.39 s. The module-level tests-and-hooks total is 25.58 s, because that phase also includes hook time.

| Test module | Test | Duration |
|---|---|---:|
| `App-library-cards-promotion.test.ts` | Clicking Library while Library is already active closes the overlay and restores the control panel (round-trip) | 530.1 ms |
| `system-message-sink.test.ts` | 10k pushes through the registered sink with dedup active (wall-clock regression backstop) | 489.5 ms |
| `App-library-cards-promotion.test.ts` | Activating Settings while an overlay is showing closes the overlay and renders Settings | 429.2 ms |
| `settings-live-opening.test.ts` | Clicking a tab in the strip changes the visible pane in the sibling component | 356.7 ms |
| `settings-live-opening.test.ts` | Renders the default session `.tab-body` without its own tablist | 336.3 ms |
| `lyt-root-split-live.test.ts` | 1920×1080 root split resolves the side column to 880 px | 305.3 ms |
| `App-library-cards-promotion.test.ts` | The control-panel tab strip has exactly Settings / Analysis / Other | 305.2 ms |
| `App-boot.test.ts` | Landscape App boot renders every compiled-program widget id without RootErrorBoundary | 300.0 ms |

The 489.5 ms system-message-sink test is explicitly a 10k-push performance regression guard; this measurement alone is not a reason to weaken its workload or threshold.

## Measurement limits and interpretation

- This is one run on one machine. It establishes a baseline observation, not variance or a robust estimate of typical runtime. Repeat runs are needed before attributing small changes to an optimization.
- The three Node-environment modules were all skipped, so the baseline contains no executed-test workload under Node from which to estimate a Node-versus-jsdom runtime effect.
- Vitest exposed no import-duration entries in this run (0 recorded), and heap samples are absent (`heapBytes: null`). No experimental import or heap instrumentation was enabled.
- Per-module transform duration is not exposed by the reporter diagnostics used here. The normal Vitest terminal duration summary remains the source for aggregate transform timing.
- The large aggregate environment-setup share is the clearest suite-wide lead for a controlled follow-up experiment. This baseline does not establish that per-file isolation is necessary or unnecessary; it motivates measuring alternatives. The correctness case for any isolation change must be established from actual module/global-state dependencies and verified by running the complete suite, including reordered execution. Test semantics and regression-test sensitivity remain fixed.

## Effective-environment attribution correction — 2026-12-03

The initial analysis above used the reporter's project-level `environment` field as though it were the effective per-file test environment. That was incorrect: Vitest 5.1.2 resolves an `@vitest-environment` / `@jest-environment` directive in the test file before falling back to the project default. All three `tests/e2e/*.test.ts` files specify `node`; the other 300 modules use the configured `jsdom` default.

| Effective environment | Modules | Environment-setup sum | Median per module | p95 per module | Maximum per module |
|---|---:|---:|---:|---:|---:|
| `jsdom` | 300 | 155,906.59 ms | 515.041 ms | 562.962 ms | 804.049 ms |
| `node` | 3 | 0.58 ms | 0.196 ms | 0.196 ms | 0.201 ms |

The 3 Node modules account for 4 tests, all skipped. The combined environment-setup sum remains 155,907.17 ms; therefore the headline phase total and phase-share calculations do not change. The earlier 514.7 ms / 557.9 ms median/p95 values were computed with the 3 Node files mixed into the jsdom population and are superseded by the jsdom-only figures above. The raw report remains immutable.

## Report metadata correction

The raw JSON's `invocation.additionalReporter` value says `vitest-benchmark-reporter.mjs`; that literal was stale. The executed runner at the recorded code revision passed the `.ts` reporter path. This mismatch did not affect the successful test run or its measurements. The follow-up correction derives the report field from the same `reporterPath` used in the CLI argument, so future reports cannot drift through a second hard-coded filename. The raw JSON is intentionally left unchanged.


## Follow-up measurement: pure engine Node environment — 2026-12-03 19:09 UTC

Raw report: [2026-12-03T19-09-29-696Z-37893.json](./2026-12-03T19-09-29-696Z-37893.json). The candidate run used code revision `c401c507606048dc038b6aeac4df5e94c5490657` on the same machine, Node/npm versions, and dependency versions as the baseline above. Its working tree was clean.

| Measure | Baseline | Candidate |
|---|---:|---:|
| Process wall time | 92.634 s | 90.082 s |
| Test modules | 303 | 304 |
| Tests | 3,693 | 3,697 |
| Passed | 3,685 | 3,689 |
| Skipped | 8 | 8 |
| Unhandled / collection errors | 0 / 0 | 0 / 0 |
| Summed environment setup | 155.907 s | 150.133 s |
| Summed module collection/import | 47.860 s | 41.516 s |
| Summed tests/hooks | 25.576 s | 26.449 s |

The extra candidate module is the four-case benchmark-environment attribution test; the existing test files and assertions were retained. All 20 engine test files selected for the Node environment ran, rather than being skipped.

### What the comparison actually establishes

For the 20 changed engine modules, the summed per-module environment-setup diagnostic fell from **10,437.589 ms to 7.028 ms**. That is a real and expected elimination of JSDOM setup for those files.

It does not translate directly into wall time: module phase diagnostics are summed across concurrent workers. More importantly, the 283 modules shared by both runs recorded **4,656.687 ms more** environment setup in the candidate run. The whole-suite environment-setup sum therefore fell by only 5,773.695 ms. Module collection/import also fell by 6,343.829 ms despite no corresponding code change, while tests/hooks rose by 873.200 ms. Those movements show that run-to-run scheduling/timing variation is material.

The wall time improved by **2.552 s (2.75%)** in this single comparison. This is not sufficient evidence of a significant or repeatable speedup, and no such claim is made. The Node-environment change removes the intended setup cost from its 20 target modules, but this pilot alone does not justify merging it as a meaningful suite-wide performance improvement.

### Next experiment: measure Vitest's pool and isolation choices

Vitest 5.1.2 includes `vitest doctor`. The current config uses the `forks` pool, so Doctor can compare the current pool with `threads`, `vmThreads`, and `vmForks`, and can also evaluate `isolate: false`.

The VM pools are especially relevant: Vitest's version-pinned documentation describes them as creating the DOM environment once per worker while retaining a fresh VM context/window for each test file. They therefore amortize JSDOM setup without simply sharing one module/global environment across every file. Their trade-offs include cross-realm identity behaviour and VM memory retention; Doctor's full-suite measurements will expose compatibility failures, and the selected VM pool needs the complete suite to pass.

The `isolate: false` candidate is not excluded. It shares the environment and module cache across files, so it has a stronger state-leakage obligation. Vitest 5.1.2's Doctor measures it and then runs **two additional full-suite passes with different shuffled file orders**. This is useful evidence against order-dependent leakage, not a proof that every possible ordering is safe. The repository's test-tier contracts and actual global/module-state usage still need review.

Doctor's selection logic requires a candidate to be at least 10% faster than the baseline; among candidates within 5% of the fastest, it prefers the one that preserves per-file isolation. This is a measurement policy, not a reason to prohibit the shared-state candidate.

Version-pinned Vitest references:
- [Improving performance](https://github.com/vitest-dev/vitest/blob/v5.1.2/docs/guide/improving-performance.md)
- [Pool configuration and VM-pool caveats](https://github.com/vitest-dev/vitest/blob/v5.1.2/docs/config/pool.md)
- [Doctor implementation](https://github.com/vitest-dev/vitest/blob/v5.1.2/packages/vitest/src/node/cli/doctor.ts)

Run from `frontend/` on the repository's Node 26 runtime:

```sh
npx vitest doctor
```

This runs multiple full-suite configurations and, for shared-state isolation, two extra shuffled passes. Keep the current PR open until those measurements and correctness results have been inspected.


## Vitest Doctor pool comparison — 2026-12-03

The maintainer ran `npx vitest doctor` against the current `forks` / `isolate: true` configuration. Doctor reported one measured run per candidate:

| Candidate | Wall time | Outcome |
|---|---:|---|
| Baseline: `forks`, isolated | 84.62 s | passed |
| `threads`, isolated | **72.85 s** | **passed; 13.9% faster** |
| `vmThreads` | failed | failure in `useAutoPopoverPerf.ts`, at a `performance.mark(..., { detail })` call |
| `vmForks` | failed | same failing call site |
| `isolate: false` | failed | unhandled Vue runtime rejection during component unmount in `autonomous-srs.test.ts` |

The wall-time reduction is 11.77 seconds (13.9%) relative to this Doctor run's own baseline. This is a more promising result than the Node-environment pilot, and importantly it preserves per-file isolation. The baseline here (84.62 s) is Doctor's own measured baseline; it is not substituted for the separate 92.634 s custom-reporter baseline or the 90.082 s custom-reporter candidate run above. The tools and timing overhead differ, so those numbers should not be mixed into one comparison.

### Isolation decision

The `threads` candidate retains the relevant boundary: a fresh worker, environment, and module graph for each test file. Its measured speedup therefore comes from changing the execution pool rather than weakening test isolation. The repository configuration now declares both `pool: 'threads'` and `isolate: true` explicitly.

The shared-state candidate was not excluded from the experiment. It was measured and failed, with the supplied trace ending in Vue's `unmountComponent` path while running `autonomous-srs.test.ts`. This is evidence that the suite does not currently pass under the tested shared-state execution; it does not yet identify the leaking or corrupted owner. No change has been made to hide or suppress this failure.

The two VM-pool candidates also failed. The supplied excerpt identifies `useAutoPopoverPerf.ts` and the call to `performance.mark` with a `detail` option, but omits the actual exception message. The precise incompatibility remains unclassified. Neither VM pool is selected because the ordinary `threads` candidate is faster than the measured baseline and passed.

### Follow-up verification

The Doctor comparison is one run per candidate. The selected `threads` pool needs a normal repository benchmark report and another full-suite execution on the committed config, followed by repeat measurements before treating the exact percentage as stable. Run from `frontend/`:

```sh
npm run perf:test-suite
```

The existing assertions, test selection, Node/JSDOM assignments, and per-file isolation remain unchanged. The Node-environment pilot is retained: all 20 selected engine test files executed successfully under Node in its own full-suite run.


## Node-first test environments — implemented candidate (2026-12-03)

At the current performance-branch head, test-subject tiers and host environments are separate axes. Three Vitest projects have disjoint include patterns covering the 304 configured test modules:

| Project | Modules | Default environment | Per-file exceptions |
|---|---:|---|---:|
| `unit-node` | 123 | Node | 11 jsdom |
| `integration` | 178 | jsdom | 15 Node |
| `e2e-node` | 3 | Node | existing Node directives |
| **Total** | **304** | | |

This results in **130 Node modules** and **174 jsdom modules**. The unit project places 112 of its modules in Node. Its 11 jsdom exceptions are the files that create/query DOM nodes, mount SFCs, exercise window events, or read DOM-backed theme values:

- `KeybindingRow-capture-affordance.test.ts`
- `analysis-tabs-reorder-column.test.ts`
- `knob-slider-measure.test.ts`
- `useAutoPopoverPerf-disconnect-autostop.test.ts`
- `settings-registry-geometry.test.ts`
- `useFixedAnchoredPopover.test.ts`
- `contrast-text-attribute.test.ts`
- `layout-audit-key-stability.test.ts`
- `composables/useModalKeyboard.test.ts`
- `charts/card-tree-echarts.test.ts`
- `composables/chrome/useLytFitAssertion.test.ts`

Fifteen integration files are also Node-compatible. They exercise composable/store/service integration and use `withSetup` only to obtain a Vue component instance for lifecycle hooks. `withSetup` now uses a small typed in-memory Vue renderer rather than `document.createElement`; component setup, mounted/unmounted hooks, and effect-scope disposal remain real Vue behavior. It does not emulate DOM, layout, or browser events. Those remain jsdom tests.

The 15 Node integration files are:

- `useCardTreeData.test.ts`
- `useEngineUriEditor.test.ts`
- `useIntervalSummary.test.ts`
- `useForestNavigation.test.ts`
- `useAnalysisProjection.test.ts`
- `useMoveDeltaAnnotation.test.ts`
- `workspace-load-gate.test.ts`
- `use-pv-animation-manual-preview.test.ts`
- `useIntervalSummary-kernel-witness.test.ts`
- `useForestBrowsePolicy.test.ts`
- `useStencilCoverAnnotation.test.ts`
- `workspace-save-gate.test.ts`
- `useAnalysisTimeline-branch-range-memory.test.ts`
- `auth-lifecycle.test.ts`
- `sync-service-future-version.test.ts`

### Measured setup work addressable by this split

Using the previous full-suite report at `c401c507606048dc038b6aeac4df5e94c5490657`, the 91 unit modules being moved from jsdom to Node contributed **48,114.234 ms** of summed environment-setup duration. The 15 renderless integration modules contributed another **8,070.721 ms**. Thus **106 modules accounted for 56,184.955 ms** of jsdom environment setup in that run.

The prior run's 21 Node unit modules collectively recorded 7.207 ms of environment setup (median 0.196 ms). That suggests the Node-side setup cost for the converted files should be negligible by comparison. These phase durations are summed across parallel modules, not wall-clock components; **56.185 seconds is not a wall-time prediction**. The revised matrix has not yet been run as a full suite at this revision, so correctness and actual wall-time results remain pending.

The shared execution settings remain `pool: 'threads'`, `isolate: true`, `globals: false`; test selection, assertions, retry behavior, and regression thresholds are unchanged. The common setup file installs only guarded Node compatibility aliases where the host lacks them; it does not supply a DOM.


## Project-scoped Doctor result — unit-node (2026-12-03)

The maintainer ran `npx vitest doctor --project unit-node` on Vitest 5.1.2 with the configured `threads` pool. Doctor reported the minimum of three runs for each measured configuration:

| Unit-node candidate | Wall time | Outcome |
|---|---:|---|
| Baseline: `isolate: true` | 9.63 s | passed |
| `isolate: false` | **4.74 s** | **51% faster; passed both shuffled validation runs** |

The difference is 4.89 s (50.8% of the baseline). Doctor recommended `isolate: false`. This is a **project-only** result: the selected project contains the unit test modules, including the 11 files that opt into jsdom through per-file directives. It is not a full-suite measurement and must not be compared directly with the earlier 65.05 s full-suite wall time.

### Configuration disposition

The checked-in configuration now keeps the root-level `isolate: true` default and overrides it with `isolate: false` only in the `unit-node` project. The `integration` and `e2e-node` projects inherit `isolate: true`. This distinction is essential: the earlier whole-suite `isolate: false` experiment failed in `tests/integration/autonomous-srs.test.ts`; the unit-only Doctor run does not erase or contradict that result.

Two shuffled file-order passes are meaningful evidence against order-dependent contamination in the selected project, but they do not prove safety for every possible execution order or future test addition. The full configured suite still needs one run on the committed mixed-isolation configuration. Do not change integration or E2E isolation without separate scoped evidence.

The Doctor terminal output also emitted a separate Vite warning: the extensionless import `./scripts/vitest-project-names` in `vite.config.ts` is unsupported by the planned `configLoader: 'native'`. This did not fail the current run and is not caused by the isolation change. It remains an independent forward-compatibility follow-up; it was not mixed into this performance change.

The raw Doctor output was supplied in chat, not uploaded as a machine-readable artifact. The result is recorded from the terminal transcript.



### Follow-up correction — native-loader import warning resolved

The Doctor output's extensionless-import warning was subsequently addressed in a separate commit by changing the local `vite.config.ts` import to `./scripts/vitest-project-names.ts`. The project node TypeScript configuration already enables `allowImportingTsExtensions`. This does not change the scoped isolation decision or any test behavior. Hosted CI for this follow-up must still be checked before merge.


## Full-suite mixed-isolation verification — 2026-12-03

The maintainer supplied the first full-suite run after the project-scoped unit isolation change:

| Measure | Result |
|---|---:|
| Test files | 302 passed / 3 skipped (305 total) |
| Tests | 3,696 passed / 8 skipped (3,704 total) |
| Unhandled errors | 0 |
| Vitest duration | 55.27 s |
| Benchmark process wall time | **55.86 s** |

The immediately preceding full-suite measurement was 65.05 s process wall time. The observed difference is 9.19 s, or **14.1% faster**. This is a one-run before/after comparison; do not attribute every millisecond of the delta solely to the isolation setting. The separate `unit-node` Doctor comparison remains the more controlled evidence for that project-specific change.

The Vitest terminal duration breakdown attributed 57% to environment, 17% to imports, 15% to tests, 9% to transform, and 2% to setup/worker. The custom reporter's module-phase aggregates were:

| Phase | Aggregate module time |
|---|---:|
| Environment setup | 83.37 s |
| Module collection and imports | 38.70 s |
| Tests and hooks | 22.59 s |
| Setup files | 1.35 s |
| Runner preparation | 0.97 s |

These phase sums overlap across parallel workers. Their sum is 146.98 module-seconds and is **not** wall time.

The supplied raw report path is `frontend/.vitest/test-suite-benchmark/2026-12-03T22-06-00-581Z-50271.json`; the JSON itself was not uploaded to the repository. The terminal transcript does not include the exact Git HEAD, so preserve that provenance limitation when citing this run.

### Next candidate: VM-backed integration project

The environment remains the dominant measured phase. Of the 178 integration test files, 15 use the existing typed renderless Node host and 163 remain on jsdom. Vitest 5.1.2's `vmThreads` pool creates the DOM environment once per worker while preserving a fresh VM context/window per file. This is a materially different execution contract from `isolate: false`: the test file still receives a fresh VM realm and window.

The previous full-suite `vmThreads`/`vmForks` candidate failed at `useAutoPopoverPerf.ts`, but the failing test is `tests/unit/useAutoPopoverPerf-disconnect-autostop.test.ts`, in `unit-node`. The next distinct experiment is therefore:

```sh
cd frontend
npx vitest doctor --project integration
```

Doctor passes the project selector to its candidate invocations. This should let us assess the VM pools against integration without the known unit test in the selected run. The same Doctor run also probes worker count and may assess persistent module caching. It reports an integration `isolate: false` candidate too; the previously observed failure in `autonomous-srs.test.ts` remains expected and is not a candidate to adopt.

No integration pool change is committed. A VM pool may be adopted only if the project-scoped candidate passes and materially improves runtime, followed by one complete suite run on the resulting mixed-project configuration. VM realm identity and memory-retention caveats must be assessed; do not patch test semantics to obtain a green result.



## Integration-scoped Doctor result — 2026-12-03

The maintainer ran `npx vitest doctor --project integration` on Vitest 5.1.2. Results (minimum of two runs each):

| Candidate | Wall time | Outcome |
|---|---:|---|
| Baseline: `threads`, `isolate: true` | 48.00 s | passed |
| `vmThreads` | failed | unhandled asynchronous error trace through Vue I18n / `SyncService.sendSync` timer; Vitest attributed it to `useBoardMoveRouting.test.ts` |
| `vmForks` | failed | error trace at `performance.mark(..., { detail })` through `useAutoPopoverPerf.ts`; attributed to `DebugMenu-popover-stress-disabled.test.ts` |
| `isolate: false` | failed | Vue renderer null `emitsOptions` while patching; attributed to `store-mutators.test.ts` |

Doctor's verdict: retain the current configuration; no measured candidate was more than 10% faster. The supplied output omitted the exception header for the two VM-pool traces. Do not invent a more precise root cause from the abbreviated stack. These are execution failures, not slower candidates, and no integration configuration change is justified by them.

The current measured configuration therefore remains `pool: 'threads'`, with root `isolate: true`; only `unit-node` uses the scoped `isolate: false` override, previously validated by its own Doctor run. Integration and E2E retain per-file isolation.

### Remaining bounded candidate: Happy DOM

Vitest 5.1.2 Doctor includes a `happy-dom` environment-swap candidate when the package is resolvable. The project does not currently list Happy DOM as a dependency, so it was not part of the preceding Doctor output. The npm package's published performance table reports materially lower import/parse time than jsdom (a lead to test, not a LengYue measurement). Sources: [happy-dom package performance data](https://www.npmjs.com/package/happy-dom) and [Vitest 5.1.2 performance guide](https://github.com/vitest-dev/vitest/blob/v5.1.2/docs/guide/improving-performance.md#test-environments).

Compatibility risk is concrete: the independent [DOMParity getComputedStyle probe](https://domparity.github.io/apis/computed-style) measured `happy-dom@21.0.4` at 1/3 checks while `jsdom@31.0.1` passed 3/3. This project has stylesheet and computed-CSS integration assertions, notably `tests/integration/scoped-sfc-style.ts`, `forest-directory-two-col-tree-panel-grid.test.ts`, `LibraryTable-row-open.test.ts`, and `WizardStepIndicator.test.ts`. Happy DOM's maintainer also states that full layout/rendering is outside its scope; JSDOM itself does not provide a layout engine either ([issue #1416](https://github.com/capricorn86/happy-dom/issues/1416)). Thus this is a controlled compatibility experiment, not an assumed drop-in replacement.

Temporary, untracked experiment from `frontend/`:

```sh
npm install --no-save --package-lock=false happy-dom@21.0.4
npx vitest doctor --project integration
npm uninstall --no-save --package-lock=false happy-dom
```

Do not commit the dependency or switch the project environment unless the candidate passes, materially improves runtime, the CSSOM-sensitive test contracts are reviewed, and the complete suite passes. If it fails or does not exceed the 10% threshold, the performance search is ready to fold at the existing configuration. No package/config change has been made for this candidate.


## ADR-0013 root-cause correction — 2026-12-04

The earlier integration Doctor output did not include complete exception headers for the two VM-pool failures. Source inspection was therefore required before treating the Vitest file attribution as root cause. The original three failures and their abbreviated traces remain recorded above; the following is the source-backed explanation and repair, with validation explicitly pending.

### vmThreads / SyncService timeout path

`SyncService.connect()` registered an auth-state watcher and two workspace watchers, but discarded their stop handles and returned `void`. The service also owns a debounced `pendingTimer` scheduled outside Vue's effect scope. The renderless `withSetup` fixture unmounted its temporary Vue host (stopping effect-scope watchers) but did not cancel that timer. The timer could therefore outlive its test fixture and call `sendSync()` after the fetch stub had been removed. The error-handling path emits a localized system message through Vue I18n, matching the observed timeout → `SyncService.sendSync` → `vue-i18n` trace. The stack was attributed to `useBoardMoveRouting.test.ts`, but that attribution does not establish that the timeout was scheduled by that file.

Repair in source commit `5251f5092769f1afda1069e3ac2912d7aedb8fa3`: `connect()` now returns a typed `SyncServiceConnection`. Its idempotent `dispose()` stops all three watcher handles, cancels the pending debounce, and increments the hydration generation so a late GET cannot commit after its owner has gone. The production owner is `useAppBootstrap`, which retains/disposes the handle at App unmount. SyncService tests use `withSetupAndDispose`, which binds any `ScopeDisposable` to the renderless Vue host's unmount. A regression test asserts cancellation of a queued PUT and no subsequent save scheduling.

This identifies and repairs the timer/connection lifetime defect. It does not claim that every possible VM-only I18n incompatibility has been excluded; the Doctor rerun is required.

### vmForks / performance.mark path

`DebugMenu-popover-stress-disabled.test.ts` mounted a `DebugMenu` wrapper through a helper that returned `VueWrapper`, but never unmounted it. Its `afterEach` changed `store.engine.status` to disconnected while the composable's watcher was still active. If the third test had started popover stress, the watcher calls `useAutoPopoverPerf.stop()`, which clears the timer and calls `performance.mark('popover:stress-end', { detail })`. The wrapper could also remain live after the test file when the candidate shares worker/module state.

Repair in the same commit: `withOpenDebugMenu(exercise)` does not return the wrapper; it scopes use to a callback and guarantees `wrapper.unmount()` in `finally`. This closes the missing owner-cleanup path and ensures the test's later `afterEach` store mutation cannot invoke the unmounted component's watcher.

The exception header was omitted from the original output. If the VM pool still fails at this call after the lifetime correction, capture the complete exception and investigate the VM performance API contract separately; do not conclude that `detail` itself is unsupported from the stack location alone.

### isolate:false / Vue renderer null emitsOptions

The supplied failure was in `store-mutators.test.ts`, where Vue attempted to patch a component with null `emitsOptions`. A concrete source-level contaminant exists: the prior DebugMenu fixture could leave mounted Vue instances alive beyond the file, and `store-mutators` mutates shared store state. That makes a stale component/update crossing the file boundary a plausible cause. The same bracketed DebugMenu fixture now unmounts before the test returns. This is a causal hypothesis to test, not yet a confirmed root cause; rerun the integration Doctor candidate and retain the full stack if the error persists.

### Disposition and next proof

No environment, pool, isolation, assertion, or retry configuration was changed in response to these traces. The corrections make resource lifetime explicit at the type/API boundary and restore test fixture ownership. Run `npx vitest doctor --project integration` against the new commit and keep the full output, especially the first exception line. A candidate is accepted only if it passes and materially improves; any remaining error is followed through its owning resource / module / realm before another optimization is selected. The prior Happy DOM proposal is paused until these three paths are retested. No local validation was executed by this assistant.
