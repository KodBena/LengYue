# Card metadata canonical owner — worklog (2026-12-15)

## Resume here

- Repository: `KodBena/LengYue`
- Branch: `fix/587-canonical-card-metadata-owner`
- Base: `main` at `e5695c9acc0b1da659de4faad8f118a8c9eb6a01` (PR #591 merge commit).
- Issue: [#587 — Normalize mutable card metadata instead of maintaining divergent queue and forest snapshots](https://github.com/KodBena/LengYue/issues/587).
- Companion architectural issue: [#592 — Establish a replayable, machine-readable operational event log](https://github.com/KodBena/LengYue/issues/592).
- State at this checkpoint: implementation and regression coverage authored; **no local Vitest, typecheck, lint, or production build has been run in this execution environment**. Hosted static CI is the next verification gate. Do not equate adding tests with having executed them.

## Defect reflex

**(a) Type/contract that forecloses the class.** The general class is independently writable snapshots of one mutable entity, keyed by the same identity but lacking a convergence invariant. The canonical shape is a workspace-scoped `CardId -> ReviewCard` owner; persisted review queues and per-board tree projections carry only `CardId` references. Distinct write authorities are expressed as disjoint typed write sets (metadata PATCH vs review-state delta), and asynchronous reads carry revision plus workspace-generation snapshots. Per-card mutation leases serialize backend writes whose semantics overlap.

**(b) Operational lapse.** `useCardMetadata` was deliberately only an effect boundary: it returned a replacement card and delegated local writeback to each caller. ReviewSessionPanel replaced only the queue snapshot, while ForestDirectory replaced only the tree-map snapshot. The consistency requirement was not owned by a shared state authority or enforced by the types. In addition, `seedFromQueue` wrote captured queue objects after asynchronous root/tree hydration without a revision fence.

## Design and implementation

1. **Canonical workspace owner —** `frontend/src/state/card-records.ts` owns the reactive map keyed by `CardId`. It provides explicit read, remember-if-absent, authoritative replace, revision capture/publication, review-state merge, metadata-patch merge, and workspace-reset operations. A board close does not discard a card another board may still reference; identity/workspace reset clears the owner.
2. **Identity-only projections —** `ReviewSessionData.queue` is now `CardId[]` (schema 79 → 80). Per-board tree state carries `cardIds`, not a second `Map<CardId, ReviewCard>`. Tree/card UI and review analysis projections resolve values from the same owner.
3. **Caller writeback removed —** ReviewSessionPanel and ForestDirectory send metadata-patch intent through `useCardMetadata`; neither maintains a private copy or splices the response into local state.
4. **Revision-fenced hydration —** `card-record-hydration.ts` shares one GET per CardId and workspace generation. App owns hydration for the active review lifecycle even when ForestDirectory is not mounted. Forest hydration commits only if both its slot and the persisted queue are still the ones it started with; a changed queue is reseeded after the in-flight slot operation settles.
5. **Serialized writes —** `withCardRecordMutation` serializes writes by (workspace generation, CardId). A stale-generation lease refuses queued work before its callback runs. Metadata PATCH applies only the patch's declared write set to the current canonical record; review submission merges only review-owned fields. The review score-only fallback remains under the same lease, so a metadata write cannot change grading operands between submit failure and fallback.
6. **Persistence migration —** 79 → 80 converts ReviewCard queue snapshots to validated positive safe-integer IDs and refuses malformed entries. The prior 77 → 78 migration was moved verbatim into `archived-migrations.ts`, preserving the rolling two-active-migration window.
7. **Documentation and ownership —** `frontend/FILES.md`, the board/card metadata source comments, and teardown-registry completeness expectations were updated. The card-record owner is registered for workspace-reset cleanup.

## Regression witnesses authored

- Canonical owner rejects stale GET publication after a newer write.
- Workspace epoch rejects response publication after identity reset.
- Metadata PATCH write-set merge preserves a review result committed while the PATCH response was in flight.
- One-level `grading_parameter.data` merge preserves unrelated siblings.
- Same-CardId writes serialize; distinct CardIds remain independent.
- Queued previous-workspace mutations do not run after reset and do not block the new workspace's colliding CardId.
- Shared hydration does not let a previous workspace's in-flight GET occupy the new workspace's dedupe slot.
- Delayed queue hydration cannot overwrite newer metadata or commit a forest for a superseded queue.
- Existing review-session fixtures now persist CardIds and seed canonical records through their fixture boundary.
- Migration tests cover object-to-id conversion, already-idempotent input, absent queue/container, malformed rows/IDs, and end-to-end migration from schema 79.

## Verification still required

1. Run hosted frontend static CI for `vue-tsc -b`, ESLint, and production build. Resolve every newly surfaced diagnostic; do not broaden suppressions.
2. Run the full configured Vitest suite locally (`npm run test:run`) in the repository's expected Node environment. Hosted static CI does not run the full suite.
3. Inspect the final PR diff against the exact base SHA. Verify the archived 77 → 78 body is byte-for-byte identical to the former active body.
4. Exercise a hard reload while a review session is active with the Cards/Forest surface not selected; verify root-owned canonical hydration restores `currentCard` before review actions proceed.
5. Exercise the Browse-edit / active-review interleaving and verify `defaultVisits`, tags, grading configuration, review model, recall projection, and Grind threshold logic all read the same canonical record.
6. Keep #587 open until the above verification and merge are complete. No PR merge is implied by this worklog.


## Verification follow-up — hosted PR run passed

The latest branch head `19f0192aa18262b63f5620910aa1702db4ea35bb` passed hosted `frontend-static-ci` run [#49673693195](https://github.com/KodBena/LengYue/actions/runs/49673693195):

- Full configured Vitest suite: **339 files passed, 3 skipped; 4,099 tests passed, 8 skipped** (22.10 s).
- `vue-tsc -b`: passed.
- `npx eslint .`: passed.
- Production build (`vue-tsc -b && vite build`): passed.
- Focused vmThreads, vmForks, and request-counter contract checks: passed.

The first hosted run found four integration regressions. They were not papered over: the canonical slot accessor was corrected to return the same reactive proxy as the reader; the card-record teardown effect is directly asserted at identity reset; the teardown completeness expectation now follows actual registration order; and the metadata test now establishes its card in the canonical owner before issuing a PATCH. The next run exposed a strict-union inference error in the stale-workspace fallback; the branch now explicitly types that result as `OperationResult<ReviewFeedback>`, and the latest run is green.

No local test/build invocation or browser interaction was performed by this assistant. The remaining manual acceptance check is to restore an active review after a hard reload while a non-Cards panel is selected, then edit metadata in Browse while that review remains active and verify the review panel, overlays, visit budget, and Grind decision all read the same latest canonical record. Keep #587 open until that hands-on check and merge.
