## Resume here

- Repository: KodBena/LengYue.
- Current work unit: **WU-10 — HeatmapChart decomposition**.
- **Branch:** `refactor/frontend-WU-10-heatmap-chart-decomposition`.
- **Base:** exact `main` SHA `833feccf4b188b885b03aafefbd3aca13d36fffb` (WU-09 merge + documentation closeout).
- **PR:** not opened yet.
- **Scope:** `frontend/src/components/charts/HeatmapChart.vue` and only the typed rendering contracts/tests/docs necessary to separate deterministic chart mapping/options/drawing policy from Vue surface/lifecycle wiring.
- **Known invariants from the current source/work order:** keep the ECharts canvas renderer; preserve the typed `HeatmapDatum`/`HeatmapCell` click/hover host contract; preserve the `full > data > axes` update-path promotion, 250 ms latest-props trailing throttle, `lazyUpdate`, resize eligibility, capped init retry, WU-05 ResizeObserver ownership, WU-06 ECharts owner, and cancel-before-dispose teardown. Do not introduce per-cell DOM/SVG nodes.
- **Initial evidence:** WU-09 closeout workflow [#208](https://github.com/KodBena/LengYue/actions/runs/47654946413) passed on base `833feccf4b188b885b03aafefbd3aca13d36fffb`. Current HeatmapChart source is approximately 270 lines and contains option construction, typed-prop state/update scheduling, ECharts lifecycle, and ECharts event-boundary handling in one SFC. The work order requires deterministic coordinate/draw witnesses, lifecycle/resize tests, render-count or profile evidence, and a hot-path no-layout-read check.
- **Defect reflex:** the generalized defect class and operational lapse are not yet established. Read the governing documents and full producer/consumer contracts before fixing or asserting a decomposition; record answers (a) and (b) before source changes.
- **Execution environment:** work is being done through the GitHub repository interface; no local checkout or runtime is presently available. Do not claim local Vitest, typecheck, lint, build, browser, or performance execution.
- **Next:** read the umbrella/frontend/test instructions and applicable ADRs end to end; inspect full HeatmapChart, its consumer, `useTriangularHeatmap`, relevant canvas precedent, test conventions, and historical heatmap worklog; then settle typed ownership boundaries and proof plan.

## Chronology

### 2026-12-06 — WU-10 opened

- Verified `main` at `833feccf4b188b885b03aafefbd3aca13d36fffb`.
- Verified WU-09 documentation closeout workflow [#208](https://github.com/KodBena/LengYue/actions/runs/47654946413) completed successfully.
- Created this dedicated branch directly from that exact main commit. No existing branch or history was changed.
- Initial source reconnaissance found HeatmapChart delegates cell rendering to ECharts' canvas renderer, accepts pre-projected `HeatmapDatum[]`, and owns separate full/data/axes update paths under a trailing throttle. This is provisional inventory, not yet a complete responsibility or defect diagnosis.
