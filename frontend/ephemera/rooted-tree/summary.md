# #782 rooted-tree expansion comparison

Run: /home/bork/w/capture_output/782/rooted-tree-2027-01-01T08-37-13-809Z-EgBwG3
Source: perf/782-rooted-tree-measurement @ 5a559bb9e298900317f7d267f53f489bbd5b0bad

c5 baseline: https://github.com/KodBena/LengYue/blob/fix/744-v8-partial-profile-chunks/docs/notes/investigation-chrome-firefox-tree-expansion-2026-12-28.md (2026-12-28)

Comparability: Browser versions, mode, viewport, fixture and workload match c5, but c5 did not record a host fingerprint. Elapsed-time differences are descriptive only; percentage deltas are withheld because same-host identity cannot be verified.

## End-to-end expansion measurements

| Browser | Measurement | c5 median (ms) | Current median (ms) | Delta |
|---|---|---:|---:|---:|
| chromium | Expand Vue flush | 23.85 | 11.50 | -12.35 ms (descriptive; same-host comparison not admitted) |
| chromium | Expand two-frame settling | 12.40 | 13.60 | +1.20 ms (descriptive; same-host comparison not admitted) |
| chromium | Collapse Vue flush | 22.95 | 10.60 | -12.35 ms (descriptive; same-host comparison not admitted) |
| chromium | Collapse two-frame settling | 12.90 | 14.40 | +1.50 ms (descriptive; same-host comparison not admitted) |
| firefox | Expand Vue flush | 25.50 | 17.00 | -8.50 ms (descriptive; same-host comparison not admitted) |
| firefox | Expand two-frame settling | 13.00 | 8.00 | -5.00 ms (descriptive; same-host comparison not admitted) |
| firefox | Collapse Vue flush | 24.00 | 14.00 | -10.00 ms (descriptive; same-host comparison not admitted) |
| firefox | Collapse two-frame settling | 15.00 | 10.00 | -5.00 ms (descriptive; same-host comparison not admitted) |

## Current filter/layout phase measurements

These are direct timings from the new observer on the rooted-tree implementation. c5 did not publish numeric per-call phase baselines, so no before/after delta is asserted.

| Browser | Phase | Expand median (ms) | Collapse median (ms) | Combined median (ms) |
|---|---|---:|---:|---:|
| chromium | Visible-subtree filter | 3.700 | 3.600 | 3.700 |
| chromium | Tree layout | 0.100 | 0.100 | 0.100 |
| firefox | Visible-subtree filter | 4.000 | 4.000 | 4.000 |
| firefox | Tree layout | 0.000 | 0.000 | 0.000 |

## Workload admission

- Eight owned browser captures, two ABBA blocks (Chromium, Firefox, Firefox, Chromium).
- Each capture: 1 warm-up repetition, 5 measured repetitions, 10 expand/collapse cycles per repetition.
- Fixture: 9,302 engine nodes; collapsed tree 302 nodes / 301 edges; expanded tree 332 nodes / 331 edges.
- Each measured capture must contain exactly 100 filter and 100 layout phase samples.
- Fresh Playwright BrowserContext per capture; writes to /documents/** blocked; Vite and browser processes owned by the runner.
- Raw traces, Firefox profiles, audit sidecars, logs and JSON reports remain outside the repository.

## Interpretation limits

- The c5 native profiles repeatedly attributed root discovery through Object.values(nodes), but did not isolate per-call CPU time.
- The c5 report contains no numeric visible-subtree-filter or tree-layout phase baseline; current phase values are post-change measurements only.
- Chromium CDP traces and Firefox native profiler files are not treated as equivalent profile formats. The cross-browser comparison uses the common scenario User Timing measurements.

## Provenance and comparative interpretation addendum — 2027-01-01

This addendum supersedes the earlier "percentages withheld" wording above. The c5 report did not record a host fingerprint, so the repository cannot independently verify host identity. The user has explicitly attested that the c5 campaign and this rerun used the same host. Treat same-host identity as an externally attested provenance fact, not a machine-verified fingerprint. The browser versions, headed mode, viewport, fixture, and workload match as recorded above.

Using that attestation, the Vue-flush medians admit the following comparative percentages:

| Browser / operation | c5 median (ms) | Current median (ms) | Change |
|---|---:|---:|---:|
| Chromium expand — Vue flush | 23.85 | 11.50 | -51.8% |
| Chromium collapse — Vue flush | 22.95 | 10.60 | -53.8% |
| Firefox expand — Vue flush | 25.50 | 17.00 | -33.3% |
| Firefox collapse — Vue flush | 24.00 | 14.00 | -41.7% |

The two-frame settling measurements remain separate and mixed:

| Browser / operation | c5 median (ms) | Current median (ms) | Change |
|---|---:|---:|---:|
| Chromium expand — two-frame settling | 12.40 | 13.60 | +9.7% (+1.20 ms) |
| Chromium collapse — two-frame settling | 12.90 | 14.40 | +11.6% (+1.50 ms) |
| Firefox expand — two-frame settling | 13.00 | 8.00 | -38.5% (-5.00 ms) |
| Firefox collapse — two-frame settling | 15.00 | 10.00 | -33.3% (-5.00 ms) |

The comparison therefore shows consistent reductions in the Vue-flush medians (33.3–53.8%), Firefox improvements in both two-frame measures, and modest Chromium regressions in the two-frame measures. These are distinct observations; they do not establish that every component of end-to-end settling improved.

The historical c5 capture still contains no numeric per-call visible-subtree-filter or tree-layout baseline. The current phase timings remain post-change measurements only; no numeric before/after phase delta or isolated CPU saving for the removed root-discovery scan is claimed.
