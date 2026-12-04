# Frontend layer edges and DI seams — resumable work log

## Resume here — 2026-12-04

### Repository state

- Repository: `KodBena/LengYue`.
- Active branch: `refactor/frontend-layer-ports-2026-12-04`.
- Source base: `main` at `85031a1dbf3fc108a5e1323ffc1fed877cfaad49`; this is the immutable starting point used for the branch. The local benchmark checkout reported `491b34711b525a6885decb198f0064c4604acdb8`, one docs-only commit behind that source base; its only intervening change is the test-suite postmortem addendum, not frontend code.
- Local benchmark environment reported by the maintainer: Node `v26.13.1`; Chromium `148.0.7778.215 stable`. `git status --short` showed only two untracked Python `__pycache__` directories under `research/lyt`, outside the frontend source; no tracked frontend modifications were reported.
- Latest source-map update: `d8f6ecaee4383cc8b0b97b0baa315d78bc5374e4`. Latest backlog D1 disposition: `4e181df87ca6e103f4c5f9635ca7f98e2108820d`.
- `gne` remains untouched. PR #459 has now been re-triaged and is left closed/unmerged; neither the PR nor its source branch was modified.

### Scope and completed changes

1. **L1 — confirmation ports: implemented** in `4188bd027083873f5d08c61bdc6569e677f9bdbb`.
   - Added `src/lib/ports/board-confirmation.ts` with `CloseBoardConfirmationPort`, `LoadBoardConfirmationPort`, and the shared load-result vocabulary.
   - The guard signatures consume those structural capabilities through a read-only `value` slot. They no longer import component SFCs or Vue's `Ref` type; they cannot assign to the caller-owned modal ref.
   - `App.vue` and `SidebarWidget.vue` retain their existing template-owned component refs and modal mounts. `ConfirmLoadModal.LoadResult` remains a public type alias to the new result contract.
   - Null-ref fail-loud checks, error messages, prompt order, asynchronous result handling, and close/load policy logic are unchanged.

2. **L2 — chart type homes: implemented** in `187836973b06afae32ef427243174510dd780d06`, with catalogue export in `c1949b6088e98a4bfdbaf8a27c0b4194348ebf76`.
   - Added `src/types/charts.ts` for `DistributionSeries`, `NodePayload`, and `EChartsTreeNode`; it imports only the required brands from `types/ids.ts`.
   - `useAnalysisContext` and `useEChartsForestRender` now import shared types from that module.
   - `DistributionChart.vue` preserves its existing `DistributionSeries` type export; `card-tree-echarts.ts` preserves type re-exports for `EChartsTreeNode` and `NodePayload`.
   - The central `src/types.ts` catalogue now lists and type-re-exports the shared chart contracts. `frontend/FILES.md` now indexes both `src/lib/ports/board-confirmation.ts` and `src/types/charts.ts`.
   - Runtime ECharts conversion, tooltips, rendering, chart lifecycle, and analysis algorithms remain in their original modules.

3. **Target backlog updated** in `945adb890c800da55c58a4c13a6599c7799ad2fc`: appended §6 recording L1/L2 implementation, preserved behavior, verification gates, and explicit #459 deferral.
4. **Performance parser fixed** (details below), with its final implementation in `348e0852e3fb80daa2ee86d0a5419dcc5baa2492`.
5. **D1 — PR #459 re-triage complete.** The PR is closed/unmerged; retain that state, do not cherry-pick or rebase the six-commit branch. Full rationale is appended to the target backlog in §7.

### Design reflex — applied before implementation

- **L1 defect class:** policy composables were statically coupled to presentation implementation types despite consuming only a small confirmation capability. The contract now states the exposed `open(...): Promise<...>` operation plus a read-only value slot that may be null before the caller mounts the modal. The composable cannot replace the caller-owned ref. **Operational lapse:** the modal SFC became the type authority for a capability that the policy layer owned; the template/ref lifetime was caller-owned, but the compile-time dependency crossed the boundary unnecessarily.
- **L2 type-home smell:** composables consumed pure chart shapes whose declarations lived beside rendering adapters. The canonical contracts now live in a leaf type module importing branded identities directly from `types/ids.ts`. **Operational lapse:** the types were co-located with the first rendering adapter and were not relocated when non-component consumers became first-class users. This is a placement correction, not a runtime-layer inversion.

### Performance evidence — limited baseline accepted

