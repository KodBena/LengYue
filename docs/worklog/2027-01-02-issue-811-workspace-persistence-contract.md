# Issue #811 — Workspace persistence contract

_2027-01-02_

## Resume here

Continue from `feat/811-workspace-persistence-contract`. The branch was created from `main` at `76d97b0a7ed602701a94284789a6689e74c647ff`. This is the contract unit of #810; #812 (backend) and #813 (frontend) depend on its ratified contract, while #814 (evidence) is independent. Do not edit runtime routes, SyncService, or store behavior in this unit.

## Mandate and defect-class reflex

#806 establishes the generalized defect: a persisted change is emitted as a whole-workspace write because its trigger conveys only that something changed, not which persistence unit changed. Frontend serialization, wire bytes, and backend synchronous decode/validation therefore scale with the whole workspace. The writer also does not carry authority proving that its target generation is still current.

**(a) Type/contract.** The defect class is an unpartitioned persistence boundary: a writer accepts a dirty signal without a typed identity for the changed unit, while the sole payload type makes the entire workspace the write unit. The intended foreclosure is one validated, closed, cross-language contract that assigns each persisted field to exactly one persistence kind, declares per-kind reference paths, consistency/version rules, authority requirements, and byte ceilings. Generated backend/frontend artefacts and parity tests must derive from that declaration. The input to a write must identify the unit and carry the contract's authority/version information; a brand alone cannot prove remote freshness, so the server must perform the atomic compare-and-swap.

**(b) Operational lapse.** Store version counters and broad watchers were allowed to trigger persistence without naming the changed unit. The contract did not partition the persisted shape or denominate per-unit resource costs. The original performance captures also ran with the authentication/hydration gate closed, so they did not exercise the production persistence leg.

## Evidence and existing authority

- #715 owns the current Workspace structural contract and CardId path table. The canonical source is `backend/resources_data/workspace-document-contract.json`; backend models and frontend constants are generated from it. Extend this authority; do not create a second schema.
- The current payload is `schemaVersion`, `boards`, `activeBoardIndex`, `profile`, and `session`, assembled by `buildPersistencePayload()`.
- #806's sandbox measurements are not production-host measurements: reactive serialization was about 15–18 µs and 400–450 bytes per node; plain-object serialization was about 2–2.3 µs per node. A 9,302-node board measured 3.75 MB / 146 ms with reactive traversal and 21 ms as plain objects. Backend route processing measured about 100–110 µs per node. These are structural/budget inputs, not a claim about this maintainer's host.
- `WorkspaceGenerationCapability` already exists in `frontend/src/state/card-records.ts` for local workspace-generation fencing (#594). Reuse it for client-side writer lifetime; do not mint another local generation counter. It is not, by itself, the server's concurrency token.
- `GameNode.lastVisitedDescendant` is written by the navigation port for every node on the target path on each `navigateTo`. It is only read by branch switching when entering a fork child. Leaving it inside a large tree document would retain a high-frequency write in that large unit.

## Initial candidate questions — not ratified

1. **Kinds/cut:** evaluate a small ordered manifest, per-board tree corpus, per-board view/cursor state, per-board review-session state, and profile/config state. Verify whether session UI/global fields require additional kinds. A merely per-board tree document is insufficient if any per-move cursor memory remains inside it.
2. **Cursor memory:** the current write-all-ancestors algorithm is broader than its read semantics. Determine whether branch-head memory can be represented as a sparse, bounded board-view structure without changing branch-switch behavior, and declare dangling-node handling. Do not assume the map is small merely because it is sparse.
3. **References:** replace positional board identity with an explicit stable BoardId reference if the manifest cut is adopted. Declare typed outcomes for missing board, node, CardId, and cross-unit references at hydrate and restore.
4. **Consistency:** specify atomic batch commit and coherent-generation reads across manifest/corpus/view/session/profile; preserve all-or-nothing behavior currently supplied incidentally by one row.
5. **Authority:** distinguish the existing local `WorkspaceGenerationCapability` from the backend CAS revision/epoch. Resolve missing-token 428, stale-token 412, write-id idempotency after lost responses, single-tab policy, and the legacy-key transition ordering.
6. **Budgets:** derive each UTF-8 body ceiling from the measured serialization cost for the actual unit shape and the supported workload. The future raw-snapshot path changes the cost constant; large corpus imports must remain supported or have an explicit typed refusal. Do not invent round limits or claim current-host validation.
7. **Compatibility:** retain the current schema-version/future-version suppression discipline, CardId archive/remap semantics, and unknown-field forward-compatibility policy.

## Status at first worklog commit

- Branch created from the exact main tip above; no existing refs moved or overwritten.
- Repository law, root/backend/frontend instructions, ADR-0000, ADR-0002, ADR-0004, ADR-0005, ADR-0008, ADR-0009, ADR-0011, ADR-0012, and ADR-0013 were consulted. The #806 investigation and its two persistence-authority/prior-art comments were read.
- Current contract, generated backend model, frontend generated binding/parity type, store payload builder, navigation writer/read path, and board-scope ownership convention were inspected.
- No implementation files changed and no tests were run. No local test command is requested from the maintainer at this stage.
- The required design note is not yet authored: ADR-0005 Rule 9 requires an existing work-status SSOT item identifier as its anchor. #810 currently records its program item as `not-filed:`, and this environment exposes no work-status-store action. Do not fabricate an ID or create an unanchored design note; obtain the actual item identifier before committing that note.
- The unit cut, authority model, and budgets remain proposals pending maintainer ratification, as #811 explicitly requires.

## Next steps

1. Finish the field/write-frequency inventory from the persisted store schema and mutation sites; inspect all current `/documents` consumers, archive/restore paths, and budget-registry ownership.
2. Produce an explicit R1–R11 disposition and a candidate kind/field table with reference ownership and byte-budget derivations.
3. Obtain/locate the #811 work-status SSOT item ID before creating the design note required by ADR-0005 Rule 9.
4. Present the cut, cursor-memory representation, consistency/authority model, and ceilings for maintainer ratification.
5. Only after ratification, update the canonical JSON, generators, generated files, parity/freshness tests, and `docs/wire-schemas.md`; keep all runtime behavior for #812/#813 out of this branch.

Signed by: ChatGPT (GPT-6)
