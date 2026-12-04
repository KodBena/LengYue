# Frontend layer edges and DI seams — resumable work log

## Resume here — 2026-12-04

### Repository state

- Repository: `KodBena/LengYue`.
- Active branch: `refactor/frontend-layer-ports-2026-12-04`.
- Latest verified branch HEAD: `c94a1610664018e76be61bedba1728a9dd0701ad` (worklog checkpoint recording the first capture review).
- Base: `main` at `85031a1dbf3fc108a5e1323ffc1fed877cfaad49` (2026-12-04).
- The branch was created directly from that immutable `main` head. The older `gne` branch was left untouched; it was 186 commits behind `main` at branch creation.
- Target backlog: `frontend/docs/notes/backlog-layer-edges-and-di-seams-2026-12-04.md`.
- This worklog is the execution record. Keep the top Resume section current and append chronological entries; do not rewrite historical entries.
- No implementation or backlog edits have been made yet. The first captures were made from the user's local `(main)` checkout; remote `main` was `85031a1dbf3fc108a5e1323ffc1fed877cfaad49`, but local SHA and dirty state remain unverified. The first parsed trace is under-loaded (12 `rb3:handler` spans), and the five-path parser command analyzed only its first argument. The initial performance baseline is therefore not accepted yet.

### Scope and ordering

1. **L1 — narrow confirmation ports.** Remove the two policy-composable dependencies on concrete SFC public-instance types while keeping modal mounting in the caller's template and preserving the existing fail-loud missing-mount contract. The guards remain owners of confirmation policy; the UI components remain adapters.
2. **L2 — move chart/tree type homes.** Move pure exported types currently declared under `components/charts/` to a non-component type home. Keep ECharts conversion/rendering behavior in its existing runtime module unless inspection establishes a separate reason to move it.
3. **#459 — explicitly deferred.** The domain-specific DI work in PR #459 is a separate, materially larger undertaking. Do not review, merge, rebase, close, cherry-pick, or otherwise modify #459 as part of this branch. Re-triage it only after L1 and L2 are completed and the low-cost layer smells are resolved.

Do not turn this into a general composable-to-component inversion. Preserve runtime behavior, public UI behavior, reactive ownership, error semantics, and modal lifecycle. No performance improvement is claimed; the performance obligation is to check for a material regression and interpret the evidence correctly.

### Design context already inspected

- The four reported edges are two runtime value imports used only to derive `InstanceType<typeof Modal>` ref types, plus two `import type` edges for `DistributionSeries` and `EChartsTreeNode`.
- `useCloseBoardGuard` and `useDirtyBoardGuard` already accept caller-owned refs; the guards do not mount components. A missing modal ref currently throws instead of silently abandoning the operation. Preserve that behavior.
- `DistributionSeries` is a pure data shape. `EChartsTreeNode` and its payload vocabulary are pure types consumed by the chart adapter and a composable. The type relocation must not change runtime imports or chart conversion behavior.
- Candidate homes are a dedicated chart-type module under `src/types/` and a small confirmation-port module under `src/lib/ports/`; finalize the exact names/contracts after checking all consumers and existing tests. No type signature is committed by this note.
- The frontend strict build (`npm run build`) is the type-contract gate. The relevant tests are composable integration tests; read and follow `frontend/tests/CLAUDE.md`.

### Performance evidence — provisional captures; baseline not accepted

ADR-0009 and ADR-0010 were consulted. These changes do not intentionally touch high-frequency reactive reads, rendering, chart algorithms, or the analysis packet path. A bounded before/after Chromium capture is still warranted as regression insurance.

**Chosen scenario:** `full-stress`, three captures per tree state, using the existing CDP/Playwright harness. This is the `nav-range` streaming-analysis case plus concurrent queue-popover churn. It is less expensive than the 16-board `jank-extended` battery and is proportionate to these low-frequency/type-home changes. Reconsider only if implementation scope unexpectedly touches hot rendering or analysis paths.

**Prerequisites:**

- Run from `frontend/` with the repository-supported Node 26.x / npm environment and installed dependencies.
- Keep the frontend dev server running (`npm run dev`, normally `http://localhost:5173`).
- Backend and SELECTOR proxy must be available; the usual local endpoints are backend `127.0.0.1:8764` and SELECTOR WebSocket `ws://127.0.0.1:1235`.
- The maintainer's capture used model substring `trsh` (b6); the capture completed, which means the scenario found exactly one advertised model. Retain `trsh` for all before/after readings unless we deliberately restart the comparison with a different model.
- Keep proxy `lookup_cache` disabled (default). The scenario calls `clearCache()` before analysis; the normalization protocol warns that this clears upstream engine cache, not the proxy replay cache.
- Keep adaptive reevaluation off (the scenario default). Do not change the default fixture, visit budget, browser mode, or server topology between before/after readings.

