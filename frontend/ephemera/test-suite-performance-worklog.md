# Frontend test-suite performance — resumable work log

## Resume here — 2026-12-04

### Repository state

- Repository: `KodBena/LengYue`.
- Branch: `perf/test-suite-environment-setup`; PR #519 targets `main`.
- Verified branch HEAD at this checkpoint: `bf240809cf94084f4b715d77f381818c940b525e` (ADR-0013 dispatch updated with the full-suite verification).
- Tested source revision: `b2a9fd153983c9e3e0b829536cede2d47e4b5b35`. The user ran the full suite on this clean tree; the benchmark JSON records this exact SHA and `workingTreeDirty: false`. Commit `b28fe95` is its child and adds only the JSON report and terminal transcript, not source/configuration changes.
- PR #519: [Speed up frontend tests with isolated threads and a Node-first test matrix](https://github.com/KodBena/LengYue/pull/519), open and unmerged. Do not merge without explicit instruction.
- The one commit by which `main` advanced from the branch's merge base adds only `frontend/docs/notes/backlog-layer-edges-and-di-seams-2026-12-04.md`; no PR paths overlap it. No merge or rebase was performed.
- This session's container has no LengYue checkout and cannot resolve `github.com`; local working-tree status is not observable here. Repository reads/writes and evidence inspection are through GitHub.

### Current Vitest configuration

- Root defaults: `pool: 'threads'`, `isolate: true`.
- `unit-node`: overrides `isolate: false`, based on its separate passing Doctor comparison and two shuffled-order validation runs. This remains scoped to that project.
- `integration`: sets `pool: 'vmThreads'` and inherits root `isolate: true`.
- `e2e-node`: inherits root `threads` and `isolate: true`.
- Integration `isolate: false` remains rejected. Its earlier supplied full run reports 6 failed files / 29 failed tests, alongside 172 passed files / 1,107 passed tests. The broad isolation failures remain a rejected experiment, not part of this configuration.

### Full-suite acceptance result — user executed on b2a9fd

Command from `frontend/`:

```sh
npm run perf:test-suite
```

Immutable evidence committed by the user in `b28fe95`:

- Terminal transcript: `frontend/ephemera/b2a9_perf_stdout.txt` (6,402 lines).
- Machine-readable report: `frontend/ephemera/2026-12-04T01-50-37-814Z-54061.json`.
- Report interval: `2026-12-04T01:50:37.818Z` to `2026-12-04T01:50:58.309Z`.
- Report records source commit `b2a9fd153983c9e3e0b829536cede2d47e4b5b35`, branch `perf/test-suite-environment-setup`, and clean worktree.
- Runtime/machine: Node 26.13.1; npm 11.20.0; Vitest 5.1.2; Vite 8.4.0; jsdom 31.0.1; Vue 3.5.46; @vue/test-utils 2.6.0; Linux x86_64; Intel Core i5-6600 @ 3.30 GHz; 4 logical CPUs / available parallelism 4; 10.36 GB RAM; non-CI.

| Measure | Result |
|---|---:|
| Test files | 303 passed / 3 skipped (306 total) |
| Tests | 3,706 passed / 8 skipped (3,714 total) |
| Unhandled errors | **0** |
| Collection errors | 0 |
| Flaky / retried tests | 0 / 0 |
| CLI exit code | 0 |
| Reporter error | none |
| Vitest duration | 19.81 s |
| Benchmark process wall time | **20.49 s** |

The per-project report reconciles with the total: `integration` 178 modules / 1,136 passed tests; `unit-node` 125 modules / 2,570 passed + 4 skipped; `e2e-node` 3 modules / 4 skipped. All configured projects were selected; no file/project selector or configuration override was used.

Summed module-phase diagnostics: environment setup 8.526 s; runner preparation 5.497 s; setup files 1.149 s; collection/imports 20.836 s; tests/hooks 18.815 s. These values aggregate overlapping module phases across workers and are **not wall-clock components**.

### Performance interpretation (ADR-0009)

- The immediately preceding full-suite mixed-configuration run recorded 55.86 s process wall time (55.27 s Vitest duration), 302 files / 3,696 tests passed, with 3 files / 8 tests skipped and zero unhandled errors. Current run: 20.49 s process wall (19.81 s Vitest duration), 303 files / 3,706 tests passed, same skip counts, zero unhandled errors.
- Observed process-wall difference: 35.37 s, or **63.3% lower** in the new run. This is a one-run before/after comparison, not a statistically stable estimate and not an effect attributable exclusively to the VM pool: the branch also contains the Node-first project split and the resource-lifetime / User Timing corrections.
- The older 55.86 s run's worklog entry does not preserve its exact Git SHA or its raw JSON report. Its reported machine/runtime were the same dev host family and Node 26.13.1, and its Vitest suite was the prior mixed configuration, but the missing immutable source/report provenance limits strict reproducibility of the full-suite pair. Preserve this qualification in the PR claim.
- The separate integration Doctor comparison is the more controlled pool-specific evidence: isolated threads 48.45 s vs `vmThreads` 11.93 s (minimum of two runs; about 75.4% lower), while `vmForks` was 12.21 s. The focused DebugMenu test completed without errors under both VM pools. The full configured suite now independently passes with integration on `vmThreads`.
- The current run's environment-setup phase sum is 8.526 module-seconds. The prior 55.86 s run recorded 83.37 module-seconds in the same reporter phase vocabulary. This is summed parallel-worker time, not wall time; it is supporting attribution, not a prediction or a wall-time component.

