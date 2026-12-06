## Resume here

- Repository: KodBena/LengYue.
- Current work unit: **WU-10 — HeatmapChart decomposition**.
- **Branch:** `refactor/frontend-WU-10-heatmap-chart-decomposition`.
- **Base:** exact `main` SHA `833feccf4b188b885b03aafefbd3aca13d36fffb` (WU-09 merge + documentation closeout).
- **PR:** not opened yet.
- **Current design:** analysis produces semantic `HeatmapCell` values only. A chart-owned pure projector converts those typed cells into ECharts category coordinates (Black upper triangle, White lower triangle); ECharts itself owns grid-to-pixel transformation and canvas drawing. The component remains the canvas host and effect/lifecycle wiring layer.
- **Additional boundary:** zoom range is an absolute-ply range and should use `PlyIndex`, not an unqualified number tuple. ECharts callback arguments enter as `unknown`; only a validated heatmap-series event can become a typed cell interaction.
- **Preserved behavior:** keep the ECharts canvas renderer, progressive rendering, `full > data > axes` update promotion, 250 ms coalescing, latest-props-at-flush behavior, `lazyUpdate`, resize eligibility, capped init retry, WU-05 ResizeObserver ownership, WU-06 ECharts owner, and cancel-before-dispose teardown. No per-cell DOM/SVG nodes or custom canvas engine.
- **Validation constraint:** work is performed through the GitHub repository interface. No local checkout or runtime is available to this session; no local Vitest, typecheck, lint, build, browser or performance run is claimed.
- **Performance disposition:** the structural work relocates the coordinate projection from packet-driven analysis recomputation into the chart’s throttled render path. Deterministic unit/render-count and mounted lifecycle witnesses are being added, but no paired browser profile can be produced in this environment. No quantitative speedup/regression claim will be made; the remaining ADR-0009 evidence status will be stated explicitly.
- **WU-10 status:** in progress; the work-order checkbox remains `[ ]` pending implementation, witnesses, review, merge, and post-merge verification.

## Chronology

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

