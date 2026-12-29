# #746 — Integer-indexed NodeId evaluation (2026-12-29)

## Scope and semantic contract

The current canonical \`NodeId\` is a branded string minted by
\`frontend/src/engine/node-id.ts\`. Its identity domain is the frontend
runtime, not one \`BoardState\`: the allocator uses a 122-bit UUID-derived
runtime namespace plus one monotonic sequence shared by all board and graph
creation paths. Process-wide analysis stores key directly by \`NodeId\`, and
the canonical value is persisted in board graph keys/references, cursor/root
fields and game-session references.

The candidate implemented on this branch is a **dense, registry-scoped
integer handle**, not an unqualified board-local number:

- A \`NodeIndex\` is a branded \`number\` parameterised by a unique
  \`symbol\` scope. The type checker rejects passing an index from one
  registry to another.
- A per-board \`NodeIndexRegistry\` owns the bijection between canonical
  \`NodeId\` and dense \`NodeIndex\`. A handle has meaning only together with
  that registry.
- Graph \`id\`, \`parent\`, \`children\` and \`lastVisitedDescendant\`
  references are translated to numeric indices. The BoardState root/cursor
  references and engine-play session key/head references are translated too.
- Graph traversal/filter/layout use a dense array indexed by \`NodeIndex\`.
  UI-facing projection resolves canonical strings through the registry.
- Restore returns the original canonical BoardState representation. JSON
  persistence remains byte-shape compatible; the benchmark includes index
  construction, identity projection, restoration, JSON serialization and
  deserialization/re-indexing.

The experiment deliberately does **not** claim a complete production
substitution. Process-wide analysis/trajectory stores still use canonical
\`NodeId\`; a production conversion would have to choose either a shared
runtime-wide numeric registry or a changed, explicitly board-scoped store
key (for example \`BoardId × NodeIndex\`). The prototype also leaves derived
\`BranchRangeKey\` values canonical. Those are identity-boundary costs, not
claims of an already-converted application.

## Type and operational questions

**Type discipline:** the numeric handle is not independently meaningful.
Its type carries the registry scope, and registry operations are the only
way to translate between it and canonical NodeId. An unscoped number is not
accepted as a NodeIndex. A board-local integer must not be used directly in
a process-wide store where another board may mint the same ordinal.

**Operational lapse:** the prior candidate disposition rejected integer IDs
without an empirical prototype. The #746 requirement explicitly calls for
evaluation including conversion and persistence, so that rejection was
premature. This branch adds a concrete candidate and a repeatable comparison
runner rather than treating an argument about cross-board identity as a
substitute for measurement.

## Reproduction

From \`frontend/\`:

\`\`\`sh
npm run perf:issue-746:node-id -- --warmups 2 --repetitions 7 --cycles 10
\`\`\`

The runner uses the checked-in variation-rich SGF and the production parser,
loader, filter and string-ID layout implementation. For each run it:

1. Loads the same canonical board and checks the graph witness.
2. Selects the same first main-line fork and reveals its side branches.
3. Repeats collapsed/expanded filtering, layout and identity projection using
   current string NodeIds.
4. Builds the dense integer-index graph and performs the same transitions.
5. Checks visible node/edge counts, canonical identity checksum, layout
   dimensions and every visible node position.
6. Measures the canonical-string persistence path and integer candidate's
   registry build, restore-to-canonical, serialization, deserialization and
   re-index costs. The two paths must preserve the same structural graph
   witness and serialized payload size.

The runner does not mutate production BoardState types or production
allocators. It has not yet been executed on the maintainer's runtime; no
performance winner is claimed until the saved report exists.

## Existing evidence that motivated this evaluation

### #744 CPU profiles

The admitted c5 set contains four captures per browser and five approximately
800 ms measured workload windows per capture: 20 windows for each browser.

- Firefox: the \`Object.values → useTreeLayout\` path appears in all 20
  windows. TreeWidget node-list stack groups appear in 19/20, edge groups in
  16/20, and render-related groups in 18/20. The selected top-call-stack
  estimates have per-window medians of roughly 17 ms for node-list, 5 ms for
  edges, and 6 ms for render-related work.
- Chromium: render-related TreeWidget paths appear in all 20 windows. A
  node-list group appears in 9/20 top-15 stack summaries; no edge group
  appears in those top-15 summaries. The calculated render-related
  per-window estimate has a median around 56.83 ms (range 34.54–69.41 ms);
  the node-list estimate reaches 12.75 ms in the windows where it appears.

These are profiler sample estimates, not exact method durations or
exclusive CPU shares. Stack groups may be inclusive, and the V8/Gecko
profile taxonomies are not directly comparable. Absence from Chromium's
top-15 group list is not proof that the operation did not execute.

### #745 allocation profiles

In Firefox's five measured expand/collapse repetitions, allocation stacks
attribute approximately:

- \`TreeWidget.nodeList\`: 409.1 KiB estimated sampled weight (13.7%);
- \`TreeWidget.edges\`: 231.38 KiB (7.75%);
- Vue vnode/render-list/patch: 246.05 KiB (8.24%).

Together these are about 29.7% of the 2.92 MiB sampled allocation weight.
These are allocation estimates, not exact allocated-byte totals, retained
size, elapsed-time shares, per-toggle costs or evidence of a leak. Their
relationship to repetition duration was not monotonic. The phase-isolated
expand/collapse observer timings were absent from the earlier fixture because
the fixture did not pass an observer to \`loadSgfFile\`.

## Expansion observer correction

The #734 expansion fixture now has an opt-in board-scoped
\`TreePhaseObserver\`. The tree-expansion scenario passes it to the existing
\`loadSgfFile\` observer contract, so existing TreeWidget instrumentation
records:

- \`node-edge-projection\` around its node-list and edge computed projections;
- \`vue-render-patch\` around TreeWidget's mount/update lifecycle hooks.

The expansion workload waits for initial node-position hash fill, primes the
selected fork once, waits for the expansion-only hash fill to settle, then
clears setup samples before warmups and measured repetitions. It records
expand and collapse projection and render-patch samples separately, plus
their distributions and raw samples. The keyboard scenario does not opt into
this observer. The browser workload still needs to be run to produce timings.

## #733 report correction

The 2026-12-26 #733 browser table's 0.9 ms Vue patch and 3.0 ms projection
values were per-repetition medians across multiple callbacks, not initial
mount time or full projection work. Re-reading the raw five-run captures:

- Variation-rich initial TreeWidget mount: 38.3, 35.2, 36.2, 35.1, 31.0 ms
  (median 35.2; p90 38.3).
- Variation-rich subsequent update patches: median 0.8; p90 1.3 ms.
- Variation-rich four projection callbacks summed per repetition:
  11.1, 10.6, 10.2, 10.5, 10.7 ms (median 10.6; p90 11.1).
- Main-line control initial mount: 19.5, 18.4, 18.4, 17.1, 18.3 ms
  (median 18.4; p90 19.5).
- Main-line control subsequent update patches: median 0.9; p90 1.1 ms.
- Main-line control four projection callbacks summed per repetition:
  8.5, 7.8, 7.4, 7.9, 7.7 ms (median 7.8; p90 8.5).

The complete source samples and correction are appended to the #733 worklog.
The corrected #733 figures describe initial load/mount, not repeated expansion.

## Candidate dispositions and follow-up triggers

| Candidate | Current owner / evidence | Decision trigger |
|---|---|---|
| Dense integer graph handles | This branch's controlled string-vs-index runner | Decide only after same-host repeated runs pass graph/layout/persistence parity and the full path (registry + operations + conversion + persistence/re-index) shows a repeatable material benefit beyond run variance. Otherwise reject the substitution and retain canonical string NodeId. |
| Process-wide NodeId stores | \`analysis-ledger.ts\`, \`stability-trajectory-store.ts\`; currently keyed by canonical NodeId | Revisit only if the graph-local integer candidate wins. Measure a global numeric registry or BoardId-scoped store design end-to-end before changing these stores; do not assume an isolated numeric lookup represents the boundary cost. |
| Derived \`BranchRangeKey\` | \`BoardState.analysisRanges\`; embeds canonical NodeId-derived decision sequence | Revisit only as part of a complete identity migration. The current prototype intentionally leaves it canonical; no partial rewrite is proposed. |
| Node/edge projection and Vue render patch | This issue; measured Firefox allocation evidence in #745 | Use the newly wired #734 observer capture. Representation changes require the phase timings plus end-to-end result; sampled allocation weight alone is not an adoption trigger. |
| Root lookup by scanning graph nodes | #757 | Follow #757's authoritative root-identity repair; do not fold the boundary correction into the representation experiment. |
| Pure graph filter/layout allocation | #670 | Remains with #670. Revisit only from its controlled layout/navigation evidence; this issue does not duplicate its allocator investigation. |
| SGF full-graph hydration | #761 | Already identified on the initial-load path; not a NodeId representation conclusion. Follow #761's measured hydration contract. |
| Node-position hash-fill serialization | #762 | Separate post-load path (212–227 ms flush in the #733 report); not a projection/ID lookup result. Follow #762's isolated flush work. |

No production representation change is adopted by this branch at this stage.
#746 remains open until the integer comparison and observer-backed
expand/collapse timings are recorded and the remaining candidates are decided.