Do not rerun this established full-suite configuration without a specific reason. The complete raw output and JSON report are now committed for later inspection.

### CI and PR state

- Static CI [#97](https://github.com/KodBena/LengYue/actions/runs/47245618451) passed on source commit `080aaad`.
- Static CI [#98](https://github.com/KodBena/LengYue/actions/runs/47245714158) passed on the following worklog checkpoint.
- Static CI [#100](https://github.com/KodBena/LengYue/actions/runs/47247734391) passed on evidence commit `b28fe95`; it ran locked install, `vue-tsc -b`, ESLint, and production build. It does not execute Vitest. Runs #101 (worklog checkpoint) and #102 (dispatch update) were in progress at the time of this checkpoint.
- PR #519 remains open and unmerged. Its description and the ADR-0013 response dispatch now reflect that the full runtime gate passed. No merge is authorized.

### Relevant implementation and records

- `5251f5092769f1afda1069e3ac2912d7aedb8fa3`: SyncService and DebugMenu resource-lifetime corrections.
- `a31a31f5f2e043a9b5a1e67d304f6ab759ce2c93`: typed best-effort User Timing boundary fixing VM's missing `performance.mark` capability.
- `080aaad0cd317b2a55d7ad495789d86b4c71d1a1`: integration project set to `vmThreads`, with root per-file isolation preserved.
- `b2a9fd153983c9e3e0b829536cede2d47e4b5b35`: exact tested source revision; clean tree at run time.
- `b28fe95de76c3fce3d9cdeadcd2c98063f280295`: committed full-suite stdout and benchmark JSON.
- ADR-0013 response dispatch: `docs/dispatch/frontend-to-frontend-adr0013-response-integration-env-cost-2026-12-04.md`.
- Baseline analysis: `frontend/ephemera/test-suite-benchmark-baseline-2026-12-03.md`.

### Executable resume sequence

1. Verify branch `perf/test-suite-environment-setup` remains at or ahead of `b28fe95de76c3fce3d9cdeadcd2c98063f280295`.
2. Verify the worklog, PR description and ADR-0013 response reflect the passed full suite and the qualified performance comparison.
3. Keep PR #519 open until the user explicitly authorizes merging.

## Chronological log

### 2026-12-04 — post-Option-B integration Doctor comparison (user supplied)

- At remote branch HEAD `2c4c1de0655505d83bdf735f8fa752b536af7426`, the user supplied `npx vitest doctor --project integration` output in `frontend/ephemera/requested_output.txt`.
- Doctor completed both VM candidates after the typed best-effort User Timing boundary: baseline `threads + isolate:true` 48.45 s; `vmThreads` 11.93 s (-75%); `vmForks` 12.21 s (-75%). Times are Doctor's minimum of two runs. `vmThreads` leads by 0.28 s in this sample.
- The `isolate:false` integration candidate remains rejected. The supplied full run reports 6 failed files / 29 failed tests and 172 passed files / 1,107 passed tests. Failures span API-client isolation, nncache sessions, teardown registry completeness, setup wizard, engine-URI wizard, and LibraryPreviewPane. Doctor's trace identifies an undefined theme CSS variable in `BoardVariationsOverlay.vue` while `useUserIORegistry.test.ts` was running. Do not revive the older `shouldUpdateComponent` / `emitsOptions` explanation; it is absent from this latest log.
- **Decision:** no configuration change. The VM timings establish a strong candidate, but both single-file DebugMenu reproductions still require explicit zero-unhandled-error validation. If validated, scope `pool: 'vmThreads'` to the integration project only; retain `isolate:true` and the existing per-file isolation contract.
- The assistant did not run either targeted reproduction. This session has no local checkout; GitHub-backed static CI #95 is not a substitute. Its job passed `npm ci`, `vue-tsc`, ESLint, and production build, but executes no Vitest tests.
- The prior mixed-configuration full-suite result (302 files / 3 skipped; 3,696 tests / 8 skipped; zero unhandled errors; 55.86 s process wall) is a baseline only and does not validate an integration VM-pool change.
- PR #519 remains open and unmerged. The worklog's Resume section and PR description are being refreshed to distinguish completed Doctor measurements from pending correctness gates.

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


### 2026-12-04 — integration VM pool selected after focused runtime validation

- User confirmed that both one-file DebugMenu commands complete without errors: `--pool=vmThreads` and `--pool=vmForks`, each scoped to `tests/integration/DebugMenu-popover-stress-disabled.test.ts` with `--reporter=verbose`. This is user-supplied runtime evidence; this assistant did not execute the commands.
- Combined with the user's post-Option-B Doctor result (isolated threads 48.45 s; vmThreads 11.93 s; vmForks 12.21 s), the focused correctness gate supports selecting `vmThreads`.
- Changed only the integration project's pool to `vmThreads`. The project inherits `isolate: true`; root `threads + isolate:true` remains for all other projects except the pre-existing, independently validated `unit-node isolate:false` override. The failed integration `isolate:false` result remains explicitly rejected.
- Committed as `080aaad0cd317b2a55d7ad495789d86b4c71d1a1` (`perf(frontend): run integration tests in isolated VM threads`). Updated `frontend/README.md` with the project-scoped policy and appended the current disposition to the ADR-0013 response dispatch.
- Verified the commit diff against parent `d0d36d191116a13176dd23e5278106cf91e69665`: exactly three files changed (Vitest config, frontend contributor README, ADR-0013 response dispatch), one commit ahead, zero commits behind. The remote branch ref is a fast-forward to `080aaad`.
- Full configured suite is still unverified on this pool selection. The acceptance command is `npm run perf:test-suite` from `frontend/` at the exact HEAD. Do not accept the previous 55.86 s full-suite result as verification for the new configuration.
- This assistant could not run local Vitest: the container has no checkout, GitHub hostname resolution fails, and Node is v22.16.0 while `frontend/package.json` requires ^26.0.0. The project's own test guidance explicitly says the full suite is run locally rather than hosted; no CI workflow was changed. Static CI #97 is pending and is not the runtime gate.


### 2026-12-04 — full configured suite passes with integration vmThreads

- User committed the full-suite terminal transcript and benchmark JSON in `b28fe95de76c3fce3d9cdeadcd2c98063f280295`; the commit's parent is the tested source revision `b2a9fd153983c9e3e0b829536cede2d47e4b5b35`. The benchmark itself records that exact SHA and `workingTreeDirty: false`; the evidence commit adds only two ephemera artifacts.
- Inspected the complete terminal summary and parsed the machine-readable report. The invocation selected all three projects, with no config overrides. Exit code 0; reporter error null; 306 modules, 3,714 tests; 303 files passed / 3 skipped; 3,706 passed / 8 skipped; unhandled errors 0; collection errors 0; flaky tests 0; retried tests 0.
- Per-project reconciliation: integration 178 modules / 1,136 passed; unit-node 125 modules / 2,570 passed / 4 skipped; e2e-node 3 modules / 4 skipped. No configured test project was omitted.
- Vitest duration 19.81 s; benchmark process wall 20.491 s. Runtime: Node 26.13.1, npm 11.20.0, Vitest 5.1.2, Vite 8.4.0, jsdom 31.0.1, Vue 3.5.46, @vue/test-utils 2.6.0. Machine: Intel Core i5-6600, Linux x86_64, 4 logical CPUs, 10.36 GB RAM.
- Prior mixed-configuration full-suite result: 55.86 s process wall, 55.27 s Vitest duration, 302 passed files / 3 skipped, 3,696 passed tests / 8 skipped, zero unhandled errors. The current wall-time reading is 35.37 s (63.3%) lower in this one-run comparison, despite 10 more passing tests and one more passing file. The previous run's exact SHA and raw JSON were not preserved; state this as an observed comparison, not a reproducible same-commit A/B pair or a stable percentage.
- Controlled integration Doctor comparison remains the stronger pool-specific result: isolated threads 48.45 s vs vmThreads 11.93 s (minimum of two runs), vmForks 12.21 s. The focused DebugMenu reproductions were also confirmed clean by the user under both pools. No integration shared-state mode was enabled.
- Current reporter module-phase sums: environment setup 8.526 s, runner preparation 5.497 s, setup 1.149 s, module collection/imports 20.836 s, tests/hooks 18.815 s. These overlap across worker execution and are not wall-clock components. The prior full-suite run recorded 83.37 module-seconds of environment setup; the current value is 8.526 module-seconds, again a phase-sum diagnostic only.
- Static CI #100 passed on evidence commit b28fe95: npm ci, vue-tsc, ESLint, production build. It is not the runtime proof; the local full-suite run is that proof.
- **Disposition:** integration vmThreads with per-file isolation is accepted by the current full-suite evidence. The earlier integration isolate:false experiment remains rejected. PR #519 is not merged; merge remains maintainer-controlled.


### 2026-12-04 — post-verification documentation and PR synchronization

- Refreshed the PR #519 body with the exact full-suite summary, immutable stdout/JSON links, selected-pool decision, and the one-run baseline provenance limitation.
- Updated the ADR-0013 response dispatch: implementation and full-suite verification are complete; second-opinion review is pending. The dispatch explicitly keeps PR merge separate from technical verification.
- Refreshed this worklog's Resume section to current branch HEAD `bf240809cf94084f4b715d77f381818c940b525e`.
- Branch remains `perf/test-suite-environment-setup`; PR #519 remains open/unmerged. Static CI #100 passed on the evidence commit. Documentation-only static runs #101 and #102 were in progress at checkpoint time.
