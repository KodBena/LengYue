# Issue #734 production instrumentation retirement register

**Purpose:** inventory every #734-specific runtime hook, marker, fixture-lifecycle change and developer control that must be considered when the campaign instrumentation is eventually retired. This is a removal register, not an instruction to remove the instrumentation in this close-out.

The analyzer and diagnostic are isolated under `frontend/tools/issue-734-attribution/`. The issue-only SPA scenario modules, tree witnesses and opt-in keybinding observer are grouped under `frontend/src/composables/perf/issue-734/`. That directory is runtime source for the development-only workload harness, not a standalone CLI. The entries below identify the shared production seams that those modules instrument or depend on.

## Runtime instrumentation inventory

| ID | Source location | Instrumentation / runtime contamination | Gate and retirement action |
|---|---|---|---|
| R-01 | `src/components/chrome/DebugMenu.vue` (Issue734 imports, `runIssue734Scenario`, two buttons, `issue734-status`) | Developer controls for `keyboard-autorepeat` and `tree-expand-collapse`; running/failed/completed state and serialized failure payload; overlay status output. | Visible only under the dev-build gate. The source header explicitly warns that a root `v-if` does not prove the component script/template is absent from the production bundle. Remove the Issue734 imports, state, runner, two buttons, status output and its CSS. Preserve the unrelated debug controls. |
| R-02 | `src/composables/perf/scenarios.ts` (Issue734 scenario imports/registration and `Window` declarations) | Registers the two workloads with the in-SPA `__perfScenario` runner and exposes `__issue734BenchmarkConfig` / `__issue734LastFailure`. | `installPerfScenarios()` is guarded by `import.meta.env.DEV`. Remove only the two Issue734 scenario registrations, their globals and failure projection. Do not remove the shared runner or unrelated performance scenarios without an outward-use survey. |
| R-03 | `src/composables/perf/issue-734/issue734Failure.ts` | Typed failure discriminator, witness payload and serialization boundary used by the controls and capture sidecar. | Issue-only. Remove with R-01/R-02 after preserving any desired failure evidence in the external campaign report. |
| R-04 | `src/composables/perf/scenarioContext.ts` (`ctx.mark`, `ctx.measure`, scenario start/end) | Emits User Timing marks/measures named `scenario:<name>:...`; provides the measured-pass marker API used by both Issue734 scenarios. | The API is shared scenario infrastructure. Remove Issue734 call sites and resulting names; retain `ctx.mark`/`ctx.measure` if other performance scenarios still consume them. |
| R-05 | `src/composables/perf/issue-734/keyboardAutorepeatPass.ts` | Dispatches synthetic `KeyboardEvent` keydown/keyup events; records dispatch, delivery, registry claim, handler invocation, cursor transition, inter-arrival and coalescing observations using `performance.now()`; emits `keyboard-input`, `keyboard-keydown-claimed`, `keyboard-navigation-command-invoked`, and `keyboard-navigation-processed` marks. | Runs only through the dev scenario harness. Remove the scenario stimulus, observer/watch lifetime, timing arrays and marks. Do not change the production keybinding or latest-wins rAF behavior while retiring this measurement code. |
| R-06 | `src/composables/perf/issue-734/keyboardAutorepeatScenario.ts` | Repeats keyboard samples, measures a separate fixed-cursor `nav.goTo` presentation witness after the replay, and emits `tree-presentation-milestone` and `keyboard-summary`. | Remove Issue734 scenario and witness calls. Keep the line-count/presentation witness in archived evidence; it is explicitly not the replay processed-move count. |
| R-07 | `src/composables/perf/issue-734/treeExpandCollapseScenario.ts` | Repeated fork expansion/collapse; `performance.now()` around dispatch, Vue flush and two-frame settling; DOM toggle counts and engine/DOM witness assertions; emits `fork-expanded`, `fork-collapsed`, `fork-cycle-complete`, and `tree-expansion-summary`. | Runs only under the dev scenario harness. Remove benchmark cycles, phase timing and Issue734 marks; retain production tree expansion behavior. |
| R-08 | `src/composables/perf/issue-734/treeScreenWitness.ts` | Read-only DOM instrumentation: SVG and node-circle queries, `getBoundingClientRect()`, scrollport/clip calculations, partially/full visible node counts, mainline cursor visibility and layout comparison. | Remove with the tree/keyboard scenario witnesses after confirming there are no other consumers. It does not modify TreeWidget layout. |
| R-09 | `src/composables/perf/issue-734/tree-layout-witness.ts` | Node-ID-independent grid-coordinate checksum and visible node/edge witness used to compare engine layout with the rendered TreeWidget. | Pure helper added for the benchmark witness. Search all imports before removal; delete only if no independent consumer has adopted the contract. |
| R-10 | `src/composables/perf/issue-734/keyboardTreeScenarioSupport.ts` | Loads the variation-rich SGF fixture, establishes the active benchmark board lease, verifies fixture ownership, coordinates animation-frame/deadline waits and fixture teardown. | Benchmark-only support. Remove with the scenario modules after the lease lifecycle is retired. |
| R-11 | `src/composables/perf/issue-734/keybinding-dispatch-observation.ts` | Singleton opt-in observer for synchronous registry claims and actual handler invocations; observer ownership is checked on disposal. | The observer returns immediately when no observer is installed. Remove only after R-05 is removed and outward search proves no other consumer remains. |
| R-12 | `src/composables/useUserIORegistry.ts` | Adds DEV-only calls to `recordKeybindingEventClaim` and `recordKeybindingHandlerInvocation`; retains the source `KeyboardEvent` in `pendingEvent` so latest-wins rAF coalescing can distinguish claimed inputs from the handler actually invoked. | Both recorder calls and `pendingEvent` storage/clearing are inside `import.meta.env.DEV`. Remove the import, calls and event slot. Preserve `pendingAction`, the schedule-time enabled gate, latest-wins replacement, rAF scheduling and handler execution unchanged. |
| R-13 | `src/store/index.ts` | Benchmark fixture lifecycle added to the application store: `ephemeralBoardIds`, `ActiveBoardLease`, deferred selection intents, `addEphemeralBoard`, `acquireActiveBoardLease`, the `BoardCloseResult` union, ephemeral-board close/reset/hydration handling and persistence filtering. | **Not DEV-gated:** these branches live in the production store path. This is lifecycle support, not a timing probe. Retire only after all scenario consumers are removed and after an outward-use/contract survey of `closeBoard`, board selection, hydration, reset and persistence. Preserve any independently adopted close-result or ownership contract rather than blindly reverting the whole file. |

