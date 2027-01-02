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


### 2.1 Performance evidence and budgets

The budget method distinguishes **bounded work per request** from **limits that refuse user data**. #806's measurements support chunking and a main-thread task target; they do not justify rejecting a valid SGF because its node count or path length resembles a benchmark fixture. Product-capacity refusals require an independently identified resource limit (for example, configured tenant storage quota or abuse quota), a measured reference host and format, explicit headroom, and a visible recoverable result. No fixture-derived product capacity limit is adopted here.

#806 measured a variation-rich 9,302-node board at 3.75 MB (decimal) and 21 ms for plain-object serialization, versus 146 ms through live reactive proxies. The separate synthetic backend follow-up used a 10,400-node / 4.12 MiB payload on a 2.1 GHz, two-core Xeon sandbox with Python 3.13, Pydantic 2.12.5 and Node 22. Its medians were: current backend chain 1,042 ms; json.loads 38 ms; first generic-object validation 234 ms; typed decode including second validation 479 ms; one recursive JsonObject traversal 833 ms; one-pass typed Pydantic models 89 ms; one-pass msgspec structs 17 ms. On the client, proxy JSON serialization was 136 ms and toRaw/plain-data serialization was 12 ms. These are isolated synthetic measurements, not production-host or mobile results.

The evidence rejects "decode once" as sufficient if the resulting operation recursively traverses a generic JsonObject tree. The target is **at least 100 MiB/s for typed decode plus validation**, with one traversal, on the named reproducible backend reference harness above and the same documented fixture. Thread offloading is necessary to protect the event loop but does not count toward throughput and does not reduce CPU work. A generated typed decoder (including a fit assessment for msgspec) or an equally efficient alternative must meet the target. On the named Node 22 client harness, toRaw serialization must sustain at least 100 MiB/s and remain below a 40 ms maximum contiguous main-thread task. #814 records the authenticated capture leg separately. Mobile CPU time, bytes per edit/session, unload behavior and energy must be measured on named devices; no mobile performance claim is inferred from desktop measurements.

| Operation | Initial engineering target | Status and consequence |
|---|---:|---|
| Upload/download chunk | 256 KiB | A tuning point, not a document-size limit. At the old #806 serialization rate it is about 1.5 ms; remeasure on the numeric-ID format. Large snapshots/imports use more chunks. |
| Snapshot page | 256 KiB | A tuning point served under a pinned snapshot lease. Page count is not capped by this contract. |
| Contiguous main-thread serialization | 40 ms maximum | Responsiveness constraint, not a maximum total serialization budget. Split/yield between chunks; remeasure after the format is fixed. |
| Typed backend decode + validation | At least 100 MiB/s | Acceptance target on the named synthetic reference harness, one typed traversal. Off-thread execution alone does not satisfy it. |
| Client serialization from raw snapshots | At least 100 MiB/s | Acceptance target on the named Node 22 harness, measured separately from reactive-proxy serialization. |
| Logical import, tree size, path length, review queue | No fixture-derived cap | Any refusal must be grounded in storage/abuse/resource policy and measured after the new format exists. Stage large writes, then publish atomically. |

The old per-kind body ceilings, 4 MiB logical batch ceiling, 8 MiB board ceiling, 1 MiB / 128-event log ceiling, 9,302-node path ceiling and 65,536-entry review-queue ceiling are **not ratified product limits**. Values that existed only as extrapolations from the old serialized shape are removed as refusal rules. #812/#813 must record the post-format per-kind byte distributions and enforce request/chunk bounds before decode; deployment quotas must name their protected resource and be independently configurable. Generated contract constants may expose measured request/page tuning values, but must not convert those values into silent truncation or arbitrary data-loss boundaries.

### 2.2 Numeric NodeId identity and allocation (#767)

The new-format NodeId is a branded **positive JavaScript safe integer**, not a string:

- Domain: integers 1..9_007_199_254_740_991 inclusive (Number.MAX_SAFE_INTEGER).
- Wire and persisted representation: a JSON number that is finite, integral, positive and within that domain. Decimal strings, fractions, NaN, infinities, zero, negatives and values above the safe-integer ceiling are refused at the boundary.
- Backend representation: a signed 64-bit integer with an explicit check against the narrower JavaScript safe-integer domain. The JSON/JavaScript limit, not the database's wider integer capacity, is authoritative.
- TypeScript representation: Brand<number, 'NodeId'>, minted only by the allocator boundary or a validating decode boundary. A brand proves shape, not uniqueness or ownership.

**Global uniqueness uses one database-wide monotonic allocator, with explicit per-user range ownership.** Standard interactive reservations contain 65,536 values. Concurrent reservation is one atomic row update (for example UPDATE node_id_allocator SET next_value = next_value + :count RETURNING next_value) together with insertion of the issued-range row in the same SQLite/PostgreSQL transaction. A read-then-write high-water sequence is forbidden. The committed range row records a unique reservation ID, user_id, inclusive start/end, allocation generation and state. A range is returned only after the database transaction commits and the independent append-only allocation ledger, outside the application's backup/restore rollback domain, durably records that exact reservation ID, owner, interval and generation. Ledger append is idempotent by reservation ID; it rejects a reused ID with different contents and accepts reservations that arrive out of order. The ledger maintains both the maximum allocated high-water mark and immutable per-range ownership history. If the ledger is unavailable, no range is issued. A database-committed but not ledger-acknowledged range remains burned in that database's high-water mark and is never returned; after rollback, a range present in the external ledger remains burned even if its database row disappeared. The allocator reconciles database state against the ledger before issuing more ranges after uncertain completion.

