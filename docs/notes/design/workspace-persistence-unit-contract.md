# Workspace persistence unit contract

> SSOT: not-filed: no ledger access

_Status: decision proposal; maintainer ratification required before implementation._

_Authored 2027-01-02 for #811, the contract unit of #810._

This note is the working design reference for #811 and supersedes the four chronological worklogs on this branch as the place to take decisions. Those worklogs remain in history as investigation records; their provisional cuts and budget estimates are not authoritative over this proposal.

## 1. Decision summary

**Recommend a base-tree snapshot plus bounded structural change log, separated from view/navigation state.** Do not use a whole-board replacement as the normal write unit. Do not create one independently stored backend row per game-tree node in the first implementation.

Use one workspace revision as the write-authority token. Keep one workspace schema version and one migration/suppression scope. Every mutation is an atomic batch against the expected workspace revision, with an idempotency key. A frontend writer also carries the existing local `WorkspaceGenerationCapability`; that capability retires local work but does not prove that the server revision is current.

**#767 is the fifth, separately-owned unit of #810.** It remains its own implementation issue and PR; its cross-layer numeric `NodeId` work is not folded into the #811 contract PR, #812 backend PR or #813 frontend PR. This proposal declares the new scalar identity contract. The stored workspace is converted **once**, in the backend cutover that also partitions it into the declared kinds: that one conversion maps legacy string NodeIds to numeric NodeIds and rewrites every workspace reference. It does not first convert the monolithic workspace and then split it in a second migration.

The same backend cutover **purges stored Analysis bundles**. They are not decoded, converted, or assigned an old-to-new NodeId map. This is distinct from `boards[].analysisRanges`, which is workspace-owned branch-range memory and remains in the workspace conversion; its `BranchRangeKey` members must be rewritten through the NodeId map.

Backward compatibility is not a blocker. There is no additive legacy-client period, no optional-authority-token period, and no read-only projection of the old monolithic key. The old key is retired at the single switch-over and writes to it are refused, including writes from already-open legacy tabs.

The closed document-kind vocabulary proposed here is:

1. `workspace-manifest`
2. `board-descriptor`
3. `board-tree-base`
4. `board-tree-change`
5. `board-view`
6. `board-navigation`
7. `board-analysis-range`
8. `engine-play-session`
9. `session-ui`
10. `board-ui`
11. `review-plan`
12. `review-cursor`
13. `review-score`
14. `review-visit`
15. `review-grind-state`
16. `profile-core`
17. `profile-card-set`
18. `profile-bookmark`

The names above are kinds, not independently maintained schemas. Each kind has a closed payload type and key grammar declared in the existing canonical Workspace contract. The JSON contract remains the sole authority; backend models, frontend declarations, NodeId and CardId reference paths/codecs, and budget constants are generated from it. The numeric NodeId scalar declaration and its bounds are part of that same source; #767 consumes the declaration rather than defining a parallel identity policy.

This is a proposal, not a claim that the selected cut or authority model has already been ratified. Stop after presenting it for maintainer sign-off. No runtime, route, SyncService, store, backup implementation or generated-artifact change belongs in #811 before that sign-off.

## 2. Evidence and budget method

#806's investigation is the available quantitative basis. It ran against the repository's real store, SyncService, SGF loader and backend decode modules in an isolated sandbox; it did **not** profile the maintainer's production host or send requests to the production backend.

Relevant measured points:

- A variation-rich 9,302-node board serialized to a 3.75 MB PUT body. Production reactive-proxy serialization took 146 ms; the same data serialized as plain objects in 21 ms.
- The 302-node fixture serialized as plain objects in 0.8 ms. The conservative observed plain-object rate is therefore approximately 2.7 microseconds per node; the 9,302-node fixture gives approximately 2.3 microseconds per node.
- The measured body for the 9,302-node fixture is approximately 403 bytes per node when MB is read decimally. The byte and time estimates below use the observed 3.75 MB / 21 ms fixture directly rather than pretending that this ratio is a universal property of every payload shape.
- The backend route's current synchronous parse/validate/decode/dump sequence measured roughly 100–110 microseconds per node. The issue's 3.75 MB document was therefore not merely a transfer cost; it was also a single-worker event-loop blocking risk.

The design targets a **40 ms maximum main-thread serialization task** for a normal mutation batch, leaving 10 ms against the 50 ms Long Task threshold. The 4 MiB batch ceiling extrapolates to about 23.5 ms using the measured 3.75 MB / 21 ms plain-object fixture. A conservative 2.7 microseconds/node extrapolation at approximately 403 bytes/node is about 28.1 ms. These are engineering budgets derived from #806's sandbox constants, not host-specific measurements. #814 remains the independent evidence net for the connected/authenticated capture leg and later host-specific confirmation; it is not a prerequisite for stating a defensible initial budget.

Snapshot generation is chunked at 256 KiB. A chunk of that size is about 1/15 of the 3.75 MB fixture and therefore approximately 1.4–1.5 ms of plain-object serialization at the measured rate. Chunk boundaries are cooperative-yield boundaries. The aggregate snapshot may take more than one 40 ms interval of CPU in total, but no single chunk may monopolize the main thread.

### 2.1 Contract budgets

All values are UTF-8 body bytes, not character counts. The backend enforces the same constants before JSON decode; generated frontend constants advertise those exact limits. Any overflow is a typed refusal, never truncation or silent dropping.

