# Frontend layer edges and DI seams — resumable work log

## Resume here — 2026-12-04

### Repository state

- Repository: `KodBena/LengYue`.
- Active branch: `refactor/frontend-layer-ports-2026-12-04`.
- Source base: `main` at `85031a1dbf3fc108a5e1323ffc1fed877cfaad49`; this is the immutable starting point used for the branch. The local benchmark checkout reported `491b34711b525a6885decb198f0064c4604acdb8`, one docs-only commit behind that source base; its only intervening change is the test-suite postmortem addendum, not frontend code.
- Local benchmark environment reported by the maintainer: Node `v26.13.1`; Chromium `148.0.7778.215 stable`. `git status --short` showed only two untracked Python `__pycache__` directories under `research/lyt`, outside the frontend source; no tracked frontend modifications were reported.
- Parser commits on this branch: `4f56516e2fa20ec37bacbf58d01a7f89034086bf` (multi-file support) and `2bd729e7bbe7b574477d1df85b8cbf8306387269` (CLI validation).
- Target backlog: `frontend/docs/notes/backlog-layer-edges-and-di-seams-2026-12-04.md`.
- This worklog is the execution record. Keep the top Resume section current and append chronological entries; do not rewrite historical entries.
- `gne` remains untouched. PR #459 remains explicitly deferred and untouched.

### Scope and ordering

1. **L1 — narrow confirmation ports.** Remove the two policy-composable dependencies on concrete SFC public-instance types while keeping modal mounting in the caller's template and preserving the existing fail-loud missing-mount contract. The guards remain owners of confirmation policy; the UI components remain adapters.
2. **L2 — move chart/tree type homes.** Move pure exported types currently declared under `components/charts/` to a non-component type home. Keep ECharts conversion/rendering behavior in its existing runtime module.
3. **#459 — explicitly deferred.** The domain-specific DI work in PR #459 is a separate, materially larger undertaking. Do not review, merge, rebase, close, cherry-pick, or otherwise modify #459 as part of this branch. Re-triage it only after L1 and L2 are completed.

Do not turn this into a general composable-to-component inversion. Preserve runtime behavior, public UI behavior, reactive ownership, error semantics, and modal lifecycle. No performance improvement is claimed; the obligation is to check for material regression.

### Design reflex — before implementation

- **L1 defect class:** policy composables are statically coupled to presentation implementation types even though they need only a small confirmation capability. The type that forecloses that coupling is a structural port describing the exposed `open(...): Promise<...>` operation, plus a read-only `value` slot that can be absent until the caller's modal is mounted. The composable must not be able to assign or replace the caller-owned modal ref. **Operational lapse:** the modal SFC became the type authority for a capability that the policy layer owned; the template/ref lifetime was correctly caller-owned, but the compile-time dependency crossed the boundary unnecessarily.
- **L2 type-home smell:** composables consume pure chart data shapes whose declarations live beside rendering adapters. The type that removes the placement coupling is a leaf type module (`src/types/charts.ts`) containing only the shared data vocabulary and importing branded identities directly from `types/ids.ts`. **Operational lapse:** the types were co-located with the first rendering adapter and were not relocated when a second, non-component consumer became a first-class user. This is a placement correction, not a runtime-layer inversion.

### Performance evidence — limited baseline accepted

ADR-0009 and ADR-0010 were consulted. These changes do not intentionally touch high-frequency reactive reads, rendering, chart algorithms, or the analysis packet path. The available captures are accepted as a limited navigation/component-render reference and a regression guard, **not** as a full streaming-analysis/regime-B baseline.

**Harness interpretation:**

