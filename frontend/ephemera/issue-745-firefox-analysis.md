# Issue #745 Firefox allocation and retained-memory analysis

## Capture admission

- Browser: Firefox 162.0.1
- Scenario: tree-expand-collapse
- App origin: http://localhost:5173
- Isolation: admitted; 17 stubbed API requests, 1 app HMR WebSocket(s), 0 refused external reads.
- Privileged memory-report channel: same-process WebDriver BiDi over loopback.

### Raw input provenance

| Artifact | Bytes | SHA-256 |
| --- | --- | --- |
| profile | 82310302 | f3bd0a397f9fa7c5a927b6ff16709ffe672e6ce8216c39e4f12fe6b971b1413f |
| memorySidecar | 103312 | 52a113fd547e36b3292de92e79a6cb84e21958b242fd723640893d0c22e9576f |
| isolationAudit | 7799 | ad27fb9b4567853c4f925173531cc0b6dbef4411c099222b1911730f5d1cb06b |

The raw profile and raw about:memory text are not included in this report.

## Workload window

- Allocation scope: measured repetitions only
- Scenario envelope status: unavailable; Scenario envelope requires exactly one start and one end mark; found 0 start(s) and 1 end(s).
- Root-relative interval: unavailable
- Envelope duration: unavailable
- Expected measured repetitions (isolation audit): 5
- Measured per-repetition window admission: admitted
- Gecko User Timing decode: admitted

### Allocation samples per measured repetition

| Sample | Duration (ms) | Allocation records | Estimated sampled bytes |
| --- | --- | --- | --- |
| sample-1 | 1466.268 | 9704 | 565.35 KiB |
| sample-2 | 1467.356 | 9623 | 709.13 KiB |
| sample-3 | 1500.331 | 9736 | 574.77 KiB |
| sample-4 | 1566.929 | 9883 | 576.45 KiB |
| sample-5 | 1517.166 | 9618 | 561.87 KiB |

## JS allocation samples

Allocation classification, nursery totals, stack rankings, and process/thread breakdowns use the selected scope: measured repetitions only.

| Scope | Records | Estimated sampled byte weight |
| --- | --- | --- |
| Entire Gecko profile | 76368 | 4.56 MiB |
| Full scenario envelope | unavailable | unavailable |
| Selected allocation scope (measured repetitions only) | 48564 | 2.92 MiB |
| Measured repetitions | 48564 | 2.92 MiB |
| Scenario outside measured windows | unavailable | unavailable |
| Before scenario | unavailable | excluded |
| After scenario | unavailable | excluded |

| Allocation classification | Records | Estimated sampled byte weight |
| --- | --- | --- |
| Nursery at allocation | 47597 | 2.86 MiB |
| Non-nursery at allocation | 967 | 62.88 KiB |

### Top allocation classes (measured repetitions only)

| Class | Records | Estimated sampled bytes |
| --- | --- | --- |
| Object | 40736 | 2.24 MiB |
| Array | 2884 | 404.81 KiB |
| Call | 1500 | 88.27 KiB |
| LexicalEnvironment | 1087 | 83.37 KiB |
| Function | 936 | 51.28 KiB |
| Array Iterator | 688 | 37.63 KiB |
| DOMRect | 323 | 12.62 KiB |
| Comment | 183 | 7.15 KiB |
| Set | 18 | 2.11 KiB |
| Set Iterator | 25 | 1.76 KiB |
| Map | 10 | 1.17 KiB |
| PerformanceMark | 25 | 1000 B |
| RegExp | 15 | 840 B |
| CSSStyleProperties | 19 | 760 B |
| SVGCircleElement | 19 | 760 B |
| SVGGElement | 19 | 760 B |
| SVGPathElement | 17 | 680 B |
| Proxy | 12 | 672 B |
| Promise | 8 | 576 B |
| PromiseDebugInfo | 8 | 576 B |

### Top allocation types

| Type | Records | Estimated sampled bytes |
| --- | --- | --- |
| JSObject | 48564 | 2.92 MiB |

### Top allocation stacks