Every write validates that each newly introduced NodeId belongs to a range issued to the authenticated caller. Load that caller's range set once per write and validate all inserted IDs in the same trust boundary as the unit payload. This is an integrity check, **not authorization**: every repository query and mutation remains filtered by authenticated user_id; sequential/guessable IDs and possession of a NodeId grant no access. Foreign or fabricated IDs are refused with typed NodeIdRangeNotOwned. The reservation endpoint enforces a server-side maximum count and per-user rate/quota; exhaustion or quota refusal is typed and cannot consume another user's allocation. The exact quota is deployment policy, not an unmeasured magic literal.

A client never mints asynchronously. The first NodeIdRangeCapability<UserId, AllocationGeneration> arrives in authenticated workspace bootstrap before the workspace becomes writable. The next range is prefetched asynchronously at a low-water mark; an import/restore reserves its validated count before it starts. The private allocator closure synchronously advances within its owned range and never exposes endpoints or a constructor to callers. A disconnected client may continue to mint from a still-valid range already issued to that same authenticated user. With a closed identity gate or no valid range, node-creating operations return typed NodeIdReservationUnavailable; the workspace remains readable and the UI retains pending edits. No ephemeral/random fallback namespace is permitted. On identity change, discard the previous user's unused range capability and all per-user cached allocator state.

The app-database high-water column alone cannot prove non-reuse after restoring that database to an older backup. The independent append-only allocation ledger is therefore a deployment prerequisite, not optional backup documentation. It records each allocated reservation ID and (user_id, start, end, generation), not only the maximum counter. A range is not exposed until its exact ownership entry is durable. A database restore advances the external generation to fence all pre-restore sessions/range capabilities, reconciles the app-database high-water to at least the ledger's durable high-water mark, restores or verifies all ledger-recorded ownership entries, and only then reopens writes. No ID ever returned before the restore can be reissued. Existing persisted IDs remain valid for their owning user; workspace/archive import for another user allocates fresh IDs. Database restore enters a write-fenced recovery mode: fence every pre-restore session and allocation capability by advancing the ledger generation; reconcile the restored app-database high-water value to at least the ledger's durable high-water mark; verify all retained IDs are covered by the restored per-user range records; then reopen writes with fresh-generation ranges. No ID ever returned before the restore can be issued again. A restored workspace keeps its existing IDs and ownership rows; a workspace/archive imported for another user receives fresh IDs from the target user's ranges.

The runtime node table and engine-session registry are keyed by numeric identity without JavaScript object-key coercion: use Map<NodeId, GameNode> and Map<NodeId, EnginePlayGameSession>-equivalent containers, never Record<NodeId, ...>. Tree-base records carry numeric id and parentNodeId fields; engine-session records carry numeric startNodeId and currentHeadNodeId payload fields.

BranchRangeKey is a distinct composite identity, not a NodeId. Its exact canonical grammar is one or more `<nodeId>:<childNodeId>` pairs joined by `|`. Each component is a canonical base-10 positive safe integer: no sign, whitespace, leading zero, decimal point or out-of-range value. There is no empty component or trailing separator. One typed factory builds it from branded NodeIds; one strict decoder validates it. The legacy converter parses the old grammar, maps each component through the old-to-new table, then calls the same factory. Old string NodeIds contain neither : nor |, so the two grammars are unambiguous. This single grammar also defines R10 dispatch, GC enumeration and the navigation-key envelope; it is not reconstructed ad hoc at call sites.

#736 remains the generalized uniqueness invariant owner. #767 is the distinct fifth implementation unit of #810: it owns the numeric scalar, allocator, range-ownership validation and cross-layer identity migration code. It does not run a standalone persisted-ID migration. #812 invokes the NodeId mapper inside the one-time per-user Workspace conversion and saved-Analysis purge.


## 3. Tree representation

Three shapes were compared.

| Shape | Bytes per move | Bytes per load | Recovery / operational complexity |
|---|---|---|---|
| Whole-board replacement | Rewrites the 3.75 MB legacy fixture for a one-position change; about 21 ms for plain-object serialization alone, before transfer/backend work. | One 3.75 MB body for the fixture. | One atomic row, but preserves the defect class and re-emits every sibling fact. Reject. |
| Base tree + bounded structural change log + view/navigation | Ordinary move appends one bounded change event; cursor-only work writes only view/navigation. Imports stage chunks then atomically publish a new generation. | Immutable base chunks plus the tail log and the bounded current view/navigation records. | Requires ordered/idempotent replay, generation-staged server compaction, tombstones, leases and orphan GC. Recommended. |
| Per-node documents | One bounded node record for a new node plus view/navigation. | Same node content plus unmeasured row/key/index overhead and many more records. | No replay/compaction; substantially more database/API objects and transaction/GC bookkeeping. Viable alternative, not recommended for first cut. |

