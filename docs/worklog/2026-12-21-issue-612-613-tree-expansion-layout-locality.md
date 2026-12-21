# Issues #612 + #613 — game-tree expansion and layout locality

- **Status:** PR [#668](https://github.com/KodBena/LengYue/pull/668) is open; current implementation and hosted verification are complete, awaiting review.
- **Branch:** `fix/issue-612-613-tree-locality`
- **Base:** `main` at `3abf8a77ba8522923a7432417caa21902f6a2e1e`.
- **Issues:** [#612 — Keep variation-tree expansion local to the explicitly opened path](https://github.com/KodBena/LengYue/issues/612); [#613 — Lay out independent game-tree branches compactly and locally](https://github.com/KodBena/LengYue/issues/613); parent [#666](https://github.com/KodBena/LengYue/issues/666).

## ADR-0000 reflex

### Rule 2(a): types / structures that foreclose the defect classes

**#612 — under-keyed branch visibility.** A parent `NodeId` does not identify a branch: a fork owns multiple directed edges, each independently revealable by navigation. The state key must carry both endpoints, `(parent NodeId, child NodeId)`. `BranchKey` is a game-coupled brand; its sole factory uses an injective length-prefixed tuple encoding. `NodeId` is only a string brand, not a UUID-constrained grammar, so a delimiter-joined encoding is not sound.

The expansion contract receives the node graph where it must enumerate the parent's variation children. Cursor-driven reveal adds only the traversed non-mainline edges. The explicit toggle remains an aggregate command: it opens all outgoing variation edges when any are hidden, and collapses all of them when all are open.

**#613 — allocation by visitation count.** A global counter is not a representation of occupied geometry. Each relative subtree layout carries its exact occupied tracks at each depth; each variation subtree is placed at the first positive offset whose translated per-depth occupancy does not intersect the already allocated sibling occupancy. Positions are materialised in a separate traversal from the relative layout tree, avoiding repeated copying of every descendant position map.

### Rule 2(b): operational lapse

The expansion API accepted only the parent id, making a coarse parent-wide boolean look like the natural representation. Cursor traversal and explicit user expansion were conflated, and tests did not assert that a visited path leaves other siblings hidden.

The layout pass incremented a DFS-global `maxTrack` for every variation edge. It tracked how many variation edges had been visited, not where earlier subtrees actually occupied space. Tests did not assert collision freedom, first-fit reuse across disjoint depths, or locality of an independent branch when an unrelated deep variation is removed.

## Commissioned analysis: corrections and retained conclusions

The analysis correctly located both root causes and the one-PR composition. Its following details are corrected here rather than copied as mandate:

- A `parent:child` string key is **not** injective under this repository's actual `NodeId` contract. `NodeId` is `Brand<string, 'NodeId'>`; no UUID or delimiter restriction exists. The implementation uses length-prefix encoding and tests a delimiter-collision pair.
- The suggested `toggle(parent)` / `isBranchExpanded(parent)` contracts cannot discover the children without a graph. The typed operations therefore receive the graph explicitly; no shadow child registry is introduced.
- Revealing another sibling does not, in general, imply a wider grid. The integration assertion is visibility-based. Width is asserted only in the occupancy fixture where a genuine same-depth collision requires another track.
- The test guide is `frontend/tests/CLAUDE.md`, not `tests/CLAUDE.md`. Composable behaviour tests belong in the integration tier; the unit tier is reserved for pure, non-reactive logic.

## Outward survey

| Candidate | Verdict | Structural distinction |
|---|---|---|
| `useForestNavigation` / `ForestTreeNav` | Disconfirmed | Persisted game/root expansion is a user-selected whole-node browser; it has no cursor-path auto-reveal and no sibling-subtree grid allocator. |
| `useCardTreeData` / `useCardTreeProjection` / `CardTreeWidget` | Disconfirmed | Expansion keys identify an individual card stub or cold-leaf bucket. The projection is active/context/stub/bucket summarisation; ECharts owns chart layout. No parent-keyed Go-branch reveal or DFS track allocator. |
| `BoardVariationsOverlay` | Disconfirmed | Stateless sibling markers on the board; no tree pruning or layout. |
| `useVariationPath` | Disconfirmed | Derives the active root-to-leaf path; it does not own visibility state. |
| `deriveBranchRangeKey` / `useAnalysisTimeline` | Adjacent; no current defect demonstrated | Separate persistent analysis-range cache, not TreeWidget visibility. Current production NodeId mint sites use `root-`/`node-` prefixes plus short base-36 strings, excluding `:` and `|`; however `NodeId` is only a string brand and `asNodeId` accepts arbitrary strings, so delimiter safety is not guaranteed by the type. This candidate is not changed here; it merits a separate decision if arbitrary NodeId payloads are supported. |
| `MoveSuggestions` / `PreviewBoardPanel` | Disconfirmed | PV hover is an imperative board overlay, not an addressable game-tree expansion state. |
| `HorizontalTimelineVisualizer` | Disconfirmed | Timeline data-track canvas and slider; no tree branches. |
| `state/feasible-layout.ts` | Disconfirmed | Pixel-region feasibility and sovereignty solver, not node/depth/track placement. |
| `engine/tree.ts` + `useTreeExpansion` + `useTreeLayout` + `TreeWidget` | Confirmed | The only matching game-tree visibility and grid-allocation mechanism found. |

The two issues remain the canonical records for their already-filed classes. The closure denominator check is not applicable: neither defect class is a resource ceiling or numeric bound.

## Scope fence

One branch and one PR for #612 and #613. Preserve the current-node-is-visible invariant, explicit parent-toggle affordance, per-item render memoisation and linear-navigation no-layout-churn guard. Preserve the `local/hand-rolled-path-walk` exemption and `parentIdForToggle: NodeId | ''` sentinel; neither is in scope. Persisted state is per TreeWidget composable instance, not session state, so no migration is expected.

## Verification record

Authoring is through GitHub's repository API in this session; no local checkout or command runner is available. Tests, typecheck, lint, and build have **not** been run locally. The authoritative hosted `frontend-static-ci` workflow will be checked on the PR; no green result will be claimed before it is observed.

The repository work-status ledger is operated by `./autoharn led` per `AGENTS.md`. No such executable/connector is available in this session, so that separate ledger mutation is not claimed. This committed worklog and the canonical issue/PR comments preserve the implementation evidence available here.


## Implementation delivered

The branch replaces the parent-wide visibility set with `ReadonlySet<BranchKey>`, where `BranchKey` denotes one directed `parent NodeId → child NodeId` edge. The key is minted by the sole `treeBranchKey` factory using length-prefix encoding, which is injective for arbitrary branded-string contents. Cursor-driven reveal adds only off-mainline edges on the path from the root to the current node. The explicit branch-point control remains an aggregate open/close operation over all variation children at that fork; its contract receives the graph rather than maintaining a second child registry.

`filterToExpandedSubtree` applies the edge predicate at every parent. `TreeWidget` still mounts and scrolls the current node through the existing immediate watcher; per-item render memoisation and the no-op-on-already-visible cursor guard remain in place. The render-count guard's rationale now reflects that a mainline contains no variation edges to reveal.

The layout implementation builds a bottom-up relative subtree plan. Every subtree carries an exact, persistent linked depth profile of occupied tracks. For each variation child, first-fit chooses the smallest positive track offset whose translated occupied cells do not intersect previously allocated sibling cells at any shared depth. The mainline child remains at its parent's track. A separate top-down pass materialises absolute positions. The linked profile preserves sharing down single-child mainline chains rather than copying all deeper occupancy at every ancestor. This is a structural complexity choice, not a measured performance claim; no before/after performance claim is made.

### Regression coverage added

- Pure engine tests cover branch-edge filtering, collision-free same-depth sibling placement, track reuse by a shallow independent subtree where depths are disjoint, and the invariant that deleting a deep variation does not move that independent subtree.
- Composable integration tests cover path-only reveal, aggregate fork toggling, repeated ensureVisible reference stability, and injectivity for delimiter-containing NodeIds.
- The TreeWidget SGF integration fixture now includes an unvisited sibling at the same fork as the cursor's selected variation. The test asserts that only the traversed branch is initially rendered and the explicit fork toggle reveals the second sibling and its continuation.
- The existing render-count test is retained and its mainline-only rationale is updated.

### Explicit residual

The existing interaction where a user collapses the fork containing the current cursor can temporarily hide that cursor until navigation changes and the `ensureVisible` watcher runs again. The commissioned work order explicitly excluded the collapse-vs-cursor interaction; this delivery does not claim to resolve it. It remains recorded against canonical issue #612 for a separately scoped decision.

### Commit / verification status

The authoring branch was constructed as a sequence of append-only fast-forward commits from the recorded `main` base; no history was rewritten. The branch diff contains 13 files listed by GitHub compare. No local test, typecheck, lint, or build command was run in this session. Hosted `frontend-static-ci` is the verification gate and its result will be recorded after observation.


## First hosted verification and implementation-defect correction

The first PR-head `frontend-static-checks` run completed the full configured Vitest suite successfully (352 files; 4,262 passed, 8 skipped) and then failed in `vue-tsc -b` with three diagnostics:

1. `BranchKey` had been declared in `types/game.ts` but was omitted from the public `src/types.ts` game-domain re-export. The intended type boundary is the central domain barrel, so it is now exported there rather than bypassing the barrel with a leaf import.
2. The local cursor in `profilesOverlap` was inferred as non-null from its initial value, although the loop advances to a nullable linked-profile tail. Its declared type is now `TrackProfile | null`.
3. The conditional subtree offset needed an explicit `number` annotation to prevent TypeScript's recursive initializer inference from producing implicit `any`.

**ADR-0000 reflex for these implementation defects.** (a) The public type surface is made explicit at its canonical re-export boundary; the linked-list traversal cursor explicitly represents its nullable tail; and track coordinates have a declared numeric contract. No unsound value cast was added. (b) The authoring pass inspected the leaf declaration but not the complete public type barrel, and no local `vue-tsc` run was possible; hosted typecheck exposed both omissions before lint/build. The type-export omission, nullable transition, and recursive inference failure are corrected on this branch. The first run's lint and production-build steps were skipped because the job stops on typecheck failure; they remain to be verified on the corrected head.

The adjacent `BranchRangeKey` analysis is recorded in the outward survey: its current production producers do exclude the delimiter characters, so this investigation found no demonstrated production collision. The branded `NodeId` type itself does not encode that restriction, and `asNodeId` is permissive; that contract limitation is acknowledged rather than silently calling the key format universally safe.


## Second hosted verification and lint correction

The next `frontend-static-checks` run after the type fixes completed the full configured Vitest suite successfully (4,262 passed, 8 skipped across 352 files) and passed `vue-tsc -b`. Lint then reported exactly one `local/justification-adjacency` error: the sole `encoded as BranchKey` mint in `treeBranchKey` had no adjacent explanation. The production build was skipped because lint failed.

**ADR-0000 reflex for this implementation lapse.** (a) The constructor's type contract is already `(parentId: NodeId, childId: NodeId) => BranchKey`; the sole brand mint is justified by the injective length-prefixed encoding of both already-typed endpoints. The cast remains confined to that one named constructor; no caller-side casts or alternate mint sites are introduced. (b) The implementation pass failed to apply the repository's required adjacent-cast-justification convention before opening CI, and no local lint run was available. The immediately adjacent justification has now been added. The subsequent full hosted workflow passed lint and production build on the resulting head.


## Final hosted verification

The corrected PR head `1511a7802651c6c4e5ca8ae3087406e9ae62583d` passed the complete `frontend-static-ci` workflow in run [50879596361](https://github.com/KodBena/LengYue/actions/runs/50879596361), dated 2026-12-21. All workflow stages passed: dependency installation; both VM User Timing pool regressions; request-counter and Intlify teardown witnesses; full configured Vitest (352 files, 4,262 passed, 8 skipped); `vue-tsc -b`; `npx eslint .`; and production build.

This is hosted CI evidence only. No local commands were executed by this authoring session. The PR remains unmerged; the child and composite issues remain open pending merge. The repository's `./autoharn led` work-status ledger was not updated because its executable/connector was unavailable here; this worklog, PR, and issue comments carry the available append-only record.


## Authoring-history limitation

The branch was built as a multi-commit fast-forward sequence from `main`, with successive file/tree updates through the GitHub repository interface rather than a locally curated sequence of independently verified, bisectable implementation commits. The intermediate authoring commits are therefore not claimed as individually buildable checkpoints; the final implementation tree is the one verified by hosted run [#50879596361](https://github.com/KodBena/LengYue/actions/runs/50879596361). No force update, rebase, or history rewrite was used. This limitation is made explicit rather than presenting the commit sequence as more rigorously bisectable than it is.

## Correctness-review remediation

Three independent correctness reviews (Agents 1–3) were delivered. They found no defect in the directed-edge visibility model, its length-prefixed key encoding, or the occupied-track allocator's depth algebra / collision argument. Their actionable findings have been adjudicated as follows:

- **Dead toggle guard (Agents 1 and 3):** removed the `next.size !== current.size` guard. For a valid fork with at least one variation child, the operation necessarily mutates the set: collapse removes every current variation key, while expansion adds at least one missing key. The replacement documents this invariant and always publishes the new set.
- **Missing child reference (Agent 1):** `buildRelativeLayout` now refuses any child reference absent from the node table rather than silently skipping it. In particular, skipping a missing mainline child and allocating a later variation at a positive offset would fabricate an empty mainline track. A regression test pins the failure.
- **Public graph type placement (Agent 3):** moved `GameNodeMap` from the composable module into `types/game.ts` and re-exported it from the canonical `src/types.ts` game-domain barrel. The composable consumes the public domain type rather than owning a second declaration.
- **Trailing newline (Agent 3):** `useTreeExpansion.ts` now ends with a newline.
- **API consumer audit (Agents 2 and 3):** repository search confirms `useTreeExpansion` is instantiated only by `TreeWidget.vue`; the layout contract is consumed by `useTreeLayout.ts`. No additional production callers of the removed parent-keyed API were found.
- **First-fit complexity (Agent 1):** the allocator's worst case is now explicitly recorded. At a fork with `k` variation siblings, up to `t` candidate offsets, per-profile depth `d`, and up to `s` occupied tracks examined per depth, repeated first-fit checks can approach `O(k * t * d * s)`. Since `t` and `s` can themselves grow with `k`, a quadratic-in-fork-width upper bound is possible. Linked profiles reduce copying on mainline chains, but do not bound this sibling first-fit worst case.

The cursor-collapse residual was not changed in this correctness pass. Agent 1 suggested re-running `ensureVisible` when expansion state changes; Agent 3 instead recommends moving the cursor to the collapsed fork. Those are different UX contracts, and blindly re-revealing the collapsed edge would defeat the user's explicit collapse. The ambiguity is retained for a separate decision rather than choosing an unreviewed behavior.

The implementation and tests for these correctness changes are on the PR branch. Hosted CI will be rerun after the subsequent performance pass so the final PR head, not an earlier intermediate head, is validated.


## Performance-review adjudication and certain improvements applied

Agent 4's review identified several direct costs in the changed hot paths. The following transformations have been applied on this branch because they remove work/allocation without changing the #612/#613 contracts:

1. **Structural visibility storage.** Replaced the flat `Set<BranchKey>` (and its per-read length-prefixed key construction) with a nested `Map<NodeId, Set<NodeId>>`. Endpoint identity is now structural; `isBranchRevealed` is a direct map/set lookup. The private map is held behind a Vue `shallowRef`; mutations occur in place and `triggerRef` publishes exactly one invalidation per logical toggle or path reveal. `ensureVisible` no longer builds a temporary list or copies the complete visibility set. Its cursor-path additions affect only the relevant parent sets.
2. **Per-fork mutation.** An explicit fork expansion reconstructs only that parent's child set from the current graph children. This avoids copying the full visibility structure and removes stale child identities from that fork when its children have changed. Cursor reveal does not perform a full graph sweep; stale parent entries after deletion remain a measurement question for #670.
3. **Filter fast paths.** `filterToExpandedSubtree` now passes through nodes with at most one child without predicate calls or child-array allocations. For forks, it preserves the original node and array when every variation edge is visible and allocates a pruned child array only after the first hidden variation. This restores the mainline fast path and avoids transient `filter` arrays across the whole tree.
4. **No `slice(1)`.** `isBranchExpanded` and `toggle` enumerate variation children by index, avoiding temporary child arrays.
5. **Mainline cursor walk.** `ensureVisible` checks `parent.children[0] === childId` before calling `indexOf`, eliminating the scan for the common mainline edge.
6. **Shared singleton layout profiles.** Layout leaves now share a single immutable one-track `TrackProfile` and empty child-layout array; all non-leaf nodes reuse the immutable `{0}` track set. Profile merges allocate their destination sets and do not mutate this shared set.

The performance review's more extensive suggestions are **not** assumed correct without measurement. A benchmark comparing `filterToExpandedSubtree` + `computeLayout` and end-to-end cursor scrolling, allocator redesign/bitsets, and retained stale-map growth are tracked in [#670](https://github.com/KodBena/LengYue/issues/670). That issue is explicitly blocked by [#607](https://github.com/KodBena/LengYue/issues/607), and its validity is conditional on [PR #668](https://github.com/KodBena/LengYue/pull/668) merging. The issue's blocked-by relationship is recorded in its body and in a backlink comment on #607; this session's GitHub connection does not expose a mutation for creating a formal issue-dependency edge.

## Cursor-collapse review adjudication

The remaining collapse-vs-cursor behavior now has its own decision issue: [#671](https://github.com/KodBena/LengYue/issues/671). Agent 1's suggestion to re-run `ensureVisible` on expansion changes and Agent 3's suggestion to relocate the cursor to the collapsed fork are incompatible UX contracts. Automatically re-revealing the edge may defeat the explicit collapse command. No behavior has been chosen in this implementation pass; #671 asks for an explicit contract and a TreeWidget regression test after #668 merges.

## Verification status after review remediation

The earlier green run [#50879596361](https://github.com/KodBena/LengYue/actions/runs/50879596361) predates the review-remediation code changes and is **not** evidence for the current branch head. The full hosted `frontend-static-ci` workflow must pass again on the current PR head. No local test, typecheck, lint, or build command was run in this session.


## Final review-remediation verification

The final review-remediation implementation passed hosted [`frontend-static-ci` run #50889151732](https://github.com/KodBena/LengYue/actions/runs/50889151732) on head `99ad39a878fccedabff0a7cf9048ebf577f9adea`, dated 2026-12-21.

- Full configured Vitest: **4,265 passed, 8 skipped**; 352 test files passed, 3 skipped (355 total).
- `vue-tsc -b`: passed.
- `npx eslint .`: passed with no reported warnings after removing the now-unused path-walk suppression.
- Production build: passed.

This run includes the correctness changes, nested-map visibility representation, filter/layout allocation fast paths, and the lint-suppression cleanup. No local test, typecheck, lint, or build command was run in this session. The branch/PR discussion and review follow-ups #670/#671 carry the remaining conditional performance and UX decisions.