| Kind / operation | Maximum body | Derivation and writer constraint |
|---|---:|---|
| `workspace-manifest` | 1 MiB | Board order is a list of stable BoardIds, not serialized BoardState values. 1 MiB accommodates tens of thousands of UUID-sized identities plus references and envelope metadata. |
| `board-descriptor` | 16 KiB | Root NodeId, source CardId, client game ID and source filename are metadata, not tree content. A single descriptor is not a high-volume collection. |
| `board-tree-base` chunk | 256 KiB | About 1.5 ms using the 9,302-node fixture's measured plain-object rate. |
| `board-tree-base` per board | 8 MiB | 2.1× the measured 3.75 MB board. The 9,302-node fixture fits. Larger corpora are refused with a typed capacity result; no partial base is published. |
| `board-tree-change` event | 256 KiB | One bounded append/edit/prune event or one segment of a larger node-content operation. A logical mutation still obeys the 4 MiB aggregate batch cap. |
| `board-tree-change` un-compacted log | 1 MiB **or** 128 events | Compaction is required at whichever bound is reached first. Recovery never replays more than 1 MiB or 128 events. |
| `board-view` | 64 KiB | Current cursor and Go-position projection are small. At the measured node-equivalent rate this is approximately 0.4 ms. |
| `board-navigation` record | 192 B | A fork-selection or branch-head-memory record carries at most two NodeIds (each at most 16 decimal UTF-8 bytes) plus its discriminator and envelope. |
| `board-analysis-range` record | 2 MiB | One record per BranchRangeKey. A maximum 9,302-node path has at most 9,301 fork/child pairs; at 16 decimal bytes per NodeId, one colon per pair and one pipe between pairs, the canonical key is bounded at 316,233 UTF-8 bytes before its small record envelope. The 2 MiB ceiling remains a conservative per-record bound; the prior decision deliberately leaves the number of visited branch ranges uncapped. |
| `engine-play-session` | 512 B | One document per engine game session; configuration plus current head pointer only. |
| `session-ui` | 1 MiB | Workspace-global UI preferences and navigator expansion; no per-move writer. |
| `board-ui` | 256 KiB | One board's navigator selection and card-tree expansion state. |
| `review-plan` | 2 MiB | Holds at most 65,536 CardIds in the queue, plus review mode and plan metadata. At 20 bytes per maximum-width integer plus separators the identifiers consume about 1.25 MiB. |
| `review-cursor` | 64 KiB | Small mutable cursor/status/attempt state; persisted failure-detail text is capped at 16 KiB within this envelope. One write per review move is comfortably below 1 ms. |
| `review-score` | 128 B | One numeric score event per move, keyed by attempt and score ordinal; no growing score array is rewritten. |
| `review-visit` | 128 B | One record per queue index; the old growing `visitedQueueIndices` array is not rewritten on each transition. |
| `review-grind-state` | 128 B | One record per CardId, with independent reviewed/pending flags. |
| `profile-core` | 2 MiB | Profile identity, settings and thumbnail settings; explicit refusal if user-authored settings exceed the bound. |
| `profile-card-set` | 256 KiB | One document per CardSet, so editing one set does not reserialize every set. |
| `profile-bookmark` | 64 KiB | One document per pinned bookmark. |
| **Atomic mutation batch** | **4 MiB** | Covers the worst supported cursor-path update, board-view replacement and a tree-change event. At the #806 plain-object rate this is approximately 23.5–28.1 ms, below the 40 ms task budget. |
| **Snapshot read page** | **4 MiB** | Matches the atomic-batch ceiling and the 40 ms serialization-task budget. Larger workspaces use more pages at the same pinned revision; a page boundary must not become a generation boundary. |

The worst-case navigation estimate is explicit. A target path of 9,302 nodes can touch at most one fork-selection record and one branch-head-memory record per path node. At 192 bytes each:

`2 × 9,302 × 192 = 3,571,968 bytes`.

Add the 64 KiB board view and one 256 KiB tree event:

`3,571,968 + 65,536 + 262,144 = 3,899,648 bytes`,

which is below the 4 MiB atomic-batch ceiling (4,194,304 bytes). This is a deliberately pessimistic all-forks-on-the-path bound; ordinary linear navigation changes only the view, and typical branched navigation changes substantially fewer records.

The 9,302-node fixture is a supported baseline, not a claim that arbitrary unbounded SGF input is safe. A single tree path longer than 9,302 nodes, a per-board base above 8 MiB, a logical mutation above the batch ceiling, an individual property segment above its declared bound, a queue above 65,536 entries, or any other body over its kind's limit must produce a typed capacity refusal. The UI/backup boundary must surface the exact limit and preserve the prior committed generation. No partial import, truncation or silent fallback is permitted.

### 2.2 Numeric NodeId identity and allocation (#767)

The new-format `NodeId` is a branded **positive JavaScript safe integer**, not a string:

- Domain: integers `1..9_007_199_254_740_991` inclusive (`Number.MAX_SAFE_INTEGER`).
- Wire and persisted representation: a JSON number that is finite, integral, positive and within that domain. Do not accept decimal strings, fractions, NaN, infinities, zero, negatives or values above the safe-integer ceiling as NodeIds.
- Backend representation: a signed 64-bit integer column/value with an explicit check against the narrower JavaScript safe-integer domain. Python integers are exact; SQLite and PostgreSQL integer storage both cover the declared range. The JSON/JavaScript limit, not the database's wider integer capacity, is authoritative.
- TypeScript representation: `Brand<number, 'NodeId'>`, minted only by the allocator boundary or a validating decode boundary. A brand does not establish uniqueness by itself.