ADR-0009 and ADR-0010 were consulted. These changes do not intentionally touch high-frequency reactive reads, rendering, chart algorithms, or the analysis packet path. The available captures are accepted as a limited navigation/component-render reference and a regression guard, **not** as a full streaming-analysis/regime-B baseline.

**Harness interpretation:**

- `full-stress` connects/selects a model, clears cache, loads the 100-move fixture, starts a full-game range query, starts queue-popover churn, runs 100 autonav steps, and calls `q.stop()` as soon as the drive completes.
- Packet volume therefore depends on how much the analysis query processes before the navigation pass ends. A completed 100-step drive does not prove that the full range query streamed through all positions. The older 2026-06-11 captures recorded 101–131 `rb3:handler` spans and the June 1 sanity capture recorded 137; the current samples are far below those references.
- The maintainer tried both b6 (`trsh`) and b10 and reported no substantial change. The slowest-network sample below is representative of the low-packet pattern; no further repeated output or recapture was requested before implementation.
- The HTTP 503 was identified by the maintainer as QEUBO being absent from this environment; it is recorded as an environment limitation, not treated as evidence that the KataGo analysis WebSocket path failed.
- PipelineReporter numbers are presentation-pipeline latency, not CPU time. They are descriptive observations, not causal regression claims.

**Latest supplied slow-network trace:** `/home/bork/w/vdc/chromium_profiles/full-stress-2026-12-04T04-28-51-615Z.json`

- 176,414 events; 32.5 MB; 100 `autonav:step`; 6 popover opens / 5 closes.
- `rb3:handler` 9; `rb3:firstBump` 1. This indicates very little raw per-position analysis work completed inside the scenario window.
- 1,015 component renders and 1,015 patches; every reported R/P ratio is 1.00. Top counts: TreeWidget 102; BoardWidget, BoardDisplay, MoveSuggestions, BoardVariationsOverlay, StatusBar 101 each; ChartPreviewBox, MiniBoard, MiniBoardSvg 74 each; AnalysisChartPanel 24; BaseChart 9.
- PipelineReporter: 296 frames; p50 17.66 ms, p90 63.91 ms, p99 103.15 ms, max 223.24 ms; 212 over 16.7 ms and 98 over 33.3 ms. LongTask: 3 / 326 ms.
- The earlier first trace showed 12 handlers / 4 firstBumps. Changing model to b10 did not materially change the pattern, per maintainer.
- This is adequate to guard broad, low-frequency structural changes against gross component-count regressions, but packet-coupled chart counts and latency are not a sufficiently loaded regime-B comparison. Do not claim a precise performance delta from these captures.

### Performance parser correction

`frontend/scripts/perf-trace-parse.mjs` now accepts one or more positional trace paths, so shell-expanded globs work:

```sh
node scripts/perf-trace-parse.mjs /home/bork/w/vdc/chromium_profiles/full-stress*
```

- `--top N`, `--no-window`, and `--window PREFIX` apply consistently across all files.
- Arguments are validated: at least one path is required, `--top` must be a positive safe integer, unknown options are rejected, and `--no-window` cannot be combined with `--window`.
- Each file is analyzed independently. A failed file is reported while subsequent files are still processed; the process exits nonzero if any input failed.
- The report body was restored to its original layout after review so the functional diff stays narrow. A follow-up fixed the literal regex/newline escaping in the CLI code.
- Parser commits: `4f56516e2fa20ec37bacbf58d01a7f89034086bf`, `2bd729e7bbe7b574477d1df85b8cbf8306387269`, `be336f86c67859166de43d590f9b3844c68eb213`, `348e0852e3fb80daa2ee86d0a5419dcc5baa2492`.
- The maintainer's trace files are not accessible to this session. Parser source has been inspected after the final changes, but execution against the actual captures and a CLI smoke test remain pending; do not claim those tests ran.

### Verification status

- Branch base and benchmark provenance reconciled; the user's `491b347...` checkout differs from the branch base only by a docs-only addendum. The reported untracked Python caches are outside the frontend source.
- L1 and L2 source changes are committed and the backlog disposition is appended. No runtime conversion/render/analysis logic was moved.
- Static diff inspection completed for each implementation commit. The branch compare shows only the intended target backlog/worklog, parser, port, chart-type, composable, modal type-alias, and type-catalogue files.
- **Maintainer-reported validation:** the maintainer reports running the requested validation and says the branch appears to work. No command output or pass counts were supplied, so this is recorded as maintainer-confirmed local validation, not independently reproduced or quantified here. The parser source also received a final static check in this session.
- No GitHub Actions workflow runs or commit status checks were returned for the branch. This session has no local LengYue checkout or access to the user's local trace files. A post-change performance capture is not required for this type-only application diff unless a runtime artifact is discovered.
- No performance improvement is claimed; the obligation is to check for a material regression with a comparable post-change workload.
- PR #459 was read-only re-triaged; its closed/unmerged state and source branch were left untouched. The open ADR-0013 dispatch and work-status ledger remain untouched.

