# Issues #612 + #613 — game-tree expansion and layout locality

- **Status:** implementation in progress; investigation and design corrections recorded before source changes.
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
