# Issue #811 — Contract field inventory addendum

_2027-01-02_

This addendum corrects and extends the initial worklog. It is intentionally a new chronological record; the first worklog commit is not rewritten.

## Correction: a per-board tree document is not a cold corpus

The first worklog's candidate "per-board tree corpus + per-board view state" is insufficient if the corpus is one serialized `BoardState.nodes` object.

Three source-level writers make the whole node map hot:

1. `navigateToInTree` updates `activeChildIndex` for every parent along the replayed path and calls `rememberDescendant` for every target-path node. The Go adapter writes `GameNode.lastVisitedDescendant` there.
2. `applyGoMove` and `applyPass` append a node by copying the full `nodes` map, appending to the parent's `children` array, changing its `activeChildIndex`, and inserting the new node. Existing-child reuse still changes `activeChildIndex`.
3. `reconcileEngineMoveDelta` has the same append/parent-rewrite behavior for engine-produced moves. `applySetup` edits properties/delta on an existing node.

Therefore moving only the two navigation fields out of the tree does **not** make a per-board nodes blob cold. A normal new move still makes the entire tree payload the write unit.

### Candidate bounded tree representation (not ratified)

Consider a typed node-record kind, keyed by stable `BoardId` + `NodeId`, whose persisted shape contains node-local SGF properties, move and delta, plus `parentNodeId` and a stable sibling-order token/ordinal. It deliberately omits derived `children[]`, `activeChildIndex` and `lastVisitedDescendant`.

Hydration would reconstruct each parent's ordered child list from child records. The boundary must reject, not repair heuristically: missing/foreign parent, multiple roots, invalid root parent, duplicate sibling order, cycle, disconnected node, and invalid root/current references. A new move can append one bounded node record without rewriting its parent. A setup edit updates one bounded node record. This is a candidate representation, not a decision; a bounded chunk/delta representation is an alternative if it preserves the same write bound and graph invariants.

Navigation persistence should not simply move `activeChildIndex` and `lastVisitedDescendant` into one growing per-board map. `lastVisitedDescendant` is read by `resolveBranchTarget` from a fork child (branch head), although the current writer writes it to every ancestor. The minimum semantic state appears to be (a) selected child identity for each fork and (b) last visited descendant for each branch head. A possible bounded layout is one small fork-selection record and one branch-head-memory record per relevant fork/branch head, updated in the same atomic batch as the current board view. The current write-all-ancestors behavior can be reduced to the semantic owners, but that is runtime work for #813, not this contract unit.

A single navigation request may affect several fork/branch records on a deep path. The contract must bound the unit size **and** define a maximum atomic batch (including count and aggregate UTF-8 bytes), or provide a staging/publish protocol for batches which cannot fit. A per-unit ceiling alone does not bound the request or transaction.

## Confirmed CardId reference omission in the existing contract

The current canonical CardId path table does not cover `session.ui.cardTreeNav.*.manuallyExpanded[]`.

This is a live numeric reference, not a UUID string:
- `CardLineageNode.id` is typed `CardId`.
- `cardExpandKeyFor(cardId: CardId)` persists `String(cardId)`.
- `bucketIdFor(parentCardId: CardId)` persists `bucket:<numeric CardId>`.
- These values are stored in `CardTreeNavState.manuallyExpanded` under `session.ui.cardTreeNav[boardId]`.

The current archive transformer `archive_workspace_card_ids` / `restore_workspace_card_ids` transforms only declared typed paths in `workspace-document-contract.json`; stringified identifiers do not match the CardId leaf grammar. Consequently this field is not remapped by the current canonical table. This contradicts the sentence in `docs/backup-restore.md` claiming card-tree expansion keys already use public UUIDs. The contract and archive documentation must be reconciled, with an explicit representation/translation that preserves the distinction between card and bucket keys. Candidate: make the persisted expansion key a discriminated value with a typed CardId-bearing field (card vs bucket) rather than an opaque numeric string; an alternative is to make the source identities genuinely stable public UUIDs end-to-end. Do not silently add an ad-hoc string parser outside the canonical path authority.

## Additional shape observations

- `BoardState.currentNodeId`, `rootNodeId`, each node's `parent` and child relationships, node-local `lastVisitedDescendant`, and `games[*].currentHeadNodeId` are NodeId references. The node DTO's chosen normalization must make all of them explicit typed references or derive them from authoritative records.
- `BoardState` also contains `stones`, `captures`, `koPoint`, `turn` (current projection/cursor state); `analysisRanges` (per-branch map, deliberately uncapped by prior adjudication); `maxVisitsTarget`; source metadata (`sourceCardId`, `clientGameId`, `sourceFileName`); and `games` whose `currentHeadNodeId` advances during engine play.
- `ReviewSessionData` includes CardId-bearing `queue`, `grindReviewedCardIds`, `grindPendingCardIds`, and `loadFailure.cardId`; NodeId-bearing `startingNodeId`; plus arrays which grow with play (`userMoveScores`, `visitedQueueIndices`). A single review document can therefore be a high-frequency, growing payload; the queue/config and progress axes may need separate bounded units, or an explicit workload ceiling.
- `UISession.forestNav` contains workspace-global navigator expansion and per-board selection; `cardTreeNav` is per-board, but its expansion IDs have the CardId issue above. Each axis must retain its scope, not inherit the neighbouring field's scope.
- `ProfileState` contains settings, thumbnail settings, card sets and pinned bookmarks. User-authored and low-frequency does not mean inherently small; per-kind budgets still need supported-size derivations.
- `WorkspaceGenerationCapability` is a client-local fence only. Remote lost-update exclusion needs a server-checked revision/epoch and an atomic database compare; a local brand cannot prove remote freshness.

## Next decision work

1. Produce the exact one-owner field table for the complete persisted root, including per-field writer frequency and reference targets.
2. Resolve record-level node identity/order, fork navigation state, engine game-session state, and review queue/progress separation.
3. Define atomic batch semantics including import/staging and deletion, not merely a per-record CAS.
4. Reconcile CardTreeExpandKey with CardId archive transformation and update the outdated backup claim in the design/implementation stack.
5. Derive per-kind and per-batch byte/count budgets from the supported workload and #806 measurements; #814 evidence remains separate and can improve the constants.
6. Obtain the actual work-status SSOT item ID before authoring the mandatory `docs/notes/design/` note (ADR-0005 Rule 9).

Signed by: ChatGPT (GPT-6)
