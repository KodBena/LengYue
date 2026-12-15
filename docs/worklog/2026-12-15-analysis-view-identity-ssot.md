# Worklog — analysis-view identity SSOT closure (#585 / PR #590, 2026-12-15)

## Resume here

- **Repository:** `KodBena/LengYue`
- **Branch:** `fix/issue-585-card-analysis-view-context`
- **Base:** `main` at `9fea443d63103ccc89815608d3b58ffc1f528b24`
- **Original #585 implementation head:** `04e1754cba401aa24bdd694e05e1af12d8bdf2fb`
- **Current code head before this worklog update:** `e463c93016a9aae19c3ea172c8abbf39bb99be2f`
- **PR:** [#590](https://github.com/KodBena/LengYue/pull/590), draft, open, unmerged; preserve the maintainer testing gate.
- **Scope:** close the second query-builder gap and every identified board-scoped producer/reader shortcut that could independently select the active-profile analysis identity.
- **Core invariant:** one resolved `BoardAnalysisViewContext` (board id + descriptor + raw/enriched keys + saved/live config + engine overrides + seed names + selected model) is the identity authority for every board query producer and reader. Neither `analyzeRange` nor `analyzeActiveNode` may synthesize ambient identity or accept detached config overrides.
- **Do not:** make `RawKey` palette-dependent; merge the raw/enriched namespaces; add review-only guards while leaving a parallel query path; change proxy/backend.
- **Current verification:** hosted frontend static CI run [#374](https://github.com/KodBena/LengYue/actions/runs/49618071399) passed on `e463c93016a9aae19c3ea172c8abbf39bb99be2f` (full suite, both VM User Timing checks, request-counter contract, typecheck, lint, production build). The current follow-up commit after this verification is documentation-only.
- **Local verification:** no local checkout or package environment was available in this execution; hosted CI is the recorded executable verification.

## ADR-0000 disposition

**(a) Defect class.** A board-scoped analysis producer or reader derives its cache identity independently from the other participants. The concrete instance was `analyzeRange` using the saved review-card descriptor while `analyzeActiveNode` continued to use `activeAnalysisKeys`. Ponder keybindings, Follow Me, and Learn Path can invoke that second path on a review board. The resulting packets are written under keys the board's readers do not consult. The same defect class also includes board-scoped readers such as ToolbarEngineMetrics that bypass the board resolver.

**Type-level answer.** `BoardAnalysisViewContext` binds `BoardId` to the complete resolved view context. Its ready case carries the descriptor, raw/enriched keys, compiled/saved analysis config, engine overrides, seed-name vocabulary, and selected model. The canonical `deriveBoardAnalysisViewContext` resolver is the single board-to-active-profile/review-card selector. Both query constructors and all board-scoped readers require the board-bound context. The unavailable case cannot be passed to a query constructor. Board readers no longer accept the unbound `AnalysisViewContext` type.

**(b) Operational lapse.** Two query construction functions had separate identity-resolution logic, with no typed common input or exhaustive query-producer census. Several other board-scoped consumers retained an ambient-profile shortcut. Existing regression tests covered the range path and display readers, but did not exercise the second query builder under divergent review/live settings. The review also exposed that some reader signatures had not yet retained the board association even though their production callers passed it.

**Net / mechanism.** The required service and reader signatures are the compile-time net. Both range and one-shot queries consume the board context; restart thunks re-resolve through the same board selector. Timeline, ponder keybindings, Follow Me, Learn Path, performance scenarios, ToolbarEngineMetrics, board overlays, and chart readers use that resolver/context. Integration tests assert that a one-shot query's wire configuration and response ledger write both use the review card's identity, and that malformed card identity prevents dispatch before a move is applied. No allowlist of unreviewed ambient board readers remains in the inspected production call paths.

**Preserved invariants.** `RawKey` remains palette-independent; `EnrichedKey` remains palette/config-dependent. The review did not justify changing the two provenance strata. The reviewer's `JSON.stringify` hot-path concern was an unprofiled hypothesis; no speculative optimization was made.

## Independent review assessment

Review comment: [#7744246352](https://github.com/KodBena/LengYue/pull/590#issuecomment-7744246352).

| Review point | Independent disposition |
|---|---|
| Second query path in `analyzeActiveNode` | **Confirmed defect.** The ponder keybinding and Follow Me can reach it during review; both paths were migrated to the same board context contract. |
| Other ambient readers in ToolbarEngineMetrics and Learn Path | **Confirmed.** Both now resolve/use the board context; Learn Path's query and wait share the same captured context per walk step. |
| Dead `configOverride` / `overrideSettingsOverride` parameters | **Confirmed and removed.** The one-shot builder no longer exposes detached override parameters; its restart uses the canonical board selector. |
| Malformed-card dispatch refusal needs a direct test | **Valid.** Added a regression asserting no query/no wait/no board mutation and an error message when the saved analysis config is malformed. |
| Duplicate card descriptor resolution | **Confirmed and removed.** Review dispatch now calls `deriveBoardAnalysisViewContext(bId)`; it no longer independently derives a card descriptor. |
| `JSON.stringify` hashing cost | **Unverified conjecture.** No profile was supplied; left unchanged. |
| CI omits the unit suite | **Incorrect.** The repository's frontend test instructions and hosted run show the configured Vitest suite is part of frontend static CI. |
| Seed-name derivation and card-switch atomicity | **Sound observations.** The relevant implementation was independently inspected; no change was needed for those points. |
| Housekeeping / graph and identifier checks | `frontend/FILES.md` already contains the new composable. No new domain brand was introduced. The doc-graph generator could not be run in this GitHub-only environment because it requires a local git history; this is recorded as an environment limitation, not represented as completed. |

## Chronological

- **2026-12-15 — review assessed.** Read comment #7744246352, PR #590's patches, the two query builders, the Follow Me watcher, and the engine-ponder keybinding. Verified the primary query/view mismatch and the additional Learn Path and ToolbarEngineMetrics ambient readers.
- **2026-12-15 — query producer SSOT.** Introduced a board-bound ready context, centralized review-session status/card selection in `state/analysis-config.ts::deriveBoardAnalysisViewContext`, required it at `analyzeRange`, `analyzeActiveNode`, and `analyzeFullGame`, removed detached one-shot override parameters, and made restarts re-resolve through the same selector.
- **2026-12-15 — remaining producer/reader migration.** Migrated timeline queries, ponder keybinding, Follow Me, Learn Path on-demand query/wait, performance scenarios, ToolbarEngineMetrics, and board/chart readers. Reader hook signatures and overlay props now require `BoardAnalysisViewContext`.
- **2026-12-15 — regression coverage.** Migrated service fakes and service tests to the required context. Added a real one-shot service regression proving saved-card wire config/overrides and response ledger write use the card key rather than the live profile key. Added malformed-card no-dispatch/no-move regression.
- **2026-12-15 — hosted CI.** Run [#371](https://github.com/KodBena/LengYue/actions/runs/49615793857) passed on `c640305`: VM-thread and VM-fork User Timing checks, request-counter contract, full configured Vitest suite, typecheck, lint, production build. Later malformed-card regression is on `c9eb90a`; run #372 was in progress at the time of this update.

- **2026-12-15 — malformed-card regression CI correction.** Run [#372](https://github.com/KodBena/LengYue/actions/runs/49616634738) reached the full suite and failed only because the new test read `store.engine.messages[messagesBefore]` as though pushes appended. The sink prepends new messages, so that index referred to an older warning; all behavioral assertions before it (no board move, no query dispatch, no wait) passed. The test now inspects `messages[0]`, the newest entry. Run [#374](https://github.com/KodBena/LengYue/actions/runs/49618071399) on `e463c93016a9aae19c3ea172c8abbf39bb99be2f` passed every configured check: both VM User Timing tests, request-counter contract, full Vitest (including malformed-card refusal), typecheck, lint, and production build.

- **Next:** hand the still-draft PR to the maintainer for manual testing. Do not merge until the maintainer approves. Do not start #586 before #585 has been tested and merged.

## Environment limitation — doc-graph

The repository's doc-graph generator derives metadata from local git history. This execution had no local repository checkout, and the container could not reach GitHub to create one; the generated graph was therefore not regenerated. The generator's outputs were not hand-edited because that would fabricate history-derived data. This limitation must be surfaced at handoff.

## Appendix A — review comment verbatim

Source: https://github.com/KodBena/LengYue/pull/590#issuecomment-7744246352

````text
`analysis-service.ts:1051` is a second query-construction path that still uses `configOverride` and ambient keys. I need to know who calls it and whether review boards use it.

`useFollowMePonder` and a keybinding both call `analyzeActiveNode` and are not review-specific. One last check on whether either is guarded for review boards.

I read the core of PR #590 and found one real gap plus a few smaller points. This is a partial review, and I didn't run any code.

**What I read:**
- The PR description and the diff against `9fea443`.
- In full: `analysis-env.ts`, `analysis-config.ts`, `useBoardAnalysisViewContext.ts`, and the `useReviewSession.ts`, `analysis-service.ts` and `useEnrichedData.ts` changes.
- Skimmed: `BoardWidget`, `BoardTab`, `useAnalysisProjection`, `useMoveDeltaAnnotation`, and the names of the new tests.

**What I did not do:**
- I did not read the remaining ~25 consumer and test files line by line.
- I did not run `vue-tsc`, `eslint` or the test suite. `node_modules` is absent and package installs are off here.
- I haven't read `AGENTS.md`'s referenced ADRs or `docs/handoff-current.md`, so I make no claims about ADR compliance.

## Overall

The design holds together. A tagged `AnalysisViewDescriptor` and a resolved `AnalysisViewContext` are consumed by both the query path and the readers. Raw and enriched keys stay separate and the palette stays out of `RawKey`. Malformed card data returns an explicit "unavailable" rather than falling back to the active profile.

Two details I checked and found sound:
- **Seed names:** they now come from `bindings.state_fns` of the compiled config instead of `palette.state_fns`. That is the same key set, because `compileAnalysisConfig` copies `activePalette.state_fns` straight in. Active-profile behaviour is unchanged, except that the `palettes[0]` fallback now applies consistently.
- **Card switching:** `loadCard` sets `status = 'LOADING'` and `currentIndex` in one mutation. `descriptorForReview` therefore never sees an inconsistent pair there, and the other `-1` index states are all `LOADING` or `IDLE`.

## Main concern: a second query path still uses ambient keys

The PR moves `analyzeRange` to the descriptor. `analyzeActiveNode` (`analysis-service.ts` ~968–1051) is untouched. It still takes `configOverride` / `overrideSettingsOverride` and falls back to `activeAnalysisKeys.value`. In this PR, nothing passes it a descriptor.

`analyzeActiveNode` can run on a review board in at least two ways: the ponder keybinding (`keybindings-catalog.ts:253`) and Follow Me (`useFollowMePonder.ts:89`), which fires whenever the active board is already pondering. Neither checks for a review session. With a card whose saved config differs from the active profile:
- The ponder query writes packets under the active profile's keys.
- The board overlays, charts and move suggestions now read the card's keys.
- The ponder results therefore never appear on screen, and nothing says why.

That is the same query/reader disagreement the PR sets out to fix, in the other direction. A few options:
- Route `analyzeActiveNode` through the same descriptor resolution, using the board's context.
- Decline to ponder on a review board.
- State in the PR that ponder during review is out of scope.

I haven't confirmed that review boards can reach this state in practice. It is worth asking the maintainer.

## Smaller points

1. **Other ambient readers remain.** `ToolbarEngineMetrics.vue:231` and `useLearnPath.ts:799` still read `activeAnalysisKeys`. The PR doesn't claim to cover them. The toolbar metric can still show a decoy or empty packet while reviewing a card with a divergent config, so it seems worth a sentence in the PR.
2. **Dead parameters.** `analyzeActiveNode` keeps `configOverride` and `overrideSettingsOverride`, and its restart thunk forwards them (line ~1201). No caller passes them, so they are only there to be misused. If the second path migrates, they go away with it.
3. **Behavioural change on malformed cards.** Before, a present-but-odd `analysis_config` was passed through. Now `processUserMove` refuses and posts an error system message, and the board shows no analysis. That matches the stated contract. A test asserting that no query is dispatched in that case would pin it down. I saw the board-level "refused" test, but not one for the review dispatch side.
4. **Duplicate resolution.** `useReviewSession` calls `deriveReviewCardAnalysisViewDescriptor` itself, while the board context derives the same descriptor from `queue[currentIndex]`. They agree today because `currentCard` is that same lookup. Passing the board's resolved context into the dispatch would remove any chance of drift.
5. **Hashing cost.** `useEnrichedData` calls `JSON.stringify` of both keys and the seed names inside a watch source on every re-evaluation. It is probably negligible, but it is on a hot path that ADR-0010 cares about. It might be worth a quick profile.

## Housekeeping

- `frontend/FILES.md` gained its entry for the new composable, which is what the frontend `CLAUDE.md` asks for.
- I did not check `IDENTIFIERS.md`, the doc-graph, or the work-status store. They may or may not need updates.
- The PR is a draft, and the description says it is not meant to be merged until approved. The CI workflow it requests covers typecheck, lint and build, not the unit suite, so the ponder case above would not be caught by CI. The author runs the suite locally.
````
 
License: Public Domain (The Unlicense).


---

## Follow-on — query-scoped analysis waits (#586)

- **Date:** 2026-12-15
- **Branch:** `fix/586-query-scoped-analysis-wait`
- **Base:** `main` at `d24e5b9099630f3bbcf8b19f8a8130b0ab517201` (PR #590 merge commit)
- **Issue:** [#586 — Bind analysis waits to the query that was actually dispatched](https://github.com/KodBena/LengYue/issues/586)

### Defect analysis (ADR-0000 / ADR-0012)

**(a) Type that forecloses the defect class.** Completion evidence must be operation-scoped: a final packet carries the dispatch `QueryId`, target `NodeId`, and the final-only discriminant. A wait request requires the exact `QueryId` returned by dispatch. The shared `(RawKey, NodeId)` ledger cannot satisfy this contract because its visit-count merge is intentionally a display/cache projection and may reject a lower-visit packet from a valid sibling query.

**(b) Operational lapse.** `waitForAnalysis` observed that shared projection instead of the response stream for the query the caller had just dispatched. The per-query callback already carried the right identity, but the completion consumer did not.

### Implementation

- Added `QueryAnalysisChannel`, a non-buffering ephemeral fan-out keyed by `(QueryId, NodeId)`, with a type that admits only final packets and a terminal stop event. It retains no packets; listeners are released on resolution, timeout, abort, and `stopQuery`.
- `AnalysisService` validates the wire response's echoed `id` against the callback's captured `QueryId` before re-branding and handling it. Every normalized final raw packet is published to the query-scoped channel independently of whether `ledger.recordRaw` accepts it.
- Replaced the ledger watcher in `waitForAnalysis` with a required `WaitForAnalysisRequest` carrying `queryId`, `nodeId`, and `turnNumber`. Review grading and Learn Path pass the exact ID returned by their dispatch call. The merged ledger and its visit arbitration remain unchanged.
- Added real-`AnalysisService` WebSocket regressions for all three interleavings from #586: Ponder preview wins the high-visit ledger slot before a lower-visit review final; Ponder final arrives before the review final; and the review final settles before later Ponder packets.

### Verification / handoff

The implementation was authored through the GitHub API because no local checkout/package environment was available in this execution. Therefore no local typecheck, lint, or Vitest run is claimed. The PR's hosted frontend static CI is the executable verification gate; report its exact result before treating this work as validated. The earlier #585 / PR #590 handoff above is historical; PR #590 has since merged at the base recorded here.


### CI correction — first hosted run

- **Run:** `frontend-static-ci #377` on the initial #591 head.
- **Result:** 337 test files / 4,076 tests passed; the two new ledger-projection assertions failed at runtime because this test file had not imported the production `ledger` singleton. The query-scoped resolution assertions immediately before them had passed.
- **Correction:** Import the same `ledger` singleton used by `AnalysisService`; do not construct a test-local ledger. Typecheck/lint/build had been skipped by the workflow after the test failure; they remain pending on the corrected head.

### Corrected-head verification

- **Run:** [`frontend-static-ci #378`](https://github.com/KodBena/LengYue/actions/runs/49647389763), commit `97683532f0d8fae411ad7dca42ee7fadb5c3d946).
- **Conclusion:** success. The configured Vitest suite passed (338 files passed, 3 skipped; 4,078 tests passed, 8 skipped; 24.36 s). Typecheck, lint, and production build also passed.
- **Disposition:** the ledger binding error from run #377 was confined to the two new test assertions and was corrected by importing the production singleton. No local execution is claimed; the full hosted gate is green on the corrected code head.