**Recommendation: base tree + bounded structural change log + separate view/navigation state.**

The tree base stores node-local content and topology: NodeId, parent NodeId, stable sibling-order ordinal, SGF properties, move and delta. The base is created on SGF load/import and by server compaction. It does not store a growing parent children[] array. The change log is a closed discriminated union:

- append-node: one new NodeId, parent NodeId, sibling ordinal and node content or a reference to staged content;
- replace-node-content: one existing NodeId and its bounded changed properties/move/delta;
- delete-subtree: one subtree-root NodeId; derive membership from parent links instead of serializing thousands of IDs;
- reorder-sibling: one child NodeId and its new sibling ordinal.

Each event has a monotonically increasing sequence within the base generation and an immutable write ID. Applying the same write ID and digest twice is idempotent. A sequence gap, or duplicate sequence with a different digest, is typed integrity failure. Sibling ordinals preserve the current ordered-children semantics; new children receive the next ordinal, and deletion leaves gaps rather than renumbering siblings. Hydration groups by parent and sorts by ordinal. Duplicate ordinals, absent parents, multiple roots, cycles, disconnected nodes, root mismatch and missing references are typed tree-integrity failures.

A payload larger than one upload chunk is staged in multiple chunks under an unpublished generation. The publication operation validates the complete graph/reference set and changes the manifest pointer under the current workspace revision in one transaction. This keeps a large SGF load atomic without requiring the whole corpus to fit in one HTTP request or one in-memory mutation body. No content is truncated to satisfy a chunk bound.

### 3.1 Compaction and recovery protocol

1. A writer appends a structurally valid event to the current generation under workspace revision/sequence authority. It does not rewrite or re-upload the base.
2. The backend schedules compaction based on measured log bytes, replay CPU/latency and storage amplification. There is no fixed 128-event or 1 MiB trigger in this proposal. #812 must benchmark the numeric-ID format and set a documented operational threshold and a separate hard storage/abuse ceiling. Those thresholds are not product path/node limits.
3. The backend compactor pins one committed base generation and a final log sequence, materializes base-plus-log into a new immutable staging generation, writes and verifies its chunks server-side, then atomically compare-and-swaps the manifest pointer. The client never downloads and re-uploads a full base to compact it.
4. A hard operational log ceiling is enforced before accepting an append that would exceed it. The typed result is CompactionRequired; readable committed state remains available, no event is dropped, and the server schedules/continues compaction. Retry is safe under the write ID after compaction publishes.
5. Old chunks/log records are garbage-collected only when no published manifest or live snapshot lease can reference them. A crash before publication leaves the old generation authoritative; a crash after publication leaves the new generation authoritative and old records collectible.

The tree log is not the cursor-memory store. Navigation records are updated with the board-view cursor/position in the same logical workspace mutation. They are not replayed as structural tree changes, so cursor movement does not grow the tree log.


## 4. Cursor memory and migration

The current in-memory GameNode shape has two navigation fields that do not belong in the persisted tree base:

- activeChildIndex selects a child at a fork. Persist a fork-selection record keyed by (BoardId, fork NodeId), containing the selected child NodeId. On hydrate, locate the selected child in reconstructed sibling order and derive the in-memory index. For a single-child node, selection is derived and no record is required.
- lastVisitedDescendant is read only from a branch head (a node whose parent is a fork) by resolveBranchTarget. Persist a branch-head-memory record keyed by (BoardId, branch-head NodeId), containing the last NodeId actually visited in that branch. Do not preserve the old write-all-ancestors behavior: only branch heads have readers for this fact.

The maximum navigation-record count is a function of actual forks, not total nodes. In a tree of 9,302 nodes, at most floor((9,302 - 1) / 2) = 4,650 forks can lie on one root-to-target path: every path fork requires at least one off-path sibling. With one fork-selection and one branch-head-memory record per such fork, the pessimistic envelope is 2 × 4,650 × 192 = 1,785,600 bytes. Add a 64 KiB board view and one 256 KiB tree event: 2,113,280 bytes (about 2.02 MiB), below the former 4 MiB working estimate. This corrects the former assumption that every node on the path is a fork. **9,302 remains a fixture dimension, not a maximum path or product limit.** The navigation write is paged/staged as necessary and no partially updated path is published.

### 4.1 One-time per-user Workspace conversion (shared with #767 and #812)

The migration is one conversion from the old monolithic key directly to the final unit format and numeric NodeId representation. It is performed independently for each user. One user's invalid document must not block other users from converting.

1. Acquire a per-user migration fence that serializes against all legacy writes for that user. Keep that user's legacy document authoritative and exportable until the converted unit set is validated and atomically published.
2. Read the complete old document using the exact normalized view the current reader exposes. This is not a stricter reinterpretation of source JSON:
   - An out-of-range activeChildIndex follows the current reader's fallback to children[0]; convert that effective selected child and report a counted normalization diagnostic.
   - A dangling lastVisitedDescendant follows the current reader's fallback to the branch head; persist the effective branch-head value (or absence where no semantic memory exists) and report a counted normalization diagnostic.
   - normalizeGames-dropped malformed engine sessions remain dropped; report counts and stable reason categories.
