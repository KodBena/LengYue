# Domain-seam implementation worklog — 2026-12-04

## Resume here

- Repository: `KodBena/LengYue`
- Working branch: `refactor/frontend-domain-seams-2026-12-04`
- Base: `main` at `85031a1dbf3fc108a5e1323ffc1fed877cfaad49`
- Initial branch checkpoint: `85031a1dbf3fc108a5e1323ffc1fed877cfaad49` (the append-only start-of-work checkpoint; later commits are recorded chronologically below).
- Mandate: implement all six behavioral/domain-boundary extractions from [PR #459](https://github.com/KodBena/LengYue/pull/459), against current `main`. Do not revive or rewrite the closed PR branch. The downstream generalized-knowledge SPA is the concrete second consumer: PR #459's own summary records that the extractions landed there first and were validated by its implementers before being offered upstream. The earlier conclusion that no second consumer existed was wrong.
- Invariants: behavior preservation except where a current contract makes the old shape obsolete; all existing Go behavior remains the default implementation; no persisted keybinding IDs change; no backend wire contract changes; no force updates or history rewrites.
- Six required seams:
  1. Library import: injectable admission predicate applied uniformly to direct file feeds and recursive dropped-directory traversal; default remains SGF.
  2. Mint modal: move optional Go/KataGo komi calibration UI and its policy behind a named slot and a typed pre-submit port. **Current implementation is batch minting**: calibration runs once per card, in selection order, before the single atomic batch request. The July single-draft hook must not be replayed literally.
  3. Card metadata: move Go/engine-specific fields behind a named slot; the generic panel owns only genuinely shared metadata fields.
  4. Navigator: inject per-delta undo/redo behavior into the LCA traversal, with the current Go delta applier as the default.
  5. Review session: inject domain operations for load, move/pass application, path/navigation, scoring and best-move follow-through; move intermission move-index navigation from the component to the session logic.
  6. Keybindings: split generic and Go-specific action declarations, then recompose the same flat registry without changing any persisted action identifier or handler semantics.
- Type-driven defect-class questions:
  - Policy embedded in a generic orchestrator: what capability type isolates the domain action, and what caller-owned typed port makes the adapter replaceable?
  - Presentation SFC carrying domain-specific mutable state: what generic shell contract excludes the Go-only fields?
  - Algorithm with inlined domain mutation: what typed delta-applier contract owns that mutation?
  - UI component calculating session/game-tree navigation: what session operation makes that policy unrepresentable in the component?
  - Admission filter applied only at one ingress: what function type is shared by every ingress, including recursive traversal?
  - Mixed action catalogue: what typed partitions preserve one registry while making the domain ownership explicit?
- Verification policy: typecheck, ESLint, production build and focused unit/integration tests. Hosted static CI does not run the Vitest suite; do not report runtime verification unless its output has been inspected.

## Chronological record

### 2026-12-04 — mandate correction and source audit

- Confirmed PR #459 was closed and unmerged, then read its full summary and the actual per-file patches. The summary explicitly identifies the downstream generalized-knowledge SPA as the first adopter and says its implementers used the extractions to address fork entanglement. This is direct second-consumer evidence; the prior "no second consumer" assessment is retracted.
- Read current `main` source rather than transplanting the stale July patch. The application has materially evolved: the mint path is now a single atomic batch request, and komi calibration is applied per card before that request. Other relevant evolved contracts include pass handling in review sessions and additional persisted keybindings.
- Read the applicable repository and frontend authoring/test instructions, and ADR-0012, ADR-0013, and ADR-0003 in full.
- Created this fresh feature branch from the current `main` SHA. No existing branch was moved.
- Next: implement the six seams as separate bisectable changes, update `frontend/FILES.md` for new source files, add focused contract tests, then inspect the committed diff and CI results. 


### 2026-12-04 — import admission port

- Added `LibraryImportFileFilter` as the typed admission-policy contract. `useLibraryImport` defaults to the existing case-insensitive SGF rule.
- Direct file feeds apply the policy before the shared import core. Recursive dropped-directory traversal applies the same policy while walking entries, then passes its admitted files directly to the core (no duplicate predicate call).
- Added a focused integration test proving the injected policy replaces the SGF default. Existing SGF path remains the default.
- Commit checkpoint: pending SHA verification and static/runtime test execution; the GitHub-hosted static workflow does not execute Vitest.


### 2026-12-04 — batch mint calibration port

- Added `MintBatchPreparationContext` / `MintBatchPreparationPort` over the existing `BuildBatchMintPayloadResult`; no duplicate wire DTO was introduced.
- `MintCardModal` now owns only callback registration and the point between batch construction and atomic submission. The Go/KataGo `KomiCalibrationControls` child owns UI state, engine gating, sequential per-card calibration, clamped summary, and calibration-specific error log.
- `App.vue` is the production composition root that supplies the child through the named slot. The existing integration test now mounts that same adapter; the batch-wide, ruleset-normalization, failure-before-wire, opt-out and clamp-summary assertions remain intact.
- This is an adaptation to the live batch contract, not a replay of the obsolete single-draft PR patch. Runtime test execution remains pending.


### 2026-12-04 — shared card-metadata panel boundary

- Replaced the shared panel's `ReviewCard` / `CardMetadataPatch` dependency with a domain-neutral display contract (`cardId`, optional tags, suspended) and `SharedCardMetadataPatch`.
- Moved Go-only move count, gamma/default-visits edits, analysis-config marker, and standalone reset-prior confirmation into `GoCardMetadataFields.vue`. Its patch contract is a `Pick` of only those Go-specific fields.
- Both production consumers (ReviewSessionPanel and ForestDirectory) now compose the Go field component explicitly in the named slot. Their existing metadata update/refresh handlers remain the effectful owners and still accept the full card patch union.
- Moved the existing gamma-label regression assertion to the new Go component. No component-render test was added, consistent with the current test-tree policy; typecheck/build plus focused source-contract tests remain to be run.


### 2026-12-04 — import filter ingress alignment and slot-style ownership

- The recursive drop walker now passes the same basename value that the other ingress paths pass (`File.name`) to the admission predicate; it no longer leaks an entry's full path into a filename contract.
- The plain file picker retains `.sgf` as its default accept hint, but removes that browser-level restriction for injected non-SGF policies. Admission remains enforced by the predicate.
- Added a nested dropped-directory integration case proving the custom predicate sees basenames at each depth and only admitted files reach the import service.
- Corrected the calibration child's label selector to target its own scoped labels rather than an ancestor-owned grid class.


### 2026-12-04 — domain-neutral tree navigation core

- Extracted the LCA traversal into `engine/tree-navigation.ts`, whose `TreeNavigationPort` and `DeltaApplier` types couple the generic state, node-id, node, delta, and replay-context parameters. The core itself has no BoardState, GameNode, NodeId, SGF, stone, capture, or ko dependencies.
- `engine/navigator.ts` now supplies the Go tree adapter and `goDeltaApplier`; the public `navigateTo(BoardState, NodeId)` remains the unchanged default entry point for every existing Go caller.
- The Go applier preserves the previous order and operations: undo in reverse to the LCA, derive board size once after undo, replay forward, update active-child indexes, update cursor, and write last-visited-descendant state along the target path.
- Added Tier-1 tests using a deliberately non-Go tree/state/delta model. The test pins LCA traversal, undo/redo order, branch selection, write-through memory, and same-target no-op.
- Runtime/typecheck execution remains pending.


### 2026-12-04 — review-domain adapter and chart navigation

- Added `ReviewDomainAdapter` parameterized by state, node identity, move input, analyzed-path shape, active-path shape, analysis packet, enrichment and score-result types. It owns content loading, current/path lookup, move/pass application, cursor navigation, delta scoring, and best-follow-through extraction.
- Moved the existing SGF / Go rules / navigator / KataGo operations to `go-review-adapter.ts`. `useReviewSession(boardIdRef)` remains source-compatible and defaults to this adapter; explicit adapter injection is available at the composition boundary.
- Moved the intermission chart's navigation entry point into `useReviewSession.navigateToMoveIndex`; the component now forwards the clicked index. The Go adapter owns the Go-specific two-ply mapping from a scored user move to the position before it, so a different domain can define its own mapping.
- The store-backed orchestration and retained visit snapshots remain typed to this application's `BoardState`; the adapter contract itself is generic and reusable by another domain host. Replacing the enclosing store/snapshot host is a separate composition concern, not misrepresented as accomplished by this adapter.
- Existing review move/pass integration coverage is the behavioral regression surface; runtime/typecheck execution remains pending.


### 2026-12-04 — keybinding domain partitions

- Split declarations into generic navigation/review/card groups and Go-specific engine/display/pass groups, exposing `GENERIC_KEYBINDINGS` and `GO_KEYBINDINGS`.
- Reconstructed `KEYBINDINGS_REGISTRY` by explicitly interleaving those source groups in the exact pre-existing order. No action object was duplicated or changed; all persisted id literals, handlers, predicates, defaults and dispatch modes are unchanged.
- Extended the catalogue's Tier-1 test to require every action in exactly one partition, preserve object identity between partition declarations and the registry, and pin the original 20-id registry order.
- Runtime/typecheck execution remains pending.


### 2026-12-04 — correction: non-game review adapter contract

- The earlier review-adapter shape still required `TNodeId`, paths and tree navigation. That would have forced the non-game knowledge-card adopter to manufacture a game-tree vocabulary; it was not a sufficient generic contract.
- Replaced it with `ReviewDomainAdapter<TState, TAction, TAttemptContext, TAnalysisPacket, TEnrichmentLookup, TScoreResult>`. Required operations are content loading, capture of opaque pre-action context, application of a typed action, scoring, and optional follow-through action. It does not require a tree, node identity, path, coordinate, or move index.
- Moved structural navigation into the separate `ReviewDomainNavigationAdapter<TState, TPosition>` capability. The Go adapter supplies that capability as well as a Go-specific extension needed by LengYue's existing board/query host.
- Added a Tier-1 non-game fixture modelling question/answer cards. The test exercises the generic transition and score contracts with no board, tree, node, path or Go types.
- The outer `useReviewSession` host still binds the existing application store, `BoardId`, and `BoardState`; this adapter contract is now reusable by a non-game session host, but that outer host itself is not claimed to be portable.


### Intermediate branch checkpoint — 2026-12-04

- This was the state at HEAD `f6c26367d3e315a436643b7bb2110319eb1c4ae0`, before the subsequent B2 keybinding partition, import/header alignment, source-map ordering and first-PR typecheck correction commits.
- At that checkpoint, the generic review-action contract had already been revised to remove node/path requirements. Its question/answer fixture was the non-game type witness.
- The outer `useReviewSession` host remained coupled to this SPA's `BoardId`, `BoardState`, session store, KataGo query service and per-board snapshots.
- The first static PR run had not yet occurred at this checkpoint; later verification is recorded below.


### 2026-12-04 — keybinding partition band correction

- Split B2 navigation from the non-game SRS/card partition. The exported partitions are now GENERIC_KEYBINDINGS (review/card), GAME_TREE_KEYBINDINGS (navigation), and GO_KEYBINDINGS (engine/display/pass).
- The full registry still interleaves those groups in the exact historical order. The unit test now pins both partition membership and registry ordering.


### 2026-12-04 — import source-map alignment

- Updated the useLibraryImport source header and FILES.md entry to describe the actual injectable file-admission contract and distinguish the SGF default from the predicate authority.


### 2026-12-04 — first PR typecheck correction

- The PR-triggered `frontend-static-ci` typecheck found two failure classes: three unresolvable imports in `KomiCalibrationControls.vue` (relative paths ascended one directory too far), and an unused `store` import left in `ReviewSessionPanel.vue` after the chart-navigation extraction.
- Type discipline: TypeScript module resolution and `noUnusedLocals` reject both classes in the checked tree; operational lapse: source-relative depth and stale imports were not checked with the compiler before the initial push.
- Corrected the import paths and removed the unused binding. The next PR workflow run is the verification gate for this correction; no local typecheck or Vitest run is claimed.


### 2026-12-04 — PR #523 static verification and remaining test obligation

- PR: [#523](https://github.com/KodBena/LengYue/pull/523), draft, base `main` at `85031a1dbf3fc108a5e1323ffc1fed877cfaad49`.
- Branch HEAD for the successful code-check run: `b19b31a7aea7e9100e58cd2741f497f72f33e61d`.
- First PR workflow run #108 failed at `vue-tsc -b`: incorrect relative paths in `KomiCalibrationControls.vue` and an unused `store` import in `ReviewSessionPanel.vue`. Both were corrected in the append-only commit above.
- PR workflow run [#109](https://github.com/KodBena/LengYue/actions/runs/47367161894) then passed: `vue-tsc -b`, `eslint .`, production build, and the workflow's two VM User Timing regression checks (`vmThreads` and `vmForks`).
- The full Vitest suite has **not** been run. Repository instructions require `npm run test:run` locally before merge; the static PR workflow intentionally omits the full suite. An isolated checkout attempt from this execution environment could not resolve `github.com`, so no local suite run is claimed.
- PR #523 remains draft and unmerged pending the focused and existing regression suites. Do not equate the green static workflow with test-suite completion.


### 2026-12-04 — owner-reported runtime and browser verification

- The repository owner reports running the frontend tests against implementation revision `2cb613f7a023456a0f87da365a27474f474e70b8`; no regressions were observed.
- The owner also exercised the browser at that revision and reported that it appeared to work correctly. This is recorded as a browser smoke check, not as a claim of exhaustive browser-matrix coverage.
- This closes the runtime-test obligation recorded in the earlier status section. These checks were performed by the repository owner; this execution did not independently reproduce them, and no unreported command, test count, browser matrix, or raw output is inferred.
- The hosted static workflow also passed on `2cb613f7a023456a0f87da365a27474f474e70b8`: typecheck, ESLint, production build, and the `vmThreads` / `vmForks` User Timing checks (run [#110](https://github.com/KodBena/LengYue/actions/runs/47367685106)).
- The implementation remains at `2cb613f7a023456a0f87da365a27474f474e70b8`; this entry is documentation-only. No executable source or test file changed after the reported runtime/browser verification.
- PR #523 is ready for human review; it remains unmerged pending review and the repository owner's merge decision.
