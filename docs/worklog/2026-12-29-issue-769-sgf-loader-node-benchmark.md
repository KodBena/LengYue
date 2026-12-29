# Issue #769 — SGF parser boundary and Node benchmark

_2026-12-29_

## Scope

This extraction adopts the independently useful SGF parser/engine trust boundary and the Node-side SGF load benchmark from the preserved #735 work. It does not import the benchmark-specific board publication, ephemeral-board registry/lease lifecycle, SPA observer registry, TreeWidget/useTreeLayout/hash instrumentation, browser runner, or #734 workload UI.

## Production path

- `parseAndLoadSgf(content, observer?)` is the shared parser-to-engine entry point used by the file-picker path and the Node benchmark.
- The untyped `@sabaki/sgf` output is immediately held as `unknown`; `loadSgfDetailed` validates the collection, node data record, string-list property values, and child-array shape before transform consumes it.
- `loadSgf` remains a board-only compatibility projection for callers that already hold parser output.
- Existing file-picker semantics remain in `useSgfLoader`: source filename, optional last-node navigation, add-board ordering, and existing error reporting are retained.
- The optional observer owns measurement policy; instrumented code owns phase meanings. With no observer, helper calls invoke the operation directly and do not read a timing clock or memory counters.
- All production-path observer/measurement entry points and the per-node structural witness counter are marked `PERF-INSTRUMENTATION:`. Inventory them with `rg -n 'PERF-INSTRUMENTATION:' frontend/src`.

The AST structural witness is now requested only when an observer is supplied. The count is computed in a separate, explicitly measured `ast-structural-witness` traversal; ordinary file loads return `{ kind: 'not-requested' }` and perform no witness traversal. The discriminated result type makes the witness's absence explicit. This corrects the earlier unconditional per-node callback/counter, which would have added benchmark-only work to every product import.

## Private fixtures and reproducibility

The three existing deterministic fixture blobs are relocated byte-for-byte from `frontend/public/performance/sgf-load/fixtures/` to `frontend/performance/sgf-load/fixtures/`. The generator and tests use the private path, and the fixture test refuses reintroduction under `public/`.

- `shared/variation-rich.sgf`: 58,266 bytes; 9,303 first-game-tree AST nodes and 9,302 engine nodes.
- `shared/mainline-control.sgf`: 1,866 bytes; same 301-move main line without variation fan-out.
- `self-test/small.sgf`: 93 bytes; deterministic branching parser self-test.

The Node runner imports the production parser/engine pipeline through Vite's SSR module loader. It reports phase samples, median/p90, memory snapshots and optional V8 sampled allocation attribution, while labeling browser-only phases as not applicable. It does not claim anything about SPA layout or paint.

## Verification to be recorded

- Fixture generator `--check` and graph-witness test.
- Parser phase contract and malformed external-parser-output regressions.
- Exact-head hosted `frontend-static-ci` before merge.
- No raw captures, profiles, or generated JSON reports committed.
