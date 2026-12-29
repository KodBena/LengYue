# NodeId allocator integration — #769 / #736

## Purpose and provenance

Extract the collision-free runtime NodeId allocator from the mixed SGF benchmark PR [#735](https://github.com/KodBena/LengYue/pull/735) into a focused integration based on `main`.

- Integration tracker: [#769](https://github.com/KodBena/LengYue/issues/769).
- Canonical generalized-defect tracker: [#736](https://github.com/KodBena/LengYue/issues/736), which remains open.
- Historical implementation/evidence source: [PR #735](https://github.com/KodBena/LengYue/pull/735), head `1cbad6046794473cf8f377b79539a33321953918`.
- Integration base: `main` at `97b8d4f6e5eaef37ea054f55386dda2889931d4f`, after the bounded-import integration #770.
- Initial code extraction checkpoint: `d84a07492e5faa0ef94baf200c2418646c883b6e`.

PR #735 is a mixed SGF-loader/benchmark/observer change stacked on #731. This extraction takes only the NodeId identity discipline and its direct callers. It does not import the SGF-load instrumentation stack.

## Defect class and design

**Generalized defect class:** collision-prone identity generation used as a unique graph key silently corrupts identity-indexed structures.

### 2(a) Type / typing discipline

A `NodeId` brand alone does not establish uniqueness. Production fresh-ID construction now has one typed owner, `frontend/src/engine/node-id.ts::allocateNodeId`:

- One session namespace and one monotonic sequence are shared by every production creation path and every board in the frontend runtime.
- The kind (`root` or `node`) is an allocation parameter; consumers do not construct or parse identity strings.
- Every candidate is checked before it is returned at graph-mutation boundaries that may retain legacy or externally supplied keys.
- Safe-integer exhaustion fails closed; the sequence never wraps.
- The only production brand mint is inside the allocator. Deterministic literal identity construction is available only through `frontend/tests/helpers/node-id.ts`.

The new values exclude `:` and `|`, which are delimiters used by existing composite-key consumers. `NodeId` remains opaque to consumers; the textual kind prefix is diagnostic, not a parsing contract.

### 2(b) Operational lapse

The old system had multiple independent short-random generators: SGF transform, interactive move/pass creation, and initial-root creation. The identifier catalogue documented the short-random construction, but the production paths were not stress-tested at the cardinality where collisions become credible. Treating a branded string as if the brand also proved uniqueness was the underlying discipline failure.

## Integrated changes

- Add the sole production allocator in `frontend/src/engine/node-id.ts`.
- Route SGF root/child transform, interactive move/pass creation, and initial-board root creation through the same allocator.
- At the SGF and interactive graph boundaries, supply the existing-node occupancy predicate before inserting the new graph entry.
- Remove the generic `asNodeId` and short-random `uuid` constructors from production `board-factory.ts`.
- Move deterministic test fixture branding to `frontend/tests/helpers/node-id.ts`; migrate every discovered fixture consumer.
- Update the identifier catalogue and the one source comment that compared QueryId construction to the removed NodeId fixture factory.

The SGF-loader change is deliberately a narrow allocation substitution. It does **not** import #735's other changes to the parser trust-boundary type, `loadSgfDetailed`, phase observer, shared SGF pipeline, or benchmark runner.

## Regression evidence

The focused tests cover:

- 10,000 sequential allocations plus roots from multiple boards, with uniqueness and delimiter checks.
- Occupied-key refusal: the allocator skips a candidate rejected by the caller's existing-graph predicate.
- Shared use by initial-board, SGF-load, interactive move, and pass creation paths.
- A deterministic graph-corruption witness: `Math.random` is held constant while the production SGF loader transforms a one-root / 9,302-child AST (9,303 nodes total). The test requires all 9,303 nodes and all 9,302 distinct child references to survive. This replaces reliance on a probabilistic collision occurrence with a deterministic fault-injection regression.

The historical #733 variation-rich and stripped-control browser/Node comparisons remain on the provenance/evidence branch. Their benchmark harness and deployed fixtures are not imported for this correctness integration.

## Explicit exclusions

- #733 SGF parser/load refactor, observer/measurement hooks, benchmark CLIs, public benchmark fixtures and browser runner.
- #734 browser attribution tooling and production instrumentation retirement.
- #746 integer-index experiment and #767 cross-layer numeric identity migration; those have separate evidence and dispositions.
- Any performance optimization, representation migration, or edits to process-wide consumers beyond the allocator identity contract.
- `frontend/ephemera/`, raw profiles, capture reports and other machine-local evidence.

#736 remains the canonical open GDC. This integration materializes its production remediation; it does not close or replace the generalized invariant/outward-survey record.

## Verification

The exact extracted head is validated by its own `frontend-static-ci` run before merge. Do not treat the historical #735 CI run as a substitute for the focused branch's checks. No local execution is claimed from the repository-API environment.