**Existing capture paths — parse before deciding whether to recapture:**

```text
/home/bork/w/vdc/chromium_profiles/full-stress-2026-12-04T04-02-25-769Z.json
/home/bork/w/vdc/chromium_profiles/full-stress-2026-12-04T04-02-53-808Z.json
/home/bork/w/vdc/chromium_profiles/full-stress-2026-12-04T04-04-29-582Z.json
/home/bork/w/vdc/chromium_profiles/full-stress-2026-12-04T04-05-04-672Z.json
/home/bork/w/vdc/chromium_profiles/full-stress-2026-12-04T04-06-27-661Z.json
```

The user's first trace completed 100 navigation steps but produced only 12 `rb3:handler` spans (plus 4 `rb3:firstBump` marks), far below the historical 2026-06-01 sanity capture's 137 handlers. It is not accepted as a streaming-analysis baseline. The 503 request URL is still unknown.

**Parser contract:** `perf-trace-parse.mjs` accepts one trace path per invocation; extra positional arguments are ignored. Parse all five existing traces with:

```sh
for f in /home/bork/w/vdc/chromium_profiles/full-stress-2026-12-04T04-02-25-769Z.json \
         /home/bork/w/vdc/chromium_profiles/full-stress-2026-12-04T04-02-53-808Z.json \
         /home/bork/w/vdc/chromium_profiles/full-stress-2026-12-04T04-04-29-582Z.json \
         /home/bork/w/vdc/chromium_profiles/full-stress-2026-12-04T04-05-04-672Z.json \
         /home/bork/w/vdc/chromium_profiles/full-stress-2026-12-04T04-06-27-661Z.json; do
  node scripts/perf-trace-parse.mjs "$f"
done
```

The harness uses its generated 100-move fixture and 1,000 visits per turn, clears the engine cache, runs a full-game range query while autonav advances and the queue popover is toggled, then tears down the query and temporary board. It writes traces to `~/w/vdc/chromium_profiles/`. The user-provided `trsh` model differs from the original suggestion but is acceptable as long as it remains fixed between before/after states.

The assistant does not have the user's local checkout, backend/proxy processes, Chromium runtime, or trace files and must not claim to have run these measurements.

**Comparison protocol:**

- Repeat the same three commands after the source changes, with the same machine, Node/Chromium versions, server endpoints, model, fixture, visit budget, and cache policy.
- First compare scenario proxies: `autonav:step` is navigation volume; `rb3:handler` is packet-handler/analysis volume. Captures with materially different proxy counts are not a valid component-cost comparison; retain them and explain the mismatch rather than normalizing away a different workload.
- If proxy counts are comparable, compare per-component render and patch operation counts and render/patch ratios. Inspect any component changes in context; this work should not produce a new hot component or a material increase in existing hot components.
- Compare the three-reading distributions (at minimum median and range), not a single best reading. These Chromium counts are the comparable signal; do not turn trace duration or parallel totals into a performance claim.
- Keep traces user-local unless the user elects to commit them. In this log, record exact paths, capture timestamps, source revision, runtime/machine metadata, parser output, and whether each before/after pair was comparable.

### Verification status

- Repository/branch creation: complete.
- Orientation and relevant frontend test-authoring guidance: read.
- Initial full-stress captures: five trace files were produced on the user's local `(main)` checkout; their source SHA / dirty state has not yet been confirmed locally. The first parsed trace is under-loaded (12 `rb3:handler` spans) and is not accepted as the streaming-analysis baseline. The parser command used multiple positional paths, but the current parser reads only the first; parse each existing file separately before deciding whether recapture or a longer fixture is needed.
- Source changes: not started; wait for baseline readings before editing source.
- Typecheck/build, relevant integration tests, and post-change captures: pending implementation.
- No hosted CI or local tests have been run by this session.
- Work-status ledger: not queried or modified by this session; do not infer project-level status from this worklog.

### Executable resume sequence

1. Parse the five existing trace files one at a time using the loop above; return the summaries for every trace.
2. Identify the URL that returned HTTP 503 and provide local `git rev-parse HEAD`, `git status --short`, Node version, and Chromium version.
3. Decide whether those captures have comparable, sufficient packet volume. If not, choose and record a fixed longer fixture or repair the stack before capturing a fresh baseline; do not silently change workload between before/after states.
4. Once a baseline is accepted, inspect the existing guard tests and all consumers, finalize the two port signatures and chart-type module, then implement L1 and L2 as separate, reviewable work units.
5. Run strict build and the focused composable integration tests; inspect the diff and relevant static CI.
6. Repeat the accepted capture protocol on the resulting source revision, compare scenario proxies first, and append the before/after evidence and limitations. Leave PR #459 untouched until L1 and L2 are resolved.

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
