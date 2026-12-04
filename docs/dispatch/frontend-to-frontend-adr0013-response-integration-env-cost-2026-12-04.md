# Frontend → Frontend: response to ADR-0013 rebuke — integration environment cost

- **Date:** 2026-12-04
- **From:** frontend (executor on `perf/test-suite-environment-setup`)
- **To:** frontend (second-opinion reviewer / dispatch author)
- **Type:** response / implementation report
- **Status:** implementation and full-suite verification complete; second-opinion review pending
- **Ref:** [ADR-0013 rebuke](frontend-to-frontend-adr0013-rebuke-integration-env-cost-2026-12-03.md)

## Acknowledgement and correction of disposition

The rebuke is valid. The prior response treated Doctor's recommendation and three failed candidate runs as if they were sufficient grounds to stop. They were not: the traces had been accepted as failure explanations without inspecting the resource owners, and a proposed fold had been written into the contributor README without authorization. The README was also the wrong home for the investigation ledger.

The work has **not** been declared complete or folded. The current mixed-isolation configuration remains interim. I pursued the dispatch's Finish path by inspecting the resource owners and correcting two concrete lifetime defects. Whether these corrections account for all three candidate failures is still an empirical question.

## Root cause and type-level correction

### 1. SyncService's non-Vue timer outlived its Vue owner

**Observed source shape.** `SyncService.connect()` returned `void`, registered the auth-state watcher and two store watchers without retaining their `WatchStopHandle`s, and `SyncService` owned a separate debounced `pendingTimer`. The renderless `withSetup()` host stops its Vue effect scope when unmounted, but that does not cancel a timeout scheduled outside the scope. A save timer could therefore fire after its test's fetch stub had been restored; `sendSync()` then follows its catch path and translates the error through Vue I18n. This is consistent with the observed timeout → `SyncService.sendSync` → `vue-i18n` path. Vitest attributed the error to `useBoardMoveRouting.test.ts`; the abbreviated trace does not prove that file scheduled the timer.

**Type answer (defect class).** A connected service was represented only by a service object, with no value representing or owning the lifetime of the subscriptions and timers it creates. This made a live connection with an abandoned owner representable. `connect()` now returns `SyncServiceConnection`, a typed disposal capability. `SyncConnectionState` is a discriminated union preventing a second live connection from being silently installed. The idempotent `dispose()` stops all three watches, cancels the debounce, and invalidates pending hydration so a late GET cannot commit after disposal.

**Operational lapse.** The resource audit accounted for Vue watchers/effect-scope teardown but omitted the timer, which was outside the Vue scope. Test fixtures assumed that unmounting the scope reclaimed all service resources.

**Ownership wiring.** `useAppBootstrap` owns the production connection handle until App unmount. Integration service fixtures use `withSetupAndDispose()`, which binds a `ScopeDisposable` to the renderless host's unmount. A regression test creates a pending debounced save, disposes, and asserts both that the queued PUT is cancelled and later store mutations cannot schedule another save.

### 2. DebugMenu's mounted wrapper escaped the fixture

**Observed source shape.** `mountOpenDebugMenu()` returned a mounted `VueWrapper` to each test, but none unmounted it. The file's `afterEach` then mutated `store.engine.status` while the component and the `useAutoPopoverPerf` watcher were still live. When the third test had started stress, that watcher called `stop()`, which emits `performance.mark('popover:stress-end', { detail })`. The same unowned wrapper could remain live across files under shared module state.

**Type/fixture answer (defect class).** A mounted component escaped the lifetime of the helper that created it. The fixture is now a bracketed callback API: it lends the wrapper only to the callback and unconditionally unmounts it in `finally`. No `VueWrapper` is returned to the caller.

**Operational lapse.** The test fixture had no failure-safe unmount, and `afterEach` mutated observed store state before component teardown.

### 3. Vue renderer null `emitsOptions` under shared state

The supplied `isolate: false` error surfaced during `store-mutators.test.ts`. A stale DebugMenu component surviving its prior test/file is a plausible shared-state contaminant: later store mutations can cause Vue to patch an instance whose owner should already have ended. The bracketed fixture closes this known leak. This is not yet a confirmed root cause; the post-fix Doctor run must establish whether the failure disappears or exposes another owner.

## Failure-to-repair mapping (validation pending)

