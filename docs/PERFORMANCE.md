# Performance testing and investigation

This is the operational reference for performance work in LengYue. ADR-0009,
[Performance Investigation Discipline](adr/0009-performance-investigation-discipline.md),
governs what a performance claim must substantiate. The
[perf-capture normalization protocol](notes/perf-capture-normalization-protocol.md)
records the comparison discipline used by the browser-capture workflow.

There are several distinct tools. They answer different questions and should
not be conflated:

| Surface | What it measures | Main entry point |
| --- | --- | --- |
| Browser runtime trace | SPA work while a controlled scenario runs in Chromium | `frontend/scripts/perf-capture.mjs` and `perf-trace-parse.mjs` |
| Retained heap | Whether repeated scenario execution leaves objects retained after GC | `frontend/scripts/perf-heap.mjs` |
| Test-suite diagnostics | Time and worker/lifecycle costs of running the configured Vitest suite | `npm run perf:test-suite` |
| Firefox native profile capture | In-SPA #734 workload plus Gecko startup/shutdown profiler JSON | `frontend/scripts/perf-capture-firefox.mjs` |

The browser runtime trace is the primary workflow for interactive SPA
performance. The Vitest runner is useful for test-suite execution cost; it is
not a substitute for measuring the application in a real browser.

## Chromium scenario capture

All commands in this section are run from `frontend/`.

### Prerequisites

- Node.js 26.x and installed frontend dependencies (`npm ci`).
- The frontend development server, started with `npm run dev`. The harness
  is installed only in a DEV build; the default URL is
  `http://localhost:5173`.
- A working backend for the application's bootstrap and library-backed
  scenarios. The real-game scenario also needs the Shusaku game in the
  authenticated `local_user` library.
- Exception: the two #734 workloads use a synthetic identity and a closed
  in-context API stub. They need the Vite dev server and Playwright only; they
  do not need a backend, a real `local_user`, a workspace document, or KataGo.
  The capture is invalidated if any API endpoint or external network route
  falls outside the explicit stub policy.
- For analysis scenarios, a running KataGo proxy reachable at
  `ws://127.0.0.1:1235` (the local SELECTOR endpoint), and a model name that
  uniquely identifies one advertised model.
- For the launch modes, system Chromium at `/usr/bin/chromium`. The capture
  scripts use `playwright-core` and that executable path; they do not
  download a browser for you.

Start the dev server in one terminal:

~~~sh
cd frontend
npm run dev
~~~

In another terminal, capture a navigation pass while a range analysis streams:

~~~sh
cd frontend
node scripts/perf-capture.mjs nav-range --model trf --proxy-url ws://127.0.0.1:1235
~~~

The equivalent npm entry point is:

~~~sh
npm run perf:capture -- nav-range --model trf --proxy-url ws://127.0.0.1:1235
~~~

The model argument is a case-insensitive substring match against advertised
model labels. It must match exactly one model; zero or multiple matches fail
the scenario. The analysis scenario connects the engine, waits for the
connection, clears the engine cache, loads the fixture, and then starts its
range query.

By default, the capture is written as an uncompressed Chrome trace JSON file
under:

    $HOME/w/vdc/chromium_profiles/

Use `--out DIR` to choose a different directory. The filename includes the
scenario name and a timestamp.

Parse one or more captures with the dedicated Chrome-trace parser:

