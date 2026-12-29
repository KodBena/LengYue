# Issue #734 / #741 capture and attribution tools

This directory contains the complete Issue #734/#741-specific command-line toolchain:

- `capture.mjs`: two-workload, two-browser ABBA campaign producer and artifact/manifest owner.
- `campaign-policy.ts`: typed child-task outcome and continue/fail-fast policy.
- `analysis.ts` / `analyze.mjs`: sidecar, SPA evidence, Gecko and Chromium workload-scoped native-profile analysis.
- `browserProvenance.ts`: browser product/version/executable and capture-host identity decoder.
- `v8-clock-diagnostic.ts`: supplementary V8 Profile/ProfileChunk clock and signed-delta diagnostic.
- `inspect-v8-source-maps.mjs`: no-recapture V8 generated-coordinate/source-map inspection against the currently served Vite module.

The directory is outside `src/`: these tools run under Node and are not imported by the SPA. The Issue #734 browser workload implementations themselves live separately under `src/composables/perf/issue-734/`, where the dev-only scenario harness invokes them.

## Commands

Run from `frontend/`:

```sh
npm run perf:issue-734:capture -- --out "$HOME/w/capture_output/c3"
npm run perf:issue-734:analyze -- --input "$HOME/w/capture_output/c3"
npm run perf:issue-734:source-map-audit -- --input "$HOME/w/capture_output/c3"
npm run perf:issue-734:v8-clock-diagnostic -- \
  --input "$HOME/w/capture_output/c3" \
  --output "$HOME/w/capture_output/c3/v8-clock-diagnostic.json"
```

The capture producer creates a new external output directory with the campaign manifest, per-task logs, sidecars and raw profiler artefacts. The analyzer writes JSON and Markdown reports into the selected input directory by default. Keep raw profiles, traces, isolation sidecars and campaign logs outside Git.

The producer imports reusable process ownership, X11 inspection, browser capture adapters and capture-host identity from `scripts/`. Those shared adapters remain in their normal location; the Issue #734-specific orchestration and outcome policy do not.

The source-map audit reads the existing Chromium traces and fetches the currently served Vite module. It maps raw V8 `lineNumber`/`columnNumber` coordinates and compares `sourcesContent` with the checkout when available. Run it while the same Vite development server is still reachable at the recorded app origin. Because c3 did not capture module/source-map hashes, a current mapping is diagnostic evidence, not proof that the fetched module is byte-identical to the historical module.

## Statistical interpretation

For each admitted SPA User Timing window, native stack samples are selected by their reconstructed timestamps. Each selected sample receives equal weight `window duration / selected sample count`; a function's estimated time is its self-sample share multiplied by the measured window duration. The estimate is for workload hotspot attribution, not an exact function wall-time measurement.

V8 `timeDeltas` are signed timestamp differences. They are accumulated as signed values to reconstruct the sample sequence; negative values and timestamp regressions are retained and counted. They are never coerced into non-negative durations or used as sample weights. Missing or malformed sequence data still prevents workload attribution.

Gecko and V8 results retain their native stack/process/thread identity. User Timing phase durations, native stack-sample distributions and GC events are separate evidence classes. Gecko GC marker intervals are paired from validated endpoints and clipped to each admitted workload window; contained and boundary-clipped intervals remain distinct. Duration summaries retain both per-interval quantiles and the sum of individual clipped intervals. Chromium collector-event summaries likewise retain event-duration sums. These sums are not interval unions or unique main-thread pause durations: marker families can overlap, and GCMajor / CC are cycle envelopes rather than uninterrupted pauses. Do not add overlapping marker families as unique wall time. A GC marker name or count alone is not a pause-duration measurement.

## Ownership

This is bounded tooling for the #734/#741 evidence campaign. Do not import it from application runtime code. Retire the directory only after the external c3 artifacts and resulting attribution report are archived.

## Issue #745 allocation and retained-heap probe

The standalone browser capture drivers accept an opt-in `--memory-profile` flag for
`tree-expand-collapse` only. It adds memory evidence without changing the existing
campaign producer or normal captures.

Run each browser separately against the same served SPA, with the same capture-host
configuration and the original #734 tree workload defaults (one warmup, five measured
repetitions, ten expand/collapse cycles per repetition):

```sh
npm run perf:capture -- tree-expand-collapse --memory-profile \
  --warmups 1 --repetitions 5 --expansion-cycles 10 \
  --executable /usr/bin/google-chrome \
  --out "$HOME/w/issue-745-memory/chromium"

npm run perf:capture:firefox -- tree-expand-collapse --memory-profile --headless \
  --warmups 1 --repetitions 5 --expansion-cycles 10 \
  --out "$HOME/w/issue-745-memory/firefox"
```

Do not run the browsers concurrently. Keep each capture's trace/profile, memory sidecar
and isolation audit together. The sidecars are local profiler artefacts; do not commit
them.

The metrics have deliberately different contracts:

- Chromium uses CDP's 32 KiB Poisson heap sampling and includes samples from objects
  discarded by major and minor GC. Its profile has allocation stacks and weighted byte
  estimates, but sample ordinals are not wall-clock timestamps. The separate retained
  measurement is V8 isolate used-heap bytes after forced GC, before and after the
  scenario.