3. Enumerate node definitions across the user's entire Workspace. Require each legacy identity to map unambiguously to one definition and each required reference to resolve under the current reader's normalized graph. Allocate fresh numeric NodeIds from ranges owned by that user. Keep the old-string-to-new-number map for the duration of this user's conversion only.
4. Apply the same map to all workspace NodeId fields: tree identity/parent relations, roots/current cursor, navigation memory, review starting positions, engine-session start/head positions and every other declared reference. Convert legacy games object entries to numeric payload fields in engine-play-session records.
5. Strictly decode every BranchRangeKey, map both components of every pair, and rebuild through the canonical factory in `2.2. A malformed or ambiguous key is an identity-level conversion failure; never partially replace substrings.
6. Assign each child its old index as sibling ordinal. Persist the effective fork selection as the mapped selected child NodeId. Persist only semantically effective branch-head memory.
7. Partition all fields into the declared kinds in one unpublished per-user generation. Validate the complete graph, range ownership and all cross-unit references. Reconstruct the old monolithic projection from the staged units using the inverse NodeId map and compare it with the current reader's normalized source view. The diff must account explicitly for the documented normalizations and dropped malformed engine sessions; unexplained differences fail migration.
8. In the same per-user transaction, publish the complete unit generation, update its revision/migration state, mark the legacy key retired for that user, and purge that user's pre-cutover saved Analysis bundles. No Analysis bundle is decoded or remapped. Workspace analysisRanges are not bundles: retain them and rewrite their BranchRangeKeys through the map.

**Failure posture:** duplicate legacy node definitions, unparseable/ambiguous NodeId-bearing keys, unresolved required identity/reference relations, range-ownership failure or unexplained equivalence diff produce typed migration failure. The failed transaction publishes no unit state; the untouched legacy document remains authoritative, exportable and retryable, and other users' migrations proceed independently. A consumed but uncommitted NodeId range is burned and never reused. After successful publication, every legacy-key write from an already-open tab is refused for that user; there is no read-only legacy projection or additive client phase.

The converter's normalized-view equivalence check is a correctness witness, not a serving compatibility projection. Pre-cutover archive conversion remains out of scope.

## 5. Closed field ownership

The assignment rule applies to every persisted leaf path of `buildPersistencePayload()`, not merely the five top-level property names. Container properties (`boards`, `profile`, `session`) are projections over disjoint leaf owners; the field-assignment test recursively enumerates the persisted shape and proves that every leaf has exactly one owner and no leaf is assigned twice.


| Existing persisted path | Owning kind | Representation / note |
|---|---|---|
| schemaVersion | workspace-manifest | One schema version for the entire published unit set. |
| boards[] membership/order; boards[].id; activeBoardIndex | workspace-manifest | Ordered BoardIds plus activeBoardId; no positional identity is persisted. |
| boards[].rootNodeId, clientGameId, sourceFileName, sourceCardId | board-descriptor | One board descriptor; root is numeric NodeId, source card is tenant CardId. |
| boards[].nodes[*].id, parent, properties, move, delta | board-tree-base / board-tree-change | Immutable base plus bounded structural events; NodeIds are numeric. |
| boards[].nodes[*].children | board-tree-base | Derived from parent and stable sibling ordinal; no growing parent array is persisted. |
| boards[].nodes[*].activeChildIndex | board-navigation | Persist selected child NodeId for forks, not an array index. |
| boards[].nodes[*].lastVisitedDescendant | board-navigation | Persist only semantically consumed branch-head memory. |
| boards[].currentNodeId, stones, captures, koPoint, turn, maxVisitsTarget | board-view | Current position, Go projection and analysis visit target. |
| boards[].analysisRanges[BranchRangeKey] | board-analysis-range | One record per canonical composite key; retain the deliberate no-eviction decision. |
| boards[].games entries: startNodeId, config, currentHeadNodeId | engine-play-session | Numeric NodeId payload fields; runtime storage is a numeric-keyed Map. |
| profile.id, username, settings, thumbnailSettings | profile-core | One profile core, chunked if required by measured transport tuning. |
| profile.cardSets[CardSetId] | profile-card-set | One document per CardSet; key and body identity must agree. |
| profile.qeuboPinnedBookmarks[BookmarkId] | profile-bookmark | One document per bookmark. |
| session.id, session.profileId | workspace-manifest | Session/profile identity references. |
| session.ui.activeTab, lytPresence, railStyle, treeExpanded, systemLogExpanded, treeControlRegionWidthPx, treePanelWidthPx, moveFilterThreshold, moveFilterExpression, analysisLayout, showMoveSuggestions, showStoneMoveNumbers, loadSgfAtLastNode, pvAnimation, ownershipScope, ownershipDeltaThreshold, conservativeDelta, overlayLayers, activeCardSetId, cardsContextGameSourceOrdinals, qeuboToolbarView, deltaViewMode, boardVariations, showActiveNextMove, showTranspositionRings, watchdogColorTransition, moveDeltaAnnotation, settingsTabsOrientation, showGhostStone, cardTreeOrientationOverride, and forestNav.expanded | session-ui | Each listed persisted UI leaf has one owner. activeCardSetId is a typed profile/CardSet reference; cardsContextGameSourceOrdinals is a distinct GameSource display-ordinal reference, not a CardId. |
| session.ui.forestNav.selection[BoardId] and session.ui.cardTreeNav[BoardId] UI state excluding manuallyExpanded[] | board-ui | One record per board, removed with its BoardId. The expansion keys have their own row and codec below. |
| session.ui.cardsContextIds[] | session-ui | Numeric CardIds passed as forest-query context_ids; included once in the canonical CardId path authority. |
| session.ui.cardTreeNav[BoardId].manuallyExpanded[] | board-ui | CardTreeExpandKey codec preserves card-row vs bucket: discriminator while remapping its CardId. |
| session.reviews[BoardId].queue, reviewMode | review-plan | Queue and plan metadata; CardId references use central path authority. |
| session.reviews[BoardId].status, currentIndex, startingNodeId, userMovesCount, feedback, persistence, loadFailure, grindRound, reviewAttemptId, visitsOverride | review-cursor | Small active cursor; reviewAttemptId is a typed ReviewAttemptId. |
| session.reviews[BoardId].userMoveScores[] | review-score | Bounded score chunks keyed by ReviewAttemptId and ordinal range; no one-row-per-node or growing-array rewrite. |
| session.reviews[BoardId].visitedQueueIndices[] | review-visit | Packed bitset pages keyed by ReviewAttemptId and queue-index range. |
| session.reviews[BoardId].grindReviewedCardIds[], grindPendingCardIds[] | review-grind-state | One bounded CardId set with independent reviewed/pending flags. |

The top-level boards, profile and session values are aggregate projections, not monolithic document bodies. The manifest owns membership and ordering; no persisted BoardState leaf is copied into it as a second authority.

### Review-attempt identity and bounded progress

ReviewAttemptId is a distinct opaque UUID value, not a NodeId, CardId or queue ordinal. A new review attempt receives a fresh ID. The active review-cursor record points to that ID. A completed attempt and its score/visit history are immutable; reset or restart creates a new attempt rather than rewriting the prior attempt. Score events are written into bounded chunks keyed by (ReviewAttemptId, score-ordinal range). Visit state is stored as packed bitset pages keyed by (ReviewAttemptId, queue-index range), not one row per reviewed node and not a growing whole-array rewrite. Cursor movement updates only the current bounded page and cursor record. Retention and quotas have one declared per-user policy and typed retention-exhausted/expired results. Completed attempts are pruned only by an explicit policy operation with auditable outcome; an ordinary cursor write never silently removes history.


## 6. References, CardId archive semantics and typed outcomes

### 6.1 Reference ownership and key grammars

The contract declares both the reference target and the expected owner:

- **BoardId:** manifest membership/order. Every descriptor, view, navigation, analysis, engine session, board UI, review plan and review cursor document belongs to one BoardId. Per-board session dictionaries cannot outlive that board in the published manifest.
- **Profile/CardSet:** session.profileId references profile.id; session.ui.activeCardSetId references one profile.cardSets entry. Missing active CardSet is typed MissingCardSetReference.
- **NodeId:** descriptor root; current view cursor; tree record identity/parent; fork-selection and branch-head-memory; engine-session start/head; and review starting node. Each is a positive safe integer under `2.2 and resolves within the same BoardId tree. New identifiers must be covered by a range issued to the authenticated user. Ownership validation does not replace user_id filtering.
- **CardId:** board source card; review queue; grind state; load-failure card; session.ui.cardsContextIds[]; and the identifier portion of card-tree expansion keys. Both CardId paths are declared once in the canonical path authority. cardsContextGameSourceOrdinals is a distinct GameSource display-ordinal reference, not a CardId.
- **Public card/game references:** navigator selection retains its declared CardPublicId / GameSource display-identity meaning; those values are not numeric CardIds.
- **BranchRangeKey:** its exact grammar is `<nodeId>:<childNodeId>(|<nodeId>:<childNodeId>)*` where every component is a canonical positive decimal NodeId under `2.2. One typed factory and one strict decoder own the grammar. The old-to-new converter maps each parsed component and rebuilds through the factory. A historically visited range whose branch no longer exists remains the previously adjudicated allowed orphan; it is not used as a live graph pointer and is not silently rebound.
- **CardTreeExpandKey:** the presentation grammar is either a canonical positive decimal CardId (card row) or bucket:<cardId> (bucket header). Its codec preserves the discriminant and transforms only the CardId.

Required typed hydrate/restore/write outcomes include MissingBoardReference, MissingNodeReference, CrossBoardNodeReference, NodeIdRangeNotOwned, MissingCardReference, MissingProfileReference, MissingCardSetReference, InvalidForkSelection, DanglingBranchMemory, StaleNavigatorSelection, SnapshotLeaseExpired, CompactionRequired and NodeIdReservationUnavailable. None may silently bind to a different object.

### 6.2 Card-tree expansion keys (#815)

#815 owns the concrete defect report; #811 makes the reference transformation expressible in the canonical contract.

Keep the UI-facing string key as a distinct presentation value, not as a legacy identity representation. Declare one typed cardTreeExpandKey leaf codec:

- card row: <numeric CardId>
- bucket header: bucket:<numeric CardId>

The CardId traversal path is session!.ui!.cardTreeNav!.*?.manuallyExpanded![]! and is declared once in the canonical Workspace path authority. Its structural leaf type selects the codec in the same compiled traversal plan as ordinary numeric CardId paths. The codec parses the discriminant, transforms only its CardId portion, then restores the exact discriminant. There is no backup-only parser or second hand-maintained path list.

New-format export transforms both key forms to the corresponding public CardId form; restore maps only the identifier portion to the target tenant's CardId. Conversion of pre-cutover archive formats is not required. An importer may reject an unsupported older format; where an explicitly supported path retains the rest of an older archive, it may drop only the legacy expansion hints with a typed warning and must never infer identity by numeric coincidence. The incorrect UUID claim in docs/backup-restore.md is corrected for the new format; #815 covers card rows and bucket headers.

## 7. Write authority, consistency and versioning

### 7.1 One workspace revision

Use one monotonically increasing **workspace revision** for all kinds. Do not use per-unit revisions as the primary authority: board close, manifest membership and board-owned data must commit together, and session/profile/board writes must not interleave into a generation that no client ever held.

- A coherent hydrate snapshot returns a workspace revision (ETag).
- Every mutation batch carries that expected revision, a unique write ID, its unit operations and the local writer capability.
- The backend checks the expected revision and applies all operations plus the revision increment in one database transaction. A successful response returns the new revision.
- Missing revision/authority returns HTTP 428. A revision that is no longer current returns typed stale-authority / HTTP 412.
- A write ID is checked before stale-revision rejection. Retrying an already committed write ID with the same digest returns the original committed result; reusing that ID with a different digest is a typed idempotency-key conflict.
- The revision comparison and data changes are one atomic server operation. A TypeScript brand cannot establish remote freshness.

This follows the #806 prior-art conclusion: compare-and-swap is the server-side stale-write check. It deliberately refuses multi-tab last-write-wins; it does not merge or collaborate. A stale writer retains its durable per-user local outbox and receives an explicit recovery choice (reload, export/recover, or a separately typed rebase for operations proven safe). It must never silently discard pending edits or overwrite the newer workspace.

On the frontend, each unit writer holds the existing `WorkspaceGenerationCapability` from #594 and the current server revision privately. It coalesces later edits behind one in-flight write for the workspace batch, advances the revision only on success, and is retired on board close, workspace reset or identity change. A retired writer sends nothing and ignores late replies. This closes the local continuation lifetime and server freshness problems separately.


### 7.2 Atomic batches and coherent reads

R1 is preserved: a committed mutation is either wholly visible or not visible. The server transaction covers all logical unit operations, deletes/tombstones, idempotency record and workspace-revision increment. Large immutable payloads are staged under an unpublished generation; the small publication transaction changes the manifest pointer only after complete validation.

R2 is implemented by **server-issued snapshot leases**, not by a promise that separate page requests happen to see the same revision:

1. The first hydrate/export request creates a lease bound to authenticated user, immutable workspace revision, manifest generation, lease ID and expiry. The server returns an opaque signed token; clients cannot choose or alter its revision.
2. Every page request presents that token. Reads select record versions whose validity interval contains the pinned revision (or read the immutable materialized generation named by the token). A page may not substitute the current revision.
3. Superseded and deleted record versions remain available while any unexpired lease can reference them. The client renews the lease during active pagination; the server enforces per-user lease count, maximum lease duration and retained-version/storage quota.
4. When a lease expires or its retained generation is no longer available, the server returns typed SnapshotLeaseExpired and the client restarts hydrate/export from one new revision. It never stitches pages from two revisions.
5. Garbage collection removes an old version only after it is unreachable from all published manifests and all live leases. Backup export holds a lease for its full read and emits the pinned revision in the archive metadata.

SQLite and PostgreSQL must provide the same observable revision semantics. An implementation may use versioned rows or an immutable materialized snapshot, but it must demonstrate the above lifecycle and bounded retention; an unpinned multi-request read is not acceptable.

Compaction may write multiple staging requests, but staged base chunks remain invisible until one atomic manifest publication. Old generations remain authoritative until publication succeeds.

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


### 8.3 Single per-user switch-over; no legacy-client compatibility

There is one conversion for each user, not an additive compatibility rollout:

1. Acquire that user's migration fence. Serialize against its in-flight legacy writes. Other users continue independently.
2. Convert that user's legacy Workspace directly to the final unit set using the normalized-reader and equivalence procedure in `4. The old key remains authoritative and exportable while conversion is staged.
3. In one per-user transaction, publish the complete unit generation and revision, mark that user's legacy key retired, and purge that user's pre-cutover saved Analysis bundles. The retirement state is committed with the new manifest.
4. From that commit onward, every old-key read/write request for that user receives a typed retired-key result. In particular, already-open legacy tabs cannot write through to the new unit state. No read-only legacy projection and no optional-authority-token phase exist. The unit protocol requires the revision and write ID immediately.
5. If any conversion step fails, the transaction publishes nothing; the old key remains authoritative and exportable/retryable for that user, and other users' conversion continues. No partial unit set or mixed-generation workspace is exposed.