**Global uniqueness is proved by a durable database allocator, not by a board-local counter or a random runtime prefix.** One allocator high-water mark is shared by every tenant, board, backend worker and frontend runtime namespace using the application database. The allocator reserves non-overlapping inclusive ranges of 65,536 values in one database transaction. A runtime's sole NodeId allocator owns one current range and increments within it; when exhausted, it must reserve another range before minting further IDs. The 65,536-value block is `2^16`: it covers seven 9,302-node fixture boards (65,114 IDs) per reservation, while limiting the unused tail abandoned on restart. The safe-integer domain contains more than 137 billion full-size blocks. Database transaction serialization makes concurrent reservations disjoint.

The allocator high-water mark is deployment-level metadata, not workspace state. Board deletion, workspace reset, tenant deletion and archive restore never reset or roll it back. A process restart abandons the unused tail of its range. Those values are never recycled: the next runtime reserves above the durable high-water mark. This establishes uniqueness across boards, runtime namespaces, backend workers and restarts without encoding a probabilistic namespace into each scalar. The range is an allocation capability, not a second NodeId representation. A private `NodeIdRangeCapability` is created only by the validating reservation-response boundary; the sole allocator closure owns and advances it. Callers receive NodeIds, not raw range endpoints or a constructor. At full-domain exhaustion the allocator returns typed `NodeIdSpaceExhausted`; it never wraps, reuses, truncates or falls back to random IDs. If no range is available (for example, an offline runtime has exhausted its reserved range), creation fails with typed `NodeIdReservationUnavailable`, not a locally fabricated value. Occupancy checks remain mandatory at graph boundaries that accept retained or externally supplied IDs.

The runtime node table and engine-session registry must be keyed by numeric identity without JavaScript object-key coercion: use typed `Map<NodeId, GameNode>` and `Map<NodeId, EnginePlayGameSession>`-equivalent containers, not `Record<NodeId, ...>`. The new tree-base representation is a collection of records with numeric `id` and `parentNodeId` fields; `engine-play-session` carries a numeric `startNodeId` field rather than depending on a JSON object property name. All ordinary NodeId fields and APIs remain numeric end to end.

`BranchRangeKey` remains a distinct composite identity, not a NodeId. Its sole factory accepts numeric NodeIds and emits canonical decimal components in the documented `nodeId:childNodeId|...` grammar. The legacy-workspace converter decodes that grammar strictly, applies the old-to-new NodeId map to each component, and rebuilds the key through the same canonical factory. This is the one intentional string-composed key containing NodeIds; it does not permit strings to flow as scalar NodeIds elsewhere.

#736 remains the generalized uniqueness invariant owner. #767 owns the numeric scalar migration and must preserve or strengthen #736's single allocator, global uniqueness, exhaustion and occupied-key refusal properties.

## 3. Tree representation

Three shapes were compared.

| Shape | Bytes per move | Bytes per load | Recovery / operational complexity |
|---|---|---|---|
| Whole-board replacement | Rewrites the 3.75 MB fixture for a one-position change; about 21 ms even after plain-object serialization, before transfer and backend work. This is the exact amplification to remove. | One 3.75 MB body for the fixture. | Lowest recovery complexity (one atomic row), but it leaves the per-move/large-payload defect intact and has no sibling-unit isolation. Reject. |
| Base tree + bounded change log + view/navigation state | Ordinary linear move: one tree event (normally far below 256 KiB) plus a 64 KiB view at most. Cursor-only moves do not write the tree base. Branch/navigation writes are bounded by the 4 MiB transaction calculation above. | The fixture's 3.75 MB base is chunked; add at most 1 MiB of structural log and the board's bounded navigation records. Pages are capped at 4 MiB under one revision. Compaction writes an 8 MiB-maximum base in 256 KiB chunks, not on every move. | Highest of the three: ordered/idempotent log replay, generation-staged compaction, tombstones and orphan GC must be correct. Recovery is nevertheless bounded to 128 events / 1 MiB. Recommended. |
| Per-node documents | One bounded node record for a new node plus the view/navigation records. It avoids resending the corpus and has the cleanest write-size bound. | Approximately the same 3.75 MB node content for the fixture, plus per-row key/envelope/index overhead; one batched query can fetch it, but there are 9,302 records instead of a small number of chunks. Overhead has not been measured. | No log replay or compaction, but 9,302-row creation, restoration and deletion; whole-graph validation is still required. More database/API objects and transaction bookkeeping. Viable alternative, not recommended for the first cut. |

**Recommendation: base tree + bounded structural change log + view/navigation state.**

The tree base stores node-local immutable or infrequently edited content and topology: NodeId, parent NodeId, stable sibling-order ordinal, SGF properties, move and delta. The base is created on SGF load/import and on compaction. It does not store a growing parent `children[]` array.

A structural log contains a closed discriminated union of operations:

- `append-node`: one new NodeId, parent NodeId, sibling ordinal and node content;
- `replace-node-content`: one existing NodeId and its bounded changed properties/move/delta;
- `delete-subtree`: one subtree-root NodeId (the subtree is derived from parent links; no thousands-of-IDs tombstone list);
- `reorder-sibling`: one child NodeId and its new sibling ordinal.

