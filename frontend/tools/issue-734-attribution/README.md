# Issue #734 / #741 attribution tools

This directory contains the capture analyser, native-profile decoder and V8 clock diagnostic used to answer the #741 workload-attribution question for the #734 Chrome/Firefox performance campaign.

The code is intentionally outside `src/`: it is invoked by an operator against external capture directories and is not imported by the SPA.

## Commands

Run from `frontend/`:

```sh
npm run perf:issue-734:analyze -- --input "$HOME/w/capture_output/c3"
npm run perf:issue-734:v8-clock-diagnostic -- \
  --input "$HOME/w/capture_output/c3" \
  --output "$HOME/w/capture_output/c3/v8-clock-diagnostic.json"
```

The analyzer writes JSON and Markdown reports into the selected input directory by default. Keep raw profiles, traces, isolation sidecars and campaign logs outside Git. The tests for these tools are in `tests/unit/tools/issue-734-attribution/`.

## Statistical interpretation

For each admitted SPA User Timing window, native stack samples are selected by their reconstructed timestamps. Each selected sample receives equal weight `window duration / selected sample count`; a function's estimated time is its self-sample share multiplied by the measured window duration. The estimate is for workload hotspot attribution, not an exact function wall-time measurement.

V8 `timeDeltas` are signed timestamp differences. They are accumulated as signed values to reconstruct the sample sequence; negative values and timestamp regressions are retained and counted. They are never coerced into non-negative durations or used as sample weights. Missing or malformed sequence data still prevents workload attribution.

Gecko and V8 results retain their native stack/process/thread identity. User Timing phase durations, native stack-sample distributions and GC events are separate evidence classes. A GC marker name is not a pause-duration measurement.

## Ownership

This is bounded tooling for the #734/#741 evidence campaign. Do not import it from application runtime code. Retire it only after the external c3 artifacts and resulting attribution report are archived.