The analysis-bundle purge is not sufficient by itself to prevent stale clients recreating bundles. #767 requires every PUT /analysis-bundles/{board_id} write to decode the new numeric NodeId wire schema and reject legacy string NodeIds with typed validation failure. The route must not use a permissive generic JSON path for NodeId-bearing payloads, including requests from already-open legacy tabs.

R8 is therefore a per-user hard retirement boundary, not a compatibility phase. A client that has not switched to the new protocol cannot write a converted user's Workspace.


## 9. R1–R11 disposition

| Risk | Disposition in this proposal |
|---|---|
| **R1 — All-or-nothing save** | Decided: one revision-checked atomic publication transaction for every logical batch. Large payloads are staged invisibly; no partial generation is visible. |
| **R2 — Consistent read** | Decided: opaque server-issued snapshot lease bound to one immutable workspace revision; old record versions retained while leases live; expiry is typed and forces a complete restart. |
| **R3 — Cross-unit references never dangle** | Decided: stable BoardId membership, per-user NodeId range ownership, typed NodeId/CardId/profile/navigation validation and typed recovery outcomes. Historical analysis-range orphans remain only under the prior no-eviction adjudication. |
| **R4 — One schema version, one migration chain, one suppression scope** | Decided: one manifest schemaVersion, one contiguous migration chain and workspace-wide future-version suppression. |
| **R5 — One save-state truth** | Decided: aggregate workspaceSaveState is derived from per-unit/outbox state; no separately mutable aggregate fact. |
| **R6 — Board close and workspace reset are implicit deletes** | Decided: explicit manifest deletion/tombstone in the same transaction; physical GC waits for reachability and snapshot-lease rules. |
| **R7 — Write authority is single-key** | Decided: one workspace revision/ETag with server CAS, idempotent write IDs and existing local WorkspaceGenerationCapability. Stale writes are refused; unsent outbox edits are retained for explicit recovery. |
| **R8 — Old clients are harmless by construction** | Decided: per-user one-time conversion and hard retirement. No read-only projection, no optional token period and no legacy write path for a converted user, including already-open tabs. |
| **R9 — Backup and restore see one document** | Decided: archive the entire unit set under one snapshot lease; remap target-tenant CardIds and allocate fresh target-user NodeIds before atomic publication. |
| **R10 — Strict validation is keyed on one key** | Decided: closed kind/key dispatch before generic JSON validation. Unknown reserved Workspace keys and legacy string NodeIds in numeric-only APIs are refused. |
| **R11 — The tests pin the current shape** | Decided: replace, never delete, save-coverage, key-ownership, parity/freshness, range ownership, snapshot lease, migration equivalence, backup/restore, concurrency and atomicity witnesses. |