Each event has a monotonically increasing sequence within the base generation and an immutable write ID. Applying it twice is idempotent; a sequence gap or duplicate sequence with a different event digest is a typed integrity failure.

The sibling ordinal preserves the existing `children[]` ordering. New children receive the next ordinal for their parent. Deletion leaves gaps; it does not renumber every sibling. Hydration reconstructs `children[]` by grouping child records by parent and sorting on ordinal. A duplicate ordinal, absent parent, multiple roots, cycle, disconnected node, root mismatch or missing referenced NodeId is a typed tree-integrity refusal.

A node's SGF payload can be segmented into 256 KiB chunks when necessary, but one logical mutation still fits the 4 MiB aggregate batch. An over-limit node is explicitly refused. Base creation and compaction publish a new generation only after every chunk has been written and verified.

### 3.1 Compaction and recovery protocol

1. A reader pins the workspace revision and tree-base generation from the manifest.
2. It reads all base chunks for that generation and the ordered structural log through the snapshot's declared final sequence, plus view/navigation records at the same workspace revision.
3. It validates the base graph, applies at most 128 change events / 1 MiB, then validates the resulting graph and every live cross-unit reference.
4. Compaction starts from one pinned generation. It materializes the base-plus-log into a new staging generation, writes and verifies all 256 KiB chunks, and atomically compare-and-swaps the manifest to publish the new base generation and reset the log sequence.
5. Old chunks/log records are garbage-collected only after no published manifest or pinned snapshot can reference them. A crash before publication leaves the old generation authoritative; a crash after publication leaves the new generation authoritative and old records collectible.

The tree log is not the cursor-memory store. Navigation records are updated as part of the same workspace write batch, not replayed as structural tree changes. This keeps tree compaction independent of every cursor movement.

## 4. Cursor memory and migration

The current in-memory `GameNode` shape has two navigation fields that must not remain in the tree base:

- `activeChildIndex` is the selected child on a fork. Persist a `fork-selection` record keyed by (BoardId, fork NodeId), containing the selected child NodeId. On hydrate, find that child in the reconstructed ordered children list and derive the in-memory index. For a single-child node, selection is derived and no record is required.
- `lastVisitedDescendant` is semantically read from a branch head (a node whose parent is a fork) by `resolveBranchTarget`. Persist a `branch-head-memory` record keyed by (BoardId, branch-head NodeId), containing the last NodeId actually visited in that branch. Do not persist the current write-all-ancestors behavior literally: only branch heads have readers for this fact.

A `board-navigation` record is at most 192 bytes. Navigation updates all changed fork-selection and branch-head-memory records in one atomic batch with the `board-view` cursor/position. The maximum supported target path for this batch is 9,302 nodes, as bounded from the largest #806 tree fixture; a path beyond that receives a typed `NavigationPathBudgetExceeded` refusal, not a partial navigation save. The 4 MiB batch calculation in §2 includes the worst-case two records per path node.

