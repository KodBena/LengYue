# Issue #787 — single-branch first-visit reproducer

## Resume here

- Repository: `KodBena/LengYue`.
- Branch: `perf/787-first-visit-reproducer`.
- Base: `fix/802-projection-scratch-types` at `4240a975f5126baddf913e7cb790d8e99c9f43f2`.
- Current implementation head: `ae5c2aec54a4674edca9965d9ae4f118118565f7`.
- Trigger: [#787 — First-visit latency when navigating into an unrevealed game-tree variation](https://github.com/KodBena/LengYue/issues/787).
- Reproducer: `frontend/scripts/perf-787-first-visit.mjs`.
- npm entry point: `npm run perf:787:first-visit`.
- This branch adds a measurement instrument, not a production optimization. It has not yet been run against the maintainer's FoxWQ SGF; no ~1 s result or threshold is asserted.

## Measurement contract

The driver runs the actual SPA in a Chromium page served by a candidate checkout's Vite development server. It creates a temporary board, loads the supplied SGF, returns the cursor to the root in the same synchronous turn (so the SGF's active line is not accidentally revealed), and waits for that board to become the active TreeWidget owner.

It then chooses one fork on the SGF mainline. The default is the fork whose first variation has the longest mainline continuation, with shallowest fork as the deterministic tie-break. `--branch-path` pins the same fork across revisions. The path is a dot-separated sequence of zero-based child indices from the SGF root; every index before the final one is `0`, and the final one is `1`. For example, `0.0.1` selects the first variation at the fork reached after two mainline edges.

The cursor is placed on the selected fork's mainline child. This is intentional: `navigateVariation(1)` searches for the nearest *ancestor* fork, not a fork at the current node. Starting deeper could therefore select a nested fork and invalidate the workload witness.

The timed first visit consists of:

1. synchronous `navigateVariation(1)` dispatch;
2. Vue settlement through two animation frames;
3. waiting until the newly-revealed variation nodes appear in the rendered TreeWidget.

Browser launch, app startup, SGF parsing/hydration, initial mainline rendering, and setup navigation are outside this timed interval. Filter and layout samples are taken through the existing optional TreeWidget observer where that registry exists. Position-hash fill is recorded separately and allowed to quiesce after the synchronous interaction measurement. A warm revisit of the same branch is recorded as a control.

The script reports the fixture's byte count, SHA-256, Git blob SHA when available, graph/mainline sizes, exact branch path and fork/target IDs, repository commit/dirty state, browser version, first-visit and warm-revisit timings, rendered-node counts, phase observations, Vue TreeWidget User Timing measures, LongTasks, and page errors. JSON is written under `~/w/capture_output/787/` by default; raw reports are not committed.

## Running

With the candidate checkout's frontend dev server and backend/workspace bootstrap available:

```sh
cd frontend
npm run dev -- --host 127.0.0.1
```

From the runner worktree:

```sh
cd frontend
npm run perf:787:first-visit -- --sgf /absolute/path/game.sgf
```

Pin the printed path for all subsequent revisions:

```sh
npm run perf:787:first-visit -- --sgf /absolute/path/game.sgf --branch-path 0.0.1
```

The runner can live in a stable worktree while `--url` points at the candidate worktree and `--repo-root` identifies that candidate for Git provenance. For example:

```sh
npm run perf:787:first-visit -- \
  --sgf /absolute/path/game.sgf \
  --url http://127.0.0.1:5173 \
  --repo-root /path/to/candidate-worktree \
  --branch-path 0.0.1
```

To avoid launching a new browser process for every invocation, start Chromium once with a CDP debugging port and pass `--connect http://127.0.0.1:9222`. Each invocation still acquires a fresh isolated BrowserContext and page. The script blocks workspace-document writes in that context and closes its temporary board before returning.

## Bisection

First run the same pinned fixture/path on one revision known to be fast and one known to be slow, on the same host, browser build, viewport, display scaling, backend and Vite mode. Choose a threshold that separates those observed distributions. The README's `700 ms` example is illustrative only; it is not an approved threshold.

After calibrating:

```sh
git bisect start
git bisect bad <known-bad-commit>
git bisect good <known-good-commit>
git bisect run node /path/to/runner/frontend/scripts/perf-787-first-visit.mjs \
  --sgf /absolute/path/game.sgf \
  --url http://127.0.0.1:5173 \
  --repo-root "$PWD" \
  --branch-path 0.0.1 \
  --connect http://127.0.0.1:9222 \
  --threshold-ms <calibrated-threshold> \
  --bisect
```

The exit contract is Git-bisect compatible: `0` means below threshold (good), `1` means at/above threshold (bad), and `125` means the candidate could not be measured (skip). A missing or changed branch path is an unmeasurable candidate, not a good result. Use a sufficiently generous readiness timeout for slow revisions; increase it with `--timeout-ms` if needed.

A persistent Vite server may HMR across source-only checkouts, but commits that change dependencies, Vite configuration, the Node runtime contract, or the dev-server bootstrap may require restarting it. Keep the fixture bytes, branch path, browser build, viewport, display scaling and backend state fixed. Do not compare thresholds across hosts or browser versions without recalibration.

## Current proof status

- Script, npm entry point and contributor instructions are committed on this branch.
- Source/fixture provenance and first-visit/warm-revisit structural witnesses are emitted by the driver.
- Not yet verified: execution against the maintainer's SGF, observed latency near one second, a known-good/known-bad pair, and a calibrated bisect threshold.
- Not claimed: a production performance improvement or a fix for #787.

## Next steps

1. Run the reproducer against the SGF and preserve the emitted branch path and JSON report.
2. Repeat on the same known-good and known-bad source revisions, then calibrate `--threshold-ms`.
3. If the results separate reliably, use `git bisect run` with the fixed branch path. If branch identity changes on older revisions, treat those revisions as skipped and/or mint a more stable semantic fork witness before extending the search.
