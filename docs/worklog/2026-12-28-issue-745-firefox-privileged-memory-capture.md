# Issue #745 — Firefox privileged memory-report capture

## Resume here

- **Repository:** `KodBena/LengYue`
- **Branch:** `investigation/745-allocation-retention-capture`
- **Base branch:** `investigation/745-gecko-gc-window-durations`
- **Base revision:** `ae6b6b471facccfc83ec66101b7d536bc1515eab`
- **Workstream start revision:** `8e87b7a99c95b54292729bfbd0e46fabec7f01a3`
- **Latest source revision at this checkpoint:** `d4a7b8bef41113089055805032c46567a7d0e2f3` (CI run [52310459845](https://github.com/KodBena/LengYue/actions/runs/52310459845) passed)
- **PRs:** [#758](https://github.com/KodBena/LengYue/pull/758) (GC window duration evidence); [#759](https://github.com/KodBena/LengYue/pull/759) (allocation/retention capture implementation).
- **Issue:** [#745](https://github.com/KodBena/LengYue/issues/745).
- **Scope:** make the existing Firefox allocation + post-GC retained-heap capture executable without changing the #734 workload, relaxing the app's network policy, or replacing its Playwright workload driver.
- **Invariants:** keep Chromium artifacts untouched; preserve every failed Firefox attempt; no allocation/retention conclusions until both browser artifacts and their audits are valid; no cross-browser comparison of unlike absolute heap counters; no force push/history rewrite.
- **Current evidence:** c5 established GC/CC contribution to Firefox's slow tail (comment 8148644526 on #745). Chromium's new #745 capture exists locally and must be preserved; its isolation audit still needs inspection. Firefox attempts at `firefox/`, `firefox-retry/`, and `firefox-system-access/` all failed in setup before running the workload.
- **Current unresolved boundary:** the same-process Juggler + WebDriver BiDi implementation is now present in the smoke probe and Firefox capture driver. Actual coexistence, privileged navigation, and cross-context visibility on Firefox 162.0.1 remain unproven until the capture-host smoke command succeeds.
- **Next steps:** verify CI on the current head; run `node scripts/perf-issue-745-firefox-bidi-smoke.mjs` from `frontend/` (40-second overall deadline; no capture artefacts); only after it passes, run the Firefox tree workload once to a new `firefox-bidi` output directory and inspect the audit/profile/sidecar. Preserve the Chromium capture and all three previous failed Firefox directories.

## Chronological record

### 2026-12-28 — hosted verification of the same-process BiDi implementation

- Verified PR head `d4a7b8bef41113089055805032c46567a7d0e2f3` through hosted CI run [52310459845](https://github.com/KodBena/LengYue/actions/runs/52310459845). Typechecks, targeted regression witnesses, full configured Vitest, lint, and production build all passed.
- The smoke probe is artifact-free and has a 40-second overall deadline. It launches Firefox via Playwright BrowserServer, connects Juggler, establishes the strict isolated SPA workload context, connects the loopback Remote Agent over BiDi, opens/measures `about:memory`, verifies that report contains the SPA origin, then verifies Juggler still controls the workload page. Cleanup has bounded close/kill fallback.
- **Not yet verified:** runtime coexistence and visibility on the capture host's Firefox 162.0.1. Hosted CI does not prove that. The next operator action is exactly one command from `frontend/`: `node scripts/perf-issue-745-firefox-bidi-smoke.mjs`. Do not run the benchmark workload unless the JSON result says `"result": "passed"`.
- If smoke passes, the next workload run uses one new output directory, `$HOME/w/issue-745-memory/firefox-bidi`. Do not rerun or overwrite Chromium or any of the three failed Firefox directories.
- Latest branch head recorded here: `d4a7b8bef41113089055805032c46567a7d0e2f3`. PR #759 remains open and unmerged. No Firefox allocation or retained-heap conclusion exists yet.


### 2026-12-28 — integrate the dual-protocol reporter into the real Firefox capture

- Replaced the failed Playwright `page.goto('about:memory')` path. `captureFirefoxMemoryReport` now delegates to the typed BiDi reporter; the workload stays in its original Playwright-owned isolated BrowserContext.
- Firefox memory mode now reserves a loopback port, creates a discriminated `issue-745-memory-report` launch mode that includes the port, derives the Remote Agent argument and system-access environment from that mode, and connects to the same-process BiDi endpoint. Standard Firefox captures do not receive the argument or system-access grant.
- The raw sidecar and isolation audit record the BiDi protocol, loopback address/port, privileged-access mode, and whether the session was admitted. Capture validity requires the BiDi connection witness and both retained-heap reports. README now documents this architecture and requires the smoke probe before a workload capture.
- The BiDi report readiness loop now polls a boolean over `textContent`, transferring the full (potentially large, URL-bearing) report exactly once after readiness. This limits profiler/transport self-overhead.
- The smoke probe now uses Playwright `BrowserServer`, with explicit graceful close and process-kill fallback, plus a 40-second overall deadline. It creates no profile, trace, sidecar or audit artefacts.
- CI on intermediate source checkpoints exposed and corrected: TypeScript erasable-syntax constructor restrictions; stale test fixtures for the new port-bearing mode; and a stale source assertion that still expected a boolean mode. These failed runs are retained in Actions history. The latest source head at this entry is `79203afa5266b6a024b28a8cc9911e678b7ccec2`; its CI result remains pending at this checkpoint.
- No Firefox runtime smoke or workload was run in this session. The three invalid Firefox attempt directories and successful Chromium capture remain untouched.


### 2026-12-28 — build the same-process dual-protocol smoke probe

- Implemented `frontend/scripts/issue-745-firefox-bidi.ts` with a discriminated launch privilege mode, loopback ephemeral-port reservation, a typed WebDriver BiDi command boundary, exact Firefox version admission, bounded command/socket waits, report-readiness checks, global memory-minimization completion, and report-content validation against the SPA origin.
- Implemented `frontend/scripts/perf-issue-745-firefox-bidi-smoke.mjs`. It launches Firefox through Playwright/Juggler with a loopback Remote Agent port, creates a fresh isolated workload BrowserContext, loads the SPA, opens and measures `about:memory` over BiDi, then re-evaluates the workload page over Juggler and checks the closed-network audit. It writes no profiler/capture artifacts and has a 40-second overall deadline plus bounded per-stage operations and cleanup.
- Added unit contracts for environment privilege isolation, port allocation, BiDi command ordering, same-version endpoint admission, report content, and non-responsive command timeout. Added both new helper and tests to the strict Node TypeScript project; added the helper and profiler environment to the native NodeNext TypeScript project.
- Source-only validation is not runtime proof. The actual Firefox 162.0.1 smoke command remains the outstanding witness for protocol coexistence, privileged-page navigation and same-process SPA visibility. No workload capture was performed in this implementation step.
- Current branch head at implementation checkpoint: `6bdad51172f476cc27cd63100b2b88606e1f57f4`. CI has not yet been observed for this checkpoint. The three invalid Firefox attempts and successful Chromium artifacts remain untouched.


### 2026-12-28 — investigation resumed after third Firefox capture failure

Observed: the third attempt, on revision `00134bde`, again timed out at `page.goto('about:memory', waitUntil: 'commit')`. The app loaded, but the memory report never started and the tree workload did not run. The associated isolation audit is a failure record, not #745 evidence.

Correction to prior diagnosis: setting `MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1` did not fix the Juggler navigation. The variable is a Mozilla Remote Agent system-access control; it does not itself start Remote Agent. The prior change was removed in append-only commits. The earlier conclusion that the environment variable alone corrected the defect was wrong.

Source inspection:
- Playwright 1.66.1's default Firefox launch arguments include `-juggler-pipe`; its Juggler `Page.navigate` is separate from Mozilla Remote Agent.
- Firefox Remote Agent starts only when `--remote-debugging-port` is passed, exposes a loopback WebDriver BiDi endpoint, and uses `MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1` to enable privileged Gecko access.
- Playwright 1.66.1 supports passing additional Firefox launch args while retaining its Juggler transport. This makes a same-process dual-protocol probe plausible, but coexistence and visibility of the Juggler workload page through `about:memory` are not yet established.

References: Mozilla Remote Agent security documentation; MDN's WebDriver BiDi connection guide; Playwright 1.66.1 sources for `firefox.ts`, `bidiFirefox.ts`, and `browserType.ts`.

No local browser probe was run in this execution environment; the capture host's Firefox installation is not mounted here. Do not claim runtime success from source inspection or hosted CI.

### 2026-12-28 — prior invalid attempts retained

- Initial Firefox attempt failed while navigating to `about:memory` in the routed workload context.
- Second attempt moved the report to an unrouted sibling BrowserContext; navigation still timed out.
- Third attempt set `MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1`; navigation still timed out.
- All three attempts stopped before workload execution. Preserve all output directories and audits. Do not rerun or overwrite Chromium.

### 2026-12-28 — existing evidence and implementation boundary

- PR #758 carries the c5 Firefox GC/CC slow-tail evidence. Do not duplicate its capture work.
- PR #759 carries Chromium V8 sampling and post-GC heap measurement plus the initial Firefox Gecko allocation/about:memory path. It remains open and stacked on #758.
- Hosted CI passed on head `8e87b7a99c95b54292729bfbd0e46fabec7f01a3` after removing the ineffective Remote Agent environment-only change.
- No allocation attribution, Firefox retained-heap result, or production memory optimization is justified until the missing Firefox evidence is captured and inspected.
