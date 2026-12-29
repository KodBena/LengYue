# Performance engineering

This document records maintained, reproducible performance workflows. It distinguishes engine-only measurements from browser/SPA behaviour; the workloads and their structural witnesses are part of the evidence contract.

## SGF parse and engine-load baseline

The Node workflow measures the actual production SGF parser and engine loader. It reports file-read, parse, AST-to-engine transform, leading setup normalization, full graph hydration, active-path selection, total elapsed time, memory snapshots, and an optional V8 allocation profile. Browser-only phases are explicitly marked as not applicable; Node timings must not be presented as SPA paint/tree-render timings.

From `frontend/`:

```sh
npm run perf:sgf-load:fixtures
npm run perf:sgf-load:fixtures -- --check
npm run perf:sgf-load -- performance/sgf-load/fixtures --warmups 2 --repetitions 7 --json-out .benchmarks/sgf-load/node.json
```

For a forced full GC before samples, launch Node directly:

```sh
node --expose-gc scripts/sgf-load-benchmark.mjs performance/sgf-load/fixtures --warmups 2 --repetitions 7 --json-out .benchmarks/sgf-load/node-gc.json
```

The checked-in fixtures are deterministic synthetic workloads, not user games. They live under `frontend/performance/sgf-load/fixtures/`, outside `public/`; they are not deployed static assets and are not imported into the application bundle. The generator and `--check` mode are the source of truth for their bytes. The variation-rich witness covers 9,303 first-game-tree AST nodes and 9,302 engine nodes; the mainline control preserves the same 301-move main line without the variation fan-out.

The Node benchmark uses the same `parseAndLoadSgf` and `loadSgfDetailed` implementation as the product file-load path. The parser result enters the engine boundary as `unknown` and is validated before any engine node is constructed. Observer absence performs the operation directly without clock or memory sampling and does not execute the AST witness traversal. When an observer is explicitly supplied, that extra traversal is separately measured as `ast-structural-witness`; its cost is part of the observed benchmark path, not the ordinary file-load path. Measurement hooks and optional wrappers on the production loader path are marked `PERF-INSTRUMENTATION:` for source inventory and overhead review.

This workflow does not measure workspace publication, visible-subtree filtering, tree layout, node/edge projection, Vue render/patch, or first stable frame. Those browser/SPA phases require the separate DEV-only browser workflow and must not be inferred from these Node results. Raw reports/profiles belong under ignored local `.benchmarks/` output or the established evidence location, never in the product branch.