## Complete Issue734 User Timing names

The following marks are authored by the Issue734 scenario code and should disappear when those scenario call sites are removed:

- Lifecycle/phase marks: `scenario:<name>:start`, `scenario:<name>:end`, and `scenario:<name>:sample-N:start/end`.
- Keyboard path: `keyboard-input`, `keyboard-keydown-claimed`, `keyboard-navigation-command-invoked`, `keyboard-navigation-processed`.
- Keyboard summary/presentation: `tree-presentation-milestone`, `keyboard-summary`.
- Tree expansion path: `fork-expanded`, `fork-collapsed`, `fork-cycle-complete`, `tree-expansion-summary`.

The generic `scenarioContext` marker API may be shared by other harnesses; the names above are the Issue734 emissions, not a mandate to delete the shared API.

## Non-runtime tooling now isolated

`src/composables/perf/browserProvenance.ts` is used by the Node analysis CLI, not by the SPA. It is moved to `tools/issue-734-attribution/browserProvenance.ts` with the analyzer. The capture producer, campaign outcome policy, analyzer, browser-provenance decoder, V8 clock diagnostic and their tests live under `tools/issue-734-attribution/` (with the analysis/clock unit tests under `tests/unit/tools/issue-734-attribution/`). The shared child-process, browser adapters, X11 inspection and capture-host helper remain under `scripts/`. The isolated tools directory can be deleted as a unit after the external c3 artifacts and resulting attribution report are archived.

