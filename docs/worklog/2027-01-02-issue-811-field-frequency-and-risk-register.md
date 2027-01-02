# Issue #811 — Field frequency and invariant register

_2027-01-02_

This is a provisional inventory, not the required design decision. It follows the two earlier #811 worklog commits and preserves the no-history-rewrite rule.

## Persisted-field writer inventory

The persisted root emitted by `buildPersistencePayload()` is exactly:

`schemaVersion`, `boards`, `activeBoardIndex`, `profile`, `session`.

### Envelope / board collection

| Field | Current writer frequency / role | References / disposition to declare |
|---|---|---|
| `schemaVersion` | Schema migration/version change; stable during ordinary edits | One workspace-level migration authority. A coherent set containing a future unit version must not be partially written. |
| `boards` | Board add/close/replace plus per-board mutations; cannot remain the unit | Split by stable `BoardId`; manifest owns ordered IDs. |
| `activeBoardIndex` | Board selection, add/close/reorder; positional | Replace with `activeBoardId` validated against manifest membership. |
| `profile` | Explicit profile/settings/card-set/bookmark edits; not per move | Variable-size collections mean a single profile document still needs a measured cap or independently addressable children. |

### Board fields

| Field | Current writer frequency / role | References / disposition to declare |
|---|---|---|
| `id` | Board creation/import; identity | Stable `BoardId`, key component for every board-owned unit. |
| `rootNodeId` | Board creation/load; stable | Must resolve to exactly one root node in the same board. |
| `currentNodeId` | Every cursor move/navigation | `NodeId` in the same board's node corpus. |
| `stones`, `captures`, `koPoint`, `turn` | Per move/navigation projection | Small board-view state; bound by the largest supported board size. |
| `nodes` | Move creation/reuse, engine move reconciliation, setup/markup edit, plus navigation writes to node fields | Large map with per-move writers. Cannot be one whole-board document. |
| `maxVisitsTarget` | Per analysis-range/query start | Small view/analysis state; write site is `analysis-service.ts` through `mutateBoard`. |
| `analysisRanges` | Analysis range selection and first branch observation; grows per visited branch and was explicitly adjudicated uncapped | Current key `BranchRangeKey` encodes fork/child NodeIds. Must preserve the no-eviction decision or obtain a new adjudication; stale branch-key disposition must be explicit. |
| `sourceCardId` | Card-load path; stable for board lifetime | Numeric tenant CardId; archived as public UUID and restored through the canonical path table. |
| `clientGameId` | Board creation/import; stable | Opaque client game identity; no per-move writer. |
| `sourceFileName` | SGF file load; stable | Optional metadata. |
| `games` | Start/end engine play session; each `currentHeadNodeId` advances on every engine response | Split by engine game session (map key is starting NodeId); `currentHeadNodeId` references a node in that board. Config is stable after start; head pointer is hot. |

### Node fields

| Field | Current writer frequency / role | Candidate ownership |
|---|---|---|
| `id`, `parent` | Node creation/tree import; graph identity | One node record per `(BoardId, NodeId)`; parent reference must resolve within board. |
| `children` | Append on new user/engine move; rewritten on normalization/prune | Derived from child parent + stable sibling-order identity, rather than a growing parent array; hydrate reconstructs the ordered list. |
| `properties`, `move`, `delta` | Node creation/import; setup/markup edits can update one existing node | Node-local content; one bounded record per node. |
| `activeChildIndex` | Navigation/replay and move reuse; active branch choice | Persist selected child identity only for forks, not a positional index on every node. |
| `lastVisitedDescendant` | `navigateTo` writes every target-path node on every call | Read only from a fork child/branch head by `resolveBranchTarget`; store its remembered descendant on the branch-head owner, not every ancestor. |

A defensible candidate is therefore a node-record kind per `(BoardId, NodeId)`, with node-local content, parent identity, and sibling-order identity. Parent child lists are reconstructed from node records. Navigation facts may remain on small per-node/fork/branch-head records; the data model must not serialize the entire node map when one of those facts changes. The node DTO's UTF-8 cap must also bound pathological node properties (for example a very large SGF comment).