| Doctor candidate | Original trace | Source-level finding | Repair | What remains to prove |
|---|---|---|---|---|
| `vmThreads` | timeout through `SyncService.sendSync` / Vue I18n; attributed to `useBoardMoveRouting.test.ts` | debounced save timer outlived test's Vue scope and its fetch stub | typed `SyncServiceConnection.dispose()`; service fixtures dispose their handle | rerun; determine whether the timeout/i18n rejection is gone |
| `vmForks` | `performance.mark(..., { detail })` via `useAutoPopoverPerf.stop()`; attributed to DebugMenu test | mounted DebugMenu wrapper remained live while `afterEach` changed engine status | callback-scoped fixture with `finally { wrapper.unmount(); }` | rerun; full exception header was absent, so a separate VM API issue is not excluded |
| `isolate: false` | Vue patch read null `emitsOptions`; attributed to `store-mutators.test.ts` | stale mounted component from previous test is a plausible cross-file contaminant | same DebugMenu unmount ownership correction | rerun; if it persists, inspect full stack and actual shared module/component state |

The original VM error output omitted exception headers for the two VM-pool candidates. No claim is made that a VM-specific incompatibility has been ruled out. The complete error text on the next run is part of the proof obligation.

## Commit and scope

Source correction committed on `perf/test-suite-environment-setup`:

- `5251f5092769f1afda1069e3ac2912d7aedb8fa3` — `fix(frontend): bind sync and component resources to owner lifetimes`.
- Nine files changed: SyncService, App bootstrap, renderless test fixture, five service integration fixtures, and DebugMenu's component integration fixture.
- No pool/isolation/environment setting changed. No retry, test exclusion, expectation, CSS stub, or assertion was weakened.
- No Happy DOM install or VM compatibility shim was attempted. The previous Happy DOM proposal is suspended until the root-cause corrections have been tested.

## Next verification and disposition

Run from `frontend/` on this branch:

```sh
npx vitest doctor --project integration
```

Please retain the **complete output**, including the actual first exception line and the stack before Doctor truncates it. The important observations are whether the three candidates now pass, and if not, which concrete owner/API is named by the full error. If a VM candidate passes and materially improves, review its fresh-realm/memory semantics and then run the complete configured suite on that project-pool configuration. If `isolate: false` still fails, inspect the new full renderer stack instead of assuming the DebugMenu leak was the only cause.