~~~sh
node scripts/perf-trace-parse.mjs "$HOME"/w/vdc/chromium_profiles/*.json
~~~

Or use its npm alias:

~~~sh
npm run perf:trace -- "$HOME"/w/vdc/chromium_profiles/*.json
~~~

Pass Chrome trace files explicitly (or filter the file list to exclude
`.isolation.json` sidecars). A broad `*.json` glob also matches the isolation
audits, which are not Chrome traces. The parser accepts plain or
gzip-compressed Chrome traces.
Its main outputs include:

- Per-component Vue render and patch operation counts, including the
  render-to-patch ratio.
- Aggregate Vue render/patch marks and scenario/autonav/popover harness marks.
- Frame-duration percentiles, LongTask count and duration, and over-budget
  frame counts. These latency measures are best-effort comparisons; operation
  counts remain the strict cross-run comparable.
- The selected measurement window. By default, the parser clips to the
  scenario's start/end marks when they exist; otherwise it reports the whole
  trace. Use `--no-window` for the complete trace or `--window PREFIX` to
  select another explicit mark pair, such as
  `--window scenario:nav-range:drive`.

The parser is intentionally separate from profiler-cli: profiler-cli reads
Firefox profiler JSON, not Chrome DevTools trace JSON.

### Browser fidelity modes

The capture script has three browser modes:

- Default: launch a new headless Chromium. This is convenient for repeatable
  automation, but does not include a real X11 compositor or display vsync.
- `--headed`: launch a separate Chromium window on X11. On Linux this
  requires `DISPLAY`, `xrandr`, and at least one active connected XRandR
  output. The driver queries the server before capture, forces Chromium's
  X11 Ozone backend, and records the browser window's visible state and
  screen dimensions. It refuses to call a capture headed when that evidence
  is absent. This includes real paint/vsync behavior and is more
  representative of perceived latency.
- `--connect http://localhost:9222`: attach to a Chromium session you launched
  with remote debugging enabled, for example:

  ~~~sh
  chromium --remote-debugging-port=9222
  ~~~

  The script creates a fresh, non-persistent Playwright
  `BrowserContext` and opens the benchmark page inside it. It never obtains
  `browser.contexts()[0]`, never reads or mutates a pre-existing tab or its
  storage, closes the exact context it created, and then disconnects from the
  browser rather than shutting down your existing Chromium process. The page
  is brought to the foreground so the run can be observed live; existing tabs
  are not navigated or closed. The owned context pins the CSS viewport to
  1280×720 and `deviceScaleFactor: 1`; browser scenario summaries also record
  the browser user agent, platform, hardware concurrency, viewport, and
  `devicePixelRatio`.

Other useful capture options:

| Option | Meaning |
| --- | --- |
| `--sgf FILE` | Use the contents of a real SGF file instead of the default generated fixture, where the scenario supports it. |
| `--visits N` | Set the per-turn visit budget for range-analysis scenarios. |
| `--model SUBSTR` | Select the uniquely matching advertised engine model. |
| `--api-origin URL` | API origin intercepted by the #734 synthetic API policy; defaults to `VITE_API_BASE_URL` or `http://localhost:8764`. Supply an origin only, without a path. |
| `--proxy-url WS` | Override the analysis proxy WebSocket URL. |
| `--popover-target queue or sliders` | Select the popover used by the popover stress stimulus. |
| `--key-repeats N` | Override the repeated-keydown count for `keyboard-autorepeat`; by default it traverses the variation-rich fixture's mainline. |
| `--key-initial-delay-ms N` | Initial key-repeat delay; defaults to 195 ms. |
| `--key-repeat-hz N` | Key-repeat event rate; defaults to 62 Hz. |
| `--expansion-cycles N` | Expand/collapse pairs per measured repetition; defaults to 10. |
| `--warmups N` / `--repetitions N` | #734 scenario warmups (default 1) and measured repetitions (default 5). |
| `--adapt` | Opt into adaptive reevaluation; the default is off for the capture protocol. |
| `--headed / --connect URL` | Select a headed launch or attach to an existing Chromium session. |
| `--wait-engine-ms N` | Best-effort pre-wait that logs whether the engine connected; it does not itself fail the capture. |
| `--cpu-profile` | Include V8 sampling-profiler events in the trace. This makes the trace larger and is off by default. |
| `--out DIR` | Change the trace output directory. |

The default output location is shared with the heap tool. Keep trace JSON and
heap snapshots distinguishable when collecting multiple artefact types.

### Built-in scenarios

The scenario registry is in
[scenarios.ts](../frontend/src/composables/perf/scenarios.ts). The existing
navigation/analysis scenarios default to a generated, deterministic 100-move
SGF. Issue #734 uses the checked-in #733 `variation-rich.sgf` fixture instead,
so the pure Node baseline and the browser workloads consume the same parsed
graph and structural witness without a Library fetch.

| Scenario | Workload | Analysis / dependencies |
| --- | --- | --- |
| `keyboard-autorepeat` | Dispatch one ArrowDown keydown followed by synthetic repeat keydowns at 195 ms initial delay / 62 Hz through the production keybinding registry. No `autonav`, wheel input, or human-held key. | Uses the #733 variation-rich fixture. Records delivered keydowns, direct registry claims at `preventDefault()`, actual `nav.next` handler invocations after latest-wins rAF coalescing, cursor transitions, source event indices, coalesced count/ratio, dispatch latency, and handler-to-cursor latency. |
| `tree-expand-collapse` | Repeatedly click the same rendered toggle for the first mainline fork (four children in the checked-in fixture), expanding and collapsing all its variation edges. | Uses the #733 variation-rich fixture. Every phase verifies the same SVG target, expected visible node/edge counts, and a NodeId-independent layout checksum against the pure engine witness. |
| `nav-only` | Auto-navigate the generated 100-move game from root to leaf. | No engine query. Baseline navigation workload. |
| `nav-range` | Same generated game and deterministic navigation, while a full-game range query streams. Pins the Analysis / Basic panel. | Connects to the proxy, selects the requested model, clears cache; default 1,000 visits per turn. Useful for the core analysis/navigation interleaving case. |
| `full-stress` | `nav-range` plus a popover forced open/closed on a fixed cadence while the query streams. | Defaults to the queue popover; `--popover-target sliders` selects the toolbar slider popover. |
| `jank-extended` | Realistic docked-board workload described below: a real long game, a board rail, streaming analysis, overlays, navigation, hover-scrub, and popover stress. | Requires the local library game and a working analysis proxy/model. |
| `close-at-scale` | Build roughly 230 boards, each parked at move 50, then close the front/active board once per frame. Measures close-path scaling and the persistence drain. | No engine analysis. `--boards N` changes the target board count. |
| `workspace-reset` | Load a fixture and reset the workspace; when `--model` is supplied, leave a range query in flight for reset cleanup to terminate. | `--model`, `--proxy-url`, and `--visits` enable the in-flight-analysis variant. |
| `distribution-nav-range` | `nav-range` with a request to select the Distributions sub-tab. | Diagnostic only: the source explicitly says panel activation and chart rendering have not been verified. Do not treat it as evidence that the Distributions panel was measured. |
| `stability-nav-range` | `nav-range` with a request to select the Stability sub-tab. | Diagnostic only: the request is a stimulus, not proof that the panel mounted or its metrics ran under packet load. |

#### Issue #734: keyboard dispatch and tree expansion

The two workloads deliberately separate different cost boundaries:

- `keyboard-autorepeat` sends a non-repeat ArrowDown keydown immediately, then
  repeat keydowns after 195 ms at 62 Hz. Each event is dispatched on
  `window`, so the actual `useUserIORegistry` listener and keybinding
  contract handle it. The capture reports separate observations for delivered
  keydowns, registry claims emitted at the exact `preventDefault()` call,
  actual `nav.next` handler invocations, and cursor transitions. The event's
  final `defaultPrevented` bit is retained as a browser-level cross-check,
  never as evidence of which listener made the claim. The dispatcher observer
  carries source KeyboardEvent identity through
  the pending rAF slot, so a replaced keydown is counted as coalesced rather
  than mistaken for a command. The sample records source event indices,
  coalesced keydown count/ratio, dispatch-to-cursor and handler-to-cursor
  latency, and the final mainline cursor path. The observer remains active
  through the two frame barriers that drain the final queued action.
  `navigationWorkloadEquivalent` is true only when measured repetitions agree
  on the offered/claimed events, actual handler invocation count and event
  indices, cursor transitions, and resulting path; a mismatch is reported, not
  normalized away. Do not compare timing aggregates as equivalent when it is
  false. The latest-wins rAF coalescing is not bypassed.
  After the measured repeat samples, the scenario separately navigates to the
  midpoint mainline path index with one fixed `nav.goTo` command. It records
  the time from that command through Vue flush and two animation frames, then
  reads the actual rendered `.node-circle` geometry against the TreeWidget
  scrollport and clipping ancestors. The output retains the root-based
  mainline path indices whose node centres are visible, partially intersecting
  node circles, fully visible node circles, target-cursor visibility, page and
  tree viewport geometry, scroll offsets, orientation/cell size, and the
  rendered tree-layout witness. This is a separate fixed-cursor presentation
  observation; it is not included in the autorepeat sample windows, does not
  turn the timed input paths into an equivalent workload, and is not an
  isolated CPU or paint measurement.
- `tree-expand-collapse` resets the cursor to the root and resolves one
  specific mainline fork to the actual rendered SVG toggle. It keeps that
  same DOM element for each cycle, waits for Vue's flush and two animation
  frames after each click, and verifies the visible DOM against the engine's
  collapsed/expanded witnesses. The witness includes visible nodes, visible
  edges, and a layout checksum independent of generated NodeIds.

Run the pure Node baseline from `frontend/` using the number
of navigation commands actually processed by the browser workload:

~~~sh
# Use a single N only when every sample in the browser capture has the same
# actual navigationHandlerInvocationCount and identical cursor path.
npm run perf:keyboard-tree -- --navigation-steps N --warmups 1 --repetitions 5 --cycles 10 \
  --json-out .benchmarks/keyboard-tree/node-baseline.json
~~~

Replace `N` with the measured handler-invocation count, not the delivered
keydown count or requested repeats. If a browser capture has multiple command
counts across repetitions, run one Node baseline for each distinct count and
retain the association with its source browser sample. Do not collapse those
samples into one timing aggregate. The Node baseline executes exactly `N`
production `navigateNext` operations from the same root and verifies the
resulting root-to-cursor path prefix.
It also uses the production SGF parser, `useTreeExpansion`,
`filterToExpandedSubtree`, and `computeLayout`. It intentionally excludes
keyboard event dispatch, Vue, DOM, style/layout, and paint: it measures the
engine work for the exact command sequence observed in the browser, not a
different full-mainline traversal.

If `navigationWorkloadEquivalent` is false, or Chromium and Firefox produce
different command counts or cursor-path indices, do not compare their timing
aggregates as equivalent workloads. Preserve the
per-sample traces and investigate the cadence/scheduling difference first.

Capture the browser workloads with the same warmup/repetition/cycle values:

~~~sh
npm run perf:capture -- keyboard-autorepeat --headed --cpu-profile --warmups 1 --repetitions 5
npm run perf:capture -- tree-expand-collapse --headed --cpu-profile --expansion-cycles 10 \
  --warmups 1 --repetitions 5
~~~

For a live-visible run, start Chromium with remote debugging and pass
`--connect http://localhost:9222` instead of `--headed`. The driver attaches
to the process but creates its own isolated, non-persistent context for the
benchmark page; it does not reuse an existing context or tab. The fresh page
is foregrounded, then its context is closed on teardown.

For repeatability and drift control, run paired browser captures in an
**ABBA order** for each workload (Chromium, Firefox, Firefox, Chromium), with
the same fixture, viewport, repetition/cycle counts, and dev-server/API
configuration. Let each run complete its warmup before measuring. Repeat the
ABBA block at least twice when background load permits; record the order and
timestamps with the captures. Do not compare one Chrome run taken in isolation
against one later Firefox run and attribute the difference to the browser.

The Node and browser reports must agree on the SGF structural checksum,
available mainline length, the exact processed navigation-command count,
resulting cursor-path indices, selected fork fan-out, and collapsed/expanded
layout witnesses before timing comparisons are interpreted. The Node navigation
duration is pure `navigateNext` cost; browser dispatch, rAF scheduling,
Vue flush, and frame completion are separate observations, not additive
"overhead" values unless their windows and workload counts are shown to match.
The browser's delivered event count and actual cursor advance are both
reported because the production rAF coalescer may intentionally collapse
multiple repeated keydowns into one navigation operation.

The browser trace's scripting, GC, style/layout, paint, and frame tracks are
the attribution evidence. Enable the Memory track in Firefox DevTools when
available and preserve its allocation/heap observations alongside GC markers;
in Chromium, retain the V8 CPU profile and use the existing heap capture path
for allocation/retained-object evidence rather than inferring allocations from
CPU samples. Handler dispatch time alone does not measure work deferred into
an animation-frame callback; LongTasks must not be relabelled as GC, and
aggregate trace duration must not be presented as handler time. These
scenarios are DEV-only and the production app does not ship their registry.



#### #734 instrumentation exposure and production footprint

The keyboard invocation witness adds a narrowly-scoped instrumentation seam at
these source sites:

- `src/composables/useUserIORegistry.ts`: immediately before the synchronous
  action handler and immediately before the rAF-deferred handler. The deferred
  callback carries the originating `KeyboardEvent` only when
  `import.meta.env.DEV` is true; in a production build the pending state
  remains the action declaration only.
- `src/lib/keybinding-dispatch-observation.ts`: owns one optional observer
  lease. With no lease, the recorder returns without constructing an invocation
  record. The dispatcher calls it only inside its compile-time DEV branch.
- `src/composables/perf/keyboardTreeInteraction.ts`: acquires and releases the
  lease around the synthetic capture window; it owns the event-to-command and
  command-to-cursor evidence.
- `src/composables/perf/scenarios.ts` and `src/components/chrome/DebugMenu.vue`:
  install/expose the scenario registry and failure payload only for a DEV
  build. The scenario registry is not an ordinary runtime service.

The `import.meta.env.DEV` conditions are compile-time Vite defines, not
runtime feature flags. This describes the source-level contract, not a
verified bundle-size or instruction-elimination claim. On a production build,
inspect the emitted dispatcher chunk and source map to confirm the observer
import/calls, observer module, and DEV-only registry are absent; inspect the
remaining production dispatch path for any residual branch, allocation, or
retained event reference. The benchmark has not yet been run against the
generated production bundle in this remediation, so no zero-overhead claim is
made. The workload and its observer run only in a DEV build.


#### Capture campaign commands and artefacts

Before starting a capture campaign, verify that the checked-out frontend
source tree matches a revision with successful required frontend CI, including
project typecheck, tests, lint, and production build. A pending or failed
required check is a hard precondition failure: do not use a browser smoke run as
a substitute for source verification. Any subsequent frontend-source change
invalidates that evidence; rerun the gate before continuing with captures.

Run the commands from `frontend/`. Keep the captures outside the checkout and
keep the browser traces, isolation sidecars, terminal output, and environment
details together:

~~~sh
export OUT="$HOME/w/vdc/issue-734-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$OUT/chromium" "$OUT/firefox"
~~~

For an observable Chromium run, launch a dedicated temporary browser profile;
do not attach the benchmark to the ordinary interactive profile:

~~~sh
CHROME_PROFILE="$(mktemp -d "${TMPDIR:-/tmp}/lengyue-734-chrome.XXXXXX")"
chromium --remote-debugging-port=9222 \
  --user-data-dir="$CHROME_PROFILE" --no-first-run
~~~

With the Vite dev server still running, capture the two Chromium workloads:

~~~sh
npm run perf:capture -- keyboard-autorepeat \
  --connect http://localhost:9222 --cpu-profile \
  --key-initial-delay-ms 195 --key-repeat-hz 62 \
  --warmups 1 --repetitions 5 --out "$OUT/chromium"

npm run perf:capture -- tree-expand-collapse \
  --connect http://localhost:9222 --cpu-profile \
  --expansion-cycles 10 --warmups 1 --repetitions 5 \
  --out "$OUT/chromium"
~~~

The temporary Chrome profile is for the browser process hosting the debugging
endpoint. The capture driver still creates and owns a separate ephemeral
BrowserContext; it does not use or close the temporary profile's existing
tabs. Keep the same Chromium process and dev-server configuration across the
paired captures.

For Firefox, use the same commands in [Firefox native profile capture](#firefox-native-profile-capture).
The runner writes a Gecko profile JSON directly to disk at process shutdown;
the matching sidecar is written only after that file has been checked.

After a successful browser keyboard capture, read `actualNavigationSteps`
from every measured sample and pass that exact processed-command count to the
Node baseline:

~~~sh
npm run perf:keyboard-tree -- \
  --navigation-steps N --warmups 1 --repetitions 5 --cycles 10 \
  --json-out "$OUT/node-baseline.json"
~~~

Replace `N` with the measured integer. Do not substitute delivered keydown
count or requested repeats; production rAF coalescing can make those differ.
Use the same value only after checking that every browser sample has the same
processed-command count and resulting cursor path.

Parse each trace by its exact filename, not by a broad `*.json` glob:

~~~sh
npm run perf:trace -- "$OUT/chromium/<scenario>-<timestamp>.json"
~~~

The output directory also contains `.isolation.json` files. A trace is
admissible only when its matching sidecar has `valid: true` and
`failure: null`, the scenario summary and structural witnesses are present,
and the compared browser runs have equivalent workloads. Preserve the exact
command line, browser and Node versions, timestamps, order, and all raw
artefacts. Run the paired workload in Chromium–Firefox–Firefox–Chromium order;
repeat the complete ABBA block at least twice when system load permits.

#### First #734 capture attempt report (2026-12-26)

The first operator run was written under
`$HOME/w/vdc/issue-734-20261226-220505/`. These are failure/diagnostic
records, not a cross-browser benchmark dataset:

| Capture | Observed result | Evidence status |
| --- | --- | --- |
| Chromium `keyboard-autorepeat`, `21-05-09-727Z` | Aborted with `#734 observed navigation command completions do not match the resulting cursor path`. No Chrome trace JSON was emitted. | Invalid workload; no timing result. |
| Chromium `tree-expand-collapse`, `21-06-56-249Z` | A 55 MB Chrome trace JSON was emitted, with an isolation sidecar and terminal output. | Candidate trace only. The sidecar was not included in the operator report; admit it only after verifying `valid: true` and `failure: null`, plus the tree summary and witnesses. |
| Firefox `keyboard-autorepeat`, `21-09-12-825Z` | The in-SPA DEBUG control reported failure; the driver then exited with `in-SPA #734 control reported a failed workload`. No raw Firefox profile file was present. | Invalid workload; no profile/timing result. The driver currently reduces the page failure to a generic message, so the underlying exception is not established by this log. |
| Firefox `tree-expand-collapse`, `22-11-32-589Z` | Only an isolation sidecar was present in the reported directory; no exported raw profile was present. | No admissible Firefox profile. |

The Chromium keyboard assertion is a workload-witness failure, not evidence
that Chromium itself is slow. The current assertion requires the synchronous
cursor observer to record exactly one monotonically increasing cursor index
per processed navigation step. The failure message does not include the
observed cursor-index sequence, final index, or update count; therefore it
does not yet distinguish a benchmark-observer assumption from a production
navigation/coalescing defect. No browser timing comparison may be made from
this attempt.

The Firefox workload failure and the blank profile-viewer tab are separate
failures. The former means the in-SPA scenario did not complete. The latter
has a known harness cause described below. Neither Firefox attempt produced a
raw profile file, so there is no Firefox profile to compare with the Chromium
trace.


#### #734 API and identity isolation

Both #734 capture drivers install the same closed request policy before
navigating to the SPA. The new BrowserContext has no inherited cookies or
storage, service workers are blocked, and an init script clears local and
session storage before the application bootstrap. Authentication is answered
locally with a synthetic `local_user` bearer token and identity; no database
registration or user lookup is made. The workspace response is empty and
subsequent workspace writes are discarded inside the route handler.

The policy provides only the bootstrap responses required by this workload:
empty tags and known-position indexes, a fixed visit-distribution calibration
resource, local no-op analysis-bundle teardown, and deterministic ephemeral
hashes for `POST /positions/hash-batch`. Those hashes are index-aligned
64-hex placeholders, not canonical normalized-position hashes; they exist
only in this temporary page and are never persisted. This endpoint is used
automatically by `TreeWidget` as visible nodes change, so it must be stubbed
to keep expansion captures independent of the real normalizer/database.

Every other API read is returned as a local refusal; every other API mutation
is aborted. External HTTP requests are aborted, and the only WebSocket allowed
is the dev-server HMR socket on the app origin. KataGo/proxy sockets are
blocked. The capture writes a sibling `.isolation.json` audit. A run is
invalid if an unknown API route, external HTTP request, or non-app WebSocket
was attempted, even though the route layer prevented it from reaching a
server. This makes the no-backend condition an audited property of the capture,
not an operator assumption.

The app's configured `VITE_API_BASE_URL` must match the intercepted API
origin. Both capture drivers resolve the same Vite development-mode `.env`
value with Vite's `loadEnv`; otherwise they use
`http://localhost:8764`. `--api-origin` overrides the expected origin for the
route policy; it does not rewrite the app's API URL.
Keep the two values aligned.

#### Production deployment exposure

The new browser workload code is **not invoked by production runtime paths**,
but it is important to distinguish runtime gating from bundle exclusion:

- `src/main.ts` statically imports `installPerfScenarios` from
  `src/composables/perf/scenarios.ts`. Invocation and the
  `window.__perfScenario` installation are guarded by
  `import.meta.env.DEV`; `app.config.performance = true` has the same DEV
  guard. The two #734 scenario factories are statically imported by that
  registry, so do not equate the invocation guard with proof that every
  imported module is absent from the production bundle.
- `src/components/chrome/DebugMenu.vue` is statically imported by
  `App.vue`. Its root `v-if="isDevBuild"` prevents the DEBUG trigger,
  workload buttons, and status output from rendering in production. The
  component's own source header records that compiled script/template strings
  have previously remained in the production JS bundle despite this gate;
  the new #734 controls share that existing component and are subject to the
  same limitation.
- `src/store/index.ts` owns the ephemeral-board registry and active-board
  lease used by the #734 workloads. The ordinary persistence projection takes
  a fast path when no ephemeral board exists; while a fixture is registered,
  it filters that fixture from the serialized workspace even if a save fires
  or the page reloads before scenario teardown. The #734 loader opts into this
  ownership explicitly; ordinary `loadSgfFile` callers remain persistent.
- `keyboardTreeInteraction.ts` performs no benchmark work at module load.
  Keyboard synthesis, fixture acquisition, tree expansion, performance marks,
  and DOM inspection happen only when one of the registered scenarios is
  explicitly run from the DEV registry. The API/session/Firefox/Node harness
  modules under `frontend/scripts/` are Node-side tools and are not imported
  by the SPA.

This documents every new #734 runtime surface and its guard; it does not claim
that DEV-only source is necessarily absent from deployed JavaScript. Removing
the pre-existing bundle exposure is a separate build/bundler work item, not an
optimization hidden inside this diagnostic change.

#### The real-game workload: jank-extended

This is the scenario that exercises the realistic workload rather than the
synthetic default fixture:

1. It looks up the fixed Honinbo Shusaku (Black) vs Ito Showa (White) game,
   dated 1850-12-20/21, and compares its parsed main-line length with the
   expected 342 moves. A mismatch currently produces a warning; it does not
   reject the game or fail the scenario.
2. It targets a 16-board rail: the Shusaku game plus up to 15 randomly sampled
   library games, with the other boards parked at move 50. A short sample or
   a game-body GET returning 404 is warned about/skipped; the scenario proceeds
   with fewer boards rather than failing the capture.
3. It enables the move-suggestion, liveness, ownership-map, and transposition
   overlays, completes a 200-visit full-line warm-up analysis, and asserts the
   overlay state before starting a 100,000-visit-per-node query intended to
   remain in flight.
4. During one root-to-leaf auto-navigation pass, it toggles the queue popover
   and hover-scrubs the docked 16-board rail.
5. It disconnects from the proxy to terminate the intentionally in-flight
   query, then restores the overlay settings and clears the temporary board
   rail.

The fixed Shusaku lookup fails loudly rather than substituting another game.
The scenario expects the game to be present in the authenticated `local_user`
library. The additional games are sampled randomly from the library; the selection
is not seeded, so the exact rail composition can differ between runs. A game
body fetch that returns 404 is skipped, and a short sample only warns. The
Shusaku move-count mismatch also only warns. These are known comparability and
readiness limitations when treating this workload as a deterministic fixture.

There is one further readiness caveat: if the 100,000-visit query finishes
before the navigation pass ends, the current scenario emits a warning rather
than failing the capture. A run with that warning did not exercise the intended
continuous in-flight-query workload.

### What the current capture path does and does not guarantee

The driver waits for the dev-only scenario harness to appear and lets the
application's bootstrap network activity settle on a best-effort basis before
starting the trace. Its optional `--wait-engine-ms` pre-wait also only logs
its outcome. The analysis scenarios separately connect and await the engine
connection before querying, and the scenario context refuses a missing board,
unready analysis view, or query dispatch that cannot be started.

This is a substantial reusable capture surface, but it is not yet a complete
CI-grade end-to-end performance test. In particular:

- Browser page errors are logged by the capture driver but are not currently
  promoted to a failed scenario.
- The bootstrap network-idle wait is best-effort.
- `distribution-nav-range` and `stability-nav-range` do not establish that
  their requested panels actually became active and rendered.
- `jank-extended` has an unseeded random board sample; it may proceed with
  fewer than 16 boards, and it warns rather than fails on a Shusaku move-count
  mismatch or if its long-running query does not stay in flight.
- The capture driver does not block workspace-document writes. Scenarios that
  call resetWorkspace during cleanup (`jank-extended`, `close-at-scale`, and
  `workspace-reset`) can therefore change the shared `local_user` workspace.
  Do not run these scenarios against valuable workspace state until the capture
  path has an isolation/no-persist mode; use a disposable workspace.

These are relevant gaps for #607's reliability work: a capture should only be
accepted when its fixture, browser state, active panel, analysis state, and
measured workload are all positively witnessed. Do not read the existence of
a trace file as proof that all those preconditions held.

## Full SGF-load benchmark

Issue [#733](https://github.com/KodBena/LengYue/issues/733) adds a separate
Node + SPA benchmark for the complete single-file SGF load path. It uses
`frontend/scripts/sgf-load-benchmark.mjs` for the shared parser/engine
pipeline and `frontend/scripts/sgf-load-browser.mjs` for the actual SPA
file-load path. The parser, transform, normalisation, hydration, visible-tree,
layout, projection, render, and hash-fill operations are the production
implementations; the benchmark does not maintain parallel implementations.

From `frontend/`, generate/check the fixtures and run the Node capture:

~~~sh
npm run perf:sgf-load:fixtures -- --check
npm run perf:sgf-load -- public/performance/sgf-load/fixtures \
  --warmups 2 --repetitions 7 \
  --json-out .benchmarks/sgf-load/node-benchmark.json
~~~

With `npm run dev` running, capture both browser workloads:

~~~sh
npm run perf:sgf-load:browser -- --fixture variation-rich \
  --warmups 2 --repetitions 5 \
  --node-report .benchmarks/sgf-load/node-benchmark.json

npm run perf:sgf-load:browser -- --fixture mainline-control \
  --warmups 2 --repetitions 5 \
  --node-report .benchmarks/sgf-load/node-benchmark.json
~~~

The explicit `--node-report` path is required to exist and contain a
comparable report for the requested fixture; a missing file, old schema,
missing fixture, or witness/byte mismatch fails the run. The browser report
files default to `.benchmarks/sgf-load/browser-<fixture>-benchmark.json`.
Both runners keep raw reports under the ignored `.benchmarks/` directory.
The browser runner supports `--connect CDP_URL` for live observation, but
always creates its own non-persistent BrowserContext and leaves pre-existing
contexts and pages alone. It blocks backend mutations, satisfies the hash
batch and synthetic-board teardown locally, and does not start KataGo.

### Fixture workload and deployment footprint

The deterministic fixtures are generated by
`frontend/scripts/generate-sgf-load-fixtures.mjs`:

- `variation-rich.sgf`: 58,266 bytes; 9,303 parsed AST nodes; 9,302
  engine nodes; 9,000 side-variation nodes over 300 four-way branch points;
  301 main-line moves.
- `mainline-control.sgf`: 1,866 bytes; the same main-line structure and
  root metadata, with side variations stripped.
- `small.sgf`: 93 bytes; bounded generator/loader self-test.

**These fixtures currently affect deployed artifacts.** They live under
`frontend/public/performance/sgf-load/fixtures/`, so Vite copies them into
the production static output. Together they add 60,225 bytes (about 58.8 KiB)
to the shipped static asset set. They are not imported into the JavaScript
bundle and the application does not fetch them during normal startup, but
they are present and addressable on the deployed origin. This is a real
deployment footprint, not a test-only directory that the build excludes.

The present placement lets the browser benchmark fetch the same checked-in
files through the development server while the Node runner reads them from
disk. If the static-asset cost or public exposure becomes unacceptable, the
fixtures can be moved to non-public test/benchmark storage and exposed to the
browser runner through a development-only fixture module or route. Such a
move must preserve the identical byte content and graph witness across both
runners; simply removing the public files would break the SPA benchmark.

The variation-rich fixture is a structural stress workload, not a
legality-realistic professional game: its generated branches reuse a bounded
set of board coordinates. Use it to compare parser/transform/hydration cost at
the specified graph shape, not to claim that its move sequence is a valid
game or that every real SGF has the same cost.

### Production-build instrumentation residency

An absent `SgfLoadObserver` is **not** the same as absent instrumentation
code. The benchmark deliberately observes the application's real parser,
loader, tree, and hash-fill implementations rather than a parallel
benchmark-only implementation. That gives the measurement workload fidelity,
but it leaves optional-observer plumbing on ordinary application paths. The
registry prevents a normal production load from attaching an observer; it
does not by itself prove that every instrumentation helper, lookup, callback,
or harness module is absent from the deployed JavaScript.

The following is the source-level inventory of the SGF benchmark and related
profiling seams. “Production-reachable” describes the ordinary application
call path in source. It does **not** assert that every listed expression
survives Vite's production transforms: the emitted production chunks have not
yet been inspected for this work.

| Source surface | What a non-dev application can encounter | What is actually gated |
| --- | --- | --- |
| `engine/sgf-load-observer.ts`, `engine/sgf-load.ts`, `engine/sgf-loader.ts` | Normal SGF parsing calls `measureSgfLoadPhase` around parser execution, AST transformation, leading-setup normalisation, and full-graph hydration. The helper is shared with the Node and browser benchmarks. With no observer it invokes the operation directly, but the helper call and callback argument are still in the ordinary source path. | With no observer, `observer.measure`, `observer.measureAsync`, and `observer.record` are not called. These wrappers do not themselves sample a clock or emit User Timing marks. The wrapper/closure overhead has not been measured. |
| `composables/sgf/loadSgfFile.ts`, `useSgfLoader.ts`, `loadIntoBoard.ts` | The normal file picker uses `loadSgfFile`, which wraps `File.text()` and board publication even when its options contain no observer. The parser/loader wrappers above also run for SGFs loaded into an existing board. Active-path selection is wrapped only when last-node navigation is requested or an observer is supplied. | The ordinary file picker supplies no observer. Observer registration and unregistration are conditional on an observer; production registration throws. The existing-board loader does not pass an observer. |
| `composables/sgf/sgfLoadObserverRegistry.ts` | The module is imported by ordinary application modules. It declares a module-scope `Map`; `TreeWidget` and the hash-fill owner call its lookup function from normal UI paths. | `getSgfLoadObserver` immediately returns `undefined` when `import.meta.env.DEV` is false. `registerSgfLoadObserver` throws outside DEV. The production bundle's treatment of the map and its callers has not been verified. |
| `composables/forest/useTreeLayout.ts`, `components/tree/TreeWidget.vue` | The normal tree layout effect performs an observer lookup and passes the result through wrappers for visible-subtree filtering and tree layout. The `nodeList` and `edges` computed projections are also wrapped. The component registers before-mount/mounted and before-update/updated callbacks for its render/patch measurement. These hooks and lookup paths therefore exist in the ordinary component source. | With no observer, the phase wrappers execute their operations directly. The render/patch callbacks return without sampling `performance.now()`; no render/patch sample is recorded. The layout observer lookup is deliberately non-reactive, so registering an observer does not itself invalidate layout. |
| `composables/cards/useNodePositionHashes.ts` | The ordinary debounced hash-fill path looks up the observer when scheduling new hashes and again when its timer fires. This is part of the production hash-fill owner, not a benchmark replacement. | The typed measurement value is created only when both an observer and a debounce-window start exist. Only that value enables the timestamp reads and the debounce/flush records. The regression test verifies that a no-observer hash fill does not call `performance.now()`. Observer lookups and conditional branches remain in source. |
| `composables/perf/sgfLoadScenario.ts`, `composables/perf/scenarios.ts`, `main.ts` | The browser observer implementation contains its own clocks, heap sampling, and report accumulation. `main.ts` statically imports the scenario installer, and the scenario module imports the SGF browser benchmark. | `installPerfScenarios` and `installSgfLoadBrowserBenchmark` return without installing their window globals outside DEV; the call from `main.ts` is also DEV-guarded. The benchmark observer is created only by an explicit benchmark run. Source-level DEV guards are not evidence that the related module bytes are absent from production chunks. |
| `main.ts`, `composables/useAutoNavigatePerf.ts`, `useAutoPopoverPerf.ts`, `composables/perf/autonav.ts`, `perf/scenarioContext.ts` | These are the older manual capture harnesses and their User Timing marker paths. | The Vue `app.config.performance = true` assignment is DEV-only. The dev scenario installer/global and toolbar harness are DEV-only; marker calls happen only when those harnesses run. |
| `services/analysis-service.ts`, `state/analysis-ledger.ts` | There is a separate residual: query entries currently receive `startedAt: performance.now()` at query creation. The field is used by the per-packet `DEBUG_PACKETS` console diagnostic, while `DEBUG_PACKETS` is currently hard-coded to `false`. The initial timestamp expression itself has no `import.meta.env.DEV` guard in source. | The per-packet log/read is behind `DEBUG_PACKETS`. RB-3 packet-handler timing in `analysis-service.ts` and the `rb3:firstBump` mark in `analysis-ledger.ts` are explicitly DEV-guarded. Whether the unused query timestamp is removed by production optimisation has not been checked in the emitted bundle; until checked, it must be treated as a source-level production-path measurement candidate, not claimed absent. |

The ordinary no-observer SGF path therefore has a narrower guarantee than
“no instrumentation is present”: it does not create an SGF observer, invoke
observer measurement/record methods, collect benchmark samples, or take the
observer-driven clocks in the tree-render and hash-fill paths. It still
traverses the optional-observer wrappers and registry lookups shown above.
The unguarded query-start timestamp in `analysis-service.ts` is a separate
source-level timing read and is not covered by the SGF observer guarantee.

There are also `performance.now()` calls used for ordinary functional timing
(for example watchdog round-trip measurement, animation scheduling, retry
deadlines, and chart-update throttling). Those are not profiler marks or
benchmark samples: they determine application scheduling or operational
metrics and are intentionally distinguished from the diagnostic surfaces
above. Likewise, `normalizeLeadingSetup` can emit its existing
`console.info` notices when it changes SGF setup data; those are data
normalisation notices, not benchmark telemetry.

**Deployment-evidence limitation:** no production `dist/` chunk inspection
or deployed-origin request inspection is recorded here. Consequently this
document does not claim that Vite retains or removes any particular DEV-only
module, module-scope registry, callback, or constant-false diagnostic field.
The source audit identifies the possible surfaces; an artifact audit is
required before making a stronger statement about shipped bytes or executed
production instructions. Nor has the no-observer wrapper/lookup cost been
quantified in a production build.

This is a deliberate engineering trade-off, not an established limitation of
JavaScript or TypeScript. Passing a typed observer through the real code path
avoids measuring a parallel implementation, but it does not make the
instrumentation free or absent. A future design can evaluate compile-time
instrumented builds or another mechanism that removes the measurement seam
from ordinary production artifacts while preserving the same measured
implementation. Until then, treat every new measurement hook as a production
surface that must be disclosed: document its source call sites, what code is
retained or removed by the production build, what an observer-free user still
executes, and every clock read, allocation, branch, or telemetry operation.
Do not describe the current design as “zero overhead” or as the only possible
JS/TS approach.

The captured synthetic workload found the 9k-variation graph comfortably
below one second for the complete measured browser path on the recorded
HeadlessChrome/Linux machine, with full-graph hydration as the dominant
initial-load phase. Tree layout and Vue render/patch were negligible for that
fixture. These numbers are machine- and workload-specific; see the #733
worklog and the PR report for the exact environment, repetitions, phase
percentiles, allocation profile, and interpretation limits.

## Retained-heap / leak investigation

The browser harness also has a CDP HeapProfiler path. It repeats a scenario,
forces garbage collection between cycles, and reads retained V8 heap after GC.
The discriminating measure is the steady-state tail slope (the last third of
the retained-heap series), not the initial warm-up growth.

From `frontend/`:

~~~sh
node scripts/perf-heap.mjs nav-only --cycles 30
node scripts/perf-heap.mjs full-stress --model trf --cycles 10 --snapshot
~~~

The equivalent npm entry point is `npm run perf:heap -- ...`.

The tool supports `--cycles`, `--warmup`, `--model`, `--visits`,
`--proxy-url`, `--sgf`, `--headed`, `--connect`, `--snapshot`, and
`--out`. It performs one warm-up cycle by default. A heap snapshot is written
only when `--snapshot` is supplied and can be inspected in DevTools → Memory.

Workspace document writes are blocked by default during heap runs so that a
repeated scenario does not persist its temporary workspace mutations;
`--persist` opts out. Both launch mode and `--connect` create a fresh,
non-persistent Playwright `BrowserContext`; the connected browser's existing
tabs, cookies, and local storage are not reused or modified. `--connect`
shares the existing browser process and host scheduling/display environment,
but not its page session. Backend reads still hydrate the authenticated
workspace; do not use `--persist` unless you intend to write the benchmark's
workspace mutations to that account.

Use this path for resource-retention questions (boards, subscriptions,
listeners, or other objects surviving teardown). It complements, rather than
replaces, a trace: the trace shows work during a run; the retained-heap series
tests whether repeated runs leave memory behind.

## Vitest suite performance diagnostics

There are two different reasons to run the test suite:

- `npm run test:run` runs the configured suite for correctness. Its assertions
  and regression guards are not a browser-runtime performance measurement.
- `npm run perf:test-suite` runs that same configured suite with an additional
  diagnostics reporter and writes a machine-readable performance report.

Run the commands from `frontend/`:

~~~sh
npm run test:run
npm run perf:test-suite
~~~

To measure one configured project independently, pass exactly one project
selector:

~~~sh
npm run perf:test-suite -- --project unit-node
npm run perf:test-suite -- --project integration
npm run perf:test-suite -- --project integration-vm-teardown
npm run perf:test-suite -- --project e2e-node
~~~

The runner rejects unknown or multiple project selectors. Run each project as
a separate process when comparing its wall time; do not add project wall times
and call the sum the full-suite wall time. The report records the selected
project(s), process wall time, Git revision/branch/working-tree state, Node/npm
and dependency versions, OS/CPU/memory metadata, worker placement, per-file
environment/setup/module-collection/test-and-hook timings, individual test
durations, and slowest files/tests.

Reports are machine-local under
`frontend/.vitest/test-suite-benchmark/` (git-ignored). Phase totals are
summed across parallel workers and are not process wall-clock durations. The
wrapper uses the existing Vitest configuration and adds a reporter; it does
not change test selection, assertions, hooks, per-file environments, pool, or
isolation. Project-specific execution policy remains in
`frontend/vite.config.ts`.

This benchmark is not run in hosted CI. Attach the generated report when
investigating suite execution cost. A project-specific benchmark is a
deliberately narrower selection, not evidence about the complete configured
suite.

The suite also contains focused regression guards (for example the render-count
work tracked by [#313](https://github.com/KodBena/LengYue/issues/313)).
Those checks complement this benchmark. They do not replace the real-browser
scenario capture, just as capture normalization in [#308](https://github.com/KodBena/LengYue/issues/308)
does not itself perform an end-to-end run.

## Firefox native profile capture (standalone diagnostics)

Firefox uses the same #734 scenario implementation and closed API policy as
Chromium. It does not use CDP; instead, the runner starts Gecko's native
profiler at process startup and asks it to write the raw profile JSON to a
local file at process shutdown. The standalone commands below are for focused
single-browser smoke diagnostics. For a comparable campaign, use the unified
`perf:issue-734:capture` producer, which captures both workloads and both
browser families in the prescribed ABBA order.

Install the Playwright Firefox build once, from `frontend/`:

~~~sh
npx playwright-core install firefox
~~~

Start the Vite dev server in another terminal. Run both scenarios:

~~~sh
npm run perf:capture:firefox -- keyboard-autorepeat \
  --key-initial-delay-ms 195 --key-repeat-hz 62 \
  --warmups 1 --repetitions 5 --out "$OUT/firefox"

npm run perf:capture:firefox -- tree-expand-collapse \
  --expansion-cycles 10 --warmups 1 --repetitions 5 \
  --out "$OUT/firefox"
~~~

The standalone driver launches a separate Playwright-managed Firefox
process with a fresh, non-persistent BrowserContext, a 1280×720 viewport,
device scale factor 1, blocked service workers, cleared storage, and the same
closed API stubs described above. It does not reuse the user's Firefox profile
or connect to a real backend. It is headed by default; pass `--headless` for
a headless smoke run. Set `FIREFOX_EXECUTABLE` or pass `--executable PATH`
to select a system Firefox binary instead of the Playwright-managed build.
The API origin can be overridden with `--api-origin URL`, which must match
the `VITE_API_BASE_URL` used by the dev server.

The driver supplies `MOZ_PROFILER_STARTUP=1` and an absolute
`MOZ_PROFILER_SHUTDOWN=<profile-path>` in the Firefox process environment.
This starts Gecko profiling from process startup and writes the profile JSON
when the browser process exits. The driver owns shutdown; there is no manual
DevTools stop/save step and no navigation to `profiler.firefox.com`. It
preserves the application page's closed network policy: no external-origin
exception is added, and the Profiler viewer is not part of this capture path.

Because startup profiling includes process/bootstrap work before the SPA
scenario, select the workload interval by the User Timing scenario marks when
analysing the profile. The profile path, byte size, Firefox version, scenario
completion, typed failure (if any), and final request/WebSocket audit are
recorded in the matching `.isolation.json` sidecar. The sidecar is written
after Firefox exits, so it cannot claim a profile exists before Gecko has
written it. The driver also parses the output as a top-level JSON object
without imposing a browser-version-specific Gecko schema. A run is admissible
only when the scenario completed, the profile file exists, is non-empty and
parses as JSON, the audit is clean, and the sidecar says `valid: true`.

The environment helper clears inherited `MOZ_PROFILER_STARTUP_*` settings
before setting the two capture variables, so a developer shell's stale
feature/filter settings do not silently change the requested profiler setup.
The exact behavior of the Playwright-bundled Gecko executable must still be
smoke-tested on the target machine; a missing or empty output file is a typed
`profile-export` failure and keeps the sidecar invalid. Do not weaken the
closed API policy or use the ordinary Firefox profile as a workaround.

Failures are carried as versioned data from the in-SPA status control to the
capture driver: scenario name, failure kind, message, error name, and the
workload witness when available. The driver validates this payload before
recording it. If the payload is absent or malformed, the status text is retained
as an explicit fallback failure; it is never promoted to success.



## Issue #734: two-command evidence campaign

Issue #734 has exactly two user-facing commands: one producer and one
analyser. Run them from frontend/ after starting the development server.
The producer owns the complete collection protocol; individual browser
drivers and the pure Node baseline are implementation details, not separate
manual steps.

~~~sh
# One command creates a timestamped directory and captures the full 17-task campaign.
npm run perf:issue-734:capture

# Use --headed when reproducing visible, compositor/vsync-sensitive behaviour.
# npm run perf:issue-734:capture -- --headed

# Diagnostic only: an attached browser's presentation mode is not attestable,
# so this cannot produce an admitted cross-browser workload comparison.
# npm run perf:issue-734:capture -- --connect http://localhost:9222
~~~

The producer performs preflight checks, then creates the pure Node navigation
and tree baseline and captures both workloads:

- keyboard-autorepeat;
- tree-expand-collapse.

For each workload it performs two complete Chromium–Firefox–Firefox–Chromium
ABBA blocks. That is sixteen browser captures plus one Node baseline in the
default campaign. The defaults are one warmup, five measured repetitions,
ten tree expand/collapse cycles per repetition, and the X11 keyboard repeat
configuration of 195 ms initial delay at 62 Hz. Both browser engines receive
the same workload settings. The Node baseline selects the complete fixture
mainline automatically; there is no hand-entered navigation count or N
placeholder.

Chromium captures enable both V8 CPU sampling and the detailed
disabled-by-default-v8.gc category. Firefox captures use the native Gecko
startup/shutdown profiler and retain the raw profile JSON. Every capture
retains its versioned isolation sidecar (schema 3 through 6) and structured
in-SPA workload summary. Schema 5 added the browser presentation mode; schema
6 adds X11 server/output attestation and a visible-window witness for headed
captures. The analyser requires matching, verified presentation evidence
before comparing workloads. The producer's --blocks option can increase the number of complete
ABBA blocks, but cannot reduce it below two. The default campaign launches both
engines headless; `--headed` launches both headed on the same attested X11
display. On Linux, headed mode requires `DISPLAY`, a successful
`xrandr --query`, and an active connected XRandR output before the Node
baseline starts. Chromium is launched with `--ozone-platform=x11`; Firefox
receives `GDK_BACKEND=x11`. Each sidecar records the XRandR output geometry
and a visible-page/window witness (visibility state, outer window dimensions,
and screen dimensions). The analyser rejects headed captures without that
evidence and requires both browsers to report the same active X11 outputs.
This distinction matters for requestAnimationFrame scheduling and the visible
rendering path. The standalone Firefox command remains headed by default and
uses the same X11 checks; use its `--headless` option for a headless smoke
capture.
The campaign's `--connect` option remains available for diagnostics, but an
attached Chromium process has an unverified presentation mode and is therefore
not admitted for strict cross-browser workload comparability.

The producer stops on a failed preflight or a campaign-infrastructure
failure, because it cannot safely launch a meaningful matrix without the
required environment or preserve its diagnostic ledger. In headed mode the
preflight includes the X11 display probe, so an unavailable display fails
before the baseline or any browser task is started. By default, however,
an individual child-task failure does **not** prevent independent tasks from
running: the producer records the failure, continues the remaining tasks in
the prescribed order, and attempts the complete 17-task matrix. The campaign
remains failed and inadmissible if any task fails; collecting the remaining
arms does not turn a partial result into a successful comparison. Use
`--fail-fast` only for targeted diagnosis when stopping at the first failed
child is preferable. Unless `--firefox-executable PATH` is supplied, the
producer launches the Playwright-managed Firefox binary selected by
`playwright-core`. The explicit option or `FIREFOX_EXECUTABLE` environment
override is recorded in the manifest. The producer prints the exact analyser
command for its generated output directory, including when child tasks fail.
Its output directory contains:

- campaign-manifest.json: configuration, expected task count, ordered task
  ledger, process exit statuses, and failure information;
- node-baseline.json: pure Node graph, cursor-path and tree-layout witnesses;
- raw Chromium trace JSON and raw Firefox .profile.json exports;
- matching .isolation.json sidecars;
- logs/*.stdout.log and logs/*.stderr.log: exact child-process output streams;
- logs/*.events.jsonl: timestamped stdout/stderr chunk order for reconstruction.

The child processes' stdout and stderr are also forwarded live to the terminal. The producer's own
transcript is retained in logs/producer.stdout.log and logs/producer.stderr.log.
The output directory must not already exist; the producer refuses to mix a new
campaign with old captures. A campaign with one or more failed child tasks exits non-zero after
attempting the remaining independent tasks. The manifest contains the ordered
outcome for every attempted task and the structured failure reason for each
failed task. A preflight, interruption, or diagnostic-storage failure also
exits non-zero and retains the partial ledger and logs. Run the analyser on the
directory to obtain the report; it still rejects the campaign unless all 17
tasks succeeded and every independent evidence gate passes. It writes the
JSON/Markdown report and diagnostic reasons before returning that status.

The analyser discovers the campaign manifest and Node baseline automatically.
It scans all isolation sidecars, validates the sidecar-to-raw-artefact
relationship, parses Chromium traces and raw Gecko profiles, and emits
issue-734-analysis.json and issue-734-analysis.md in the campaign directory.
It includes the ordered subprocess ledger and paths to the preserved logs.
There is no standalone Gecko-parser step and no separately supplied
--node-baseline argument. Analysis can be rerun against the same output
directory after an analyzer or evidence-contract correction; it does not
repeat any browser capture. Tree-summary rejections report the exact missing
or malformed field path from the engine/DOM witness contract so the captured
sidecar can be diagnosed before deciding whether a new campaign is needed.

**Admission is fail-closed.** A browser capture is admitted only when its
schema-3 through schema-6 sidecar identifies the expected browser and scenario, attests to
the isolated synthetic-identity and closed-network audit, records scenario
completion and a structured workload summary, records no refused API route,
external HTTP request, or non-app WebSocket, and names an existing non-empty
raw artefact whose byte count and browser-format parse match the sidecar.
Schema-1/2 sidecars remain historical evidence and are classified incomplete;
they do not carry the workload witness required for comparison.

The cross-browser comparator requires both Chromium and Firefox and matching
workload evidence. Keyboard checks include graph checksum, viewport/device
scale and host environment, keyboard delay/rate, delivered and claimed
keydown indices, browser default-prevention count, actual navigation-handler
indices, processed cursor indices, and final path. Tree checks include graph
checksum, selected fork fan-out, expansion-cycle/repetition configuration,
screen calibration, and collapsed/expanded node-edge-layout witnesses. A
workload mismatch suppresses cross-browser phase aggregation; it is not
averaged away. The analyser also checks for two complete ABBA blocks for
each scenario based on sidecar completion timestamps.

Choose the Chromium-family executable explicitly when the system default is not
the desired Google Chrome build. The option applies to every Chromium arm
and is recorded with its path and provenance in the campaign manifest:

~~~sh
npm run perf:issue-734:capture -- --chromium-executable /usr/bin/google-chrome
~~~

The equivalent `CHROMIUM_EXECUTABLE` environment variable is supported.
The default remains `/usr/bin/chromium`. Firefox selection is independently
controlled by `--firefox-executable PATH` or `FIREFOX_EXECUTABLE`.

The complete producer is the only command needed for an ordinary campaign.
It launches both browser families with matching presentation modes (headless
by default, headed with `--headed`). Its output directory is timestamped
automatically and printed at startup; it also prints the matching analyser
command when collection ends. Individual
drivers remain available for focused smoke tests and diagnostics:
`npm run perf:capture -- <scenario>` for Chromium and
`npm run perf:capture:firefox -- <scenario>` for Firefox. Those one-arm runs
are diagnostic inputs, not replacements for the complete ABBA campaign.

The report retains per-capture detail: Chromium PipelineReporter frame
latency, Blink LongTasks, Vue render/patch marks, V8 CPU samples,
process-scoped UpdateCounters heap/DOM samples, MajorGC/MinorGC collector
spans, and detailed V8 GC phase spans; Firefox per-thread sampled stacks,
User Timing markers, event delays, frame categories (including GC/CC samples
when exposed), and GC-marker candidates. Interpret each evidence class
according to its own semantics. PipelineReporter is latency-to-present, not
CPU; LongTasks are not GC; UpdateCounters are sampled counters, not allocation
stacks or retained heap; profiler sample weights are estimates, not exact
function execution time; nested V8 GC phases must not be summed; and GC
marker/category samples are not complete GC pause durations. Missing tracks
remain missing data, never zero work.

The Node baseline uses the same production SGF parser, navigation operations,
and pure tree expansion/filter/layout primitives. It excludes keyboard
dispatch, Vue rendering, DOM, browser style/layout, and paint. The report
checks its graph checksum and exact keyboard cursor-path / tree layout
witnesses against the browser summaries; it does not conflate Node elapsed
time with browser phase timings.

This report is descriptive. It will not declare a faster browser or attribute
a difference to V8, SpiderMonkey, Vue, or rendering. That judgement still
requires matched workload, environment, phase windows, repeated distributions,
and interpretation discipline in ADR-0009.

## Comparing captures and making claims

Follow ADR-0009 and the normalization protocol rather than comparing raw
whole-trace totals:

- Compare before/after captures of the same scenario, with the same game,
  board count, engine model, visit budget, overlay/panel state, and capture
  mode.
- For analysis scenarios, note the proxy and cache state. The standard
  analysis scenarios clear the engine cache before their measured pass;
  adaptive reevaluation is off unless explicitly enabled.
- Assert comparable workload proxies before comparing costs. For navigation,
  use the `autonav:step` / scenario marks; for analysis, account for the query
  and packet workload. A faster trace with less work is not evidence of an
  optimization.
- Treat render/patch operation counts as the strict automated Chromium
  comparable. Frame latency, LongTask, and over-budget-frame distributions
  are useful jank signals, but must be interpreted with the environment and
  workload named alongside them.
- Preserve the trace path, timestamp, file size, scenario/configuration, model,
  cache state, browser mode, and machine/runtime details with the worklog or
  PR. Keep raw profile artefacts outside the repository.

A trace is an observation, not a verdict. The user-facing experience remains
part of the acceptance evidence for a change that claims an improvement.

## Follow-up investigations

The source-level analyses and proposed diagnostic tests for the current performance
work are recorded in
[Issue #607 performance investigation](worklog/2026-12-25-issue-607-performance-investigation.md).
It covers cross-browser tree expansion, the 20,000-file GoGoD import OOM, and
the multi-variation FoxWQ SGF load path.
