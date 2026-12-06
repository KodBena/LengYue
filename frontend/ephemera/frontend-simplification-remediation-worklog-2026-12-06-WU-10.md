## Resume here

- Repository: KodBena/LengYue.
- Current work unit: **WU-10 — HeatmapChart decomposition**.
- **Branch:** `refactor/frontend-WU-10-heatmap-chart-decomposition`.
- **Base:** exact `main` SHA `833feccf4b188b885b03aafefbd3aca13d36fffb`.
- **PR:** [#534](https://github.com/KodBena/LengYue/pull/534), ready for review, open and unmerged, targeting `main`.
- **Implementation head:** `68b5df777671eaddcc108c1de3a260fa6914c7da`.
- **Exact final PR-head hosted CI:** [`frontend-static-ci` run #218](https://github.com/KodBena/LengYue/actions/runs/47658913157) passed on `5e7bdb2ea7466f891b89d2a8d22c47bea51ce68f`: both VM User Timing modes, request-counter contract, full configured Vitest (**326 files passed / 3 skipped; 3,904 tests passed / 8 skipped**), Vue/TypeScript typecheck, ESLint, and production build. [Run #217](https://github.com/KodBena/LengYue/actions/runs/47658640821) had already passed on the implementation head.
- **Implementation:** shared semantic `HeatmapCell`/result/source types; `useTriangularHeatmap` returns semantic cells; a checked colour-local index constructor owns domain minting; a partial parity-aware inverse returns `null` for invalid colour/ply pairs; pure chart-owned modules project to ECharts coordinates/options and validate ECharts event envelopes.
- **Render locality:** the parent passes a stable `HeatmapChartSource` port and no longer binds packet-derived counts/min/max in its template. HeatmapChart reads the source only in watchers/update effects; its render function does not subscribe to packet-driven cells. The 250 ms throttle still reads the latest source snapshot at flush time.
- **Preserved chart contract:** canvas renderer; Black upper / White lower triangle; `full > data > axes` promotion; 250 ms trailing coalescing; `lazyUpdate`; current category and zoom semantics; progressive rendering; WU-05 ResizeObserver and WU-06 ECharts owner; capped init retry; cancel-before-dispose teardown; no per-cell DOM/SVG nodes.
- **Performance evidence:** the deterministic render-count positive/negative controls and post-resize no-layout-read witness pass in CI. No local browser/runtime is available for a before/after trace, so no quantitative performance improvement or non-regression claim is made; live ADR-0009 capture remains unsubstantiated for maintainer-side review.
- **Validation provenance:** CI #209 exposed one stale test oracle and CI #213 exposed eight non-adjacent brand-assertion justifications; both were corrected before #217. Intermediate CI #215 passed on an earlier implementation head. Full chronology and defect reflexes are below.
- **WU-10 status:** implementation and hosted validation are green; the work-order checkbox remains `[ ]` pending maintainer review, any requested live verification, merge, and post-merge CI.

## Chronology
### 2026-12-06 — WU-10 opened

- Verified `main` at `833feccf4b188b885b03aafefbd3aca13d36fffb`.
- Verified WU-09 documentation closeout workflow [#208](https://github.com/KodBena/LengYue/actions/runs/47654946413) completed successfully.
- Created this dedicated branch directly from that exact main commit. No existing branch or history was changed.
- Initial source reconnaissance found HeatmapChart delegates cell rendering to ECharts' canvas renderer, accepts pre-projected `HeatmapDatum[]`, and owns separate full/data/axes update paths under a trailing throttle. This is provisional inventory, not yet a complete responsibility or defect diagnosis.


### 2026-12-06 — WU-10 defect reflex and ownership decision (before implementation)

**(a) Generalized defect classes and typing discipline**

1. **Presentation coordinates mixed into the domain result.** The current producer returns `HeatmapDatum`, whose `value` is already an ECharts `[x, y, value]` tuple. It also encodes the Black-upper / White-lower presentation convention by swapping `s/t` for White before the renderer receives it. This makes analysis production aware of renderer coordinate policy and lets the renderer only forward a shape that is already presentation-specific. The class is foreclosed by separating semantic `HeatmapCell` from renderer-owned `HeatmapChartDatum`: `useTriangularHeatmap` returns cells with colour-local branded indices and score only; one pure chart projection converts those cells into ECharts coordinates. The physical grid-to-pixel conversion remains ECharts' responsibility through its category axes and canvas renderer; no parallel pixel geometry is introduced.
2. **Absolute-ply ranges widened to bare numbers at the chart boundary.** `MultiresolutionIntervalPanel` passes the analysis selection range, whose semantics are `PlyIndex`, but `HeatmapChart.zoomRange` accepts `[number, number]`. The public input type should carry `readonly [PlyIndex, PlyIndex] | null`, so a colour-local move range cannot be passed as a view range without crossing a named conversion boundary.
3. **Untrusted renderer events asserted into domain values.** ECharts parameters enter click/hover handlers as `any`, followed by `params.data.cell as HeatmapCell`. The generalized class is an external, weakly typed event envelope being treated as an already-validated domain value. The renderer boundary should accept `unknown`, validate event/series identity and the projected datum/cell relationship, and produce a closed interaction union (`cell-click`, `cell-hover`, `cell-leave`) only for a valid event. Malformed or foreign events must not escape to the host.

**(b) Operational lapse**

- The 2026-05-01 typed heatmap commit `d523a839674c501a2200b33a8459460d0447bee7` correctly introduced the typed `HeatmapCell` and stated that triangle-half layout was presentation policy for the ECharts adapter, but the producer still authored and returned the ECharts coordinate tuple, including White's axis swap. There was no separate typed rendering projection owner to enforce that stated boundary.
- The 2026-05-06 canvas/throttle commit `72c7cb518f00193d4aedc97d0321d899bda07fe3` added canvas selection, three update paths, throttling and ECharts option construction in the SFC. Later WU-05/WU-06 work centralized observer and instance ownership, but the deterministic projection/option policy and loose event decoding remained in the same component. The SFC is now 300 lines, above the 250-line budget.
- The existing ECharts consumer integration test verifies initialization, ResizeObserver resize, disposal and disconnect, but does not independently witness the coordinate projection, option frames, interaction decoding, throttle mode promotion, or the absence of layout reads on the data/axis update path. No dedicated pure heatmap projection/option tests or HeatmapChart render-count guard were found in the inspected tree.

**Boundary decisions before implementation**

- Move `HeatmapCell` to the shared component-independent chart-contract module (`src/types/charts.ts`), since both the analysis producer, summary consumer, host panel, and chart adapter exchange this semantic value.
- Change `HeatmapResult.matrix` to `cells: readonly HeatmapCell[]`; keep the one aggregation/lookup authority shared by `useIntervalSummary` and `MultiresolutionIntervalPanel`. Update every source/test consumer rather than retaining a misleading ECharts-shaped alias.
- The chart-owned pure projection produces a private ECharts datum containing `value: readonly [x, y, value]` plus the original `HeatmapCell`; it owns the White-axis flip and the `PlyIndex` → category-window projection. The producer does not know ECharts coordinate representation.
- Split deterministic option construction / update patches from the SFC's Vue, timer, ECharts instance, and resize-observer effects. Keep theme reads in the component at the option boundary and pass resolved theme values into the pure builder.
- Decode ECharts events at one `unknown` boundary; no raw `any` and no unchecked assertion to `HeatmapCell`.
- Prove with pure projection/option/event tests, mounted ECharts option/update/lifecycle tests, a render-count guard (with a live positive control), and a client-dimension read-count witness showing that data/axes updates do not synchronously read layout. The only post-initialization size read should be at the ResizeObserver callback/resize boundary.



### 2026-12-06 — WU-10 semantic and renderer boundary implemented

- **Semantic contract:** moved `HeatmapCell` into `src/types/charts.ts`, alongside `HeatmapResult` and the stable `HeatmapChartSource.read()` port. `useTriangularHeatmap` now returns `cells: readonly HeatmapCell[]`; it no longer constructs ECharts tuples or swaps White's axes. Its one aggregation authority remains the source for both the chart panel and `useIntervalSummary`; the summary still looks up the producer's actual cell values rather than recomputing them.
- **Renderer policy:** added `heatmap-chart-options.ts`. It owns the Black-upper / White-lower ECharts category-coordinate mapping, absolute-ply zoom-to-category-axis window, and typed full/data/axes option frames. ECharts still owns Cartesian grid-to-pixel transformation and canvas graphics; no second drawing engine or per-cell DOM nodes were added.
- **Event boundary:** added `heatmap-chart-events.ts`. ECharts event input is `unknown`; the decoder verifies series identity, semantic cell shape/range, and that the emitted data tuple agrees with the cell's colour-dependent projection. Malformed/foreign events produce no host event. Click/hover/leave remain a closed interaction union.
- **Read locality:** `MultiresolutionIntervalPanel` creates one stable `HeatmapChartSource` object over the computed analysis result and passes that object to HeatmapChart. Its template no longer reads the packet-driven result. HeatmapChart subscribes through effect-only watchers and reads the latest result at the throttled flush, so packet changes do not become component props or render dependencies.
- **Preserved lifecycle/update semantics:** retained canvas `echarts.init`, progressive settings, `full > data > axes` mode promotion, 250 ms trailing throttle, latest-snapshot-at-flush behavior, `lazyUpdate`, resize eligibility, capped init retry, WU-05 observer/WU-06 ECharts ownership, and throttle cancel before disposal. The axes patch does not traverse cells or read layout; only initialization/retry and the observer callback inspect container dimensions.
- **Tests added/updated:** pure coordinate/axis/option tests; event-decoder acceptance/rejection tests; live shared-cell interval-summary and no-parallel-recompute witnesses migrated to semantic cells; mounted ECharts consumer test covers canvas initialization, projected values, event forwarding/rejection, axes-only patch, data-only patch, simultaneous full/data/axes promotion, resize/disposal, and client-dimension read counts; render-count guard proves packet source changes redraw ECharts without invoking the component render function, with a prop-change positive control.
- **File map:** registered both new chart modules and updated the descriptions of the semantic producer and interval-summary consumers.
- **Performance evidence:** the deterministic render-count and no-layout-read witnesses cover the intended structural invariants. No live browser before/after profile is available in this execution environment; no quantitative performance improvement or non-regression claim is made. ADR-0009 live profile evidence remains explicitly unsubstantiated for maintainer-side review rather than being represented as captured.



### 2026-12-06 — WU-10 test-oracle mismatch found by CI; defect reflex before correction

- **Observed diagnostic:** PR workflow [#209](https://github.com/KodBena/LengYue/actions/runs/47657721831) passed both VM User Timing modes and the request-counter contract. Vitest ran 3,910 tests: 3,901 passed, 8 skipped, and one failed in the mounted HeatmapChart update-path integration witness. The failure is the expected projected tuple value `0.5` disagreeing with the final snapshot's actual `HeatmapCell.value` of `0.4`; the earlier data-only step had changed a different snapshot to `0.5`, but the next full snapshot re-created a cell from the original `0.4` fixture.
- **(a) Type/discipline that forecloses the class:** the generalized class is an expected-value oracle duplicating state independently from the typed input fixture. The test should create one immutable, typed `HeatmapCell` for the full-mode snapshot and derive the expected ECharts tuple's score and coordinates from that same cell (`[x, y, cell.value]`). This makes a mismatched fixture value and expected datum impossible to author as separate numeric claims in this witness. The pure projection suite remains the independent oracle for the colour-dependent coordinate mapping.
- **(b) Operational lapse:** when the test transitioned from the data-only update (`0.5`) to the full-mode promotion, it changed the cell's `t` coordinate but reused the original `blackCell` fixture without carrying forward its updated `value`. The expected tuple then hard-coded `0.5`. The authored test was not executed locally before commit because this session has no checkout/runtime; the first hosted full-suite run exposed the stale fixture.
- **Disposition:** correct only the test fixture/oracle relationship. No production code change is indicated by this failure. Re-run the exact PR-head workflow through completion before treating source/type/build validation as green.



### 2026-12-06 — WU-10 branded-index boundary and inverse-contract correction (before implementation)

**(a) Type/typing discipline that forecloses the class**

- **Unnecessary brand erasure:** `ColorMoveIndex` and `PlyIndex` are branded numbers and remain assignable to `number`; arithmetic consumers can use them directly. Erasing them with `as number` re-opens an unchecked cast surface without providing any additional capability. Remove those erasures.
- **Unvalidated brand minting:** numeric results at the raw triangular-data and inverse-range boundaries need to become `ColorMoveIndex`. A single named constructor `colorMoveIndexFromNumber(number): ColorMoveIndex` validates that its input is a non-negative safe integer before the one localized brand mint. Its typed signature is the named construction boundary; malformed numeric proxy coordinates fail loudly rather than being laundered into the domain.
- **Parity-mismatched inverse conversion:** `plyToColorMove(ply: PlyIndex, color: StoneColor): ColorMoveIndex` currently admits any pair, including a White ply paired with Black, which can compute a fractional index that is then asserted to be an integer brand. The corrected contract is `plyToColorMove(ply, color): ColorMoveIndex | null`: only a non-negative integral colour-local index is returned; wrong parity/root positions are explicitly absent. Consumers must handle the absence. This makes a mismatched colour/parity pair unrepresentable as a successful conversion result.

**(b) Operational lapse**

- The original implementation relied on local comments that described the conversion invariant at function scope, but the cast-hygiene gate requires the justification adjacent to each cast. The later line-layout change moved the casts away from those explanatory comments; no exact-head lint run was made before opening the PR because this execution context has no checkout/runtime.
- The inverse helper's original tests concentrated on the PlyIndex ↔ ColorMoveIndex range projection and round-trip for valid inputs, but did not exercise a mismatched colour/parity pair. The signature therefore claimed an unconditional result that arithmetic could not honor for every representable argument pair. The current caller obtains the colour from the node whose path index it passes, so the common call path obeys parity; the helper's public contract nevertheless admitted invalid pairs.

**Correction boundary:** the helper and its direct consumer/test witnesses will be corrected together. No lint suppression or global rule relaxation is acceptable.



### 2026-12-06 — WU-10 branded-index boundary and chart validation completed

- **CI #213 diagnostic:** hosted Vitest passed (**326 files passed / 3 skipped; 3,902 tests passed / 8 skipped**) and typecheck passed, but ESLint failed with eight non-adjacent cast-justification errors in `useTriangularHeatmap.ts`. The two `as number` brand erasures were unnecessary because branded numbers are already arithmetic operands; the remaining mint sites needed a single checked boundary and explicit adjacent rationale. No suppressions were introduced.
- **Branded numeric boundary:** added `colorMoveIndexFromNumber`, which accepts only non-negative safe integers and owns the one localized `ColorMoveIndex` mint. Both Black and White triangular records now pass through `triangularHeatmapCell`, which validates integer coordinates and the proxy's `s ≤ t` triangular ordering before producing a semantic `HeatmapCell`.
- **Forward/inverse conversion:** removed redundant brand erasure from arithmetic. `colorMoveToPly` remains the single typed forward conversion. `plyToColorMove` now returns `ColorMoveIndex | null` and explicitly rejects root, wrong-colour parity and negative/non-integral results. `useMoveDeltaAnnotation` handles the absence and compares the brand directly with the raw numeric series key (branded numbers remain assignable to `number`).
- **Witnesses:** extended `plyRangeToColorMoveRange.test.ts` with valid Black/White inverse round-trips and root/wrong-parity rejection. Updated `IDENTIFIERS.md` so the documented mint origin and inverse contract match the implementation.
- **Intermediate exact-head CI:** [run #215](https://github.com/KodBena/LengYue/actions/runs/47658495511) passed on `a40033f40e57b3b2fe0c8e8bd2b2fbaaa159742e`: both VM User Timing modes, request-counter contract, full configured suite (**326 files passed / 3 skipped; 3,904 tests passed / 8 skipped**), typecheck, lint, and production build. Later source/identifier consolidation is covered by #217.
- **Final implementation-head verification:** [run #217](https://github.com/KodBena/LengYue/actions/runs/47658640821) passed on exact head `68b5df777671eaddcc108c1de3a260fa6914c7da`, including both VM User Timing modes, request-counter contract, full configured suite (**326 files passed / 3 skipped; 3,904 tests passed / 8 skipped**), typecheck, lint, and production build.
- No local npm/test/typecheck/lint/build/browser command is claimed. No live performance trace or quantitative no-regression claim is made; maintainer-side real-browser review remains outstanding.



### 2026-12-06 — WU-10 final PR-head validation and review handoff

- **Final PR head:** `5e7bdb2ea7466f891b89d2a8d22c47bea51ce68f`. This includes the implementation, tests, identifier/source-map changes, and WU-10 execution log.
- **Final exact-head hosted CI:** [`frontend-static-ci` run #218](https://github.com/KodBena/LengYue/actions/runs/47658913157) passed: VM User Timing vmThreads/vmForks, request-counter signal contract, full configured Vitest (**326 files passed / 3 skipped; 3,904 tests passed / 8 skipped**), Vue/TypeScript typecheck, ESLint, and production build.
- **PR status:** #534 is ready for review, open, and unmerged. It has 19 commits ahead of its exact base `833feccf4b188b885b03aafefbd3aca13d36fffb`, zero commits behind. No force-update, squash, rebase, or history rewrite was used.
- **Remaining maintainer evidence:** manually exercise the multiresolution chart, cell click/hover/leave and interval-summary consistency, and resize behavior in the live SPA. No local browser session or ADR-0009 before/after profile was produced by this assistant. The deterministic render-count and no-layout-read witnesses are green; no quantitative performance claim is made.
- At this review handoff, WU-10 remained unchecked pending maintainer SPA review, merge, and post-merge CI; the completed closeout is recorded below.

### 2026-12-06 — WU-10 maintainer review, merge, and closure

- **Maintainer SPA review:** the maintainer reported that tests pass and the SPA behaves as expected. This closes the manual review items for heatmap rendering, cell interaction, interval-summary consistency, and resize behavior.
- **Merge:** PR [#534](https://github.com/KodBena/LengYue/pull/534) was merged into `main` using GitHub's normal `merge` method. No squash, rebase, force-push, or history rewrite was used.
- **Merge commit:** `9f8bc28bb7ec9059c38439018e9722a8322f7ec8`. The `main` branch was verified to point to this commit.
- **Post-merge verification:** [`frontend-static-ci` run #220](https://github.com/KodBena/LengYue/actions/runs/47660178127) completed successfully against the merge commit. Both VM User Timing modes and the request-counter signal contract passed; the full configured suite reported **326 files passed / 3 skipped; 3,904 tests passed / 8 skipped**; typecheck, ESLint, and production build all passed.
- **Performance evidence boundary:** the deterministic render-count witness and no-synchronous-layout-read witness passed. No live before/after browser profile was captured, so this closeout makes no quantitative performance-improvement or latency non-regression claim. The WU-10 work-order witness permits render-count evidence as the alternative to a profile.
- **Disposition:** implementation, semantic projection/event boundaries, behavior witnesses, source documentation, maintainer SPA review, merge, and post-merge CI are complete. WU-10 is therefore marked `[x]` in the work order.