- `full-stress` connects/selects a model, clears cache, loads the 100-move fixture, starts a full-game range query, starts queue-popover churn, runs 100 autonav steps, and calls `q.stop()` as soon as the drive completes.
- Therefore packet volume depends on how much the analysis query processes before the navigation pass ends. A completed 100-step drive does not prove that the full range query streamed through all positions. The older 2026-06-11 captures recorded 101–131 `rb3:handler` spans and the June 1 sanity capture recorded 137; the current samples are far below those references.
- The maintainer tried both b6 (`trsh`) and b10 and reported no substantial change. The slowest-network sample below is representative of the low-packet pattern; no further repeated output or recapture is requested before implementation.
- The HTTP 503 was identified by the maintainer as QEUBO being absent from this environment; it is recorded as an environment limitation, not treated as evidence that the KataGo analysis WebSocket path failed.
- PipelineReporter numbers below are presentation pipeline latency, not CPU time. They are descriptive observations, not causal regression claims.

**Latest supplied slow-network trace:** `/home/bork/w/vdc/chromium_profiles/full-stress-2026-12-04T04-28-51-615Z.json`

- 176,414 events; 32.5 MB; 100 `autonav:step`; 6 popover opens / 5 closes.
- `rb3:handler` 9; `rb3:firstBump` 1. This indicates very little raw per-position analysis work completed inside the scenario window.
- 1,015 component renders and 1,015 patches; every reported R/P ratio is 1.00. Top counts: TreeWidget 102; BoardWidget, BoardDisplay, MoveSuggestions, BoardVariationsOverlay, StatusBar 101 each; ChartPreviewBox, MiniBoard, MiniBoardSvg 74 each; AnalysisChartPanel 24; BaseChart 9.
- PipelineReporter: 296 frames; p50 17.66 ms, p90 63.91 ms, p99 103.15 ms, max 223.24 ms; 212 over 16.7 ms and 98 over 33.3 ms. LongTask: 3 / 326 ms.
- The earlier first trace showed 12 handlers / 4 firstBumps. Changing model to b10 did not materially change the pattern, per maintainer.
- This is adequate to guard the broad, low-frequency structural changes against gross component-count regressions, but packet-coupled chart counts and latency are not a sufficiently loaded regime-B comparison. Do not claim a precise performance delta from these captures.

**Parser contract now corrected:** `frontend/scripts/perf-trace-parse.mjs` accepts one or more positional trace paths, so shell-expanded globs work. `--top N`, `--no-window`, and `--window PREFIX` apply consistently across the input files; malformed/unknown options are rejected; one unreadable trace is reported while subsequent files are still analyzed, with nonzero exit status if any failed. Example:

```sh
node scripts/perf-trace-parse.mjs /home/bork/w/vdc/chromium_profiles/full-stress*
```

The parser source has been inspected after the two commits, but this session does not have the maintainer's trace files or local checkout and has not run the parser against them. Do not claim a local parser test.

### Verification status

- Branch and worklog established from immutable `main` source base; `gne` untouched.
- Performance captures: limited baseline accepted as described above; no more repeated baseline runs required.
- Parser CLI: implementation committed; source inspected; execution/tests pending maintainer checkout.
- L1 confirmation-port implementation: in progress.
- L2 chart type relocation: pending L1.
- Strict frontend build and focused composable integration tests: pending; no claim that this session has run local tests.
- Post-change Chromium capture: pending; compare broad component render/patch counts, and only compare packet-driven charts if the scenario proxy counts are materially comparable.
- PR #459, the open ADR-0013 dispatch, and the work-status ledger remain untouched.

### Executable resume sequence

1. Complete L1 with structural confirmation-port signatures and a caller-owned read-only ref slot; preserve caller template refs and the missing-modal throw behavior.
2. Complete L2 with pure type declarations in `src/types/charts.ts`; keep conversion/runtime functions in the existing chart adapter.
3. Re-read the full diff, run strict build and the two guard integration tests (and any type-sensitive chart tests), then inspect CI/status.
4. Ask the maintainer to run the bounded post-change capture on the same local setup; compare `autonav:step` first and only treat `rb3:handler`/packet-coupled counts as comparable when the packet workload is comparable. No need for a longer run unless implementation unexpectedly touches rendering/analysis hot paths.
5. Update the backlog disposition and this worklog. Leave PR #459 untouched until L1 and L2 are resolved.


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
