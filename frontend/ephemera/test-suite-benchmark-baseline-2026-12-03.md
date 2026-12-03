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
- The large aggregate environment-setup share is the clearest suite-wide lead for a controlled follow-up experiment. Collection/import and tests/hooks have identifiable file hotspots. None of these measurements justify changing isolation, test semantics, or regression-test sensitivity without a separate correctness-preserving experiment.

## Effective-environment attribution correction — 2026-12-03

The initial analysis above used the reporter's project-level `environment` field as though it were the effective per-file test environment. That was incorrect: Vitest 5.1.2 resolves an `@vitest-environment` / `@jest-environment` directive in the test file before falling back to the project default. All three `tests/e2e/*.test.ts` files specify `node`; the other 300 modules use the configured `jsdom` default.

| Effective environment | Modules | Environment-setup sum | Median per module | p95 per module | Maximum per module |
|---|---:|---:|---:|---:|---:|
| `jsdom` | 300 | 155,906.59 ms | 515.041 ms | 562.962 ms | 804.049 ms |
| `node` | 3 | 0.58 ms | 0.196 ms | 0.196 ms | 0.201 ms |

The 3 Node modules account for 4 tests, all skipped. The combined environment-setup sum remains 155,907.17 ms; therefore the headline phase total and phase-share calculations do not change. The earlier 514.7 ms / 557.9 ms median/p95 values were computed with the 3 Node files mixed into the jsdom population and are superseded by the jsdom-only figures above. The raw report remains immutable.

## Report metadata correction

The raw JSON's `invocation.additionalReporter` value says `vitest-benchmark-reporter.mjs`; that literal was stale. The executed runner at the recorded code revision passed the `.ts` reporter path. This mismatch did not affect the successful test run or its measurements. The follow-up correction derives the report field from the same `reporterPath` used in the CLI argument, so future reports cannot drift through a second hard-coded filename. The raw JSON is intentionally left unchanged.