### Executable resume sequence

1. L1/L2 and D1 are complete. The maintainer reports the local validation appears successful; retain the exact test output in the next handoff only if a later decision needs it.
2. No post-change `full-stress` capture is planned: the application-source delta is erased by TypeScript and changes no runtime path. Re-open the performance question only if build output or later review reveals an executable application change.
3. Leave PR #459 closed. Revisit only when there is a concrete second-domain adopter or a newly identified one-repository benefit, and then design the complete typed boundary against current `main` rather than reviving the stale branch.


## Chronological log

### 2026-12-04 — branch and worklog initialized

- Created `refactor/frontend-layer-ports-2026-12-04` from `main` at `85031a1dbf3fc108a5e1323ffc1fed877cfaad49`; `gne` was not modified.
- Read the umbrella and frontend orientation documents, ADR synopsis, ADR-0009, ADR-0010, frontend test-authoring guidance, the target backlog, the performance normalization protocol, and the existing test-suite performance worklog. The open ADR-0013 second-opinion dispatch is unrelated to this scope and remains untouched.
- Confirmed the backlog's four edges comprise two modal SFC value imports used only for public-instance typing and two chart `import type` edges.
- Located the live performance path: `scripts/perf-capture.mjs`, `scripts/perf-trace-parse.mjs`, and the `full-stress` scenario in `src/composables/perf/scenarios.ts`. The latter clears the engine cache and exercises streaming range analysis, deterministic navigation, and concurrent queue-popover churn.
- Selected three headless `full-stress` readings before and after the code changes. No source was changed and no benchmark, typecheck, build, or test was run by this session.
- Baseline readings are awaiting the maintainer. The exact branch head after this worklog-only commit is recorded by the GitHub commit that adds this file; the parent/source baseline remains `85031a1dbf3fc108a5e1323ffc1fed877cfaad49`.


### 2026-12-04 — initial user-provided full-stress captures; baseline not yet accepted

- The maintainer ran five headless `full-stress` captures from a local checkout whose prompt showed branch `main`:
  - `/home/bork/w/vdc/chromium_profiles/full-stress-2026-12-04T04-02-25-769Z.json` (35.8 MB)
  - `/home/bork/w/vdc/chromium_profiles/full-stress-2026-12-04T04-02-53-808Z.json` (35.4 MB)
  - `/home/bork/w/vdc/chromium_profiles/full-stress-2026-12-04T04-04-29-582Z.json` (36.8 MB)
  - `/home/bork/w/vdc/chromium_profiles/full-stress-2026-12-04T04-05-04-672Z.json`
  - `/home/bork/w/vdc/chromium_profiles/full-stress-2026-12-04T04-06-27-661Z.json`