### #810 class closure statement

The generalized defect is closed only when **every persisted writer** names the changed unit; serialization, wire bytes and backend decode/validation work are bounded by that changed unit rather than sibling units or the workspace; write authority is carried and checked by the server; and the per-kind/aggregate budgets are enforced from the same generated contract. The witness quantifies over writer categories and includes the synthetic non-production database conversion/cutover, snapshot consistency, old-writer refusal, range ownership and restore-recovery tests. A faster whole-workspace write, a successful happy-path split or #814 capture alone does not close #810.


## 10. Contract and test consequences after ratification

After sign-off, the #811 contract PR will:

1. Extend backend/resources_data/workspace-document-contract.json with the closed kind vocabulary, per-kind key grammar, structural field declarations, numeric NodeId scalar domain, allocation/ownership rules, NodeId and CardId reference paths/codecs, exact BranchRangeKey grammar, ReviewAttemptId semantics, reference relations and measured request/page tuning targets. Do not encode the former 4 MiB / 8 MiB / 128-event / 9,302-path / 65,536-review-entry guesses as product capacity limits.
2. Extend the existing contract parser and typed traversal compiler. NodeId, ordinary CardId and cardTreeExpandKey are variants of one compiled path authority, not independent backup walkers. BranchRangeKey gets one strict decoder/rebuilder at its declared composite-key boundary.
3. Regenerate Python models per kind and frontend constants/types; extend generation-freshness and cross-language parity tests over every kind and the numeric NodeId domain.
4. Add an exhaustive recursive field-assignment test: every persisted leaf of buildPersistencePayload() has exactly one declared owner; missing and duplicate ownership both fail. The cardsContextIds path and card-tree expansion-key path each appear exactly once.
5. Extend generation freshness/parity tests over every kind, key grammar, request/page tuning value, scalar domain and reference path.
6. Re-express key-ownership tests so no consumer invents a second /documents address or bypasses the typed unit contract.
7. Add /documents and analysis-bundle sections to docs/wire-schemas.md, documenting producers/consumers, numeric-only NodeId fields, range ownership refusal, revision/ETag, atomicity, snapshot leases, typed refusals and legacy retirement.
8. Correct docs/backup-restore.md for the new archive semantics and add CardTreeExpandKey archive regression coverage required by #815; do not add a legacy-archive compatibility converter.
9. Add allocator tests for concurrent SQLite and PostgreSQL reservations, distinct user-owned ranges, server quota/rate refusal, no network wait during mint, low-water prefetch, identity change, and whole-database restore fencing against the external monotonic allocation ledger.
10. Add migration tests for per-user isolation, old-reader normalization diagnostics, typed identity failures, exportable/retryable source preservation, inverse-map reconstruction/diff, Analysis-bundle purge, and old-tab/old-analysis-writer refusal.
11. Add snapshot-lease tests for concurrent publication between pages, retained versions, renewals, expiry/restart, backup export pinning and GC. Add server compaction tests for staged verification, atomic publication, interrupted recovery and CompactionRequired backpressure.
12. Add ReviewAttemptId tests for immutable completed attempts, reset creating a new attempt, bounded score chunks, packed visit pages and explicit retention/quota outcomes.