**One-time monolithic-Workspace conversion (shared with #767):**

1. Enter the backend's exclusive cutover boundary and read the complete old workspace as one validated source snapshot. No legacy write may race the conversion.
2. Enumerate node definitions across the entire workspace, not per board. Verify that every legacy NodeId definition is unique in the old workspace and that every reference resolves to exactly one definition. Allocate one fresh numeric NodeId for each old identity using the durable allocator in §2.2; retain this old-string-to-new-number map for the duration of this conversion only. Duplicate definitions or unresolved/ambiguous references produce typed migration failures; they are not guessed or rebound.
3. Apply that same map to every workspace NodeId field: tree node identity and parent/child relations, root and current cursor, navigation memory, review starting positions, engine-session start/head positions and all other declared references. Convert `games` entries to individual `engine-play-session` records with numeric `startNodeId` payloads; do not retain NodeIds as JSON object property names.
4. Rewrite each legacy `BranchRangeKey` by strictly decoding its `nodeId:childNodeId|...` components, mapping both IDs in every pair, and rebuilding the canonical numeric key. Malformed keys produce `InvalidLegacyBranchRangeKey`; they are not partially string-replaced or silently dropped. This preserves the existing no-eviction semantics of analysis-range memory.
5. For each node, preserve its ordered child relation by assigning each child its old index as sibling ordinal. For each fork (`children.length > 1`), translate `activeChildIndex` to the mapped selected child NodeId. Refuse an out-of-range index with `InvalidForkSelection`; do not clamp it during migration.
6. For each branch-head node (its parent has more than one child), translate an existing `lastVisitedDescendant` to one branch-head-memory record. Validate that the mapped target exists and is inside that branch head's subtree. A missing or cross-subtree value produces typed `DanglingBranchMemory`; it does not silently select a different node.
7. Drop `activeChildIndex` from non-forks and `lastVisitedDescendant` from non-branch-head nodes: their values have no reader and are not semantic state.
8. Partition all converted fields into the declared kinds in one staging generation. Validate the complete graph and every cross-unit reference, then publish the manifest and converted workspace generation atomically. The same cutover transaction deletes pre-cutover saved Analysis bundles; it does not decode or remap their NodeIds.

There is no intermediate persisted state containing the old monolithic shape with numeric NodeIds. The single conversion produces the final unit format and numeric identity representation together. The conversion preserves every branch-selection, branch-head cursor and analysis-range fact the current workspace reader consumes; it does not preserve write-amplification artifacts that have no read-side meaning.

## 5. Closed field ownership

The assignment rule applies to every persisted leaf path of `buildPersistencePayload()`, not merely the five top-level property names. Container properties (`boards`, `profile`, `session`) are projections over disjoint leaf owners; the field-assignment test recursively enumerates the persisted shape and proves that every leaf has exactly one owner and no leaf is assigned twice.

| Existing persisted path | Owning kind | Representation / note |
|---|---|---|
| `schemaVersion` | `workspace-manifest` | One workspace schema version for the entire unit set. |
| `boards[]` membership and order; `boards[].id`; `activeBoardIndex` | `workspace-manifest` | Store the ordered BoardId list and `activeBoardId`; never persist positional board identity. `boards[].id` is the same BoardId as the key-space identity, not a second board payload. |
| `boards[].rootNodeId`, `clientGameId`, `sourceFileName`, `sourceCardId` | `board-descriptor` | One board descriptor. `rootNodeId` is a numeric NodeId reference to the tree; `sourceCardId` is a tenant CardId reference. |
| `boards[].nodes[*].id`, `parent`, `properties`, `move`, `delta` | `board-tree-base` / `board-tree-change` | Base snapshot plus the bounded structural log; `id` and non-null `parent` are numeric NodeIds in the new format. |
| `boards[].nodes[*].children` | `board-tree-base` | Not stored as a growing parent array; represented by each child's parent and sibling ordinal and reconstructed on hydrate. |
| `boards[].nodes[*].activeChildIndex` | `board-navigation` | Stored as selected child NodeId only for forks. |
| `boards[].nodes[*].lastVisitedDescendant` | `board-navigation` | Stored only for branch heads as a last-visited NodeId. |
| `boards[].currentNodeId`, `stones`, `captures`, `koPoint`, `turn`, `maxVisitsTarget` | `board-view` | Current position, Go projection and analysis visit target. |
| `boards[].analysisRanges[BranchRangeKey]` | `board-analysis-range` | One bounded document per branch key; retain the existing deliberate no-eviction decision. Store the original branch key in the body and use a safe encoded/hash key in the document key. |
| `boards[].games` entries: `startNodeId`, `config`, `currentHeadNodeId` | `engine-play-session` | One document per engine-play session. Both NodeId values are numeric payload fields; runtime storage is a numeric-keyed Map, not a string-keyed JSON object. |
| `profile.id`, `username`, `settings`, `thumbnailSettings` | `profile-core` | One bounded profile core. |
| `profile.cardSets[CardSetId]` | `profile-card-set` | One document per CardSet; its id is carried by the key and checked against the body. |
| `profile.qeuboPinnedBookmarks[BookmarkId]` | `profile-bookmark` | One bounded document per bookmark. |
| `session.id`, `session.profileId` | `workspace-manifest` | Session/profile identity references live with the workspace manifest. |
| Workspace-global `session.ui` fields: `activeTab`, `lytPresence`, `railStyle`, `treeExpanded`, `systemLogExpanded`, `treeControlRegionWidthPx`, `treePanelWidthPx`, `moveFilterThreshold`, `moveFilterExpression`, `analysisLayout`, `showMoveSuggestions`, `showStoneMoveNumbers`, `loadSgfAtLastNode`, `pvAnimation`, `ownershipScope`, `ownershipDeltaThreshold`, `conservativeDelta`, `overlayLayers`, `activeCardSetId`, `cardsContextIds`, `cardsContextGameSourceOrdinals`, `qeuboToolbarView`, `deltaViewMode`, `boardVariations`, `showActiveNextMove`, `showTranspositionRings`, `watchdogColorTransition`, `moveDeltaAnnotation`, `settingsTabsOrientation`, `showGhostStone`, `cardTreeOrientationOverride`, and `forestNav.expanded` | `session-ui` | One bounded workspace-global UI document. |
| `session.ui.forestNav.selection[BoardId]` and `session.ui.cardTreeNav[BoardId]` | `board-ui` | One per-board UI state record; keyed by BoardId and removed with that board. |
| `session.ui.cardsContextIds[]` | `session-ui` | Numeric CardIds passed as `context_ids` to the forest query. This is a CardId array, not an opaque preference; declare it in the canonical CardId path table. |
| `session.ui.cardTreeNav[BoardId].manuallyExpanded[]` | `board-ui` with the CardId codec in §6 | Existing `CardTreeExpandKey` values use string encodings of numeric CardIds; they are not opaque UUIDs. |
| `session.reviews[BoardId].queue`, `reviewMode` | `review-plan` | Immutable or session-plan data; CardId references are declared in the central path table. |
| `session.reviews[BoardId].status`, `currentIndex`, `startingNodeId`, `userMovesCount`, `feedback`, `persistence`, `loadFailure`, `grindRound`, `reviewAttemptId`, `visitsOverride` | `review-cursor` | Small active review cursor/status record. `startingNodeId` is a NodeId reference; `loadFailure.cardId` is a CardId reference. |
| `session.reviews[BoardId].userMoveScores[]` | `review-score` | One immutable score record per score ordinal/attempt; no growing array rewrite per move. |
| `session.reviews[BoardId].visitedQueueIndices[]` | `review-visit` | One record per queue index; derived back to the legacy array at the store boundary. |
| `session.reviews[BoardId].grindReviewedCardIds[]`, `grindPendingCardIds[]` | `review-grind-state` | One record per CardId with independent `reviewed` and `pending` flags; both may be true. |

The top-level `boards`, `profile` and `session` values are therefore aggregate projections, not monolithic document bodies. The manifest owns membership and ordering; no persisted BoardState leaf is copied into it as a second authority.

## 6. References, CardId archive semantics and typed outcomes

### 6.1 Reference ownership

The contract declares both the reference target and the expected owner:

- **BoardId:** manifest board membership/order; every board descriptor, view, navigation, analysis, engine session, board UI, review plan and review cursor document is keyed by one BoardId. `session.reviews`, `session.ui.cardTreeNav` and `session.ui.forestNav.selection` cannot outlive that board in the published manifest.
- **Profile/CardSet:** `session.profileId` references `profile.id`; `session.ui.activeCardSetId` references one entry in `profile.cardSets`. A missing active CardSet is a typed `MissingCardSetReference`, not a silent fallback to another set.
- **NodeId:** descriptor root; current view cursor; tree record identity/parent; fork-selection and branch-head-memory records; engine-session start/head; and review starting node. Every value is a positive safe-integer scalar under §2.2 and must resolve in the same BoardId's tree generation. The database-wide allocator makes identities unique across boards, runtimes and restarts; board ownership is still checked at every graph/reference boundary. Runtime node/session tables use numeric-keyed Maps, never object-property coercion.
- **CardId:** board source card; review queue; grind reviewed/pending state; load-failure card; `session.ui.cardsContextIds[]` (the numeric `context_ids` supplied to the forest query); and card-tree expansion keys. The current #715 table omits `cardsContextIds` as well as card-tree expansion keys; add both to the same canonical path authority. `cardsContextGameSourceOrdinals` is a distinct GameSource display-ordinal reference and must not be transformed as a CardId.
- **Public card/game references:** navigator selection retains its declared CardPublicId / GameSource display-identity meaning; those are not numeric CardIds and must not be fed through the numeric CardId codec.
- **BranchRangeKey:** its canonical composite string is built only by the typed factory from numeric NodeIds; the legacy converter uses the strict decoder and old-to-new map in §4. A range whose historical branch no longer exists remains an allowed orphan under the prior deliberate no-eviction adjudication; it is not used as a live graph pointer. Do not silently reinterpret or evict it.

Required typed hydrate/restore outcomes include `MissingBoardReference`, `MissingNodeReference`, `CrossBoardNodeReference`, `MissingCardReference`, `MissingProfileReference`, `MissingCardSetReference`, `InvalidForkSelection`, `DanglingBranchMemory` and `StaleNavigatorSelection`. A stale branch-range key is the specifically documented exception above. None of these conditions may be silently rebound to a different object.

### 6.2 Card-tree expansion keys (#815)

#815 is the owner of the concrete defect report; #811's contract must make the reference transform possible.

Keep the UI-facing string key as a distinct presentation/selection value, not as a legacy identity representation; declare its scalar shape in the canonical contract as a typed `cardTreeExpandKey` leaf:

- card row: `<numeric CardId>`
- bucket header: `bucket:<numeric CardId>`

The CardId traversal path is the existing `session!.ui!.cardTreeNav!.*?.manuallyExpanded![]!` location, declared once in the canonical Workspace contract. Its structural leaf type selects a `cardTreeExpandKey` codec in the same compiled traversal plan as ordinary numeric CardId paths. The codec parses the discriminant, sends only the CardId portion through the existing runtime/archive identity transform, then restores the exact discriminant. There is no separate backup-only string parser and no second hand-maintained path list.

Archive behavior:

- New-format export transforms both live key forms to `<CardPublicId>` and `bucket:<CardPublicId>`; restore remaps only the identifier portion to the target tenant's CardId.
- Conversion of pre-cutover archive formats is not a compatibility requirement. The importer may reject an older Workspace archive with a typed unsupported-format outcome. Where an explicitly supported import path elects to retain the rest of an older archive, it may drop only legacy card-tree expansion hints with a typed warning; it must never treat an old numeric string as a target-tenant CardId or infer identity by numeric coincidence. There is no requirement to preserve UUID-shaped expansion hints from an older format.
- The incorrect UUID claim in `docs/backup-restore.md` is corrected for the new format. #815's regression test covers both card rows and bucket headers in new-format export/restore.

## 7. Write authority, consistency and versioning

### 7.1 One workspace revision

Use one monotonically increasing **workspace revision** for all kinds. Do not use per-unit revisions as the primary authority: board close, manifest membership and board-owned data must commit together, and session/profile/board writes must not interleave into a generation that no client ever held.

- A coherent hydrate snapshot returns a workspace revision (ETag).
- Every mutation batch carries that expected revision, a unique write ID, its unit operations and the local writer capability.
- The backend checks the expected revision and applies all operations plus the revision increment in one database transaction. A successful response returns the new revision.
- Missing revision/authority returns HTTP 428. A revision that is no longer current returns typed stale-authority / HTTP 412.
- A write ID is checked before stale-revision rejection. Retrying an already committed write ID with the same digest returns the original committed result; reusing that ID with a different digest is a typed idempotency-key conflict.
- The revision comparison and data changes are one atomic server operation. A TypeScript brand cannot establish remote freshness.

This follows the #806 prior-art conclusion: compare-and-swap is the server-side stale-write check. It fits the documented single-tab-per-tenant assumption. It refuses multi-tab last-write-wins; it does not merge or collaborate.

On the frontend, each unit writer holds the existing `WorkspaceGenerationCapability` from #594 and the current server revision privately. It coalesces later edits behind one in-flight write for the workspace batch, advances the revision only on success, and is retired on board close, workspace reset or identity change. A retired writer sends nothing and ignores late replies. This closes the local continuation lifetime and server freshness problems separately.

### 7.2 Atomic batches and coherent reads

R1 is preserved: a committed mutation is either wholly visible or not visible. The server transaction covers all unit upserts, replacements, deletions, idempotency record and revision increment touched by that mutation.

R2 is preserved: hydrate and backup export pin one workspace revision and read every page and every referenced unit from that same snapshot. A pagination boundary is not permission to read a later revision. SQLite and PostgreSQL must provide the same observable snapshot contract.

Compaction may write multiple staging requests, but staged base chunks are invisible until the manifest generation pointer is compare-and-swapped in one publish transaction. The old generation remains authoritative until that transaction succeeds.

### 7.3 One schema version and one suppression scope

Keep the existing single `CURRENT_SCHEMA_VERSION` declaration and one contiguous migration chain. Put `schemaVersion` in the manifest; all kinds in one published workspace generation inherit it. Do not create independent per-kind migration versions.

A future/unknown workspace schema version suppresses **all** writes for that workspace. It is not safe to suppress one unit while permitting another unit from the same unknown generation to be rewritten. A migration publishes the complete next workspace generation atomically. The existing non-destructive future-version recovery posture remains workspace-wide.

## 8. Deletion, backup and single cutover

### 8.1 Board close and workspace reset

R6 becomes explicit. Board close removes the BoardId from the manifest and publishes a tombstone in the same atomic batch as any affected workspace/session state. Workspace reset publishes an empty manifest generation. All board-owned records become unreachable at publication.

Physical cleanup is garbage collection, not the logical delete. It may delete only records absent from every published manifest and every pinned snapshot. Unpublished staging generations and old tombstoned records have distinct typed orphan reasons; hydrate never guesses that an unreferenced row belongs to a board.

### 8.2 Backup and restore

R9 covers the complete declared kind set, not just the manifest or current active board. Export reads one revision snapshot and writes all units plus archive identities. The same canonical path plan transforms every numeric CardId, including the CardTreeExpandKey codec.

Restore stages the complete unit set, remaps stable public CardIds to target-tenant numeric IDs, and remaps every archived NodeId to fresh IDs from the target database's allocator. It applies the same source-to-target NodeId map to tree records, navigation, engine sessions, review cursors and BranchRangeKeys before validating BoardId/NodeId/CardId references and publishing one replacement manifest. Source NodeId numbers are database-namespace identities and must never be copied into a different target allocator namespace unchanged. Cards-only restore must preflight the live Workspace references before changing Card identities. A failed stage leaves the prior published workspace intact. Any post-cutover Analysis payload that contains NodeIds must declare its reference paths and use the same map when restored with Workspace; otherwise that combined restore is refused rather than leaving dangling references.

### 8.3 Single switch-over; no legacy-client compatibility

There is one cutover, not an additive rollout:

1. Quiesce legacy writers and enter the backend's exclusive migration boundary. The cutover must serialize against in-flight writes so no old-key write can land between the conversion snapshot and publication.
2. In one backend migration operation, convert the old monolithic workspace directly to the final unit set, including the global old-to-new numeric NodeId map from §4, all BranchRangeKey rewrites, validation and manifest publication. In that same operation, purge the pre-cutover saved Analysis bundles. Do not create an intermediate persisted representation.
3. Activate the unit protocol at that boundary. From its first accepted request, every unit mutation requires the workspace revision and write ID; there is no optional-token phase. The server-side compare-and-swap remains mandatory.
4. Retire the old `user_workspace_01` key. It is not a read-only projection. Any subsequent legacy-key read/write request receives a typed retired-key outcome; in particular, every legacy PUT is refused and must never mutate the new unit set. This refusal remains in force for already-open old tabs.

R8 is therefore a hard refusal boundary, not a compatibility rollout. A client that has not switched to the new protocol cannot write the workspace.

## 9. R1–R11 disposition

| Risk | Disposition in this proposal |
|---|---|
| **R1 — All-or-nothing save** | Decided: one revision-checked atomic batch transaction. Staged compaction is invisible until one atomic manifest publish. No partially committed visible batch. |
| **R2 — Consistent read** | Decided: hydrate and backup export read one pinned workspace revision, including all pages. |
| **R3 — Cross-unit references never dangle** | Decided: stable BoardId manifest references; typed NodeId, CardId, profile and navigator reference validation; typed recoverable outcomes in §6. The existing analysis-range orphan is retained only under its previously adjudicated no-eviction semantics. |
| **R4 — One schema version, one migration chain, one suppression scope** | Decided: one manifest schemaVersion, one existing migration chain, and workspace-wide future-version suppression. |
| **R5 — One save-state truth** | Decided: preserve one `workspaceSaveState`. Derive it from per-unit/in-flight results (all saved → synced; any unsaved failure → error; future-version protection → suppressed). Do not add a separately mutable aggregate state. |
| **R6 — Board close and workspace reset are implicit deletes** | Decided: explicit manifest tombstone/deletion in the same transaction; deferred physical GC uses published-manifest reachability and typed orphan classes. |
| **R7 — Write authority is single-key** | Decided: one workspace revision/ETag with server-side CAS; write IDs for lost responses; the existing local `WorkspaceGenerationCapability` for client lifetime. Stale writes are refused, not merged. |
| **R8 — Old clients are harmless by construction** | Decided: one switch-over; no legacy projection or optional-token phase. The retired key returns a typed refusal, including for already-open tabs; the new protocol requires authority immediately. |
| **R9 — Backup and restore see one document** | Decided: archive the complete unit set from one snapshot; transform CardIds and remap NodeIds through canonical typed paths before atomic publication. Pre-cutover archive conversion is not required. |
| **R10 — Strict validation is keyed on one key** | Decided: dispatch by the closed kind/key grammar before generic JSON validation. Unknown keys in the reserved `user_workspace_` namespace are refused, never sent through the generic JSON path. |
| **R11 — The tests pin the current shape** | Decided: re-express save-coverage, key-ownership, model generation, parity, concurrency, migration, backup/restore and atomicity tests for every kind. Do not delete the old nets without replacement witnesses. |

## 10. Contract and test consequences after ratification

After sign-off, the #811 contract PR will:

1. Extend `backend/resources_data/workspace-document-contract.json` with the closed kind vocabulary, per-kind key grammar, structural field declarations, NodeId scalar domain/allocation contract, NodeId and CardId reference paths/codecs, BranchRangeKey codec, reference relations, body ceilings, base/log limits and aggregate batch/page budgets.
2. Extend the existing contract parser and typed traversal compiler. NodeId, ordinary CardId and `cardTreeExpandKey` must be variants of one compiled path authority, not independent backup walkers. BranchRangeKey gets one strict decoder/rebuilder at its declared composite-key boundary.
3. Regenerate the Python models per kind and the frontend constants/types; extend generation-freshness and cross-language parity tests over every kind and the numeric NodeId domain.
4. Add an exhaustive recursive field-assignment test: every persisted leaf of `buildPersistencePayload()` has exactly one declared owner; missing and duplicate ownership both fail.
5. Extend generation freshness and parity tests over every kind, key grammar, body budget, scalar domain and reference path.
6. Re-express the current key-ownership tests so no consumer invents a second `/documents` address or bypasses the typed unit contract.
7. Add the `/documents` section to `docs/wire-schemas.md`, documenting producer, consumers, kind/key grammars, numeric NodeId, revision/ETag, atomicity, pagination, budgets and typed refusal outcomes.
8. Correct `docs/backup-restore.md` for the new archive semantics and add the CardTreeExpandKey archive regression coverage required by #815; do not add a legacy-archive compatibility converter.

The budget witness across cursor step, analysis-query start, review write, session UI flag, tab switch, profile write, board add/close and SGF load is owned by #813's runtime save-coverage suite. #811 declares its source-of-truth ceilings; it does not alter runtime writers or attempt to fabricate those witnesses in a contract-only PR.

#767 remains a distinct fifth unit/PR in #810. It owns the numeric NodeId scalar across frontend runtime, API/wire, backend domain/repository and persisted columns, the durable range allocator, and the typed NodeId/BranchRangeKey conversion logic. #812 owns the one backend cutover operation that invokes that conversion while publishing the new units and purging old Analysis bundles. The two PRs must be coordinated so that this one conversion executes once; #767 must not introduce a preceding persisted-ID-only migration.

## 11. Explicit non-goals and remaining class obligations

- No backend route, SyncService, store mutator, schema migration implementation or runtime persistence behavior change in #811.
- No multi-tab merging, collaborative editing or CRDT. A stale workspace writer receives a conflict.
- No compatibility guarantee for pre-cutover clients or pre-cutover Workspace archive formats. The old single key is refused; older archive expansion hints may be dropped if an explicitly supported path retains the rest of an archive.
- Pre-cutover saved Analysis bundles are purged by the backend migration; they are not converted. This does not purge workspace `analysisRanges`, whose NodeId-bearing BranchRangeKeys are converted.
- No change to the prior decision that `analysisRanges` has no eviction policy; only its physical document granularity changes.
- No claim that chunking closes the read-side #761 cost (`migrate` + `deepMerge` over the current workspace). #761 remains a separately tracked interaction and must not be silently declared solved by this split.
- No claim that #814's authenticated capture obligation is discharged by #806's sandbox measurements.
- No local `autoharn` operation has been run or simulated. The ledger reference remains explicitly not-filed in this note as authorized by the maintainer's 2027-01-02 direction.

## 12. Ratification requested

The maintainer is asked to ratify or amend these four binding choices before implementation:

1. The 18-kind field ownership table and the base-tree + bounded change-log + view/navigation cut.
2. The numeric NodeId domain, durable database-wide range allocator, no-reuse/exhaustion behavior, numeric-keyed runtime representation and one-time mapping of all workspace NodeId references (#767).
3. The single workspace revision / ETag authority model, atomic transaction semantics, single switch-over, retired-key refusal and staged compaction publication.
4. The numeric limits in §2, especially the 4 MiB atomic mutation batch, 8 MiB per-board base, 1 MiB / 128-event log, 9,302-node-path navigation bound and 4 MiB snapshot page.

After ratification, implement the canonical #811 contract, generators, tests and wire documentation in its own PR, with no runtime changes. #767 remains its own fifth implementation PR; #812 invokes its NodeId conversion as part of the one backend workspace cutover, never as a separate earlier data migration.

Signed by: ChatGPT (GPT-6)