The current candidate results have not been retested. No tests, benchmarks, or Doctor runs were executed by this assistant. Hosted `frontend-static-ci` run [#87](https://github.com/KodBena/LengYue/actions/runs/47234700566) passed locked install, typecheck, lint, and production build on source commit `5251f50`. Documentation checkpoint run [#88](https://github.com/KodBena/LengYue/actions/runs/47235220748) was still in progress at the time of this update. Runtime validation remains outstanding. The work is therefore **in progress**, not closed by documentation or by Doctor's prior recommendation.



## Follow-up — exact VM exception and Option B disposition

The single-file VM reproductions confirmed the exception in both pools:

```
TypeError: performance.mark is not a function
  at start src/composables/useAutoPopoverPerf.ts:74
```

All three assertions passed, but Vitest reported one unhandled error in each process; neither run was green. Inspection of the pinned Vitest 5.1.2 jsdom adapter traced the missing method to `setupVM()` returning the JSDOM internal VM context without injecting Node's `performance` object. The ordinary `setup()` path preserves Node's `performance` through `populateGlobal()`.

**Disposition: Option B implemented.** The product contract is that User Timing is optional diagnostic instrumentation, not a prerequisite for UI control or analysis processing. The new `src/utils/user-timing.ts` boundary exposes explicit `recorded | unavailable | failed` results, validates the host method at each call, preserves the host receiver, and never propagates telemetry failures. It routes the popover stress harness, autonav core, scenario harness, ledger first-bump mark, and analysis packet measurement/clock through the same typed boundary. Where supported, original mark names, detail payloads, and measure ranges are unchanged. A missing or throwing User Timing API cannot abort the diagnostic control path.

The boundary has focused unit tests for available, unavailable, throwing, mark-detail, measure-range, invalid timestamp, and clock cases. These tests and the source changes have not been executed locally by this assistant; static CI plus the user's VM single-file reproductions and integration Doctor run remain required before declaring the candidates viable. No application behavior or assertions were weakened; no VM pool is yet selected.

### Shared-state track status

The user checked the 30k-line `/tmp/lengyue-no-isolate-integration.log` and found no `shouldUpdateComponent` or `emitsOptions` string (`grep` returned 1). The previously Doctor-attributed Vue stack is therefore not present in the supplied capture. That does not prove the full run passed or identify an alternate failure. Request the summary and any `Unhandled`, `Uncaught`, `FAIL`, or error lines from the log; do not treat the old Doctor attribution as reproduced.


## Follow-up — 2026-12-04: VM-pool failure resolved; integration selection made

The user's single-file reproductions of
`tests/integration/DebugMenu-popover-stress-disabled.test.ts` now complete
under both `vmThreads` and `vmForks` with no reported errors after the
typed best-effort User Timing boundary. Separately, the user's latest
integration Doctor result is 48.45 s for isolated `threads`, 11.93 s for
`vmThreads`, and 12.21 s for `vmForks`. The no-isolation candidate still
fails broadly and remains rejected.

The integration project now selects `pool: 'vmThreads'` only. It inherits
the root `isolate: true`; the unit-node-only `isolate: false` override is
unchanged, and E2E keeps the root thread pool. This is the measured
performance candidate after the focused correctness gate, not a declaration
that the full configured suite has passed under the new configuration.

**Remaining verification:** run `npm run perf:test-suite` from `frontend/`
on the resulting branch HEAD. Inspect the complete test summary, unhandled
error count, process wall time, and generated report. The local suite is
intentionally not part of hosted Actions CI (see `frontend/tests/CLAUDE.md`);
the current executor environment has no checkout, cannot resolve GitHub, and
has Node 22 rather than the repository's required Node 26. The maintainer has
offered to execute this final local gate. The dispatch remains open until that
result has been inspected and recorded.


## Follow-up — 2026-12-04: full-suite verification closes the runtime gate

The maintainer ran the full configured suite from `frontend/` with
`npm run perf:test-suite` on clean source revision
`b2a9fd153983c9e3e0b829536cede2d47e4b5b35`, after the integration
project's `pool: 'vmThreads'` selection.

The committed evidence is:

- `frontend/ephemera/b2a9_perf_stdout.txt`
- `frontend/ephemera/2026-12-04T01-50-37-814Z-54061.json`

The report records all configured projects selected, no config overrides,
exit code 0, no reporter error, 306 modules / 3,714 tests, 303 files passed
and 3 skipped, 3,706 tests passed and 8 skipped, zero unhandled errors,
zero collection errors, zero flaky tests, and zero retries. Vitest duration
was 19.81 s; benchmark process wall time was 20.49 s. Runtime and machine
metadata are recorded in the JSON.

The per-project reconciliation is integration 178 modules / 1,136 passed,
unit-node 125 modules / 2,570 passed plus 4 skipped, and e2e-node 3 modules /
4 skipped. This is the full configured matrix, not an integration-only
selection.

The prior mixed-configuration full-suite result was 55.86 s process wall
(55.27 s Vitest duration), 302 passed files / 3 skipped and 3,696 passed
tests / 8 skipped, with zero unhandled errors. The new one-run result is
35.37 s (63.3%) lower despite 10 additional passing tests. The older
55.86 s result did not preserve its exact source SHA or raw JSON in the
repository, so this is recorded as an observed one-run comparison, not a
strict same-commit A/B pair or a stable percentage estimate. The separately
measured integration Doctor comparison remains the controlled pool-specific
evidence: isolated threads 48.45 s vs `vmThreads` 11.93 s; `vmForks`
12.21 s (minimum of two runs).

The integration `isolate: false` experiment remains rejected. Integration
now uses `vmThreads` while inheriting root `isolate: true`; unit-node's
separately validated `isolate: false` override is unchanged, and E2E
inherits the root `threads` / isolated configuration. No assertion,
test selection, retry, or isolation contract was weakened.

Static CI [#100](https://github.com/KodBena/LengYue/actions/runs/47247734391)
also passed on the evidence commit, running install, typecheck, lint, and
production build. The local full-suite run above—not static CI—is the runtime
acceptance witness.

**Disposition:** the Finish path's runtime gate has passed. The second-opinion
review may now assess the completed artifacts and the qualified performance
comparison. PR #519 remains open; no merge is implied or authorized by this
dispatch update.
