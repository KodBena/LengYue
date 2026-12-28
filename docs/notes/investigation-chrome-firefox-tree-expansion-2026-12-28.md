# Investigation — Chrome/Firefox tree-expansion CPU attribution (2026-12-28)

**Status: diagnostic complete.** This report closes the bounded investigation in [#744](https://github.com/KodBena/LengYue/issues/744). It records what the admitted captures establish, what they do not establish, and the single production follow-up. It is not a production optimization report and makes no claim that either browser is generally faster.

## Finding

The profiles identify a repeated, avoidable application operation in the tree-layout path:

```ts
const rootId = Object.values(nodes).find(n => n.parent === null)?.id;
```

This executes inside `useTreeLayout`'s `watchEffect`, within the measured `visible-subtree-filter` callback. For the captured 9,302-node board, `Object.values` enumerates the whole node table and constructs an array before `.find` tests the entries. Because `nodes` is reactive, the enumeration also traverses the Vue proxy and participates in dependency tracking. The effect can run again when the graph or expansion state invalidates it.

The owning `BoardState` already carries both `rootNodeId` and `nodes`. The current path loses `rootNodeId` when `App.vue` projects the board into `TreeWidget`, so the layout consumer reconstructs owner-held identity at runtime.

This is an actionable defect, but it does **not** explain the entire measured Chrome/Firefox timing difference. The same source operation is present in both browsers; the profiler taxonomies and their sample estimates are not directly comparable, and the phase deltas are small. The appropriate production follow-up is [#757](https://github.com/KodBena/LengYue/issues/757), not a production change in the bounded diagnostic or its tooling PR.

## Evidence provenance and comparability

The issue was opened against the admitted c3 profiles. The final evidence set is the later **c5** campaign, which supersedes the earlier c3 analysis:

- c5 completed 17/17 campaign tasks. All 16/16 browser captures were admitted; all 16 native profiles/traces parsed; all 8/8 tree captures had workload-scoped native attribution.
- The tree workload comparison is admitted: four captures per browser, with five 800 ms workload windows per capture (20 windows per browser).
- The capture order was repeated ABBA: Chromium → Firefox → Firefox → Chromium, then Chromium → Firefox → Firefox → Chromium. Two complete blocks were collected.
- The browser versions were Chromium 159.0.8154.112 and Firefox 162.0.1. The capture host reported X11 output 1280×800; the page viewport was 1280×720. The tree presentation witness reported a 59×580 px scrollport.
- The fixed-command tree workload was admitted on the same SPA workload witnesses. The profile comparison below is confined to this scenario, not the timed keyboard-autorepeat scenario.

The four Chromium tree captures were:

| Capture | Browser |
|---|---|
| `tree-expand-collapse-2026-12-28T07-30-10-051Z.json` | Chromium |
| `tree-expand-collapse-2026-12-28T07-30-51-493Z.json` | Chromium |
| `tree-expand-collapse-2026-12-28T07-31-04-402Z.json` | Chromium |
| `tree-expand-collapse-2026-12-28T07-31-45-962Z.json` | Chromium |

The four Firefox tree captures were:

| Capture | Browser |
|---|---|
| `tree-expand-collapse-2026-12-28T07-30-22-803Z-283660.profile.json` | Firefox |
| `tree-expand-collapse-2026-12-28T07-30-37-101Z-283906.profile.json` | Firefox |
| `tree-expand-collapse-2026-12-28T07-31-17-311Z-284522.profile.json` | Firefox |
| `tree-expand-collapse-2026-12-28T07-31-31-655Z-284768.profile.json` | Firefox |

Raw profile binaries remain in the user-local c5 directory, `$HOME/w/capture_output/c5`, consistent with [ADR-0009's profile-share convention](../adr/0009-performance-investigation-discipline.md). They are not copied into the repository. The generated, per-window analysis is committed alongside the analyzer work in [PR #747](https://github.com/KodBena/LengYue/pull/747):

- [`frontend/ephemera/issue-734-analysis.md`](../../frontend/ephemera/issue-734-analysis.md)
- [`frontend/ephemera/issue-734-analysis.json`](../../frontend/ephemera/issue-734-analysis.json)
- [`frontend/ephemera/issue-744-v8-source-map-audit.json`](../../frontend/ephemera/issue-744-v8-source-map-audit.json)

The c5 analysis Markdown/JSON was regenerated at `2026-12-28T08:00:10.123Z`, on commit `a4b99d96d006ecf8992110e92abfa7cc990dd5fe`. That regeneration used the existing captures; it did not recapture either browser.

### Excluded evidence

The campaign also contains timed keyboard-autorepeat captures and fixed-cursor presentation witnesses. The timed keyboard workload is explicitly marked **not comparable** across browsers because its processed input paths/counts do not satisfy the workload-equivalence gate. It is not used to explain tree-expansion CPU cost. The fixed-cursor line-visibility measurements are an independent presentation witness, not a CPU-workload timing metric.

## Measured phase differences

Each capture ran 50 expansion/collapse cycles. The values below are the median of the four per-capture medians. They are browser User Timing measurements, not isolated CPU or paint durations.

| Phase | Chromium | Firefox | Firefox − Chromium |
|---|---:|---:|---:|
| Expand Vue flush | 23.85 ms | 25.50 ms | +1.65 ms |
| Expand, two-frame settling | 12.40 ms | 13.00 ms | +0.60 ms |
| Collapse Vue flush | 22.95 ms | 24.00 ms | +1.05 ms |
| Collapse, two-frame settling | 12.90 ms | 15.00 ms | +2.10 ms |

The four capture medians are stable enough to show a small Firefox excess in these measured phases. They do not prove a general engine ranking. In particular, two-frame settling includes the work needed to reach the post-flush/two-animation-frame observation; it is not an exclusive CPU timer.

## Native CPU attribution

### Chromium / V8

There are 20 workload-scoped V8 profile windows, containing 121,804 samples in total (5,955–6,211 per 800 ms window).

The leading application source frame in every window is the anonymous frame in `useTreeLayout.ts` at generated coordinate `39:75` (800–893 samples per window; median 851.5). The source-map audit resolves that generated coordinate to the `visible-subtree-filter` measured callback at source line 78. A second sampled V8 coordinate, generated `40:44`, maps to source line 79, the `Object.values(nodes)` expression.

The audit fetched the served Vite module for all four Chromium tree captures. It recorded module SHA-256 `ecb13a2ef216af5b826f64395ff7b266992671b06aab2a9b2bf8f9349fe4ce53`; the embedded source content SHA-256 `cd1b0189bc4078f150d38f3f0983539eab1c20c526c3bf48c4e1062ef454577e` matches the checked-out `useTreeLayout.ts`.

The V8 report now reconstructs full JavaScript stacks by following the streamed `PartialNode.parent` links. The trace's profile-node relation is not the snapshot-profile `children[]` shape; the earlier decoder assumption was wrong and the analyzer now validates parent references and cycles before reconstructing paths. The source-map audit repairs the previous invalid generated-coordinate attribution.

**Historical-source caveat:** the trace did not record the served module bytes or source-map hash at capture time. The audit verifies the module and source map served when the audit ran, and their source content matches the checkout; it cannot prove the historical module bytes loaded during each capture.

Other prominent V8 frames include `getBoundingClientRect` (381–424 samples per window; median 411.5) and Vue reactivity `ownKeys` (166–183; median 172). The `getBoundingClientRect` call path leads through `treeScreenWitness.ts` / `readDomWitness` in the capture harness. It is measurement-harness DOM observation, not evidence that the production TreeWidget itself calls that function at that frequency. This instrumentation cost must not be misattributed to production tree-layout work.

### Firefox / Gecko

The 20 Web Content / GeckoMain workload windows contain 15,784 samples in total (764–843 per 800 ms window; median 786). The retained leaf-to-root stacks repeatedly show this application path:

```text
Vue track/get or createReactiveObject/reactive/get
  → Object.values
  → useTreeLayout prepared callback
  → measureSgfLoadPhase
  → useTreeLayout watchEffect
  → Vue watcher flush
```

The `Object.values` → `useTreeLayout` path is present in all 20 workload windows. The associated Vue `track`, `get`, and `createReactiveObject` frames expose the proxy/reactivity work incurred while enumerating the node table. Other sampled paths include TreeWidget's node-list/render path; the full per-window stack tables are retained in the generated report.

Gecko frame/sample estimates use the profiler's nominal sample interval. They are statistical samples, not deterministic per-call durations. Unsymbolicated native frames remain addresses. They cannot be numerically compared with V8's sample-weight estimates as if the two profilers exposed one common CPU-time unit.

### What the cross-engine attribution establishes

Both engines execute the same source-level layout path. Firefox's profiler exposes the native `Object.values` and Vue proxy frames in its sampled stacks; Chromium's V8 source frame repeatedly attributes to the containing measured callback, with a source-map coordinate resolving directly to the root-scan line.

This triangulates a real shared application hotspot. It does **not** provide a defensible cross-browser percentage of CPU time spent specifically in `Object.values`, nor does it quantify how much that operation accounts for the +0.6–2.1 ms User Timing deltas. The profiler outputs differ in sampling model, stack taxonomy, and symbolization, and the Chromium callback frame covers more than the single root lookup.

## GC and memory: evidence and limits

### Chromium

The 20 tree workload windows contain 24 V8 `MinorGC` collector events. The per-window event summaries place individual minor collections in the approximately 1.52–3.98 ms range. No `MajorGC` collector event was recorded in the tree workload windows.

Chromium's scenario-envelope UpdateCounters are available for the four tree captures:

- JS heap median: approximately 51.8–52.4 MB.
- JS heap p90: approximately 69.4–70.3 MB.
- Observed peak: approximately 80.4–82.4 MB.

These counters cover each capture's scenario envelope, not individual 800 ms windows. They are not an allocation profile or retained-heap analysis.

### Firefox

For the **Web Content / GeckoMain** thread, the workload-window report records:

- `GCMinor`: 27 markers across all 20 windows.
- `GCSlice`: 31 markers in 6 windows.
- `CCSlice`: 14 markers in 6 windows.
- `GCMajor` interval markers overlap 6 windows.

These are window-scoped marker observations, not pause-duration totals. Firefox's `GCMajor` interval describes the incremental major-collection envelope, including time during which ordinary browser work continues; the actual GC work is represented by its `GCSlice` and `GCMinor` markers. Mozilla's profiler discussion explicitly warns against reading the entire `GCMajor` span as a pause ([Firefox Profiler issue #3011](https://github.com/firefox-devtools/profiler/issues/3011)). Likewise, Mozilla documents the CC interval as potentially encompassing incremental slices; the thread is blocked for individual slices, not the full interval ([`CCIntervalMarker` source description](https://github.com/mozilla-firefox/firefox/blob/main/xpcom/base/nsCycleCollector.cpp)).

The c5 workload-window summary preserves marker counts/phases, not per-window Gecko slice-duration distributions. The report's separate whole-profile marker interval summaries are not a substitute for workload-clipped pause durations. Firefox also has no comparable JS-heap counter series in these captures.

### Conclusion on GC and memory

There is evidence of GC/CC activity in Firefox workload windows and minor GC events in Chromium. There is also evidence of a roughly 52 MB median Chromium JS heap during the scenario envelope. There is **not** enough evidence to assign the measured phase deltas to GC or memory pressure:

- Firefox slice durations are not available per workload window.
- The Chromium heap data are scenario-envelope counters, not per-window allocations or retained-heap measurements.
- There is no comparable Firefox heap series.
- Marker counts alone do not quantify how much time was unavailable to the application.

No GC tuning, heap restructuring, or browser-specific workaround is justified by this diagnosis.

## Disposition and ranked follow-up

1. **Production remediation — [#757](https://github.com/KodBena/LengYue/issues/757).** Carry the canonical root identity together with the node table through `App.vue` → `TreeWidget` → `useTreeLayout`. The issue requires a coherent rooted-graph contract, removal of the full-table root-discovery scan, and a shape-directed outward survey for similar boundary losses. It is intentionally separate from this profiler diagnosis and from the analyzer repair.
2. **Re-measure only after #757's correction.** Compare the same fixed tree workload against the admitted c5 baseline. Attribute any remaining phase difference only where the new profiles support it. Do not start another browser campaign merely to pursue an unsupported GC or engine hypothesis.
3. **No additional profiler-tooling work is indicated by #744.** The V8 streamed-profile decoder now handles `PartialNode.parent` chains, and the current c5 report contains the corrected Chromium stacks. The capture-entrypoint relocation repairs and source-map audit belong to [PR #747](https://github.com/KodBena/LengYue/pull/747), not to a production change.

## Reproduction

From `frontend/`, using the retained c5 capture directory:

```sh
npm run perf:issue-734:analyze -- --input "$HOME/w/capture_output/c5"
npm run perf:issue-734:source-map-audit -- --input "$HOME/w/capture_output/c5"
```

The analysis command is offline with respect to the browser: it reads the existing capture artifacts and regenerates the JSON/Markdown report. The source-map audit additionally requires the Vite dev server to be reachable because it fetches the served module and inline source map. Neither command requires a new browser capture.

## References

- [Issue #744 — original diagnostic mandate](https://github.com/KodBena/LengYue/issues/744)
- [PR #747 — V8 streamed-profile attribution and c5 analysis artifacts](https://github.com/KodBena/LengYue/pull/747)
- [Issue #757 — canonical production generalized-defect-class follow-up](https://github.com/KodBena/LengYue/issues/757)
- [ADR-0009 — Performance Investigation Discipline](../adr/0009-performance-investigation-discipline.md)
- [Firefox Profiler Fundamentals](https://github.com/firefox-devtools/profiler/blob/main/docs-user/guide-profiler-fundamentals.md): stack samples are statistical, markers are separate evidence.
- [Firefox Profiler issue #3011](https://github.com/firefox-devtools/profiler/issues/3011): distinction between the GCMajor incremental interval and actual GCSlice/GCMinor work.

License: Public Domain (The Unlicense).