## Retirement procedure

1. Archive the c3 report, raw-capture location/provenance, final attribution output and this register before deleting any measurement path.
2. Search the complete repository for every symbol and mark above, including `addEphemeralBoard`, `acquireActiveBoardLease`, `observeKeybindingDispatch`, `recordKeybindingEventClaim`, `recordKeybindingHandlerInvocation`, `getTreeLayoutWitness`, and `__issue734`.
3. Remove the debug controls, Issue734 scenario registration, issue-only scenarios, scenario-specific User Timing calls, DOM witnesses and observer consumers.
4. Remove the DEV-only keybinding observation plumbing without changing the existing input semantics or rAF coalescing.
5. Review the store lease/ephemeral-board behavior separately. Its branches execute in production and must be removed only with store-level tests for board close, selection, persistence, reset and hydration.
6. Remove issue-only unit/integration fixtures and the isolated analysis directory only after no retained evidence depends on reproducing them.
7. Run the relevant input/store/UI tests, strict typechecks, lint, production build and required CI. Confirm the production bundle no longer contains Issue734-only controls/globals or observer paths.

No instrumentation is removed by this register itself.

## Additional production adapters and API fallout

The inventory review of the full #738/#740 source patches found these additional integration points around the benchmark fixture lifecycle. They are not timing probes, but they must be included in the eventual removal/remediation sequence because they were introduced to make ephemeral fixtures and the lease-protected close result work safely.

| ID | Source location | Instrumentation / runtime contamination or API fallout | Gate and retirement action |
|---|---|---|---|
| R-14 | `src/composables/sgf/loadSgfFile.ts` | Adds `SgfFileLoadOptions.workspaceOwnership: 'persistent' | 'ephemeral'` and selects `addEphemeralBoard` for the benchmark fixture. This is in a normal production SGF-load boundary; ordinary callers retain the default persistent behavior. | Remove the option and ephemeral branch once the benchmark fixture loader is retired. Restore the ordinary `addBoard` publication contract. |
| R-15 | `src/composables/board/useCloseBoardGuard.ts` and locale entries for `board.close.leaseProtected` | Maps the new `BoardCloseResult.lease-protected` case to a user-facing warning, making the internal benchmark lease visible to a user who tries to close its board. | Remove the lease-specific branch and translation keys when the lease is retired. Preserve the normal close confirmation and genuine not-found behavior. |
| R-16 | `src/composables/perf/issue-734/keyboardTreeInteraction.ts` | Compatibility export module that exposes the two Issue734 scenario factories as a single registry import. | Delete with the scenario modules and registry entries; it has no independent workload behavior. |
| R-17 | `src/composables/perf/scenarioContext.ts` | Generic scenario teardown now checks the typed close result and surfaces a lease-protected fixture as a teardown failure. This is shared harness code modified specifically for the lease contract. | Remove only the lease-protection adaptation when no scenarios can hold a lease. Retain the shared scenario teardown and ordinary close error handling. |
| R-18 | `src/composables/perf/closeAtScale.ts` | Existing close-at-scale performance scenario now checks the new `BoardCloseResult` and fails when the result is not `closed`. This is API fallout, not #734 timing instrumentation. | When the lease API and `BoardCloseResult` are retired or changed, restore this caller to the resulting typed close contract; do not remove the independent close-at-scale scenario. |

The full #738/#740 patch also changes unrelated library-import UX/operational contracts and node-ID encoding. Those are not #734 instrumentation and are deliberately not listed as measurement hooks.


## Toolchain ownership boundary

The standalone `perf:issue-734:capture` producer and `perf-issue-734-campaign-policy.ts` are now in `frontend/tools/issue-734-attribution/` alongside the analyzer and diagnostics. The generic `scripts/` directory retains only shared capture substrate consumed by the Issue734 toolchain and potentially reusable by other studies. The capture producer's package script, test entrypoint and strict Node-native TypeScript inclusion point to the dedicated directory.