The candidate must preserve the existing `GameNode` semantics at the in-memory boundary. Runtime transformation belongs to #813; this contract work must not implement it.

### Review-session fields

Current `ReviewSessionData` fields and writer classes:

- Per move: `userMovesCount`, `userMoveScores` (the score array grows).
- Per card/queue transition: `currentIndex`, `status`, `visitedQueueIndices`, `persistence`, `feedback`, `startingNodeId`, `loadFailure`, `visitsOverride`.
- Per review/grind configuration: `queue`, `reviewMode`, `grindRound`, `grindReviewedCardIds`, `grindPendingCardIds`.
- `reviewAttemptId` is a monotone process fence carried in the current persisted shape; the contract must decide whether its persisted value has meaning after a process restart or should remain transient in the runtime store.

Card references: `queue[]`, grind lists, and `loadFailure.cardId`; node reference: `startingNodeId`. `queue`, score arrays, and visited indices are not fixed-size by type. A single whole-review document would therefore combine growing payload with per-move writes. Candidate: immutable/versioned queue identity plus per-card progress/attempt records, with one small board review cursor/status record. Exact granularity and maximum queue / per-card attempt workload need declaration.

### Session UI and profile fields

- `SessionState.id`, `profileId`: identity; `ui`: low-frequency explicit UI/config edits; `reviews`: per-board and frequent, handled above.
- `UISession` has 31 top-level properties: `activeTab`, `lytPresence`, `railStyle`, `treeExpanded`, `systemLogExpanded`, `treeControlRegionWidthPx`, `treePanelWidthPx`, `moveFilterThreshold`, `moveFilterExpression`, `analysisLayout`, `showMoveSuggestions`, `showStoneMoveNumbers`, `loadSgfAtLastNode`, `pvAnimation`, `ownershipScope`, `ownershipDeltaThreshold`, `conservativeDelta`, `overlayLayers`, `activeCardSetId`, `cardsContextIds`, `cardsContextGameSourceOrdinals`, `qeuboToolbarView`, `deltaViewMode`, `boardVariations`, `showActiveNextMove`, `showTranspositionRings`, `watchdogColorTransition`, `forestNav`, `cardTreeNav`, `moveDeltaAnnotation`, `settingsTabsOrientation`, `showGhostStone`, `cardTreeOrientationOverride`. These are explicit view/config mutations rather than per-move writers, but variable collections (`forestNav.expanded`, per-board manual expansion) still need byte ceilings.
- Scope axes: `forestNav.expanded` is workspace-global; `forestNav.selection` is per-board; `cardTreeNav` is per-board; `reviews` is per-board. The board-scope ownership register requires close/reset teardown.
- `CardTreeNavState.manuallyExpanded` contains `CardTreeExpandKey` values based on numeric CardIds (see prior addendum), despite backup documentation claiming UUIDs. Convert to a structural, archive-remappable representation or make the identity genuinely stable.
- `ProfileState`: `id`, `username`, `settings`, `thumbnailSettings`, `cardSets`, optional `qeuboPinnedBookmarks`. Writes are explicit user changes, not per move; card sets/bookmarks can grow and need measured bounds or separate child units.

## Provisional R1–R11 dispositions

No row below is marked ratified. This is the contract proposal to carry into maintainer review.

