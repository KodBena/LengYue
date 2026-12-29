# Issue #745 — SPA performance evidence and source attribution (2026-12-28)

**Status: both allocation/retention captures admitted; the evidence now contains several source-level SPA performance leads. No new production defect is filed here.** This report consolidates the c5 CPU/GC discrimination with the later #745 allocation/retention captures. It is intended to preserve the detailed profile understanding for the broader #734 goal: discover and explain material opportunities to improve SPA performance, including browser-specific behaviour that helps discriminate application work from runtime response.

This report complements, rather than replaces, the bounded CPU diagnosis in [the #744 report](investigation-chrome-firefox-tree-expansion-2026-12-28.md) and the earlier [c5 memory-pressure report](issue-745-memory-pressure-evidence-2026-12-28.md).

## Executive findings

1. **The cross-browser distinction is useful evidence, not noise to average away.** The equivalent tree workload has a small Firefox excess in median SPA phases, but a much more pronounced Firefox slow tail that is strongly associated with active GC/CC slices. The allocation profiles show overlapping application-owned pressure points while also exposing different runtime responses and different secondary stacks.
2. **The repeated root lookup in `useTreeLayout` is confirmed in both engines, but it is already diagnosed and owned by #757.** It is recorded here for completeness and as corroboration, not proposed as a new issue or a fresh remediation.
3. **Firefox's measured-window allocation profile contains additional TreeWidget signals.** Vue reactivity, the `nodeList` projection, the `edges` projection, and component render/patch paths all appear in the leading measured-window stacks. These are distinct from the root lookup and are relevant to the SPA's actual expand/collapse work.
4. **Chromium's whole-scenario allocation profile also exposes large costs outside the measured toggle loops:** recursive SGF hydration / move validation and node-position hash serialization. These should not be misattributed to the 50 expand/collapse cycles; they are nevertheless relevant SPA work, especially for loading and first reveal of large trees.
5. **Profiler/harness work is visible in the profiles.** In particular, repeated `getBoundingClientRect` calls originate in the tree-screen witness used by the capture harness. That cost is not production TreeWidget work. Memory and CPU captures are instruments and must not be presented as uninstrumented user-perceived timings.
6. **Neither retained-memory delta proves a leak, and the two browsers' absolute retained-byte deltas are not comparable.** Their collection procedures and reported runtime boundaries differ.

## Evidence provenance and comparability

### c5 CPU/GC campaign (the admitted cross-browser diagnosis)

The final CPU attribution basis is the existing c5 campaign described in #744:

- 16/16 browser captures admitted; 8/8 equivalent tree captures had workload-scoped native attribution.
- Four tree captures per browser, each with five 800 ms workload windows: 20 windows per browser.
- Repeated ABBA capture order; Chromium 159.0.8154.112 and Firefox 162.0.1.
- Equivalent tree workload witnesses. Timed keyboard-autorepeat is excluded from the tree comparison because the processed navigation paths are not equivalent; #741 owns that separate input-path classification.
- The detailed per-window analysis, source-map audit, capture provenance and uncertainty are in [the #744 diagnostic report](investigation-chrome-firefox-tree-expansion-2026-12-28.md) and its referenced #747 artifacts.

### #745 allocation/retention captures

Both new captures use the existing `tree-expand-collapse` scenario with one warmup, five measured repetitions and ten expand/collapse cycles per repetition (50 expand/collapse cycles total).

**Chromium**

- Browser: Chromium 159.0.8154.112, headless.
- The pushed structured output is [`745_1_out.json`](../../frontend/ephemera/745_1_out.json) on branch `evidence/745-firefox-analysis`.
- Isolation audit: valid; scenario completed; 18 API requests, all stubbed; zero real-backend requests; zero refused external reads; only the app HMR WebSocket was forwarded; no scenario, isolation, capture or finalization failure.
- Trace: 44,151,939 bytes. Memory sidecar: 29,879,454 bytes.
- The fixture witness reports 9,303 AST nodes, 9,302 engine nodes, 301 mainline moves / 302 mainline nodes, 9,000 variation nodes, 300 branching nodes and maximum depth 310. The visible tree witnesses are 302 nodes / 301 edges collapsed and 332 nodes / 331 edges expanded.
- The console 404 remains unclassified. It is not, by itself, evidence that the capture is invalid; the admitted audit shows successful scenario completion and no isolation/capture failure. The specific 404 cause remains unknown.

The CDP profiler window ran from `2026-12-28T12:26:00.918Z` to `2026-12-28T12:26:06.514Z`. Sampling used a 32 KiB interval, stack depth 128, and included objects later collected by both minor and major GC. It started after SPA bootstrap but before the scenario and stopped when the scenario returned. Its scope therefore includes fixture setup, warmup, measured repetitions and scenario teardown, but not browser startup, SPA bootstrap, baseline GC or post-run GC.

**Firefox**

- Browser: Firefox 162.0.1.
- Capture ID: `tree-expand-collapse-2026-12-28T14-14-41-136Z-291299`.
- Raw profile, memory sidecar and isolation audit remain local under `$HOME/w/issue-745-memory/firefox-bidi`; do not commit them.
- The raw profile is 82,310,302 bytes; memory sidecar 103,312 bytes; isolation audit 7,799 bytes. The local analyzer records their SHA-256 digests in the compact report.
- The profile's scenario envelope is incomplete (zero start marks, one end mark). The analyzer therefore admits only the five independently validated measured-repetition windows. It does not infer fixture/setup/warmup/teardown allocation totals.
- The analyzer output is committed as [Firefox Markdown](../../frontend/ephemera/issue-745-firefox-analysis.md) and [Firefox JSON](../../frontend/ephemera/issue-745-firefox-analysis.json) on `evidence/745-firefox-analysis`.

Firefox's profiler runs from browser startup through shutdown, but allocation classification and rankings in the report are restricted to the five admitted `sample-N:start/end` windows. The about:memory baseline/post-scenario snapshots use a separate same-process loopback WebDriver BiDi report tab after global heap minimization.

### Workload and instrumentation caveat

The same named scenario and structural fixture are used, but the profiler windows are not interchangeable units:

- c5 native CPU attribution uses 20 × 800 ms workload windows per browser.
- The new Firefox allocation windows are five complete measured repetitions, each approximately 1.466–1.567 seconds.
- Chromium's CDP allocation profile covers the entire scenario run, not only the five measured repetition windows.
- The new Chromium capture is explicitly headless. The c5 CPU report records its own capture-host/presentation conditions; do not silently assume every frame-settling measurement is directly comparable across those runs.
- The tree scenario itself performs repeated DOM geometry witnesses. Those observations are intentional harness work and perturb the captured execution.

Thus, the #745 allocation-weight totals are not directly comparable between browsers, and they are not a substitute for the c5 per-window CPU comparison.

## Cross-browser CPU and GC discrimination (c5)

### User Timing phase differences

The c5 figures are the median of the four per-capture medians:

| Phase | Chromium | Firefox | Firefox − Chromium |
| --- | ---: | ---: | ---: |
| Expand Vue flush | 23.85 ms | 25.50 ms | +1.65 ms |
| Expand two-frame settling | 12.40 ms | 13.00 ms | +0.60 ms |
| Collapse Vue flush | 22.95 ms | 24.00 ms | +1.05 ms |
| Collapse two-frame settling | 12.90 ms | 15.00 ms | +2.10 ms |

These are SPA User Timing observations from the instrumented scenario, not exclusive CPU or paint durations. The median Firefox excess is small. It does not establish a general engine ranking.

The later Chromium allocation-capture summary reports expand/collapse Vue-flush medians of 23.0/22.1 ms and two-frame settling medians of 6.8/7.1 ms in a headless run. Those values corroborate that the workload executes and that Vue flushes are materially larger than dispatch time, but the different capture/presentation conditions and the changed profiling setup mean they must not be substituted into the c5 cross-browser table.

### Native CPU profiles

**Chromium / V8**

- 20 workload-scoped V8 profile windows, 121,804 samples total.
- The leading application frame in every window is the anonymous frame in `useTreeLayout.ts` at generated coordinate `39:75`; the c5 source-map audit resolves the callback and separately maps generated `40:44` to `Object.values(nodes)`.
- The source-map audit found the four Chromium tree captures shared the same served Vite module hash and that embedded `useTreeLayout.ts` source content matched the checkout. Historical-module identity remains a caveat because the trace did not record the served module bytes/source-map hash at capture time.
- Other prominent V8 frames include `getBoundingClientRect` and Vue reactivity `ownKeys`. The `getBoundingClientRect` path resolves to `treeScreenWitness.ts/readDomWitness` in the capture harness, not a production TreeWidget call at that frequency.

**Firefox / Gecko**

- 20 Web Content / GeckoMain workload windows, 15,784 samples total.
- The same application path recurs in all 20 windows:
  `Vue track/get → Object.values → useTreeLayout prepared callback → measureSgfLoadPhase → watchEffect → Vue watcher flush`.
- Other workload-scoped paths include TreeWidget node-list/render work.
- Gecko native frames that remain raw addresses are unsymbolicated. Gecko sample estimates and V8 sample estimates have different sampling models and stack taxonomies; they cannot be converted into a common cross-browser CPU percentage.

This cross-browser triangulation demonstrates shared application-owned work under two different runtimes. It does not quantify the exact percentage of CPU time spent in the root lookup, nor how much of the small phase delta it explains.

### GC evidence and slow-tail relationship

The c5 per-family sums are sums of individual intervals/events, **not interval unions or unique blocked wall time**:

| Browser / marker | Count | Sum of individual durations |
| --- | ---: | ---: |
| Chromium MinorGC | 24 | 57.679 ms |
| Firefox GCMinor | 27 | 100.268 ms |
| Firefox GCSlice | 31 | 134.107 ms |
| Firefox CCSlice | 14 | 90.415 ms |
| Firefox ForgetSkippable | 39 | 22.182 ms |
| Firefox Parallel marking ran | 97 | 56.193 ms |
| Firefox Parallel marking wait | 74 | 11.718 ms |

The 2,189.098 ms Firefox `GCMajor` span and 359.249 ms `CC` span are cycle envelopes, not uninterrupted pauses; they are not included as pause totals. Overlapping marker families must not be added as unique blocked time.

The strongest result is the per-window separation:

- All six Firefox windows containing `GCSlice`/`CCSlice` are the six long windows: 813.197–866.492 ms.
- The other 14 Firefox windows, containing neither slice family, are 798.226–802.833 ms.
- Median window duration is 827.186 ms for the six slice-active windows and 799.849 ms for the other 14.

This is strong temporal evidence that active GC/CC work materially contributes to Firefox's slow tail. It does not explain the small median phase differences, and it does not establish which application operation triggered any particular collection.

Chromium's scenario-envelope UpdateCounters in c5 report JS-heap medians around 51.8–52.4 MB, p90 around 69.4–70.3 MB and peaks around 80.4–82.4 MB. They are not per-window allocation or retained-heap measurements; there is no equivalent Firefox heap-counter series in c5.

## Allocation evidence and source-level owners

### Chromium CDP sampled allocations

The profile contains 14,635 samples and 559,501,272 estimated sampled bytes (533.58 MiB). This is a statistical sampling estimate, not the exact number of bytes allocated. It includes allocations for objects later collected. The committed summary exposes eight leading full-stack groups; their aggregate does not account for the entire profile.

| Stack group | Samples | Estimated sampled weight | Share of full sampled weight | Interpretation |
| --- | ---: | ---: | ---: | --- |
| `Object.values` → `useTreeLayout` prepared callback | 1,185 | 81.48 MiB | 15.27% | Shared root-discovery path; see #757 |
| `ownKeys` → `Object.values` → `useTreeLayout` | 514 | 37.65 MiB | 7.06% | Vue proxy enumeration on the same root-discovery path |
| `get` → `Object.values` → `useTreeLayout` | 436 | 13.63 MiB | 2.55% | Vue proxy read on the same root-discovery path |
| Recursive `hydrate` in `sgf-loader.ts` | 1,891 | 59.49 MiB | 11.15% | Full-graph fixture hydration; outside the measured toggle windows |
| `validateMove` → recursive `hydrate` | 1,872 | 58.88 MiB | 11.03% | Rules validation during SGF graph hydration; outside measured toggle windows |
| `serializeProperties` → `serializeActivePath` → `useNodePositionHashes.flush` | 659 | 20.68 MiB | 3.88% | Node-position hash serialization |
| Same hash-fill path, another stack shape | 507 | 15.91 MiB | 2.98% | Same owner/path; exact timing within the whole-scenario profile is unavailable |
| Recursive `visit` in `engine/tree.ts` | 347 | 10.99 MiB | 2.06% | Visible-tree traversal/layout path |

The three explicitly identified root-scan stack groups total approximately **132.75 MiB / 24.9%** of the Chromium sampled weight. The two SGF hydration groups total approximately **118.37 MiB / 22.2%**. The two hash-fill groups total approximately **36.59 MiB / 6.9%**. These are allocation stack weights within this Chromium whole-scenario sample, not CPU-time shares.

#### SGF hydration and move validation

The two large `hydrate` stacks must be classified as **fixture construction**, not as allocation incurred by each expand/collapse click. The scenario loads the variation-rich SGF through `withFixture` before entering the five measured sample loops. In `sgf-loader.ts::hydrate`, each recursive node visit copies the inherited stone map (`{ ...stones }`), creates a `setupOverwritten` record, and invokes `validateMove` for placement nodes. `validateMove` itself creates a temporary stone map and chain/liberty work structures.

This is a concrete SGF-load allocation lead for large/deep graphs. It is relevant to SPA performance, but the current capture does not provide an SGF-load phase timing or a comparative before/after result sufficient to recommend changing this algorithm. Keep it separate from tree-interaction attribution and consult existing SGF-load measurement work before opening another task.

#### Node-position hash serialization

The two `sgf-writer.ts` stacks lead through `serializeActivePath` into `useNodePositionHashes.flush`. This is connected to the TreeWidget's explicit `watch(nodeList)` side effect: a genuine visible-node-set change requests missing node hashes; `requestHashFill` deduplicates cached/pending NodeIds, debounces, then serializes root-to-node paths and sends hash batches.

It is therefore not an arbitrary background stack. Loading a board and revealing previously hidden variation nodes can request hash fills. However, the CDP sampling profile has no wall-clock timestamps, and it spans fixture setup, warmup, measured cycles and teardown. It cannot say which phase generated these samples or whether the measured repeated toggles mostly hit the existing cache. This is a strong attribution lead, not a proven per-click cost.

#### Recursive visible-tree traversal

The `engine/tree.ts` `visit` stack is consistent with `filterToExpandedSubtree` traversing the visible graph during layout invalidation. In this fixture, the collapsed/expanded witnesses contain 302/332 visible nodes even though the full engine graph has 9,302 nodes. The traversal therefore concerns the visible projection, not a walk of all 9,302 nodes. Its sampled weight is smaller than the root, hydration or hash-fill groups; no separate wall-time cost is established.

### Firefox Gecko JS allocations

The analyzer admits only the five measured repetition windows:

| Sample | Window duration | Allocation records | Estimated sampled bytes |
| --- | ---: | ---: | ---: |
| sample-1 | 1,466.268 ms | 9,704 | 565.35 KiB |
| sample-2 | 1,467.356 ms | 9,623 | 709.13 KiB |
| sample-3 | 1,500.331 ms | 9,736 | 574.77 KiB |
| sample-4 | 1,566.929 ms | 9,883 | 576.45 KiB |
| sample-5 | 1,517.166 ms | 9,618 | 561.87 KiB |
| **Total** | — | **48,564** | **2.92 MiB** |

The allocation records are reported on Web Content / GeckoMain (48,563 records) plus one Parent Process record. The selected-scope allocations are estimated Gecko byte weights, not exact totals or object lifetimes.

| Allocation class | Records | Estimated sampled bytes |
| --- | ---: | ---: |
| Object | 40,736 | 2.24 MiB |
| Array | 2,884 | 404.81 KiB |
| Call | 1,500 | 88.27 KiB |
| LexicalEnvironment | 1,087 | 83.37 KiB |
| Function | 936 | 51.28 KiB |
| Array Iterator | 688 | 37.63 KiB |
| DOMRect | 323 | 12.62 KiB |
| Comment | 183 | 7.15 KiB |

47,597 records (2.86 MiB) were classified as nursery allocations at allocation time; 967 records (62.88 KiB) were non-nursery at allocation. This is consistent with high short-lived allocation churn, but does **not** establish that the objects survived or were reclaimed by a particular collection.

The leading measured-window stack groups add evidence beyond the root lookup:

| Measured-window stack group | Records | Estimated sampled bytes | Share |
| --- | ---: | ---: | ---: |
| Vue `track/get` → `Object.values` → `useTreeLayout` | 9,014 | 492.95 KiB | 16.50% |
| Vue reactivity → `TreeWidget.vue` `nodeList` projection | 3,420 | 187.03 KiB | 6.26% |
| Nested Vue `get` reads in the `nodeList` projection | 2,422 | 132.45 KiB | 4.43% |
| `TreeWidget.vue` edge projection / reactive iteration (leading groups) | 1,188; 1,435; 611; 608; 593; 292 | 231.38 KiB combined | 7.75% |
| TreeWidget/Vue vnode, render-list and patch paths (leading groups) | 293; 277; 310; 103; 89; 279; 615 | 246.05 KiB combined | 8.24% |

The grouped rows sum distinct full-stack groups from the report's top-20 ranking; they are sampled allocation weights, not time or per-call cost. The profile repeatedly attributes allocation to:

- `TreeWidget.vue::nodeList`: allocate a fresh item array and one item object per laid-out node; read node state, parent/branch state, and several annotation/analysis flags; query `isBranchExpanded` for mainline children at variation forks.
- `TreeWidget.vue::edges`: allocate a fresh result array and edge object/string records while iterating visible positions and their children.
- Vue rendering: `_sfc_render`, `renderList`, vnode/comment construction, and keyed patch paths for the rendered nodes/edges.

These are real application paths in the measured repetitions, unlike the harness-only `getBoundingClientRect` path. Per-item `v-memo` can reduce DOM patching for unchanged items, but does not remove construction of the computed `nodeList`/`edges` projections or all render bookkeeping when layout/visibility changes. This makes the projection/render pipeline a separate SPA performance lead from the #757 root-identity boundary.

The largest sample-weight window is sample-2 (709.13 KiB), but the longest measured window is sample-4 (1,566.929 ms, 576.45 KiB). Allocation weight alone therefore does not monotonically explain the window-duration variation.

## Retained-memory observations

These are separate measurement surfaces and **must not be compared as equivalent browser retained-heap deltas**.

**Chromium V8 isolate after forced GC**

| Counter | Baseline | Post-scenario | Delta |
| --- | ---: | ---: | ---: |
| V8 used size | 12,141,496 B | 13,888,100 B | +1,746,604 B |
| V8 total size | 12,828,672 B | 14,667,776 B | +1,839,104 B |
| Embedder heap used | 3,395,328 B | 3,511,376 B | +116,048 B |
| Backing storage | 31,487,413 B | 31,487,971 B | +558 B |

The V8 used-size increase is approximately 1.67 MiB after the capture driver's forced collection. It is an aggregate V8-isolate counter, not a source-attributed retained-object profile and not proof of a leak.

**Firefox about:memory after global heap minimization**

| Measurement | Baseline | Post-scenario | Delta |
| --- | ---: | ---: | ---: |
| All explicit process trees | 567.87 MiB | 1,012.46 MiB | +444.59 MiB |
| window-objects | 29.81 MiB | 30.08 MiB | +276.48 KiB |
| top(app origin) | 16.68 MiB | 16.89 MiB | +215.04 KiB |

The app-origin delta is approximately 215 KiB, with display-rounding quantization inherited from the about:memory text values. The large explicit-process-tree increase is not attributable to the SPA. The report exports the app-origin subtree, but does not provide a complete before/after breakdown of every descendant suitable for assigning the delta to individual components.

Chromium's V8 isolate counter and Firefox's app-origin subtree do not share the same boundary or minimization operation. Do not rank the browsers by these absolute deltas, and do not subtract sampled allocation weights from retained bytes.

## Capture and profiler overhead

The capture's measured execution is not an uninstrumented production run.

- The tree scenario's `runExpansionCycles` calls `readDomWitness` after every expand and collapse. `readDomWitness` enumerates visible SVG node circles; `screenPoint` calls `getBoundingClientRect` for each. Across 50 expand/collapse cycles, this is repeated O(visible nodes × witness count) DOM geometry work.
- The c5 Chromium CPU profiles identify `getBoundingClientRect` in the leading sampled frames, but its source owner is `treeScreenWitness.ts`, the harness. It must not be reported as a production TreeWidget hotspot.
- Firefox's allocation classes include 323 `DOMRect` records (12.62 KiB), consistent with the geometry-witness instrumentation. This is small in allocation weight, but it reinforces the need to keep harness work separate.
- The memory profiles add browser-native allocation sampling and collection/report operations. Firefox's about:memory reporter opens a separate privileged tab in the same process and performs global heap minimization; Chromium records V8 isolate counters after forced GC.
- `measureSgfLoadPhase` and User Timing instrumentation are part of the profiled workload. Their marks/observer calls are not production-path costs when the observer is absent.

The DOM witness is valuable because it proves the browser actually rendered the expected tree. Its cost is nevertheless part of the instrumented capture, not of the application interaction being diagnosed. Any follow-up should preserve the witness but keep its samples out of production-source attribution.

## Source-level disposition and follow-up

| Finding | Evidence status | Ownership / disposition |
| --- | --- | --- |
| Root identity dropped at App → TreeWidget boundary, followed by `Object.values(nodes)` in reactive layout effect | Confirmed in both browsers; present in c5 measured CPU windows and new Firefox allocation windows; Chromium allocation corroborates across whole scenario | Already generalized and ledgered by [#757](https://github.com/KodBena/LengYue/issues/757). Do not duplicate or re-open as a new issue. The type/contract answer and operational lapse are owned there. |
| TreeWidget node-list projection, edge projection and Vue render/patch allocation | Confirmed in Firefox measured-window allocation stacks | Preserve as a distinct application-owned lead. Inspect existing `node-edge-projection` User Timing evidence and the invalidation/consumer graph before proposing a change. No material end-to-end win is established yet. |
| SGF hydration / `validateMove` allocation | Confirmed in Chromium whole-scenario profile; occurs while `withFixture` loads the variation-rich SGF, before measured toggle windows | Relevant to large-SGF load performance, not the expand/collapse interaction cost. Consult existing SGF-load phase evidence / #670 before creating another work item. |
| Node-position hash serialization via `useNodePositionHashes.flush` | Confirmed in Chromium whole-scenario allocation stack; triggered by TreeWidget's visible-`nodeList` watch and hash-fill request path | Relevant candidate. Exact phase attribution is unavailable because CDP samples have no timestamps. Check existing hash-fill phase timings/cache behavior before deciding whether separate work is warranted. |
| Recursive visible-subtree visit/layout work | Present in Chromium allocation profile; visible graph has 302/332 nodes | Relevant layout path, but the current profile does not establish a disproportionate wall-time cost. Keep in the same measurement context as node/edge projection. |
| `getBoundingClientRect` / DOMRect geometry | Prominent in c5 Chromium CPU samples; capture code locates it in `treeScreenWitness`; Firefox records DOMRect allocation samples | Harness cost, not a production optimization target. Retain the witness; separate its cost from application work. |
| Firefox GC/CC activity | c5 workload-window evidence ties active slices to the Firefox slow tail; the new memory capture also records measured-window GC/CC activity | Runtime pressure is material to the Firefox tail. The current evidence does not attribute specific collections to one application allocation owner or explain the median phase delta. |
| Retained heap / leak | Chromium +1.67 MiB V8-isolate used size; Firefox +215 KiB app-origin about:memory after different minimization | Observation only. No leak or retained-object ownership claim. |

### Recommended order of work

1. **Complete #757 on its own contract.** Carry the owner-held root identity with the node graph through the consumer boundary, validate the rooted-graph relationship, and remove rediscovery. Its c5 baseline already contains the relevant CPU evidence. This report adds cross-browser allocation corroboration; it does not change #757's scope.
2. **Use existing observer data to quantify TreeWidget projections.** `nodeList` and `edges` already declare the `node-edge-projection` phase. Establish the share/duration of that phase in the admitted windows and distinguish computed projection from Vue render/patch before considering a structural change.
3. **Inspect node-position hash-fill attribution.** The existing observer distinguishes debounce, flush and delayed fill. Reconcile those phase records with the `nodeList` watch and the CDP serialization stacks. Do not infer per-cycle timing from CDP samples.
4. **Keep SGF hydration as a separate load-path question.** The Chromium profile shows large allocation during fixture loading. Use existing `full-graph-hydration` / `validateMove` evidence and #670's SGF measurement context before deciding whether another issue or measurement is needed.
5. **Re-measure after material changes against the admitted c5 workload.** Keep browser version, fixture, viewport, presentation mode, workload witnesses and capture settings controlled. Report both the uninstrumented user-facing symptom and the instrumentation's own overhead; do not claim a win from allocation weights or asymptotic complexity alone.

No broad recapture campaign, GC tuning, memory rewrite or production change is justified by the retained-heap deltas alone. The goal is to preserve the discriminating evidence and use it to identify material application-owned costs, not to make the two engines' profiler outputs look alike.

## References

- [#745 — allocation, retention and GC pressure](https://github.com/KodBena/LengYue/issues/745)
- [#734 — parent Chrome/Firefox JS and rendering discrimination](https://github.com/KodBena/LengYue/issues/734)
- [#741 — capture-analysis admission and browser attribution](https://github.com/KodBena/LengYue/issues/741)
- [#744 — admitted c5 CPU source attribution](https://github.com/KodBena/LengYue/issues/744)
- [#757 — canonical rooted-graph contract GDC](https://github.com/KodBena/LengYue/issues/757)
- [PR #758 — Gecko workload-window GC duration analysis](https://github.com/KodBena/LengYue/pull/758)
- [PR #759 — opt-in allocation/retention capture](https://github.com/KodBena/LengYue/pull/759)
- [PR #760 — Firefox offline analyzer](https://github.com/KodBena/LengYue/pull/760)
- [Firefox analysis Markdown](../../frontend/ephemera/issue-745-firefox-analysis.md)
- [Firefox analysis JSON](../../frontend/ephemera/issue-745-firefox-analysis.json)
- [Chromium structured output](../../frontend/ephemera/745_1_out.json)
- [c5 GC pressure report](issue-745-memory-pressure-evidence-2026-12-28.md)
- [#744 CPU diagnosis](investigation-chrome-firefox-tree-expansion-2026-12-28.md)

License: Public Domain (The Unlicense).