- Firefox enables Gecko's `default,jsallocations` feature (the existing default profile feature set plus JS-allocation markers). Its profile includes browser
  startup through shutdown, so allocation markers must be filtered to
  `scenario:tree-expand-collapse:start/end`. Gecko samples are timestamped and byte
  weighted, but do not record frees or object lifetimes.
- Firefox's baseline and post-scenario `about:memory` reports each use a fresh,
  separate tab opened through Mozilla's **loopback WebDriver BiDi Remote Agent**.
  The SPA workload remains owned by Playwright/Juggler in its original isolated
  BrowserContext; BiDi owns only the privileged report tab in the **same Firefox
  process**. This prevents the workload context's strict request-deny route from
  blocking Firefox's internal `chrome://global/` assets while allowing the global
  memory reporter to observe the live SPA page.
- The opt-in `--memory-profile` mode launches Firefox with
  `--remote-debugging-port=<loopback port>` and
  `MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1`. The latter grants the automation client
  unrestricted Gecko API access. The Remote Agent listener must remain bound to
  `127.0.0.1`; do not expose its port to a network or an untrusted client.
  Ordinary Firefox captures clear any inherited system-access setting and do not
  start the Remote Agent.
- Each report waits for the `#measureButton` readiness witness, completed global
  heap minimization (three GC/CC passes plus cache flushing), and the actual live
  report containing the benchmark app origin in its
  `explicit/window-objects/top(app origin)` subtree and JS compartment/zone
  children. The audit and memory sidecar record the protocol and loopback port.
  Reports contain page URLs; treat the raw text as privacy-sensitive.

Before the Firefox allocation/retention capture, verify that the two automation
protocols coexist in the same Firefox process. From `frontend/`, run:

```sh
node scripts/perf-issue-745-firefox-bidi-smoke.mjs
```

This bounded, artifact-free probe has a 40-second overall deadline. It verifies
that Playwright/Juggler keeps control of the isolated SPA while loopback WebDriver
BiDi opens `about:memory` and reports the loaded SPA origin from the same Firefox
process. It emits one JSON result and writes no benchmark artefacts. A failed
probe is not a Firefox capture; do not run the workload capture until it passes.

Do not compare the browsers' absolute retained-heap numbers as if their memory
reporters measured the same runtime boundary. Do not equate allocation sample weights
with exact allocated bytes, retained objects, or object lifetimes. The capture records
the raw profile/report evidence so those distinctions can be checked during attribution.


## Issue #745 local Firefox profile analysis

Keep the Firefox `.profile.json`, `.memory.json`, and `.isolation.json` together
in their existing local capture directory. The profile is large and contains more
than the evidence needed for a compact report; **do not upload or commit the raw
profile or raw about:memory report**.

Run from `frontend/`:

```sh
npm run perf:issue-745:analyze -- \
  --input "$HOME/w/issue-745-memory/firefox-bidi"
```

The analyzer writes two new files under `<input>/analysis/`:

- `issue-745-firefox-analysis.json`: structured evidence, source artifact sizes
  and SHA-256 hashes, capture admission, allocation summaries and memory deltas.
- `issue-745-firefox-analysis.md`: readable tables and interpretation constraints.

The output directory must be new (the analyzer refuses to overwrite an existing
report). Use `--out <directory>` to choose another output directory and
`--top <count>` to change the number of ranked classes/stacks (1–100).

Admission requires one exact, matching capture trio. The isolation audit must
attest a completed scenario, stubbed API requests, no refused external reads,
the app HMR WebSocket only, no real backend traffic, the Firefox profile, and
the connected same-process loopback WebDriver BiDi memory reporter. Sidecar paths
and byte lengths must agree with the discovered local files. The analyzer records
all three inputs' SHA-256 hashes but does not embed their contents.

Allocation weights use a typed scope. The preferred scope is the full Gecko
`scenario:tree-expand-collapse:start/end` User Timing envelope, admitted only
when exactly one start and one end mark occur on one clock-aligned source
thread. If that envelope is missing or ambiguous, the analyzer may instead
admit a measured-windows-only scope, but only when every expected
`sample-N:start/end` window is independently admitted, non-overlapping,
clock-aligned, sourced from one thread, and the window count matches
`scenarioSummary.repetitionCount` in the isolation audit.

In measured-windows-only mode, allocation classes, types, stacks, nursery
classification, and totals cover only those measured repetitions. Full-scenario
totals and before/after/setup/warmup/teardown remainders are explicitly
unavailable (JSON `null`), not zero and not inferred. The report labels the
selected scope. An incomplete or malformed measured-window set still rejects
allocation analysis. A malformed allocation record, unknown process clock,
or absent JS allocation data is never silently treated as zero.

The allocation weights are Gecko's statistical byte weights, not an exact count
of every byte allocated. The records do not contain object frees or object
identities; they cannot establish per-object survival or a leak. The nursery
field describes the allocation-time nursery classification, not whether an
object survived collection.

The memory report is reduced to the `explicit` → `window-objects` →
`top(app origin)` subtree. It reports baseline/post-scenario bytes and deltas
after the capture driver's global heap-minimization operation. The raw report
text, including unrelated page URLs, is deliberately excluded. A positive
retained-byte delta is an observation after that minimization procedure, not
proof of a leak. Allocation sample weights and retained bytes are different
measurement surfaces and must not be subtracted from each other.

GC category samples, marker counts, and matched interval spans are retained as
separate evidence. Per-window sums of individual GC/CC marker intervals are not
a wall-time union; overlapping marker families must not be added as unique
blocked time.