| Risk | Proposed contract disposition |
|---|---|
| R1 — partial save | One atomic batch transaction for every visible change-set; commit all unit upserts/deletions or none. The response publishes one new workspace revision. Large imports use staged, unpublished data plus one atomic publish, never visible partial corpus. |
| R2 — inconsistent read | Hydrate and backup export acquire one repeatable-read / SQLite snapshot and return the same workspace revision for every unit. Never assemble a workspace from independent latest reads. |
| R3 — dangling refs | Contract enumerates BoardId, NodeId, CardId/CardPublicId, and game-source references by owning kind. Hydrate/restore return typed missing/cross-owner outcomes; no positional or branch fallback for dangling cross-unit references. Include CardTreeExpandKey correction. |
| R4 — versions | Keep one canonical schema migration chain and a workspace manifest carrying schema identity. Per-kind record version can only be introduced if the contract specifies mixed-version resolution. Any unknown future version suppresses writes at workspace scope until explicit recovery. |
| R5 — one save truth | Extend #715's canonical JSON; generate backend models and frontend types/constants. One exhaustive test proves every persisted source field is assigned once and no kind/field is unclaimed or multiply owned. |
| R6 — deletion/orphans | Board close/reset is an explicit atomic deletion/tombstone in manifest membership. Unreferenced or unpublished staging data has a named garbage-collection lifecycle; hydrate must return a typed orphan outcome rather than silently reattach it. |
| R7 — write authority | Reuse the frontend's existing `WorkspaceGenerationCapability` for local writer retirement. Separately enforce a server-owned workspace revision with atomic compare-and-swap. Missing required token → 428; stale token → 412. A token brand alone is not freshness proof. |
| R8 — legacy key | Legacy single key is a read-only projection. Legacy PUT is refused once cutover occurs. Backend accepts but ignores optional authority tokens before #813 ships; make them mandatory only after the new client is deployed. |
| R9 — backup/restore | Export every declared kind from one DB snapshot. Archive keys and CardId references use stable public IDs. Restore remaps every kind and publishes the selected replacement set in one transaction; Cards-only restore must preflight all live Workspace references. |
| R10 — strict dispatch | Workspace key grammar is closed and matched before generic document validation. A key under a reserved Workspace prefix that matches no kind is rejected; it must never fall through to generic JSON. |
| R11 — tests | Re-express every existing single-key persistence assertion against manifest, unit generation, batch atomicity, restore and compatibility. Do not remove or weaken the pinned behavior. |

Additional dependency: #761's read-side `migrate + deepMerge + updateFromRemote` is a separate hydrate correctness/performance concern; the new batch snapshot must not reintroduce a full deep merge or admit mixed-generation state. Treat it as a named design interaction, not as permission to broaden #811 into runtime changes.

## Budget derivation: what is known and what is not

#806's recorded sandbox measurements give the slow-path anchor: about 18 microseconds and 450 bytes per node. Against a 50 ms LongTask boundary, that shape yields a theoretical ceiling of:

`50,000 µs / 18 µs × 450 B = 1,250,000 B`.

This is an upper bound for a single equivalent serialization shape, not an approved cap for every kind. The plain-object path was about 2.3 µs per node, which changes the throughput constant substantially, but #811's type cannot assume that every caller will serialize plain snapshots until #813 makes that an enforced boundary. The final per-kind caps need each kind's actual serialized shape and supported cardinality; the atomic batch needs a separate aggregate byte/count cap. Node, board-view, branch/fork state, review queue/progress, profile collections and workspace UI are materially different shapes. A cap cannot be guessed from an average node and then described as measured. #814 may provide further evidence, but #811's decision should use the existing #806 evidence where applicable and name any remaining workload parameter explicitly.

No user-host benchmark or local test was run/requested in this unit.

## Blocking gates before contract implementation

1. Maintainer ratification of the unit cut, revision/authority model and numeric per-kind plus aggregate batch budgets (explicitly required by #811).
2. Work-status SSOT item ID for the design note. ADR-0005 Rule 9 prohibits creating the note without `> SSOT: <item-id>`; #810 currently says `not-filed:`, and no work-status store action is exposed in this environment. Do not fabricate the ID.
3. Once ratified: change only the canonical contract JSON, generators/generated artifacts, parity/freshness tests, README and `docs/wire-schemas.md`; no route, SyncService or store runtime edits in #811.

Signed by: ChatGPT (GPT-6)
