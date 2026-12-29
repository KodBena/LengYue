# Production-path performance instrumentation markers

_2026-12-29 — #769 integration housekeeping_

The source comment marker for instrumentation/profiling invasions is exactly:

`PERF-INSTRUMENTATION:`

Enumerate the current inventory with:

```sh
rg -n 'PERF-INSTRUMENTATION:' frontend/src
```

A marker identifies a source site that introduces a performance observation, profiler mark/measure, measurement-only clock read, or explicit profiling stimulus. It is an audit index, not evidence that the site is cheap, DEV-only, or absent from production bundles. The adjacent explanation records the purpose and the applicable gate.

This inventory tags the existing `main` source paths:

- `src/main.ts`: static import of the DEV scenario registry and Vue component performance marks.
- `src/components/chrome/DebugMenu.vue`: imports of developer profiling controls and stress stimuli.
- `src/composables/useAutoPopoverPerf.ts`, `src/composables/perf/autonav.ts`, and `src/composables/perf/scenarioContext.ts`: opt-in User Timing marks/measures for explicit developer captures.
- `src/utils/user-timing.ts`: the shared non-fatal User Timing and optional monotonic-clock boundary.
- `src/services/analysis-service.ts`: query-start timestamps used by `DEBUG_PACKETS` diagnostics and the DEV-only RB-3 packet-handler measurement.
- `src/state/analysis-ledger.ts`: the DEV-only RB-3 first-packet bump mark.

The marker does not apply to monotonic clocks used as functional scheduling/deadline inputs (for example throttling, retry deadlines, or animation scheduling), nor to the watchdog round-trip value used by the live watchdog UI. Those are application behavior, not profiling instrumentation. A future classification change must be explicit.

This is an inventory of the current `main` source only. The optional SGF observer, tree/hash phase wrappers, and #734 workload additions are not yet integrated on `main`; any later extraction that introduces production-path lookups, wrappers, closures, phase clocks, or observer callbacks must add adjacent `PERF-INSTRUMENTATION:` tags and update this inventory. No runtime behavior is changed by this marker-only change.