- 9014 records; 492.95 KiB: 0x7ff1a66a44e2 ← 0x7ff1a7419afa ← 0x7ff1a7405025 ← 0x7ff1a6cca127 ← 0x7ff1a73cad00 ← 0x3c43c39def0f ← 0x3c43c3b7d0ce ← track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:824:15)[422] ← get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1104:5)[422] ← 0x7ff1a73b9589 ← js::RunScript ← 0x7ff1a73b9ab9 ← 0x7ff1a73ba001 ← 0x7ff1a73a9c5c ← 0x7ff1a73a2fae ← 0x7ff1a6cc3e3b ← Object.values ← 0x3c43c39f18ef ← useTreeLayout/</prepared< (http://localhost:5173/src/composables/forest/useTreeLayout.ts:40:76)[510] ← measureSgfLoadPhase (http://localhost:5173/src/engine/sgf-load-observer.ts:27:36)[485] ← useTreeLayout/< (http://localhost:5173/src/composables/forest/useTreeLayout.ts:33:14)[510] ← callWithErrorHandling (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:171:31)[402] ← callWithAsyncErrorHandling (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:178:36)[402] ← doWatch/baseWatchOptions.call (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:747:26)[402] ← getter (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1744:17)[422] ← run (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:496:5)[422] ← job (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1788:14)[422] ← callWithErrorHandling (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:171:31)[402] ← flushJobs (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:339:19)[402] ← 0x7ff1a73b9589 ← js::RunScript ← 0x7ff1a73b9ab9 ← 0x7ff1a73ba001 ← 0x7ff1a6cde788 ← 0x7ff1a6cdeafd ← 0x7ff1a2b26257 ← promise callback ← 0x7ff1a2b24976 ← 0x7ff1a4625c94 ← 0x7ff1a621f7f1 ← 0x7ff1a621fbf9 ← Update the rendering Animation and video frame callbacks ← 0x7ff1a621e845 ← RefreshDriver tick ← 0x7ff1a62251e2 ← 0x7ff1a62250bc ← 0x7ff1a6224fe9 ← 0x7ff1a6224990 ← 0x7ff1a62242b6 ← 0x7ff1a5a04451 ← 0x7ff1a5b34d2c ← PVsync::Msg_Notify ← 0x7ff1a2c972e7 ← 0x7ff1a2c6b7aa ← 0x7ff1a2c6abcf ← 0x7ff1a2c6af74 ← 0x7ff1a2c6b36f ← 0x7ff1a2bc93ce ← 0x7ff1a2bc4157 ← 0x7ff1a2bc2607 ← 0x7ff1a2bc27f8 ← 0x7ff1a2bc8c32 ← 0x7ff1a2bd7d81 ← 0x7ff1a2bdb37a ← 0x7ff1a2c6dfbd ← 0x7ff1a2c23d77 ← 0x7ff1a5f289a6 ← 0x7ff1a5fe54ab ← 0x7ff1a6b0a0ab ← 0x7ff1a2c23d77 ← XRE_InitChildProcess ← 0x5644e120f301 ← 0x7ff1b522b33e ← 0x7ff1b522b46b ← 0x5644e120f059 ← (root)
- 3420 records; 187.03 KiB: 0x7ff1a66a44e2 ← 0x7ff1a7419afa ← 0x7ff1a7405025 ← 0x7ff1a6cca127 ← 0x7ff1a73cad00 ← 0x3c43c39def0f ← 0x3c43c3b7d0ce ← track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:824:15)[422] ← get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1104:5)[422] ← setup/nodeList</</< (http://localhost:5173/src/components/tree/TreeWidget.vue:428:35)[97] ← forEach (self-hosted:2366:20)[116] ← setup/nodeList</< (http://localhost:5173/src/components/tree/TreeWidget.vue:420:102)[97] ← measureSgfLoadPhase (http://localhost:5173/src/engine/sgf-load-observer.ts:27:36)[485] ← setup/nodeList< (http://localhost:5173/src/components/tree/TreeWidget.vue:420:29)[97] ← refreshComputed (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:615:25)[422] ← isDirty (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:610:17)[422] ← get dirty (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:535:11)[422] ← job (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1788:14)[422] ← callWithErrorHandling (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:171:31)[402] ← flushJobs (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:339:19)[402] ← 0x7ff1a73b9589 ← js::RunScript ← 0x7ff1a73b9ab9 ← 0x7ff1a73ba001 ← 0x7ff1a6cde788 ← 0x7ff1a6cdeafd ← 0x7ff1a2b26257 ← promise callback ← 0x7ff1a2b24976 ← 0x7ff1a4625c94 ← 0x7ff1a621f7f1 ← 0x7ff1a621fbf9 ← Update the rendering Animation and video frame callbacks ← 0x7ff1a621e845 ← RefreshDriver tick ← 0x7ff1a62251e2 ← 0x7ff1a62250bc ← 0x7ff1a6224fe9 ← 0x7ff1a6224990 ← 0x7ff1a62242b6 ← 0x7ff1a5a04451 ← 0x7ff1a5b34d2c ← PVsync::Msg_Notify ← 0x7ff1a2c972e7 ← 0x7ff1a2c6b7aa ← 0x7ff1a2c6abcf ← 0x7ff1a2c6af74 ← 0x7ff1a2c6b36f ← 0x7ff1a2bc93ce ← 0x7ff1a2bc4157 ← 0x7ff1a2bc2607 ← 0x7ff1a2bc27f8 ← 0x7ff1a2bc8c32 ← 0x7ff1a2bd7d81 ← 0x7ff1a2bdb37a ← 0x7ff1a2c6dfbd ← 0x7ff1a2c23d77 ← 0x7ff1a5f289a6 ← 0x7ff1a5fe54ab ← 0x7ff1a6b0a0ab ← 0x7ff1a2c23d77 ← XRE_InitChildProcess ← 0x5644e120f301 ← 0x7ff1b522b33e ← 0x7ff1b522b46b ← 0x5644e120f059 ← (root)
- 2422 records; 132.45 KiB: 0x7ff1a66a44e2 ← 0x7ff1a7419afa ← 0x7ff1a7405025 ← 0x7ff1a6cca127 ← 0x7ff1a73cad00 ← 0x3c43c39def0f ← 0x3c43c3b7d0ce ← track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:824:15)[422] ← get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1104:5)[422] ← 0x7ff1a73b9589 ← js::RunScript ← 0x7ff1a73b9ab9 ← 0x7ff1a73ba001 ← 0x7ff1a73a9c5c ← 0x7ff1a73a2fae ← 0x7ff1a73140fd ← 0x3c43c39de392 ← get (self-hosted:2876:21)[116] ← get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1104:5)[422] ← 0x7ff1a73b9589 ← js::RunScript ← 0x7ff1a73b9ab9 ← 0x7ff1a73ba001 ← 0x7ff1a73a9c5c ← 0x7ff1a73a326c ← 0x3c43c39df3ee ← setup/nodeList</</< (http://localhost:5173/src/components/tree/TreeWidget.vue:428:35)[97] ← forEach (self-hosted:2366:20)[116] ← setup/nodeList</< (http://localhost:5173/src/components/tree/TreeWidget.vue:420:102)[97] ← measureSgfLoadPhase (http://localhost:5173/src/engine/sgf-load-observer.ts:27:36)[485] ← setup/nodeList< (http://localhost:5173/src/components/tree/TreeWidget.vue:420:29)[97] ← refreshComputed (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:615:25)[422] ← isDirty (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:610:17)[422] ← get dirty (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:535:11)[422] ← job (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1788:14)[422] ← callWithErrorHandling (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:171:31)[402] ← flushJobs (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:339:19)[402] ← 0x7ff1a73b9589 ← js::RunScript ← 0x7ff1a73b9ab9 ← 0x7ff1a73ba001 ← 0x7ff1a6cde788 ← 0x7ff1a6cdeafd ← 0x7ff1a2b26257 ← promise callback ← 0x7ff1a2b24976 ← 0x7ff1a4625c94 ← 0x7ff1a621f7f1 ← 0x7ff1a621fbf9 ← Update the rendering Animation and video frame callbacks ← 0x7ff1a621e845 ← RefreshDriver tick ← 0x7ff1a62251e2 ← 0x7ff1a62250bc ← 0x7ff1a6224fe9 ← 0x7ff1a6224990 ← 0x7ff1a62242b6 ← 0x7ff1a5a04451 ← 0x7ff1a5b34d2c ← PVsync::Msg_Notify ← 0x7ff1a2c972e7 ← 0x7ff1a2c6b7aa ← 0x7ff1a2c6abcf ← 0x7ff1a2c6af74 ← 0x7ff1a2c6b36f ← 0x7ff1a2bc93ce ← 0x7ff1a2bc4157 ← 0x7ff1a2bc2607 ← 0x7ff1a2bc27f8 ← 0x7ff1a2bc8c32 ← 0x7ff1a2bd7d81 ← 0x7ff1a2bdb37a ← 0x7ff1a2c6dfbd ← 0x7ff1a2c23d77 ← 0x7ff1a5f289a6 ← 0x7ff1a5fe54ab ← 0x7ff1a6b0a0ab ← 0x7ff1a2c23d77 ← XRE_InitChildProcess ← 0x5644e120f301 ← 0x7ff1b522b33e ← 0x7ff1b522b46b ← 0x5644e120f059 ← (root)
- 1 records; 76.01 KiB: 0x7ff1a66a44e2 ← 0x7ff1a7419afa ← 0x7ff1a7405025 ← 0x7ff1a7405c8a ← 0x7ff1a6c5801f ← 0x7ff1a6cbd9ef ← 0x7ff1a6ce01af ← Reflect.ownKeys ← 0x3c43c3c0de4a ← ownKeys (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1175:9)[422] ← 0x7ff1a73b9589 ← js::RunScript ← 0x7ff1a73b9ab9 ← 0x7ff1a73ba001 ← 0x7ff1a73a7e43 ← 0x7ff1a73a1e85 ← 0x7ff1a750fa15 ← 0x7ff1a750f5e7 ← 0x7ff1a750fd92 ← 0x7ff1a6cc3a6d ← Object.values ← 0x3c43c39f18ef ← useTreeLayout/</prepared< (http://localhost:5173/src/composables/forest/useTreeLayout.ts:40:76)[510] ← measureSgfLoadPhase (http://localhost:5173/src/engine/sgf-load-observer.ts:27:36)[485] ← useTreeLayout/< (http://localhost:5173/src/composables/forest/useTreeLayout.ts:33:14)[510] ← callWithErrorHandling (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:171:31)[402] ← callWithAsyncErrorHandling (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:178:36)[402] ← doWatch/baseWatchOptions.call (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:747:26)[402] ← getter (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1744:17)[422] ← run (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:496:5)[422] ← job (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1788:14)[422] ← callWithErrorHandling (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:171:31)[402] ← flushJobs (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:339:19)[402] ← 0x7ff1a73b9589 ← js::RunScript ← 0x7ff1a73b9ab9 ← 0x7ff1a73ba001 ← 0x7ff1a6cde788 ← 0x7ff1a6cdeafd ← 0x7ff1a2b26257 ← promise callback ← 0x7ff1a2b24976 ← 0x7ff1a4625c94 ← 0x7ff1a621f7f1 ← 0x7ff1a621fbf9 ← Update the rendering Animation and video frame callbacks ← 0x7ff1a621e845 ← RefreshDriver tick ← 0x7ff1a62251e2 ← 0x7ff1a62250bc ← 0x7ff1a6224fe9 ← 0x7ff1a6224990 ← 0x7ff1a62242b6 ← 0x7ff1a5a04451 ← 0x7ff1a5b34d2c ← PVsync::Msg_Notify ← 0x7ff1a2c972e7 ← 0x7ff1a2c6b7aa ← 0x7ff1a2c6abcf ← 0x7ff1a2c6af74 ← 0x7ff1a2c6b36f ← 0x7ff1a2bc93ce ← 0x7ff1a2bc4157 ← 0x7ff1a2bc2607 ← 0x7ff1a2bc27f8 ← 0x7ff1a2bc8c32 ← 0x7ff1a2bd7d81 ← 0x7ff1a2bdb37a ← 0x7ff1a2c6dfbd ← 0x7ff1a2c23d77 ← 0x7ff1a5f289a6 ← 0x7ff1a5fe54ab ← 0x7ff1a6b0a0ab ← 0x7ff1a2c23d77 ← XRE_InitChildProcess ← 0x5644e120f301 ← 0x7ff1b522b33e ← 0x7ff1b522b46b ← 0x5644e120f059 ← (root)
- 1 records; 76.01 KiB: 0x7ff1a66a44e2 ← 0x7ff1a7419afa ← 0x7ff1a7405025 ← 0x7ff1a7405c8a ← 0x7ff1a6c5893b ← 0x7ff1a6cc3f11 ← Object.values ← 0x3c43c39f18ef ← 0x3c43c39e4e36 ← useTreeLayout/</prepared< (http://localhost:5173/src/composables/forest/useTreeLayout.ts:40:76)[510] ← measureSgfLoadPhase (http://localhost:5173/src/engine/sgf-load-observer.ts:27:36)[485] ← useTreeLayout/< (http://localhost:5173/src/composables/forest/useTreeLayout.ts:33:14)[510] ← callWithErrorHandling (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:171:31)[402] ← callWithAsyncErrorHandling (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:178:36)[402] ← doWatch/baseWatchOptions.call (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:747:26)[402] ← getter (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1744:17)[422] ← run (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:496:5)[422] ← job (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1788:14)[422] ← callWithErrorHandling (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:171:31)[402] ← flushJobs (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:339:19)[402] ← 0x7ff1a73b9589 ← js::RunScript ← 0x7ff1a73b9ab9 ← 0x7ff1a73ba001 ← 0x7ff1a6cde788 ← 0x7ff1a6cdeafd ← 0x7ff1a2b26257 ← promise callback ← 0x7ff1a2b24976 ← 0x7ff1a4625c94 ← 0x7ff1a621f7f1 ← 0x7ff1a621fbf9 ← Update the rendering Animation and video frame callbacks ← 0x7ff1a621e845 ← RefreshDriver tick ← 0x7ff1a62251e2 ← 0x7ff1a62250bc ← 0x7ff1a6224fe9 ← 0x7ff1a6224990 ← 0x7ff1a62242b6 ← 0x7ff1a5a04451 ← 0x7ff1a5b34d2c ← PVsync::Msg_Notify ← 0x7ff1a2c972e7 ← 0x7ff1a2c6b7aa ← 0x7ff1a2c6abcf ← 0x7ff1a2c6af74 ← 0x7ff1a2c6b36f ← 0x7ff1a2bc93ce ← 0x7ff1a2bc4157 ← 0x7ff1a2bc2607 ← 0x7ff1a2bc27f8 ← 0x7ff1a2bc8c32 ← 0x7ff1a2bd7d81 ← 0x7ff1a2bdb37a ← 0x7ff1a2c6dfbd ← 0x7ff1a2c23d77 ← 0x7ff1a5f289a6 ← 0x7ff1a5fe54ab ← 0x7ff1a6b0a0ab ← 0x7ff1a2c23d77 ← XRE_InitChildProcess ← 0x5644e120f301 ← 0x7ff1b522b33e ← 0x7ff1b522b46b ← 0x5644e120f059 ← (root)
- 293 records; 75.54 KiB: 0x7ff1a66a44e2 ← 0x7ff1a7419afa ← 0x7ff1a7405025 ← 0x7ff1a6cca127 ← 0x7ff1a73cad00 ← 0x3c43c39def0f ← 0x3c43c3c4f235 ← createBaseVNode (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:5067:25)[402] ← createElementBlock (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:5030:28)[402] ← _sfc_render/< (http://localhost:5173/src/components/tree/TreeWidget.vue:648:32)[97] ← renderList (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:2331:20)[402] ← _sfc_render (http://localhost:5173/src/components/tree/TreeWidget.vue:634:21)[97] ← renderComponentRoot (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:3234:29)[402] ← componentUpdateFn (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:4096:29)[402] ← run (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:496:5)[422] ← runIfDirty (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:532:12)[422] ← callWithErrorHandling (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:171:31)[402] ← flushJobs (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:339:19)[402] ← 0x7ff1a73b9589 ← js::RunScript ← 0x7ff1a73b9ab9 ← 0x7ff1a73ba001 ← 0x7ff1a6cde788 ← 0x7ff1a6cdeafd ← 0x7ff1a2b26257 ← promise callback ← 0x7ff1a2b24976 ← 0x7ff1a4625c94 ← 0x7ff1a621f7f1 ← 0x7ff1a621fbf9 ← Update the rendering Animation and video frame callbacks ← 0x7ff1a621e845 ← RefreshDriver tick ← 0x7ff1a62251e2 ← 0x7ff1a62250bc ← 0x7ff1a6224fe9 ← 0x7ff1a6224990 ← 0x7ff1a62242b6 ← 0x7ff1a5a04451 ← 0x7ff1a5b34d2c ← PVsync::Msg_Notify ← 0x7ff1a2c972e7 ← 0x7ff1a2c6b7aa ← 0x7ff1a2c6abcf ← 0x7ff1a2c6af74 ← 0x7ff1a2c6b36f ← 0x7ff1a2bc93ce ← 0x7ff1a2bc4157 ← 0x7ff1a2bc2607 ← 0x7ff1a2bc27f8 ← 0x7ff1a2bc8c32 ← 0x7ff1a2bd7d81 ← 0x7ff1a2bdb37a ← 0x7ff1a2c6dfbd ← 0x7ff1a2c23d77 ← 0x7ff1a5f289a6 ← 0x7ff1a5fe54ab ← 0x7ff1a6b0a0ab ← 0x7ff1a2c23d77 ← XRE_InitChildProcess ← 0x5644e120f301 ← 0x7ff1b522b33e ← 0x7ff1b522b46b ← 0x5644e120f059 ← (root)
- 1188 records; 64.97 KiB: 0x7ff1a66a44e2 ← 0x7ff1a7419afa ← 0x7ff1a7405025 ← 0x7ff1a6cca127 ← 0x7ff1a73cad00 ← 0x3c43c39def0f ← 0x3c43c3cfb4db ← get value (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1457:11)[422] ← setup/edges</</< (http://localhost:5173/src/components/tree/TreeWidget.vue:486:35)[97] ← forEach (self-hosted:2366:20)[116] ← setup/edges</< (http://localhost:5173/src/components/tree/TreeWidget.vue:484:99)[97] ← measureSgfLoadPhase (http://localhost:5173/src/engine/sgf-load-observer.ts:27:36)[485] ← setup/edges< (http://localhost:5173/src/components/tree/TreeWidget.vue:484:26)[97] ← refreshComputed (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:615:25)[422] ← get value (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1640:11)[422] ← unref (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1490:15)[422] ← get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1497:7)[422] ← _sfc_render (http://localhost:5173/src/components/tree/TreeWidget.vue:634:21)[97] ← renderComponentRoot (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:3234:29)[402] ← componentUpdateFn (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:4096:29)[402] ← run (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:496:5)[422] ← runIfDirty (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:532:12)[422] ← callWithErrorHandling (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:171:31)[402] ← flushJobs (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:339:19)[402] ← 0x7ff1a73b9589 ← js::RunScript ← 0x7ff1a73b9ab9 ← 0x7ff1a73ba001 ← 0x7ff1a6cde788 ← 0x7ff1a6cdeafd ← 0x7ff1a2b26257 ← promise callback ← 0x7ff1a2b24976 ← 0x7ff1a4625c94 ← 0x7ff1a621f7f1 ← 0x7ff1a621fbf9 ← Update the rendering Animation and video frame callbacks ← 0x7ff1a621e845 ← RefreshDriver tick ← 0x7ff1a62251e2 ← 0x7ff1a62250bc ← 0x7ff1a6224fe9 ← 0x7ff1a6224990 ← 0x7ff1a62242b6 ← 0x7ff1a5a04451 ← 0x7ff1a5b34d2c ← PVsync::Msg_Notify ← 0x7ff1a2c972e7 ← 0x7ff1a2c6b7aa ← 0x7ff1a2c6abcf ← 0x7ff1a2c6af74 ← 0x7ff1a2c6b36f ← 0x7ff1a2bc93ce ← 0x7ff1a2bc4157 ← 0x7ff1a2bc2607 ← 0x7ff1a2bc27f8 ← 0x7ff1a2bc8c32 ← 0x7ff1a2bd7d81 ← 0x7ff1a2bdb37a ← 0x7ff1a2c6dfbd ← 0x7ff1a2c23d77 ← 0x7ff1a5f289a6 ← 0x7ff1a5fe54ab ← 0x7ff1a6b0a0ab ← 0x7ff1a2c23d77 ← XRE_InitChildProcess ← 0x5644e120f301 ← 0x7ff1b522b33e ← 0x7ff1b522b46b ← 0x5644e120f059 ← (root)
- 1435 records; 56.05 KiB: 0x7ff1a66a44e2 ← 0x7ff1a7419afa ← 0x7ff1a7405025 ← 0x7ff1a6cca127 ← 0x7ff1a73cad00 ← 0x3c43c39def0f ← 0x3c43c3cfaec5 ← next (self-hosted:354:27)[116] ← iterator/wrapped.next (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1005:19)[422] ← setup/edges</</< (http://localhost:5173/src/components/tree/TreeWidget.vue:486:35)[97] ← forEach (self-hosted:2366:20)[116] ← setup/edges</< (http://localhost:5173/src/components/tree/TreeWidget.vue:484:99)[97] ← measureSgfLoadPhase (http://localhost:5173/src/engine/sgf-load-observer.ts:27:36)[485] ← setup/edges< (http://localhost:5173/src/components/tree/TreeWidget.vue:484:26)[97] ← refreshComputed (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:615:25)[422] ← get value (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1640:11)[422] ← unref (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1490:15)[422] ← get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1497:7)[422] ← _sfc_render (http://localhost:5173/src/components/tree/TreeWidget.vue:634:21)[97] ← renderComponentRoot (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:3234:29)[402] ← componentUpdateFn (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:4096:29)[402] ← run (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:496:5)[422] ← runIfDirty (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:532:12)[422] ← callWithErrorHandling (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:171:31)[402] ← flushJobs (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:339:19)[402] ← 0x7ff1a73b9589 ← js::RunScript ← 0x7ff1a73b9ab9 ← 0x7ff1a73ba001 ← 0x7ff1a6cde788 ← 0x7ff1a6cdeafd ← 0x7ff1a2b26257 ← promise callback ← 0x7ff1a2b24976 ← 0x7ff1a4625c94 ← 0x7ff1a621f7f1 ← 0x7ff1a621fbf9 ← Update the rendering Animation and video frame callbacks ← 0x7ff1a621e845 ← RefreshDriver tick ← 0x7ff1a62251e2 ← 0x7ff1a62250bc ← 0x7ff1a6224fe9 ← 0x7ff1a6224990 ← 0x7ff1a62242b6 ← 0x7ff1a5a04451 ← 0x7ff1a5b34d2c ← PVsync::Msg_Notify ← 0x7ff1a2c972e7 ← 0x7ff1a2c6b7aa ← 0x7ff1a2c6abcf ← 0x7ff1a2c6af74 ← 0x7ff1a2c6b36f ← 0x7ff1a2bc93ce ← 0x7ff1a2bc4157 ← 0x7ff1a2bc2607 ← 0x7ff1a2bc27f8 ← 0x7ff1a2bc8c32 ← 0x7ff1a2bd7d81 ← 0x7ff1a2bdb37a ← 0x7ff1a2c6dfbd ← 0x7ff1a2c23d77 ← 0x7ff1a5f289a6 ← 0x7ff1a5fe54ab ← 0x7ff1a6b0a0ab ← 0x7ff1a2c23d77 ← XRE_InitChildProcess ← 0x5644e120f301 ← 0x7ff1b522b33e ← 0x7ff1b522b46b ← 0x5644e120f059 ← (root)
- 857 records; 46.87 KiB: 0x7ff1a66a44e2 ← 0x7ff1a7419afa ← 0x7ff1a7405025 ← 0x7ff1a6cca127 ← 0x7ff1a73cad00 ← 0x3c43c39def0f ← 0x3c43c3b7d0ce ← track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:824:15)[422] ← get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1104:5)[422] ← isBranchExpanded (http://localhost:5173/src/composables/forest/useTreeExpansion.ts:25:27)[220] ← setup/nodeList</</< (http://localhost:5173/src/components/tree/TreeWidget.vue:428:35)[97] ← forEach (self-hosted:2366:20)[116] ← setup/nodeList</< (http://localhost:5173/src/components/tree/TreeWidget.vue:420:102)[97] ← measureSgfLoadPhase (http://localhost:5173/src/engine/sgf-load-observer.ts:27:36)[485] ← setup/nodeList< (http://localhost:5173/src/components/tree/TreeWidget.vue:420:29)[97] ← refreshComputed (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:615:25)[422] ← isDirty (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:610:17)[422] ← get dirty (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:535:11)[422] ← job (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1788:14)[422] ← callWithErrorHandling (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:171:31)[402] ← flushJobs (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:339:19)[402] ← 0x7ff1a73b9589 ← js::RunScript ← 0x7ff1a73b9ab9 ← 0x7ff1a73ba001 ← 0x7ff1a6cde788 ← 0x7ff1a6cdeafd ← 0x7ff1a2b26257 ← promise callback ← 0x7ff1a2b24976 ← 0x7ff1a4625c94 ← 0x7ff1a621f7f1 ← 0x7ff1a621fbf9 ← Update the rendering Animation and video frame callbacks ← 0x7ff1a621e845 ← RefreshDriver tick ← 0x7ff1a62251e2 ← 0x7ff1a62250bc ← 0x7ff1a6224fe9 ← 0x7ff1a6224990 ← 0x7ff1a62242b6 ← 0x7ff1a5a04451 ← 0x7ff1a5b34d2c ← PVsync::Msg_Notify ← 0x7ff1a2c972e7 ← 0x7ff1a2c6b7aa ← 0x7ff1a2c6abcf ← 0x7ff1a2c6af74 ← 0x7ff1a2c6b36f ← 0x7ff1a2bc93ce ← 0x7ff1a2bc4157 ← 0x7ff1a2bc2607 ← 0x7ff1a2bc27f8 ← 0x7ff1a2bc8c32 ← 0x7ff1a2bd7d81 ← 0x7ff1a2bdb37a ← 0x7ff1a2c6dfbd ← 0x7ff1a2c23d77 ← 0x7ff1a5f289a6 ← 0x7ff1a5fe54ab ← 0x7ff1a6b0a0ab ← 0x7ff1a2c23d77 ← XRE_InitChildProcess ← 0x5644e120f301 ← 0x7ff1b522b33e ← 0x7ff1b522b46b ← 0x5644e120f059 ← (root)
- 288 records; 42.75 KiB: 0x7ff1a66a44e2 ← 0x7ff1a7419afa ← 0x7ff1a7405025 ← 0x7ff1a6cca127 ← 0x7ff1a73cad00 ← 0x3c43c39def0f ← 0x3c43c3c5bce6 ← setup/nodeList</</< (http://localhost:5173/src/components/tree/TreeWidget.vue:428:35)[97] ← forEach (self-hosted:2366:20)[116] ← setup/nodeList</< (http://localhost:5173/src/components/tree/TreeWidget.vue:420:102)[97] ← measureSgfLoadPhase (http://localhost:5173/src/engine/sgf-load-observer.ts:27:36)[485] ← setup/nodeList< (http://localhost:5173/src/components/tree/TreeWidget.vue:420:29)[97] ← refreshComputed (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:615:25)[422] ← isDirty (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:610:17)[422] ← get dirty (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:535:11)[422] ← job (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1788:14)[422] ← callWithErrorHandling (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:171:31)[402] ← flushJobs (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:339:19)[402] ← 0x7ff1a73b9589 ← js::RunScript ← 0x7ff1a73b9ab9 ← 0x7ff1a73ba001 ← 0x7ff1a6cde788 ← 0x7ff1a6cdeafd ← 0x7ff1a2b26257 ← promise callback ← 0x7ff1a2b24976 ← 0x7ff1a4625c94 ← 0x7ff1a621f7f1 ← 0x7ff1a621fbf9 ← Update the rendering Animation and video frame callbacks ← 0x7ff1a621e845 ← RefreshDriver tick ← 0x7ff1a62251e2 ← 0x7ff1a62250bc ← 0x7ff1a6224fe9 ← 0x7ff1a6224990 ← 0x7ff1a62242b6 ← 0x7ff1a5a04451 ← 0x7ff1a5b34d2c ← PVsync::Msg_Notify ← 0x7ff1a2c972e7 ← 0x7ff1a2c6b7aa ← 0x7ff1a2c6abcf ← 0x7ff1a2c6af74 ← 0x7ff1a2c6b36f ← 0x7ff1a2bc93ce ← 0x7ff1a2bc4157 ← 0x7ff1a2bc2607 ← 0x7ff1a2bc27f8 ← 0x7ff1a2bc8c32 ← 0x7ff1a2bd7d81 ← 0x7ff1a2bdb37a ← 0x7ff1a2c6dfbd ← 0x7ff1a2c23d77 ← 0x7ff1a5f289a6 ← 0x7ff1a5fe54ab ← 0x7ff1a6b0a0ab ← 0x7ff1a2c23d77 ← XRE_InitChildProcess ← 0x5644e120f301 ← 0x7ff1b522b33e ← 0x7ff1b522b46b ← 0x5644e120f059 ← (root)
- 277 records; 41.12 KiB: 0x7ff1a66a44e2 ← 0x7ff1a7419afa ← 0x7ff1a7405025 ← 0x7ff1a7405c8a ← 0x7ff1a6c5801f ← 0x3c43c39dee2f ← 0x3c43c3c8a22d ← _sfc_render/< (http://localhost:5173/src/components/tree/TreeWidget.vue:673:35)[97] ← renderList (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:2331:20)[402] ← _sfc_render (http://localhost:5173/src/components/tree/TreeWidget.vue:634:21)[97] ← renderComponentRoot (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:3234:29)[402] ← componentUpdateFn (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:4096:29)[402] ← run (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:496:5)[422] ← runIfDirty (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:532:12)[422] ← callWithErrorHandling (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:171:31)[402] ← flushJobs (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:339:19)[402] ← 0x7ff1a73b9589 ← js::RunScript ← 0x7ff1a73b9ab9 ← 0x7ff1a73ba001 ← 0x7ff1a6cde788 ← 0x7ff1a6cdeafd ← 0x7ff1a2b26257 ← promise callback ← 0x7ff1a2b24976 ← 0x7ff1a4625c94 ← 0x7ff1a621f7f1 ← 0x7ff1a621fbf9 ← Update the rendering Animation and video frame callbacks ← 0x7ff1a621e845 ← RefreshDriver tick ← 0x7ff1a62251e2 ← 0x7ff1a62250bc ← 0x7ff1a6224fe9 ← 0x7ff1a6224990 ← 0x7ff1a62242b6 ← 0x7ff1a5a04451 ← 0x7ff1a5b34d2c ← PVsync::Msg_Notify ← 0x7ff1a2c972e7 ← 0x7ff1a2c6b7aa ← 0x7ff1a2c6abcf ← 0x7ff1a2c6af74 ← 0x7ff1a2c6b36f ← 0x7ff1a2bc93ce ← 0x7ff1a2bc4157 ← 0x7ff1a2bc2607 ← 0x7ff1a2bc27f8 ← 0x7ff1a2bc8c32 ← 0x7ff1a2bd7d81 ← 0x7ff1a2bdb37a ← 0x7ff1a2c6dfbd ← 0x7ff1a2c23d77 ← 0x7ff1a5f289a6 ← 0x7ff1a5fe54ab ← 0x7ff1a6b0a0ab ← 0x7ff1a2c23d77 ← XRE_InitChildProcess ← 0x5644e120f301 ← 0x7ff1b522b33e ← 0x7ff1b522b46b ← 0x5644e120f059 ← (root)
- 615 records; 33.63 KiB: 0x7ff1a66a44e2 ← 0x7ff1a7419afa ← 0x7ff1a7405025 ← 0x7ff1a6cca127 ← 0x7ff1a73cad00 ← 0x3c43c39def0f ← 0x3c43c3b7d0ce ← track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:824:15)[422] ← get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1104:5)[422] ← _sfc_render/< (http://localhost:5173/src/components/tree/TreeWidget.vue:673:35)[97] ← renderList (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:2331:20)[402] ← _sfc_render (http://localhost:5173/src/components/tree/TreeWidget.vue:634:21)[97] ← renderComponentRoot (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:3234:29)[402] ← componentUpdateFn (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:4096:29)[402] ← run (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:496:5)[422] ← runIfDirty (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:532:12)[422] ← callWithErrorHandling (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:171:31)[402] ← flushJobs (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:339:19)[402] ← 0x7ff1a73b9589 ← js::RunScript ← 0x7ff1a73b9ab9 ← 0x7ff1a73ba001 ← 0x7ff1a6cde788 ← 0x7ff1a6cdeafd ← 0x7ff1a2b26257 ← promise callback ← 0x7ff1a2b24976 ← 0x7ff1a4625c94 ← 0x7ff1a621f7f1 ← 0x7ff1a621fbf9 ← Update the rendering Animation and video frame callbacks ← 0x7ff1a621e845 ← RefreshDriver tick ← 0x7ff1a62251e2 ← 0x7ff1a62250bc ← 0x7ff1a6224fe9 ← 0x7ff1a6224990 ← 0x7ff1a62242b6 ← 0x7ff1a5a04451 ← 0x7ff1a5b34d2c ← PVsync::Msg_Notify ← 0x7ff1a2c972e7 ← 0x7ff1a2c6b7aa ← 0x7ff1a2c6abcf ← 0x7ff1a2c6af74 ← 0x7ff1a2c6b36f ← 0x7ff1a2bc93ce ← 0x7ff1a2bc4157 ← 0x7ff1a2bc2607 ← 0x7ff1a2bc27f8 ← 0x7ff1a2bc8c32 ← 0x7ff1a2bd7d81 ← 0x7ff1a2bdb37a ← 0x7ff1a2c6dfbd ← 0x7ff1a2c23d77 ← 0x7ff1a5f289a6 ← 0x7ff1a5fe54ab ← 0x7ff1a6b0a0ab ← 0x7ff1a2c23d77 ← XRE_InitChildProcess ← 0x5644e120f301 ← 0x7ff1b522b33e ← 0x7ff1b522b46b ← 0x5644e120f059 ← (root)
- 611 records; 33.41 KiB: 0x7ff1a66a44e2 ← 0x7ff1a7419afa ← 0x7ff1a7405025 ← 0x7ff1a6cca127 ← 0x7ff1a73cad00 ← 0x3c43c39def0f ← 0x3c43c3b7d0ce ← track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:824:15)[422] ← get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1104:5)[422] ← setup/edges</</< (http://localhost:5173/src/components/tree/TreeWidget.vue:486:35)[97] ← forEach (self-hosted:2366:20)[116] ← setup/edges</< (http://localhost:5173/src/components/tree/TreeWidget.vue:484:99)[97] ← measureSgfLoadPhase (http://localhost:5173/src/engine/sgf-load-observer.ts:27:36)[485] ← setup/edges< (http://localhost:5173/src/components/tree/TreeWidget.vue:484:26)[97] ← refreshComputed (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:615:25)[422] ← get value (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1640:11)[422] ← unref (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1490:15)[422] ← get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1497:7)[422] ← _sfc_render (http://localhost:5173/src/components/tree/TreeWidget.vue:634:21)[97] ← renderComponentRoot (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:3234:29)[402] ← componentUpdateFn (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:4096:29)[402] ← run (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:496:5)[422] ← runIfDirty (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:532:12)[422] ← callWithErrorHandling (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:171:31)[402] ← flushJobs (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:339:19)[402] ← 0x7ff1a73b9589 ← js::RunScript ← 0x7ff1a73b9ab9 ← 0x7ff1a73ba001 ← 0x7ff1a6cde788 ← 0x7ff1a6cdeafd ← 0x7ff1a2b26257 ← promise callback ← 0x7ff1a2b24976 ← 0x7ff1a4625c94 ← 0x7ff1a621f7f1 ← 0x7ff1a621fbf9 ← Update the rendering Animation and video frame callbacks ← 0x7ff1a621e845 ← RefreshDriver tick ← 0x7ff1a62251e2 ← 0x7ff1a62250bc ← 0x7ff1a6224fe9 ← 0x7ff1a6224990 ← 0x7ff1a62242b6 ← 0x7ff1a5a04451 ← 0x7ff1a5b34d2c ← PVsync::Msg_Notify ← 0x7ff1a2c972e7 ← 0x7ff1a2c6b7aa ← 0x7ff1a2c6abcf ← 0x7ff1a2c6af74 ← 0x7ff1a2c6b36f ← 0x7ff1a2bc93ce ← 0x7ff1a2bc4157 ← 0x7ff1a2bc2607 ← 0x7ff1a2bc27f8 ← 0x7ff1a2bc8c32 ← 0x7ff1a2bd7d81 ← 0x7ff1a2bdb37a ← 0x7ff1a2c6dfbd ← 0x7ff1a2c23d77 ← 0x7ff1a5f289a6 ← 0x7ff1a5fe54ab ← 0x7ff1a6b0a0ab ← 0x7ff1a2c23d77 ← XRE_InitChildProcess ← 0x5644e120f301 ← 0x7ff1b522b33e ← 0x7ff1b522b46b ← 0x5644e120f059 ← (root)
- 608 records; 33.25 KiB: 0x7ff1a66a44e2 ← 0x7ff1a7419afa ← 0x7ff1a7405025 ← 0x7ff1a6cca127 ← 0x7ff1a73cad00 ← 0x3c43c39def0f ← 0x3c43c3b7d0ce ← track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:824:15)[422] ← get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1104:5)[422] ← 0x7ff1a73b9589 ← js::RunScript ← 0x7ff1a73b9ab9 ← 0x7ff1a73ba001 ← 0x7ff1a73a9c5c ← 0x7ff1a73a2fae ← 0x7ff1a73140fd ← 0x3c43c39de392 ← get (self-hosted:2876:21)[116] ← get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1104:5)[422] ← 0x7ff1a73b9589 ← js::RunScript ← 0x7ff1a73b9ab9 ← 0x7ff1a73ba001 ← 0x7ff1a73a9c5c ← 0x7ff1a73a326c ← 0x3c43c39df3ee ← toPixels (http://localhost:5173/src/components/tree/TreeWidget.vue:342:20)[97] ← setup/edges</</< (http://localhost:5173/src/components/tree/TreeWidget.vue:486:35)[97] ← forEach (self-hosted:2366:20)[116] ← setup/edges</< (http://localhost:5173/src/components/tree/TreeWidget.vue:484:99)[97] ← measureSgfLoadPhase (http://localhost:5173/src/engine/sgf-load-observer.ts:27:36)[485] ← setup/edges< (http://localhost:5173/src/components/tree/TreeWidget.vue:484:26)[97] ← refreshComputed (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:615:25)[422] ← get value (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1640:11)[422] ← unref (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1490:15)[422] ← get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1497:7)[422] ← _sfc_render (http://localhost:5173/src/components/tree/TreeWidget.vue:634:21)[97] ← renderComponentRoot (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:3234:29)[402] ← componentUpdateFn (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:4096:29)[402] ← run (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:496:5)[422] ← runIfDirty (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:532:12)[422] ← callWithErrorHandling (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:171:31)[402] ← flushJobs (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:339:19)[402] ← 0x7ff1a73b9589 ← js::RunScript ← 0x7ff1a73b9ab9 ← 0x7ff1a73ba001 ← 0x7ff1a6cde788 ← 0x7ff1a6cdeafd ← 0x7ff1a2b26257 ← promise callback ← 0x7ff1a2b24976 ← 0x7ff1a4625c94 ← 0x7ff1a621f7f1 ← 0x7ff1a621fbf9 ← Update the rendering Animation and video frame callbacks ← 0x7ff1a621e845 ← RefreshDriver tick ← 0x7ff1a62251e2 ← 0x7ff1a62250bc ← 0x7ff1a6224fe9 ← 0x7ff1a6224990 ← 0x7ff1a62242b6 ← 0x7ff1a5a04451 ← 0x7ff1a5b34d2c ← PVsync::Msg_Notify ← 0x7ff1a2c972e7 ← 0x7ff1a2c6b7aa ← 0x7ff1a2c6abcf ← 0x7ff1a2c6af74 ← 0x7ff1a2c6b36f ← 0x7ff1a2bc93ce ← 0x7ff1a2bc4157 ← 0x7ff1a2bc2607 ← 0x7ff1a2bc27f8 ← 0x7ff1a2bc8c32 ← 0x7ff1a2bd7d81 ← 0x7ff1a2bdb37a ← 0x7ff1a2c6dfbd ← 0x7ff1a2c23d77 ← 0x7ff1a5f289a6 ← 0x7ff1a5fe54ab ← 0x7ff1a6b0a0ab ← 0x7ff1a2c23d77 ← XRE_InitChildProcess ← 0x5644e120f301 ← 0x7ff1b522b33e ← 0x7ff1b522b46b ← 0x5644e120f059 ← (root)
- 310 records; 26.64 KiB: 0x7ff1a66a44e2 ← 0x7ff1a7419afa ← 0x7ff1a7405025 ← 0x7ff1a7405c8a ← 0x7ff1a6c5801f ← 0x3c43c39dee2f ← 0x3c43c3c6c370 ← openBlock (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:5012:19)[402] ← _sfc_render/< (http://localhost:5173/src/components/tree/TreeWidget.vue:648:32)[97] ← renderList (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:2331:20)[402] ← _sfc_render (http://localhost:5173/src/components/tree/TreeWidget.vue:634:21)[97] ← renderComponentRoot (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:3234:29)[402] ← componentUpdateFn (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:4096:29)[402] ← run (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:496:5)[422] ← runIfDirty (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:532:12)[422] ← callWithErrorHandling (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:171:31)[402] ← flushJobs (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:339:19)[402] ← 0x7ff1a73b9589 ← js::RunScript ← 0x7ff1a73b9ab9 ← 0x7ff1a73ba001 ← 0x7ff1a6cde788 ← 0x7ff1a6cdeafd ← 0x7ff1a2b26257 ← promise callback ← 0x7ff1a2b24976 ← 0x7ff1a4625c94 ← 0x7ff1a621f7f1 ← 0x7ff1a621fbf9 ← Update the rendering Animation and video frame callbacks ← 0x7ff1a621e845 ← RefreshDriver tick ← 0x7ff1a62251e2 ← 0x7ff1a62250bc ← 0x7ff1a6224fe9 ← 0x7ff1a6224990 ← 0x7ff1a62242b6 ← 0x7ff1a5a04451 ← 0x7ff1a5b34d2c ← PVsync::Msg_Notify ← 0x7ff1a2c972e7 ← 0x7ff1a2c6b7aa ← 0x7ff1a2c6abcf ← 0x7ff1a2c6af74 ← 0x7ff1a2c6b36f ← 0x7ff1a2bc93ce ← 0x7ff1a2bc4157 ← 0x7ff1a2bc2607 ← 0x7ff1a2bc27f8 ← 0x7ff1a2bc8c32 ← 0x7ff1a2bd7d81 ← 0x7ff1a2bdb37a ← 0x7ff1a2c6dfbd ← 0x7ff1a2c23d77 ← 0x7ff1a5f289a6 ← 0x7ff1a5fe54ab ← 0x7ff1a6b0a0ab ← 0x7ff1a2c23d77 ← XRE_InitChildProcess ← 0x5644e120f301 ← 0x7ff1b522b33e ← 0x7ff1b522b46b ← 0x5644e120f059 ← (root)
- 103 records; 26.55 KiB: 0x7ff1a66a44e2 ← 0x7ff1a7419afa ← 0x7ff1a7405025 ← 0x7ff1a6cca127 ← 0x7ff1a73cad00 ← 0x3c43c39def0f ← 0x3c43c3c4f235 ← createBaseVNode (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:5067:25)[402] ← _createVNode (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:5115:22)[402] ← createVNodeWithArgsTransform (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:5054:36)[402] ← createBlock (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:5033:21)[402] ← createCommentVNode (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:5205:28)[402] ← _sfc_render/< (http://localhost:5173/src/components/tree/TreeWidget.vue:673:35)[97] ← renderList (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:2331:20)[402] ← _sfc_render (http://localhost:5173/src/components/tree/TreeWidget.vue:634:21)[97] ← renderComponentRoot (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:3234:29)[402] ← componentUpdateFn (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:4096:29)[402] ← run (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:496:5)[422] ← runIfDirty (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:532:12)[422] ← callWithErrorHandling (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:171:31)[402] ← flushJobs (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:339:19)[402] ← 0x7ff1a73b9589 ← js::RunScript ← 0x7ff1a73b9ab9 ← 0x7ff1a73ba001 ← 0x7ff1a6cde788 ← 0x7ff1a6cdeafd ← 0x7ff1a2b26257 ← promise callback ← 0x7ff1a2b24976 ← 0x7ff1a4625c94 ← 0x7ff1a621f7f1 ← 0x7ff1a621fbf9 ← Update the rendering Animation and video frame callbacks ← 0x7ff1a621e845 ← RefreshDriver tick ← 0x7ff1a62251e2 ← 0x7ff1a62250bc ← 0x7ff1a6224fe9 ← 0x7ff1a6224990 ← 0x7ff1a62242b6 ← 0x7ff1a5a04451 ← 0x7ff1a5b34d2c ← PVsync::Msg_Notify ← 0x7ff1a2c972e7 ← 0x7ff1a2c6b7aa ← 0x7ff1a2c6abcf ← 0x7ff1a2c6af74 ← 0x7ff1a2c6b36f ← 0x7ff1a2bc93ce ← 0x7ff1a2bc4157 ← 0x7ff1a2bc2607 ← 0x7ff1a2bc27f8 ← 0x7ff1a2bc8c32 ← 0x7ff1a2bd7d81 ← 0x7ff1a2bdb37a ← 0x7ff1a2c6dfbd ← 0x7ff1a2c23d77 ← 0x7ff1a5f289a6 ← 0x7ff1a5fe54ab ← 0x7ff1a6b0a0ab ← 0x7ff1a2c23d77 ← XRE_InitChildProcess ← 0x5644e120f301 ← 0x7ff1b522b33e ← 0x7ff1b522b46b ← 0x5644e120f059 ← (root)
- 593 records; 23.16 KiB: 0x7ff1a66a44e2 ← 0x7ff1a7419afa ← 0x7ff1a7405025 ← 0x7ff1a6cca127 ← 0x7ff1a73cad00 ← 0x3c43c39def0f ← 0x3c43c3c2ac21 ← toPixels (http://localhost:5173/src/components/tree/TreeWidget.vue:342:20)[97] ← setup/edges</</< (http://localhost:5173/src/components/tree/TreeWidget.vue:486:35)[97] ← forEach (self-hosted:2366:20)[116] ← setup/edges</< (http://localhost:5173/src/components/tree/TreeWidget.vue:484:99)[97] ← measureSgfLoadPhase (http://localhost:5173/src/engine/sgf-load-observer.ts:27:36)[485] ← setup/edges< (http://localhost:5173/src/components/tree/TreeWidget.vue:484:26)[97] ← refreshComputed (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:615:25)[422] ← get value (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1640:11)[422] ← unref (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1490:15)[422] ← get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1497:7)[422] ← _sfc_render (http://localhost:5173/src/components/tree/TreeWidget.vue:634:21)[97] ← renderComponentRoot (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:3234:29)[402] ← componentUpdateFn (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:4096:29)[402] ← run (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:496:5)[422] ← runIfDirty (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:532:12)[422] ← callWithErrorHandling (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:171:31)[402] ← flushJobs (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:339:19)[402] ← 0x7ff1a73b9589 ← js::RunScript ← 0x7ff1a73b9ab9 ← 0x7ff1a73ba001 ← 0x7ff1a6cde788 ← 0x7ff1a6cdeafd ← 0x7ff1a2b26257 ← promise callback ← 0x7ff1a2b24976 ← 0x7ff1a4625c94 ← 0x7ff1a621f7f1 ← 0x7ff1a621fbf9 ← Update the rendering Animation and video frame callbacks ← 0x7ff1a621e845 ← RefreshDriver tick ← 0x7ff1a62251e2 ← 0x7ff1a62250bc ← 0x7ff1a6224fe9 ← 0x7ff1a6224990 ← 0x7ff1a62242b6 ← 0x7ff1a5a04451 ← 0x7ff1a5b34d2c ← PVsync::Msg_Notify ← 0x7ff1a2c972e7 ← 0x7ff1a2c6b7aa ← 0x7ff1a2c6abcf ← 0x7ff1a2c6af74 ← 0x7ff1a2c6b36f ← 0x7ff1a2bc93ce ← 0x7ff1a2bc4157 ← 0x7ff1a2bc2607 ← 0x7ff1a2bc27f8 ← 0x7ff1a2bc8c32 ← 0x7ff1a2bd7d81 ← 0x7ff1a2bdb37a ← 0x7ff1a2c6dfbd ← 0x7ff1a2c23d77 ← 0x7ff1a5f289a6 ← 0x7ff1a5fe54ab ← 0x7ff1a6b0a0ab ← 0x7ff1a2c23d77 ← XRE_InitChildProcess ← 0x5644e120f301 ← 0x7ff1b522b33e ← 0x7ff1b522b46b ← 0x5644e120f059 ← (root)
- 89 records; 22.95 KiB: 0x7ff1a66a44e2 ← 0x7ff1a7419afa ← 0x7ff1a7405025 ← 0x7ff1a6cca127 ← 0x7ff1a73cad00 ← 0x3c43c39def0f ← 0x3c43c3c4f235 ← createBaseVNode (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:5067:25)[402] ← _createVNode (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:5115:22)[402] ← createVNodeWithArgsTransform (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:5054:36)[402] ← createCommentVNode (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:5205:28)[402] ← _sfc_render/< (http://localhost:5173/src/components/tree/TreeWidget.vue:673:35)[97] ← renderList (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:2331:20)[402] ← _sfc_render (http://localhost:5173/src/components/tree/TreeWidget.vue:634:21)[97] ← renderComponentRoot (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:3234:29)[402] ← componentUpdateFn (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:4096:29)[402] ← run (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:496:5)[422] ← runIfDirty (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:532:12)[422] ← callWithErrorHandling (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:171:31)[402] ← flushJobs (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:339:19)[402] ← 0x7ff1a73b9589 ← js::RunScript ← 0x7ff1a73b9ab9 ← 0x7ff1a73ba001 ← 0x7ff1a6cde788 ← 0x7ff1a6cdeafd ← 0x7ff1a2b26257 ← promise callback ← 0x7ff1a2b24976 ← 0x7ff1a4625c94 ← 0x7ff1a621f7f1 ← 0x7ff1a621fbf9 ← Update the rendering Animation and video frame callbacks ← 0x7ff1a621e845 ← RefreshDriver tick ← 0x7ff1a62251e2 ← 0x7ff1a62250bc ← 0x7ff1a6224fe9 ← 0x7ff1a6224990 ← 0x7ff1a62242b6 ← 0x7ff1a5a04451 ← 0x7ff1a5b34d2c ← PVsync::Msg_Notify ← 0x7ff1a2c972e7 ← 0x7ff1a2c6b7aa ← 0x7ff1a2c6abcf ← 0x7ff1a2c6af74 ← 0x7ff1a2c6b36f ← 0x7ff1a2bc93ce ← 0x7ff1a2bc4157 ← 0x7ff1a2bc2607 ← 0x7ff1a2bc27f8 ← 0x7ff1a2bc8c32 ← 0x7ff1a2bd7d81 ← 0x7ff1a2bdb37a ← 0x7ff1a2c6dfbd ← 0x7ff1a2c23d77 ← 0x7ff1a5f289a6 ← 0x7ff1a5fe54ab ← 0x7ff1a6b0a0ab ← 0x7ff1a2c23d77 ← XRE_InitChildProcess ← 0x5644e120f301 ← 0x7ff1b522b33e ← 0x7ff1b522b46b ← 0x5644e120f059 ← (root)
- 292 records; 20.53 KiB: 0x7ff1a66a44e2 ← 0x7ff1a7419afa ← 0x7ff1a7405025 ← 0x7ff1a6cca127 ← 0x7ff1a74e0173 ← 0x3c43c39dbc58 ← 0x3c43c3c73444 ← iterator (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:998:18)[422] ← http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:912:19[422] ← setup/edges</</< (http://localhost:5173/src/components/tree/TreeWidget.vue:486:35)[97] ← forEach (self-hosted:2366:20)[116] ← setup/edges</< (http://localhost:5173/src/components/tree/TreeWidget.vue:484:99)[97] ← measureSgfLoadPhase (http://localhost:5173/src/engine/sgf-load-observer.ts:27:36)[485] ← setup/edges< (http://localhost:5173/src/components/tree/TreeWidget.vue:484:26)[97] ← refreshComputed (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:615:25)[422] ← get value (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1640:11)[422] ← unref (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1490:15)[422] ← get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1497:7)[422] ← _sfc_render (http://localhost:5173/src/components/tree/TreeWidget.vue:634:21)[97] ← renderComponentRoot (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:3234:29)[402] ← componentUpdateFn (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:4096:29)[402] ← run (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:496:5)[422] ← runIfDirty (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:532:12)[422] ← callWithErrorHandling (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:171:31)[402] ← flushJobs (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:339:19)[402] ← 0x7ff1a73b9589 ← js::RunScript ← 0x7ff1a73b9ab9 ← 0x7ff1a73ba001 ← 0x7ff1a6cde788 ← 0x7ff1a6cdeafd ← 0x7ff1a2b26257 ← promise callback ← 0x7ff1a2b24976 ← 0x7ff1a4625c94 ← 0x7ff1a621f7f1 ← 0x7ff1a621fbf9 ← Update the rendering Animation and video frame callbacks ← 0x7ff1a621e845 ← RefreshDriver tick ← 0x7ff1a62251e2 ← 0x7ff1a62250bc ← 0x7ff1a6224fe9 ← 0x7ff1a6224990 ← 0x7ff1a62242b6 ← 0x7ff1a5a04451 ← 0x7ff1a5b34d2c ← PVsync::Msg_Notify ← 0x7ff1a2c972e7 ← 0x7ff1a2c6b7aa ← 0x7ff1a2c6abcf ← 0x7ff1a2c6af74 ← 0x7ff1a2c6b36f ← 0x7ff1a2bc93ce ← 0x7ff1a2bc4157 ← 0x7ff1a2bc2607 ← 0x7ff1a2bc27f8 ← 0x7ff1a2bc8c32 ← 0x7ff1a2bd7d81 ← 0x7ff1a2bdb37a ← 0x7ff1a2c6dfbd ← 0x7ff1a2c23d77 ← 0x7ff1a5f289a6 ← 0x7ff1a5fe54ab ← 0x7ff1a6b0a0ab ← 0x7ff1a2c23d77 ← XRE_InitChildProcess ← 0x5644e120f301 ← 0x7ff1b522b33e ← 0x7ff1b522b46b ← 0x5644e120f059 ← (root)
- 279 records; 19.62 KiB: 0x7ff1a66a44e2 ← 0x7ff1a7419afa ← 0x7ff1a7405025 ← 0x7ff1a6cca127 ← 0x7ff1a74e0173 ← 0x3c43c39dbc58 ← 0x3c43c3c65a8c ← patchElement (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:3957:23)[402] ← processElement (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:3889:25)[402] ← patch (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:3808:16)[402] ← patchKeyedChildren (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:4247:29)[402] ← patchChildren (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:4208:24)[402] ← processFragment (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:4028:26)[402] ← patch (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:3808:16)[402] ← patchBlockChildren (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:4005:29)[402] ← patchElement (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:3957:23)[402] ← processElement (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:3889:25)[402] ← patch (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:3808:16)[402] ← patchBlockChildren (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:4005:29)[402] ← patchElement (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:3957:23)[402] ← processElement (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:3889:25)[402] ← patch (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:3808:16)[402] ← componentUpdateFn (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:4096:29)[402] ← run (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:496:5)[422] ← runIfDirty (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:532:12)[422] ← callWithErrorHandling (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:171:31)[402] ← flushJobs (http://localhost:5173/node_modules/.vite/deps/vue.js?v=3ce52acf:339:19)[402] ← 0x7ff1a73b9589 ← js::RunScript ← 0x7ff1a73b9ab9 ← 0x7ff1a73ba001 ← 0x7ff1a6cde788 ← 0x7ff1a6cdeafd ← 0x7ff1a2b26257 ← promise callback ← 0x7ff1a2b24976 ← 0x7ff1a4625c94 ← 0x7ff1a621f7f1 ← 0x7ff1a621fbf9 ← Update the rendering Animation and video frame callbacks ← 0x7ff1a621e845 ← RefreshDriver tick ← 0x7ff1a62251e2 ← 0x7ff1a62250bc ← 0x7ff1a6224fe9 ← 0x7ff1a6224990 ← 0x7ff1a62242b6 ← 0x7ff1a5a04451 ← 0x7ff1a5b34d2c ← PVsync::Msg_Notify ← 0x7ff1a2c972e7 ← 0x7ff1a2c6b7aa ← 0x7ff1a2c6abcf ← 0x7ff1a2c6af74 ← 0x7ff1a2c6b36f ← 0x7ff1a2bc93ce ← 0x7ff1a2bc4157 ← 0x7ff1a2bc2607 ← 0x7ff1a2bc27f8 ← 0x7ff1a2bc8c32 ← 0x7ff1a2bd7d81 ← 0x7ff1a2bdb37a ← 0x7ff1a2c6dfbd ← 0x7ff1a2c23d77 ← 0x7ff1a5f289a6 ← 0x7ff1a5fe54ab ← 0x7ff1a6b0a0ab ← 0x7ff1a2c23d77 ← XRE_InitChildProcess ← 0x5644e120f301 ← 0x7ff1b522b33e ← 0x7ff1b522b46b ← 0x5644e120f059 ← (root)

### Allocation records by process/thread

| Process | Thread | PID | TID | Records | Estimated sampled bytes |
| --- | --- | --- | --- | --- | --- |
| Web Content | GeckoMain | 291439 | 291439 | 48563 | 2.92 MiB |
| Parent Process | GeckoMain | 291316 | 291316 | 1 | 56 B |

## about:memory retained-memory observations

Both reports were captured after global heap minimization. The app-origin subtree is selected from explicit → window-objects → top(app origin).

| Measurement | Baseline | Post-scenario | Delta |
| --- | --- | --- | --- |
| explicit | 567.87 MiB | 1012.46 MiB | 444.59 MiB |
| window-objects | 29.81 MiB | 30.08 MiB | 276.48 KiB |
| top(app origin) | 16.68 MiB | 16.89 MiB | 215.04 KiB |

### App-origin subtrees

#### Baseline (2026-12-28T14:14:48.567Z)

- window-objects/top(app origin): 16.68 MiB (10.72%)
  - active/window([URL]: 11.66 MiB
  - js-realm([URL]: 9.23 MiB
  - classes: 6.17 MiB
  - js-zone(0x7ff188e20000): 5.02 MiB
  - class(Function)/objects: 2.35 MiB
  - gc-heap: 2.26 MiB
  - gc-buffers/slots: 92.16 KiB

#### Post-scenario (2026-12-28T14:15:01.757Z)

- window-objects/top(app origin): 16.89 MiB (02.68%)
  - active/window([URL]: 11.82 MiB

## Gecko GC/CC evidence

### Parent Process / GeckoMain (PID 291316, TID 291316)

- GC marker candidate Parallel marking ran: 80 record(s).
- GC marker candidate Parallel marking donated work: 69 record(s).
- GC marker candidate Parallel marking wait: 66 record(s).
- GC marker candidate GCSlice: 25 record(s).
- GC marker candidate ForgetSkippable: 24 record(s).
- GC marker candidate GCMinor: 16 record(s).
- GC marker candidate LazyPurgePeek: 15 record(s).
- GC marker candidate CC: 8 record(s).
- GC marker candidate CCSlice: 7 record(s).
- GC marker candidate GCMajor: 6 record(s).
- GC marker candidate LazyPurge: 5 record(s).
- sample-1:
  - ForgetSkippable / interval-contained: 3 marker(s).
  - GCMinor / interval-contained: 1 marker(s).
  - ForgetSkippable / GC / CC: 3 matched interval(s), 3.699 ms summed individual spans; 0 boundary-clipped.
  - GCMinor / GC / CC: 1 matched interval(s), 1.651 ms summed individual spans; 0 boundary-clipped.
- sample-2:
- sample-3:
  - Parallel marking ran / interval-contained: 12 marker(s).
  - Parallel marking wait / interval-contained: 10 marker(s).
  - Parallel marking donated work / instant: 9 marker(s).
  - GCSlice / interval-contained: 7 marker(s).
  - ForgetSkippable / interval-contained: 6 marker(s).
  - CCSlice / interval-contained: 4 marker(s).
  - LazyPurgePeek / instant: 2 marker(s).
  - CC / interval-end: 1 marker(s).
  - CC / interval-start: 1 marker(s).
  - GCMajor / interval-contained: 1 marker(s).
  - GCMinor / interval-contained: 1 marker(s).
  - LazyPurge / interval-contained: 1 marker(s).
  - Parallel marking ran / GC / CC: 12 matched interval(s), 17.960 ms summed individual spans; 0 boundary-clipped.
  - Parallel marking wait / GC / CC: 10 matched interval(s), 0.185 ms summed individual spans; 0 boundary-clipped.
  - GCSlice / GC / CC: 7 matched interval(s), 27.234 ms summed individual spans; 0 boundary-clipped.
  - ForgetSkippable / GC / CC: 6 matched interval(s), 13.477 ms summed individual spans; 0 boundary-clipped.
  - CCSlice / GC / CC: 4 matched interval(s), 56.314 ms summed individual spans; 0 boundary-clipped.
  - CC / GC / CC: 1 matched interval(s), 56.534 ms summed individual spans; 0 boundary-clipped.
  - GCMajor / GC / CC: 1 matched interval(s), 82.185 ms summed individual spans; 0 boundary-clipped.
  - GCMinor / GC / CC: 1 matched interval(s), 0.017 ms summed individual spans; 0 boundary-clipped.
  - LazyPurge / GC / CC: 1 matched interval(s), 0.159 ms summed individual spans; 0 boundary-clipped.
- sample-4:
  - LazyPurge / interval-contained: 2 marker(s).
  - LazyPurgePeek / instant: 2 marker(s).
  - LazyPurge / GC / CC: 2 matched interval(s), 0.803 ms summed individual spans; 0 boundary-clipped.
- sample-5:

### Parent Process / Compositor (PID 291316, TID 291387)

- GC marker candidate GC Interrupt: 2 record(s).
- sample-1:
- sample-2:
- sample-3:
  - GC Interrupt / instant: 1 marker(s).
- sample-4:
- sample-5:

### Parent Process / DOM Worker (PID 291316, TID 291455)

- GC marker candidate CC: 14 record(s).
- GC marker candidate GCMajor: 4 record(s).
- GC marker candidate GCMinor: 4 record(s).
- GC marker candidate GCSlice: 4 record(s).
- sample-1:
- sample-2:
- sample-3:
- sample-4:
- sample-5:

### Parent Process / DOM Worker (PID 291316, TID 291483)

- GC marker candidate CC: 14 record(s).
- GC marker candidate GCMajor: 4 record(s).
- GC marker candidate GCMinor: 4 record(s).
- GC marker candidate GCSlice: 4 record(s).
- sample-1:
- sample-2:
- sample-3:
- sample-4:
- sample-5:

### Web Content / GeckoMain (PID 291538, TID 291538)

- GC marker candidate GCMinor: 1 record(s).
- GC marker candidate LazyPurgePeek: 1 record(s).
- sample-1:
- sample-2:
- sample-3:
- sample-4:
- sample-5:

### WebExtensions / GeckoMain (PID 291397, TID 291397)

- GC marker candidate ForgetSkippable: 60 record(s).
- GC marker candidate CC: 24 record(s).
- GC marker candidate LazyPurgePeek: 17 record(s).
- GC marker candidate GCMinor: 14 record(s).
- GC marker candidate GCMajor: 13 record(s).
- GC marker candidate GCSlice: 13 record(s).
- GC marker candidate CCSlice: 12 record(s).
- GC marker candidate LazyPurge: 4 record(s).
- sample-1:
- sample-2:
- sample-3:
- sample-4:
- sample-5:

### Web Content / GeckoMain (PID 291439, TID 291439)

- GC marker candidate Parallel marking ran: 67 record(s).
- GC marker candidate Parallel marking wait: 43 record(s).
- GC marker candidate ForgetSkippable: 42 record(s).
- GC marker candidate GCSlice: 37 record(s).
- GC marker candidate Parallel marking donated work: 34 record(s).
- GC marker candidate GCMinor: 33 record(s).
- GC marker candidate CC: 16 record(s).
- GC marker candidate CCSlice: 12 record(s).
- GC marker candidate LazyPurgePeek: 11 record(s).
- GC marker candidate GCMajor: 9 record(s).
- GC marker candidate LazyPurge: 8 record(s).
- sample-1:
  - GCMinor / interval-contained: 3 marker(s).
  - GCMinor / GC / CC: 3 matched interval(s), 11.982 ms summed individual spans; 0 boundary-clipped.
- sample-2:
  - GCMinor / interval-contained: 3 marker(s).
  - LazyPurge / interval-contained: 1 marker(s).
  - LazyPurgePeek / instant: 1 marker(s).
  - GCMinor / GC / CC: 3 matched interval(s), 11.595 ms summed individual spans; 0 boundary-clipped.
  - LazyPurge / GC / CC: 1 matched interval(s), 0.019 ms summed individual spans; 0 boundary-clipped.
- sample-3:
  - GCSlice / interval-contained: 5 marker(s).
  - GCMinor / interval-contained: 4 marker(s).
  - Parallel marking ran / interval-contained: 2 marker(s).
  - GCMajor / interval-overlap: 1 marker(s).
  - GCSlice / GC / CC: 5 matched interval(s), 23.153 ms summed individual spans; 0 boundary-clipped.
  - GCMinor / GC / CC: 4 matched interval(s), 16.867 ms summed individual spans; 0 boundary-clipped.
  - Parallel marking ran / GC / CC: 2 matched interval(s), 9.879 ms summed individual spans; 0 boundary-clipped.
  - GCMajor / GC / CC: 1 matched interval(s), 251.347 ms summed individual spans; 1 boundary-clipped.
- sample-4:
  - Parallel marking ran / interval-contained: 17 marker(s).
  - Parallel marking wait / interval-contained: 13 marker(s).
  - Parallel marking donated work / instant: 8 marker(s).
  - GCSlice / interval-contained: 7 marker(s).
  - ForgetSkippable / interval-contained: 6 marker(s).
  - CCSlice / interval-contained: 4 marker(s).
  - GCMinor / interval-contained: 3 marker(s).
  - LazyPurge / interval-contained: 2 marker(s).
  - LazyPurgePeek / instant: 2 marker(s).
  - CC / interval-end: 1 marker(s).
  - CC / interval-start: 1 marker(s).
  - GCMajor / interval-overlap: 1 marker(s).
  - Parallel marking ran / GC / CC: 17 matched interval(s), 7.045 ms summed individual spans; 0 boundary-clipped.
  - Parallel marking wait / GC / CC: 13 matched interval(s), 4.261 ms summed individual spans; 0 boundary-clipped.
  - GCSlice / GC / CC: 7 matched interval(s), 22.249 ms summed individual spans; 0 boundary-clipped.
  - ForgetSkippable / GC / CC: 6 matched interval(s), 4.158 ms summed individual spans; 0 boundary-clipped.
  - CCSlice / GC / CC: 4 matched interval(s), 30.148 ms summed individual spans; 0 boundary-clipped.
  - GCMinor / GC / CC: 3 matched interval(s), 12.730 ms summed individual spans; 0 boundary-clipped.
  - LazyPurge / GC / CC: 2 matched interval(s), 0.082 ms summed individual spans; 0 boundary-clipped.
  - CC / GC / CC: 1 matched interval(s), 297.682 ms summed individual spans; 0 boundary-clipped.
  - GCMajor / GC / CC: 1 matched interval(s), 314.443 ms summed individual spans; 1 boundary-clipped.
- sample-5:
  - GCMinor / interval-contained: 3 marker(s).
  - LazyPurge / interval-contained: 1 marker(s).
  - LazyPurgePeek / instant: 1 marker(s).
  - GCMinor / GC / CC: 3 matched interval(s), 11.691 ms summed individual spans; 0 boundary-clipped.
  - LazyPurge / GC / CC: 1 matched interval(s), 0.060 ms summed individual spans; 0 boundary-clipped.

## Interpretation constraints

- The Gecko parser uses the local Firefox profile data as emitted at browser shutdown. This generated report intentionally excludes the raw profile and raw about:memory report text.
- Allocation byte weights, sampled CPU stacks, GC marker spans, and about:memory explicit-tree snapshots are distinct measurements with different semantics. They are not arithmetically interchangeable.
- The JS allocation feature emits statistical byte weights. Summed values are estimated sampled allocation bytes, not exact totals of all JavaScript allocations.
- These records describe allocations and captured stacks; they do not record frees or object lifetimes and cannot identify which allocated objects remain alive.
- inNursery is the nursery classification at allocation time. It does not establish whether an object survived a nursery collection.
- The full scenario envelope is unavailable. Allocation classes, types, stacks, and nursery classification include only the attested, independently admitted measured repetition windows; setup, warmups, and teardown are not inferred or included.
- Per-repetition allocation totals are derived from all expected, independently admitted Gecko User Timing sample windows.
- Allocation records from every profiled process are included when their process clock can be aligned to the root profile clock. Process and thread totals must remain distinct.
- about:memory retained-heap snapshots are reported separately; they are not derived from allocation sample weights.
- Both snapshots were taken after the capture driver completed global heap minimization. Their difference is a retained-memory observation under that operation, not proof of a leak.
- The about:memory text values are formatted MB values (binary MiB scale) and rounded for display; their converted byte figures and deltas inherit that display quantization.
- The app-origin value is the sum of matching top(app origin) subtrees in the explicit memory tree. Descendant rows are explanatory children and must not be added to their inclusive parents.
- The report contains more process memory and page URLs than are exported here. This summary excludes the raw report text and unrelated URL-labelled tree branches.
- about:memory reports are a different evidence surface from Gecko JS allocation samples; do not subtract sampled allocation weights from retained bytes.
- GC marker duration totals sum individual matched marker intervals. Nested or overlapping marker families are not a unique blocked-time union and must not be added together.

Generated: 2026-12-28T16:48:14.081Z
