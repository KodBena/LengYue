# Worklog — analysis-view identity SSOT closure (#585 / PR #590, 2026-12-15)

## Resume here

- **Repository:** `KodBena/LengYue`
- **Branch:** `fix/issue-585-card-analysis-view-context`
- **Base:** `main` at `9fea443d63103ccc89815608d3b58ffc1f528b24`
- **Starting revision:** `04e1754cba401aa24bdd694e05e1af12d8bdf2fb`
- **PR:** [#590](https://github.com/KodBena/LengYue/pull/590), draft, unmerged; preserve maintainer testing gate.
- **Scope:** close the second query-builder and remaining board-scoped consumers that can resolve analysis identity independently of the active review card.
- **Core invariant:** one resolved, board-owned `AnalysisViewContext` (board id + descriptor + raw/enriched keys + saved/live config + seed names + selected model) is the identity authority for every board query producer and reader. `analyzeRange` and `analyzeActiveNode` must not synthesize ambient identity internally or accept detached config overrides.
- **Do not:** make `RawKey` palette-dependent; merge the raw/enriched namespaces; add review-only guards while leaving a parallel query path; change proxy/backend.
- **Verification:** hosted frontend workflow runs the configured Vitest suite, VM-thread/fork checks, request-counter contract, typecheck, lint, and production build. Local suite availability has not been established in this session.

## ADR-0000 disposition

**(a) Defect class.** A board-scoped analysis producer or reader derives its cache identity independently from the other participants. The concrete instance was `analyzeRange` using the saved review-card descriptor while `analyzeActiveNode` continued to use `activeAnalysisKeys`; ponder keybinding, Follow Me, and Learn Path can invoke that second path on a review board. The resulting packets are written under keys the board's readers do not consult. The same class also includes board-scoped readers such as ToolbarEngineMetrics that still bypass the board resolver.

**Type-level answer.** Introduce a required `BoardAnalysisViewContext` whose ready case carries `boardId` and the complete resolved view context. Make both AnalysisService query constructors consume the ready context as their board identity input; remove the optional descriptor/config override fallbacks. Put review-session status/card selection in the state-layer resolver used by both the query-producing composables and the reader composable. The unavailable case remains explicit and cannot be passed to a query constructor.

**(b) Operational lapse.** Two query construction functions had separate identity-resolution logic, with no typed common input or exhaustive query-producer census. Several other board-scoped consumers retained an ambient-profile shortcut. Existing regression tests covered the range path and display readers, but did not exercise the second query builder under divergent review/live settings.

**Net / mechanism.** The required service signature is the primary compile-time net. Integration tests will cover card-vs-profile divergence at the one-shot query boundary and confirm malformed review identity prevents dispatch. The repository call-site census must be repeated after migration; no allowlist of unreviewed ambient readers is introduced. No perf optimization is justified from the reviewer's unprofiled `JSON.stringify` observation.

## Chronological

- **2026-12-15 — independent review assessment.** Read comment [#7744246352](https://github.com/KodBena/LengYue/pull/590#issuecomment-7744246352), PR #590's patches, the two query builders, the Follow Me watcher, and the engine-ponder keybinding. Confirmed both ponder callers can invoke `analyzeActiveNode` on a review board without a review-state guard; that builder uses active-profile config/keys while the migrated readers use the card context. Also confirmed Learn Path's on-demand request/wait pair and ToolbarEngineMetrics still read the active raw key. The reviewer's statement that hosted CI omitted the suite is incorrect: `frontend/tests/CLAUDE.md` says the configured Vitest suite is part of the hosted workflow. Hashing-cost speculation is unverified.
- **Next:** centralize board-context resolution in `state/analysis-config.ts`; make query constructors accept the resolved ready board context; migrate all production producers/readers and integration fakes/tests; run hosted CI and record exact head/status here before handoff.

License: Public Domain (The Unlicense).
