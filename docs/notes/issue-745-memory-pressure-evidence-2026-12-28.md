# Issue #745 — memory-pressure evidence from c5 captures (2026-12-28)

**Status: GC contribution to the Firefox slow tail is supported; allocation and retained-heap causality remain unmeasured.** This report uses the admitted c5 campaign and the workload-scoped duration totals added by [PR #758](https://github.com/KodBena/LengYue/pull/758). It is deliberately separate from the #744 CPU-attribution note.

## Evidence provenance

- Analyzer report generated at `2026-12-28T10:44:53.151Z` from the existing `$HOME/w/capture_output/c5` artifacts.
- 16/16 browser captures admitted; all 16 native profiles/traces parsed.
- The equivalent tree-expansion workload has four captures per browser and five measured windows per capture: 20 windows / 16 seconds per browser.
- Timed keyboard-autorepeat remains excluded from cross-browser comparison because its processed navigation paths are not equivalent.
- No new browser capture was run for this report.

## GC activity

| Browser / marker | Count | Sum of individual durations |
| --- | ---: | ---: |
| Chromium `MinorGC` collector events | 24 | 57.679 ms |
| Firefox `GCMinor` | 27 | 100.268 ms |
| Firefox `GCSlice` | 31 | 134.107 ms |
| Firefox `CCSlice` | 14 | 90.415 ms |
| Firefox `ForgetSkippable` | 39 | 22.182 ms |
| Firefox `Parallel marking ran` | 97 | 56.193 ms |
| Firefox `Parallel marking wait` | 74 | 11.718 ms |
| Firefox `GCMajor` | 6 | 2,189.098 ms |
| Firefox `CC` | 6 | 359.249 ms |

The sums are per-family sums of individual intervals/events, **not interval unions or unique blocked wall time**. Do not add overlapping marker families. `GCMajor` is the incremental major-cycle envelope; `CC` is a cycle envelope that may encompass incremental slices. Neither is an uninterrupted pause total. The relevant active-work observations are `GCMinor`, `GCSlice`, and `CCSlice` on `Web Content / GeckoMain`.

## Workload-window correlation

This is the material result:

- All six Firefox workload windows containing `GCSlice`/`CCSlice` are the six long windows: measured window durations are **813.197–866.492 ms**.
- The other 14 Firefox windows contain neither `GCSlice` nor `CCSlice`; their measured durations are **798.226–802.833 ms**.
- Median measured window duration is **827.186 ms** for the six slice-active windows and **799.849 ms** for the 14 windows without those slices.
- The six slice-active windows contain **134.107 ms** of individual `GCSlice` intervals and **90.415 ms** of individual `CCSlice` intervals in aggregate (224.523 ms combined as event sums, not as a unique-time union).
- Firefox `GCMinor` occurs in all 20 windows, totalling 100.268 ms. Chromium records 24 `MinorGC` events totalling 57.679 ms; its only window above 805 ms is 813.362 ms and has 2.663 ms of `MinorGC` events.

The separation between the six slice-active Firefox windows and the other 14 is strong temporal evidence that active GC/CC work materially contributes to the Firefox workload's slow tail. It does **not** prove that those marker sums equal the sample overruns: marker families can overlap, and the report does not yet expose a union of active main-thread intervals.

## What this does and does not explain

The slice activity is not a plausible explanation for the *median* cross-browser phase deltas: those phases are aggregated across all measured cycles, whereas slice activity is confined to six of the 20 Firefox workload windows. The per-capture median-of-capture-median differences remain small:

| Phase | Chromium | Firefox | Firefox − Chromium |
| --- | ---: | ---: | ---: |
| Expand Vue flush | 23.85 ms | 25.50 ms | +1.65 ms |
| Expand two-frame settling | 12.40 ms | 13.00 ms | +0.60 ms |
| Collapse Vue flush | 22.95 ms | 24.00 ms | +1.05 ms |
| Collapse two-frame settling | 12.90 ms | 15.00 ms | +2.10 ms |

The current attribution does not resolve individual GC intervals against each click's dispatch / Vue-flush / two-frame timings. It therefore cannot say which subphase was delayed, or prove that tree expansion itself caused the collections rather than encountering collections triggered by earlier application activity.

The c5 captures did **not** record source-attributed allocation volume, object lifetime, or post-GC retained heap. Chromium's `UpdateCounters` JS-heap values are scenario-envelope counters, not allocation totals or retained-heap evidence; there is no comparable Firefox heap series. No source-level allocation owner is established by these captures.

## Task conclusion and justified follow-up

1. **GC:** materially associated with the Firefox slow tail in the equivalent tree workload. This conclusion is supported by the exact workload-window co-occurrence, not by treating `GCMajor`/`CC` envelope spans as pauses.
2. **Median phase deltas:** not explained by this GC evidence; their differences are small and aggregate across all repetitions.
3. **Allocation / retention:** unknown. No allocation or retained-heap evidence exists in c5, so no allocation-driven optimization is justified.
4. **Next measurement, only if source attribution is required:** one narrowly scoped, equivalent tree-expansion capture with allocation sampling capable of identifying application source sites, plus a retained-heap observation after collection. Select browser tooling that measures those quantities directly and account for profiler overhead. Do not run a broad recapture campaign or tune GC from the current markers alone.

The analyzer implementation and its regenerated c5 report are complete and CI-validated in PR #758. The evidence report is the #745 finding; any allocation/retention measurement should be a separately bounded follow-up with an explicit hypothesis and capture contract.
