# Frontend layer edges and DI seams — resumable work log

## Resume here — 2026-12-04

### Repository state

- Repository: `KodBena/LengYue`.
- Active branch: `refactor/frontend-layer-ports-2026-12-04`.
- Base: `main` at `85031a1dbf3fc108a5e1323ffc1fed877cfaad49` (2026-12-04).
- The branch was created directly from that immutable `main` head. The older `gne` branch was left untouched; it was 186 commits behind `main` at branch creation.
- Target backlog: `frontend/docs/notes/backlog-layer-edges-and-di-seams-2026-12-04.md`.
- This worklog is the execution record. Keep the top Resume section current and append chronological entries; do not rewrite historical entries.
- No implementation or backlog edits have been made yet. The initial benchmark is deliberately required before changing source.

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

### Performance evidence — baseline pending

ADR-0009 and ADR-0010 were consulted. These changes do not intentionally touch high-frequency reactive reads, rendering, chart algorithms, or the analysis packet path. A bounded before/after Chromium capture is still warranted as regression insurance.

**Chosen scenario:** `full-stress`, three captures per tree state, using the existing CDP/Playwright harness. This is the `nav-range` streaming-analysis case plus concurrent queue-popover churn. It is less expensive than the 16-board `jank-extended` battery and is proportionate to these low-frequency/type-home changes. Reconsider only if implementation scope unexpectedly touches hot rendering or analysis paths.

**Prerequisites:**

- Run from `frontend/` with the repository-supported Node 26.x / npm environment and installed dependencies.
- Keep the frontend dev server running (`npm run dev`, normally `http://localhost:5173`).
- Backend and SELECTOR proxy must be available; the usual local endpoints are backend `127.0.0.1:8764` and SELECTOR WebSocket `ws://127.0.0.1:1235`.
- The selected model substring `b10c128` must match exactly one advertised model. The capture fails loudly if it matches zero or multiple labels.
- Keep proxy `lookup_cache` disabled (default). The scenario calls `clearCache()` before analysis; the normalization protocol warns that this clears upstream engine cache, not the proxy replay cache.
- Keep adaptive reevaluation off (the scenario default). Do not change the default fixture, visit budget, browser mode, or server topology between before/after readings.

**Baseline capture (run now, before implementation):**

Terminal 1, from `frontend/`:

```sh
npm run dev
```

Terminal 2, also from `frontend/`, run exactly three separate captures:

```sh
node scripts/perf-capture.mjs full-stress --model b10c128 --proxy-url ws://127.0.0.1:1235
node scripts/perf-capture.mjs full-stress --model b10c128 --proxy-url ws://127.0.0.1:1235
node scripts/perf-capture.mjs full-stress --model b10c128 --proxy-url ws://127.0.0.1:1235
```

The harness defaults to headless system Chromium at `/usr/bin/chromium`, uses its generated 100-move fixture and 1,000 visits per turn, clears the engine cache, runs a full-game range query while autonav advances and the queue popover is toggled, then tears down the query and temporary board. It writes each trace to `~/w/vdc/chromium_profiles/` and prints the exact path.

Parse each of the three exact paths printed by the capture command:

```sh
node scripts/perf-trace-parse.mjs /exact/path/to/full-stress-....json
```

Send back the three capture paths and parser summaries (or the parser output files). Record runtime/machine details and any console/page errors too. The assistant does not have the user's local checkout, backend/proxy processes, Chromium runtime, or trace files and must not claim to have run these measurements.

**Comparison protocol:**

- Repeat the same three commands after the source changes, with the same machine, Node/Chromium versions, server endpoints, model, fixture, visit budget, and cache policy.
- First compare scenario proxies: `autonav:step` is navigation volume; `rb3:handler` is packet-handler/analysis volume. Captures with materially different proxy counts are not a valid component-cost comparison; retain them and explain the mismatch rather than normalizing away a different workload.
- If proxy counts are comparable, compare per-component render and patch operation counts and render/patch ratios. Inspect any component changes in context; this work should not produce a new hot component or a material increase in existing hot components.
- Compare the three-reading distributions (at minimum median and range), not a single best reading. These Chromium counts are the comparable signal; do not turn trace duration or parallel totals into a performance claim.
- Keep traces user-local unless the user elects to commit them. In this log, record exact paths, capture timestamps, source revision, runtime/machine metadata, parser output, and whether each before/after pair was comparable.

### Verification status

- Repository/branch creation: complete.
- Orientation and relevant frontend test-authoring guidance: read.
- Baseline full-stress captures: pending user execution.
- Source changes: not started; wait for baseline readings before editing source.
- Typecheck/build, relevant integration tests, and post-change captures: pending implementation.
- No hosted CI or local tests have been run by this session.
- Work-status ledger: not queried or modified by this session; do not infer project-level status from this worklog.

### Executable resume sequence

1. Run the three baseline `full-stress` captures above from this branch and return the exact paths plus parser summaries.
2. Append those observations here with the tested branch HEAD and runtime/machine context.
3. Inspect the existing guard tests and all consumers, finalize the two port signatures and chart-type module, then implement L1 and L2 as separate, reviewable work units.
4. Run strict build and the focused composable integration tests; inspect the diff and relevant static CI.
5. Repeat the three `full-stress` captures on the resulting source revision, compare scenario proxies first, and append the before/after evidence and limitations.
6. Refresh this Resume section and append a dated checkpoint before handing off. Leave PR #459 untouched until L1 and L2 are resolved.

## Chronological log

### 2026-12-04 — branch and worklog initialized

- Created `refactor/frontend-layer-ports-2026-12-04` from `main` at `85031a1dbf3fc108a5e1323ffc1fed877cfaad49`; `gne` was not modified.
- Read the umbrella and frontend orientation documents, ADR synopsis, ADR-0009, ADR-0010, frontend test-authoring guidance, the target backlog, the performance normalization protocol, and the existing test-suite performance worklog. The open ADR-0013 second-opinion dispatch is unrelated to this scope and remains untouched.
- Confirmed the backlog's four edges comprise two modal SFC value imports used only for public-instance typing and two chart `import type` edges.
- Located the live performance path: `scripts/perf-capture.mjs`, `scripts/perf-trace-parse.mjs`, and the `full-stress` scenario in `src/composables/perf/scenarios.ts`. The latter clears the engine cache and exercises streaming range analysis, deterministic navigation, and concurrent queue-popover churn.
- Selected three headless `full-stress` readings before and after the code changes. No source was changed and no benchmark, typecheck, build, or test was run by this session.
- Baseline readings are awaiting the maintainer. The exact branch head after this worklog-only commit is recorded by the GitHub commit that adds this file; the parent/source baseline remains `85031a1dbf3fc108a5e1323ffc1fed877cfaad49`.