- The remote `main` ref at inspection still points to `85031a1dbf3fc108a5e1323ffc1fed877cfaad49`, the parent/source baseline of this feature branch. The local checkout's exact `HEAD` and dirty state were not provided, so do not claim those five traces are revision-attested or clean.
- Capture command used `--model trsh --proxy-url ws://127.0.0.1:1235` (the maintainer's b6 model label). This is a legitimate model substring if it matches exactly one advertised model; keep the same exact model selection for any after-captures. The change from the original suggested `b10c128` is recorded, not silently normalized.
- The capture script completed all three shown runs. The first trace report contains 100 `autonav:step` marks, 7 popover opens / 6 closes, 12 `rb3:handler` spans, and 4 `rb3:firstBump` marks. It also reports 1,358 component renders and patches (equal totals, all shown R/P = 1.00), 348 PipelineReporter frames (p50 17.92 ms, p90 73.88 ms, p99 118.94 ms, max 352.62 ms), 275 frames over 16.7 ms, 100 over 33.3 ms, and 6 LongTasks / 620 ms. These are observations from one supplied trace only, not a before/after finding.
- **The streaming workload is under-represented in the first trace.** The original 2026-06-01 `full-stress` sanity capture on the same 100-move / 1,000-visits protocol reported 137 `rb3:handler` spans and 449 `rb3:firstBump` marks, with `AnalysisChartPanel` / `BaseChart` at 226 renders/patches. The new trace reports only 12 handlers and 21 BaseChart renders / 28 AnalysisChartPanel renders. The historical capture is not a strict comparison (different code revision, model/runtime context, and age); it is only a sanity reference that the intended streaming regime used to yield substantially more packet work.
- The 100 navigation steps establish that the deterministic navigation pass completed. They do **not** establish that the range query streamed at sufficient volume to exercise the packet-driven chart path. The current run therefore cannot yet be accepted as the intended regime-B baseline; its frame-latency figures must not be interpreted as regression evidence.
- The page emitted a 503 resource failure at bootstrap and many Vue-I18n missing-key warnings in the first capture; later logs still showed the 503 but not the full warning flood. The failed request URL is absent from the capture output, so its relevance is unknown. The benchmark script uses the proxy WebSocket for analysis; a failing backend HTTP request could be ancillary, but this must not be assumed without identifying the URL.
- **Parser invocation mistake found by source inspection:** `perf-trace-parse.mjs` has a single-file contract. It assigns `const file = argv[0]` and loads only that path; extra positional arguments are ignored. Thus the user's five-path command produced a report for only the first trace. This is not a parser crash or an analysis of all five. Parse each existing file in its own invocation, or with a shell loop:
  ```sh
  for f in /home/bork/w/vdc/chromium_profiles/full-stress-2026-12-04T04-02-25-769Z.json \
           /home/bork/w/vdc/chromium_profiles/full-stress-2026-12-04T04-02-53-808Z.json \
           /home/bork/w/vdc/chromium_profiles/full-stress-2026-12-04T04-04-29-582Z.json \
           /home/bork/w/vdc/chromium_profiles/full-stress-2026-12-04T04-05-04-672Z.json \
           /home/bork/w/vdc/chromium_profiles/full-stress-2026-12-04T04-06-27-661Z.json; do
    node scripts/perf-trace-parse.mjs "$f"
  done
  ```
- Next proof: inspect all five summaries, identify the URL of the 503 request, and provide `git rev-parse HEAD`, `git status --short`, and the local Node/Chromium versions for provenance. If the five traces consistently show very low handler counts, decide whether to retain this same 100-step workload as a navigation-only regression check or switch both before/after to a longer, fixed SGF fixture; do not change fixture or model between comparison states.
- No source code or benchmark tooling changed in this entry. No trace binaries were uploaded or committed. This session did not execute the benchmark locally.


### 2026-12-04 — implementation and evidence checkpoint

- L1 confirmation-port contracts and guard signatures committed in `4188bd0`; modal mounting, template-owned refs, public `LoadResult` type name, and fail-loud null checks preserved.
- L2 chart type relocation committed in `1878369`; `types.ts` catalogue export followed in `c1949b6`. Runtime adapter and rendering logic were not moved.
- Appended implementation disposition to the target backlog in `945adb8`.
- Reworked the parser multi-file change to keep its report-body diff narrow (`be336f8`) and corrected the option-regex / usage-newline escapes (`348e085`). It has not yet been executed against trace files.
- Reviewed the implementation diffs and checked the current commit's GitHub status/workflow endpoints; they returned no checks or workflow runs. Strict build, integration tests, parser execution, and post-change capture remain acceptance work for the maintainer's checkout.
- No changes were made to `main`, `gne`, PR #459, the ADR-0013 dispatch, or the work-status ledger.


### 2026-12-04 — source map and performance gate

- Updated `frontend/FILES.md` to index the new `src/lib/ports/board-confirmation.ts` directory and `src/types/charts.ts` leaf module.
- Re-reviewed the final app-source diff: all changed application imports are type-only, the new port/type modules contain declarations only, and no executable app statements, reactive effects, render paths, chart algorithms, or runtime imports changed. For this bounded cleanup, that provides the performance-regression argument; no noisy post-change Chromium capture is planned unless a runtime artifact unexpectedly appears.
- Strict build, focused guard integration tests, and execution of the repaired parser remain unverified and are the remaining acceptance gates.


### 2026-12-04 — maintainer validation and D1 re-triage

- The maintainer reports running the requested validation commands and that the branch appears to work. No output was supplied, so this records the maintainer's successful smoke/acceptance report without inventing exact test counts or diagnostics.
- Re-triaged PR #459 read-only. Current state: closed/unmerged, six commits, 13 files (+772 / −432), original base `next` at `95e85b0`; that branch no longer exists. Against current `main` at `85031a1`, the head is diverged: six commits ahead on the PR side and 1,027 commits behind on the main side. The PR's source branch still exists but was not modified.
- No review submissions, review threads, or conversation comments were returned. The PR body explicitly records that `vue-tsc` and Vitest were not run at proposal time because dependencies were unavailable; no test files were changed in the PR.
- Disposition: keep #459 closed/unmerged. The extension-filter parameter only changes filename admission while the pipeline remains the SGF import service; the component extractions do not establish a domain-neutral typed panel; `DeltaApplier` remains fixed to `BoardState` / `NodeDelta` / `GameNode`; and `ReviewDomainAdapter` is instantiated as `BoardState` / `GoMoveInput` in the concrete host. The generic type parameters therefore do not yet define an independently substitutable second domain. Keybinding catalog splitting is data organization without a current second consumer.
- Appended the full seam-by-seam reasoning and D1 disposition to `frontend/docs/notes/backlog-layer-edges-and-di-seams-2026-12-04.md` in commit `4e181df87ca6e103f4c5f9635ca7f98e2108820d`.
- No PR state, base, comments, review requests, or source-branch refs were changed. No changes to `main`, `gne`, or PR #459 were made.


---

### 2026-12-04 — integrate current main after PR #523

- Merge source: current `main` at `c21aff7ea527e8949d820594702c35af3e9a77b0`; feature-branch parent: `06165edda8e8b233aca25e9cb2b253ed8e592729`.
- Reconcile the only overlapping paths, `frontend/FILES.md` and `frontend/src/types.ts`, additively: retain the current-main `SharedCardMetadataPatch` export and catalogue entry alongside the branch's chart contracts; index `lib/ports/board-confirmation.ts` beneath `lib/`, not beneath `types/`.
- **Source-map correction:** the pre-integration branch patch had placed the `lib/ports/board-confirmation.ts` entry in the `types/` section of `FILES.md`. This was a path/ownership mismatch. The file map now records the directory under `src/lib/`, matching the actual file path. The chart contracts remain under `src/types/`.
- Correct the D1 adopter-evidence conclusion in an append-only addendum to the backlog. PR #459's downstream generalized-knowledge-domain SPA is a documented second consumer; the earlier "no second consumer" rationale is retracted. PR #459 remains closed because its old `next`-based patch is stale and not a safe integration unit, while current domain-port work was freshly implemented in PR #523 and merged to `main`.
- Pre-integration static workflow #107 passed on the original branch head `06165edda8e8b233aca25e9cb2b253ed8e592729`. The maintainer's PR description reports local validation on that branch, but no raw command output or pass count is present here. Static CI is required again on this merged tree; this record does not claim that it has passed yet.
- This integration retains the branch's existing source changes and the independent changes already merged to `main`. Runtime verification for the final integrated tree remains subject to checks on the updated PR.


---

### 2026-12-04 — PR #522 merged; chapter closed

- PR #522 merged to `main` at `0e3587dff2d5c29b4c59d43ef16624b92840ea00`; its merge commit is `0e3587dff2d5c29b4c59d43ef16624b92840ea00`.
- Before that merge, current `main` at `c21aff7ea527e8949d820594702c35af3e9a77b0` was merged into the feature branch with `e24629482319b65eba645690003b3835649b307b`. This was a normal two-parent merge, preserving the original 18-commit branch history; no rebase, force update, or history rewrite occurred.
- PR #523 is also merged (merge commit `c21aff7ea527e8949d820594702c35af3e9a77b0`). The resulting `main` contains both the six domain-port changes and this branch's confirmation-port, chart-contract, and parser changes.
- Static workflow #113 passed on integrated feature-branch HEAD `e24629482319b65eba645690003b3835649b307b`: typecheck, lint, production build, and both VM User Timing checks.
- The maintainer's local-validation report remains attributed to the maintainer; raw command output and exact pass counts were not included in this session.
- The source-map reconciliation places `lib/ports/board-confirmation.ts` under `lib/` and `types/charts.ts` under `types/`. The current `types.ts` barrel retains the shared-card-metadata export from PR #523 and adds the chart-contract exports from this branch.
- Final branch comparison: `refactor/frontend-layer-ports-2026-12-04` is an ancestor of `main` (0 ahead, 1 behind; the latter is the final PR merge commit). No branch work remains stranded.