The writer-category budget witness across cursor step, analysis-query start, review write, session UI flag, tab switch, profile write, board add/close and SGF load is owned by #813. The exact per-kind request envelopes are set only after measuring the numeric-ID format; do not treat old fixture-derived values as data-capacity limits. #812/#813 must meet the 100 MiB/s one-traversal targets on the named reference harness and report mobile totals separately.

#767 is the distinct fifth implementation unit/PR of #810. It owns the numeric NodeId scalar across frontend runtime, API/wire, backend domain/repository and persisted columns; the user-owned range allocator; and range-ownership/BranchRangeKey validation. #767 implements allocator/type/conversion code but performs no standalone data migration. #812 invokes its NodeId mapper inside the one-time per-user Workspace conversion and pre-cutover Analysis-bundle purge. The PRs are coordinated so this conversion executes once; no ID-only migration precedes the partition.


## 11. Explicit non-goals and remaining class obligations

- No backend route, SyncService, store mutator, schema migration implementation or runtime persistence behavior change in #811 before maintainer ratification.
- No multi-tab merging, collaborative editing or CRDT. A stale workspace writer receives a conflict; its durable local outbox remains available for explicit reload/export/rebase recovery.
- No ephemeral NodeId namespace. Offline minting is permitted only from an unexpired range already issued to the same authenticated user; without one, reads remain available and node creation is typed-refused.
- No client-side base compaction or full-base re-upload. Compaction is backend-managed and snapshot-aware.
- No numeric product-size/path/queue refusal derived solely from #806 fixture dimensions. Resource quotas require measured post-format justification.
- No compatibility guarantee for pre-cutover clients or pre-cutover Workspace archive formats. The old single key is refused for a converted user; older archive expansion hints may be dropped only where an explicitly supported importer otherwise retains the archive.
- Pre-cutover saved Analysis bundles are purged by the backend migration; they are not converted. Workspace analysisRanges remain and their NodeId-bearing BranchRangeKeys are converted.
- No change to the prior decision that analysisRanges has no eviction policy; only its physical document granularity changes.
- No claim that chunking closes the read-side #761 cost (migrate + deepMerge over the current workspace). #761 remains separately tracked and must not be silently declared solved by this split.
- No claim that #814's authenticated capture obligation is discharged by #806 or the synthetic backend measurements. Mobile energy/performance remains unmeasured until named-device captures are attached.
- No local autoharn operation has been run or simulated. The ledger reference remains explicitly not-filed in this note as authorized by the maintainer's 2027-01-02 direction.


