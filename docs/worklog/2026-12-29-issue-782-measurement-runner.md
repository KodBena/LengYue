# Issue #782 — one-command rooted-tree comparison

_2026-12-29_

## Invocation

From `frontend/` on the measurement branch, after dependencies are installed and the local backend/API service is available:

`npm run perf:782:compare`

The default is a headed 1280×720 comparison. `npm run perf:782:compare -- --headless` is available for a diagnostic run, but it does not admit elapsed-time deltas against the headed c5 baseline. Chromium uses the selected system Chrome/Chromium executable. Firefox defaults to `firefox.executablePath()` from the installed Playwright package (the patched Playwright-managed build); an explicit custom Firefox executable may be selected with `FIREFOX_EXECUTABLE` or `--firefox-executable PATH` and must pass the same launch-protocol and exact-version preflight.

The command requires Node 26, installed frontend dependencies, system Chromium and Firefox, and a working display unless `--headless` is specified. It owns and stops a temporary Vite dev server; it does not start the backend, database, or engine/proxy services. If workspace hydration cannot complete, the scenario refuses the capture.

## Owned run and failure semantics

Before launching anything, the runner verifies that the frontend working tree is clean, required browser executables exist, Node is the repository's required major version, and the evidence destination is outside the Git repository. It also recomputes the fixture's Git blob SHA from the checked-out file and refuses to run unless it exactly matches the c5 baseline pin. Before Vite starts or any capture is created, it launches and closes both selected browser builds through Playwright, confirms the automation-protocol handshake, and requires exact browser versions from the c5 baseline. Firefox selection is a discriminated choice between the Playwright-managed executable and an explicit override; system Firefox is never discovered implicitly.

Each invocation creates a unique output directory below `$HOME/w/capture_output/782/` (or `--out DIR`). It writes an atomic `manifest.json` before the first capture and updates it after each completed capture. Browser logs, raw Chromium traces, Firefox profiles/audit sidecars, each scenario result, and the final comparison remain in that directory. A failed stage is recorded with its name and message; completed captures are retained, the active capture and owned Vite process groups are terminated, and the final manifest is written with `status: failed`. The runner does not delete partial evidence or modify repository files. A signal follows the same cleanup path.

Each browser capture uses the already-reviewed owned Playwright BrowserContext capability. Workspace-document mutations under `/documents/**` are rejected by default; the command does not use `--persist`. The scenario first creates an empty board, registers the observer against its `BoardId`, and only then loads the pinned SGF into that existing board through `loadSgfIntoBoard`. This ensures the first TreeWidget layout and the initial debounced hash-fill flush are observed rather than racing registration. The board is owned by the existing scenario context and is closed in its teardown, including on failure. The board-scoped measurement observer is unregistered in the scenario's `finally` block.

## Fixed workload and admission

The run performs two ABBA blocks, eight captures in this order:

`Chromium → Firefox → Firefox → Chromium → Chromium → Firefox → Firefox → Chromium`

Each capture loads the pinned variation-rich fixture (Git blob `5df74e5b0674d8b602b77c922bbe7391162c814e`), requires exactly 9,302 engine nodes, and admits the visible-tree witnesses of 302 nodes / 301 edges collapsed and 332 nodes / 331 edges expanded. The workload is one warm-up repetition followed by five measured repetitions of ten expand/collapse cycles each.

The runner requires all eight result records, exact workload and graph witnesses, 100 filter samples and 100 layout samples per capture, a 1280×720 viewport, stable full browser versions obtained from Playwright's `browser.version()` metadata within each browser's four captures, and successful browser/profile/trace finalization. Each scenario result retains the raw 50 expand/collapse cycle records alongside its summary statistics. A missing phase sample or workload mismatch rejects the whole comparison rather than silently dropping a sample.

The capture drivers emit full browser build metadata from Playwright's `browser.version()` API; the comparison does not infer a full Chromium build from the reduced `navigator.userAgent` string. The scenario records the synchronous `visible-subtree-filter` and `tree-layout` phases at the `RootedGameTree` consumer boundary. It separately waits for the owner-held initial collapsed-tree hash-fill flush, then primes variation-only hashes and waits for that complete flush before warm-up. Hash-fill time is not included in the measured toggle phase summaries.

## Baseline limits

The c5 baseline is the admitted 2026-12-28 report at [the investigation report](https://github.com/KodBena/LengYue/blob/fix/744-v8-partial-profile-chunks/docs/notes/investigation-chrome-firefox-tree-expansion-2026-12-28.md). The report records Chromium 159.0.8154.112 and Firefox 162.0.1 and supplies per-browser end-to-end medians. The runner compares those dimensions and reports elapsed-time differences descriptively.

The c5 report did not record a host fingerprint, so the runner cannot prove same-host identity. Accordingly percentage deltas are withheld: the measured differences are not promoted to an admitted same-host before/after performance claim. The c5 report also did not publish numeric per-call filter or layout phase measurements; the new phase values are post-change measurements only. The old native profiles identify the root-discovery scan as a repeated hot-path contributor but do not isolate its per-call CPU duration.

This is the narrow #782 rooted-input comparison. It does not replace #670's representative pure filter/layout benchmark, does not measure TreeWidget projection work owned by #766, and does not reopen keyboard-autorepeat or broad GC/browser investigation.

## Source instrumentation

The opt-in observer contract is typed and board-scoped. When absent, synchronous and asynchronous helpers invoke the original operation directly without clock reads or sample recording. The measurement adapter is dev-only, lazily loaded with the scenario, and has no static fixture import from the main application entry point.

Production-path measurement scaffolding is tagged with `PERF-INSTRUMENTATION:` in `useTreeLayout.ts`, `TreeWidget.vue`, and `useNodePositionHashes.ts`. The current registry is not a cache of application state; it owns only temporary observer references keyed by `BoardId`, and unregisters only the observer instance that registered that key.


## Failure analysis and browser-selection correction — 2027-01-01

The first user-run attempt used:

`/usr/bin/firefox` → Playwright launch with `-juggler-pipe` → Firefox exited before the control channel was established. The run stopped after one completed Chromium capture; its partial artifacts remain valid, but the campaign is incomplete.

This exposed two defects in the runner:

1. **General defect class:** filesystem executability was treated as equivalent to Playwright protocol compatibility. A path is not a browser capability. The boundary now uses a discriminated `FirefoxExecutableSelection` (`playwright-managed` by default, `explicit` only for an override) and a launch-preflight operation that establishes the Playwright handshake and verifies the exact c5 version before any capture begins.
2. **Operational lapse:** the runner replaced the prior Firefox driver's Playwright-managed `firefox.executablePath()` fallback with implicit discovery of `/usr/bin/firefox`. The wrapper now restores the managed default and does not search for a system Firefox. An explicit `FIREFOX_EXECUTABLE` / `--firefox-executable` override is treated as untrusted and must pass preflight.

The Chromium capture also exposed an identity-observation flaw: `navigator.userAgent` may report a reduced version (for example `159.0.0.0`) rather than the full engine build. Both capture drivers now emit Playwright's `browser.version()` value as machine-readable metadata; the runner uses that value and cross-checks it against the preflight identity. It no longer derives a full version from UA text.

Preflight now occurs before Vite starts and before capture 1, so a missing, unpatched, or wrong-version browser fails without spending any measurement capture. Exact-head CI is required for this correction; the user's partial capture has not been used as comparative evidence.