## 12. Ratification requested

The maintainer is asked to ratify or amend these binding choices before implementation:

1. The 18-kind field ownership table and base-tree + bounded structural log + separate view/navigation cut, including the corrected actual-fork navigation envelope and typed ReviewAttemptId paging semantics.
2. The numeric NodeId domain, user-owned reserved ranges, atomic multi-dialect reservation, independent monotonic restore ledger, no-reuse/exhaustion behavior and one-time per-user conversion (#767).
3. The one workspace revision/ETag authority model, atomic staged publication, server-issued snapshot leases, per-user hard legacy retirement, stale-writer/outbox recovery and backend-managed compaction.
4. The measured tuning/performance targets: 256 KiB initial chunk/page target, 40 ms maximum contiguous main-thread task, and at least 100 MiB/s typed backend decode and client raw-snapshot serialization on the named reference harness. Per-kind envelopes and actual capacity quotas remain unratified until the new format is measured; fixture dimensions are not product caps.
5. The migration normalization/equivalence procedure, per-user failure posture, Analysis-bundle purge and numeric-only analysis-bundle write boundary.

After ratification, implement the canonical #811 contract, generators, field-assignment/parity/freshness tests and wire documentation in its own PR, with no runtime changes. #767 remains its own fifth implementation PR; it supplies the identity contract/allocator and ownership enforcement, while #812 invokes the mapper in the single backend Workspace conversion and purges saved Analysis bundles. No separate earlier ID-only data migration is permitted.

Signed by: ChatGPT (GPT-6)