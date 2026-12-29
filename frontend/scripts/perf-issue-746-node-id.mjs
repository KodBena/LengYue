#!/usr/bin/env node
/**
 * Controlled string NodeId vs dense integer-index graph comparison for #746.
 *
 * The same checked-in 9k-node SGF is loaded through the production parser and
 * loader. Both representations perform the collapsed/expanded filter, layout
 * and identity-facing projection over the same graph witnesses. The numeric
 * candidate includes registry construction, string-boundary projection,
 * persistence conversion, JSON serialization, and re-indexing after load.
 *
 * Run from frontend/:
 *   node scripts/perf-issue-746-node-id.mjs \
 *     --warmups 2 --repetitions 7 --cycles 10
 *
 * License: Public Domain (The Unlicense)
 */
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { createServer } from 'vite';
import { readFlagValue } from './sgf-load-cli.mjs';

const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name, fallback) => readFlagValue(args, name, fallback);

function integerFlag(name, fallback, minimum) {
  const raw = flag(name, String(fallback));
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw new RangeError('--' + name + ' must be a safe integer >= ' + minimum + '; received ' + raw + '.');
  }
  return value;
}

const warmupCount = integerFlag('warmups', 2, 0);
const repetitionCount = integerFlag('repetitions', 7, 5);
const cycles = integerFlag('cycles', 10, 1);
const fixturePath = resolve(frontendRoot, flag(
  'fixture',
  'public/performance/sgf-load/fixtures/shared/variation-rich.sgf',
));
const outputPath = resolve(frontendRoot, flag(
  'json-out',
  '.benchmarks/issue-746/node-id-comparison.json',
));

function percentile(values, fraction) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)] ?? null;
}

function summary(values) {
  return {
    sampleCount: values.length,
    medianMs: percentile(values, 0.5),
    p90Ms: percentile(values, 0.9),
    samplesMs: values,
  };
}

function fnv1a64(value) {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= BigInt(value.charCodeAt(index));
    hash = BigInt.asUintN(64, hash * prime);
  }
  return hash.toString(16).padStart(16, '0');
}

function projectStringIdentities(nodes, layout) {
  const tokens = [];
  let visibleNodeCount = 0;
  let visibleEdgeCount = 0;
  for (const [nodeId] of layout.positions) {
    const node = nodes[nodeId];
    if (!node) throw new Error('String layout contains a position for a missing node.');
    visibleNodeCount += 1;
    tokens.push('N:' + nodeId);
    for (const childId of node.children) {
      if (!layout.positions.has(childId)) continue;
      tokens.push('E:' + nodeId + '-' + childId);
      visibleEdgeCount += 1;
    }
  }
  return {
    visibleNodeCount,
    visibleEdgeCount,
    checksum: fnv1a64(tokens.join('\n')),
  };
}

function assertProjectionParity(label, expected, actual) {
  if (
    expected.visibleNodeCount !== actual.visibleNodeCount ||
    expected.visibleEdgeCount !== actual.visibleEdgeCount ||
    expected.checksum !== actual.checksum
  ) {
    throw new Error(
      label + ' projection mismatch: string=' + JSON.stringify(expected) +
      '; integer-index=' + JSON.stringify(actual),
    );
  }
}

function assertLayoutParity(label, stringLayout, indexedTree, indexedLayout) {
  if (stringLayout.cols !== indexedLayout.cols || stringLayout.rows !== indexedLayout.rows) {
    throw new Error(label + ' layout dimensions differ between string and integer-index representations.');
  }
  for (const [nodeId, position] of stringLayout.positions) {
    const nodeIndex = indexedTree.registry.requireIndex(nodeId);
    const indexedPosition = indexedLayout.positions[nodeIndex];
    if (
      !indexedPosition ||
      indexedPosition.gx !== position.gx ||
      indexedPosition.gy !== position.gy
    ) {
      throw new Error(label + ' layout position differs for canonical NodeId ' + nodeId + '.');
    }
  }
}

function measureStringState(board, rootId, forkId, revealedChildIds, expanded, engine) {
  const filterStarted = performance.now();
  const filtered = engine.filterToExpandedSubtree(
    board.nodes,
    (parentId, childId) => expanded && parentId === forkId && revealedChildIds.has(childId),
    rootId,
  );
  const filterMs = performance.now() - filterStarted;

  const layoutStarted = performance.now();
  const layout = engine.computeLayout(filtered, rootId);
  const layoutMs = performance.now() - layoutStarted;

  const projectionStarted = performance.now();
  const projection = projectStringIdentities(filtered, layout);
  const projectionMs = performance.now() - projectionStarted;
  return { filterMs, layoutMs, projectionMs, layout, projection };
}

function measureIndexedState(tree, forkIndex, revealedChildIndices, expanded, engine) {
  const filterStarted = performance.now();
  const filtered = engine.filterIndexedSubtree(
    tree.nodes,
    (parentIndex, childIndex) =>
      expanded && parentIndex === forkIndex && revealedChildIndices.has(childIndex),
    tree.rootNodeIndex,
  );
  const filterMs = performance.now() - filterStarted;

  const layoutStarted = performance.now();
  const layout = engine.computeIndexedLayout(filtered, tree.rootNodeIndex);
  const layoutMs = performance.now() - layoutStarted;

  const projectionStarted = performance.now();
  const projection = engine.projectIndexedIdentities(tree, filtered, layout);
  const projectionMs = performance.now() - projectionStarted;
  return { filterMs, layoutMs, projectionMs, layout, projection };
}

function addMetrics(total, value) {
  total.filterMs += value.filterMs;
  total.layoutMs += value.layoutMs;
  total.projectionMs += value.projectionMs;
}

async function runOne(content, engine) {
  const parseStarted = performance.now();
  const loaded = engine.parseAndLoadSgf(content);
  const parseMs = performance.now() - parseStarted;
  const board = loaded.board;
  const graphWitness = engine.getSgfGraphWitness(board, loaded.firstGameTreeAstNodeCount);
  const path = engine.getActiveVariationPath(board);
  const forkId = path.find(nodeId => (board.nodes[nodeId]?.children.length ?? 0) > 1);
  if (!forkId) throw new Error('Variation-rich fixture has no fork on the main line.');

  const fork = board.nodes[forkId];
  if (!fork) throw new Error('Selected main-line fork is missing.');
  const revealedChildIds = new Set(fork.children.slice(1));
  if (revealedChildIds.size === 0) throw new Error('Selected main-line fork has no side variations.');

  const indexStarted = performance.now();
  const indexedTree = engine.indexBoardTree(board);
  const indexBuildMs = performance.now() - indexStarted;
  const forkIndex = indexedTree.registry.requireIndex(forkId);
  const revealedChildIndices = new Set(
    [...revealedChildIds].map(childId => indexedTree.registry.requireIndex(childId)),
  );

  const stringTotals = { filterMs: 0, layoutMs: 0, projectionMs: 0 };
  const indexedTotals = { filterMs: 0, layoutMs: 0, projectionMs: 0 };

  // Pair the same collapsed/expanded transitions and alternate which
  // representation runs first: S,I,I,S,... This prevents a fixed execution
  // order from systematically favouring whichever implementation runs after
  // more JIT warmup or earlier GC work in the repetition.
  const pairedSamples = [];
  for (let cycle = 0; cycle < cycles; cycle += 1) {
    const runStringCycle = () => {
      const collapsed = measureStringState(
        board, board.rootNodeId, forkId, revealedChildIds, false, engine,
      );
      const expanded = measureStringState(
        board, board.rootNodeId, forkId, revealedChildIds, true, engine,
      );
      addMetrics(stringTotals, collapsed);
      addMetrics(stringTotals, expanded);
      return { collapsed, expanded };
    };

    const runIndexedCycle = () => {
      const collapsed = measureIndexedState(
        indexedTree, forkIndex, revealedChildIndices, false, engine,
      );
      const expanded = measureIndexedState(
        indexedTree, forkIndex, revealedChildIndices, true, engine,
      );
      addMetrics(indexedTotals, collapsed);
      addMetrics(indexedTotals, expanded);
      return { collapsed, expanded };
    };

    let stringPair;
    let indexedPair;
    if (cycle % 2 === 0) {
      stringPair = runStringCycle();
      indexedPair = runIndexedCycle();
    } else {
      indexedPair = runIndexedCycle();
      stringPair = runStringCycle();
    }

    assertProjectionParity('collapsed', stringPair.collapsed.projection, indexedPair.collapsed.projection);
    assertProjectionParity('expanded', stringPair.expanded.projection, indexedPair.expanded.projection);
    assertLayoutParity('collapsed', stringPair.collapsed.layout, indexedTree, indexedPair.collapsed.layout);
    assertLayoutParity('expanded', stringPair.expanded.layout, indexedTree, indexedPair.expanded.layout);

    pairedSamples.push({
      cycle,
      order: cycle % 2 === 0 ? ['string', 'integer-index'] : ['integer-index', 'string'],
      string: {
        collapsed: stringPair.collapsed.projection,
        expanded: stringPair.expanded.projection,
      },
      integerIndex: {
        collapsed: indexedPair.collapsed.projection,
        expanded: indexedPair.expanded.projection,
      },
    });
  }


  const stringSerializeStarted = performance.now();
  const stringJson = JSON.stringify(board);
  const stringSerializeMs = performance.now() - stringSerializeStarted;
  const stringDeserializeStarted = performance.now();
  const stringReloaded = JSON.parse(stringJson);
  const stringDeserializeMs = performance.now() - stringDeserializeStarted;

  const restoreStarted = performance.now();
  const canonicalBoard = engine.restoreIndexedBoardTree(indexedTree);
  const restoreBoundaryMs = performance.now() - restoreStarted;
  const indexedSerializeStarted = performance.now();
  const indexedJson = JSON.stringify(canonicalBoard);
  const indexedSerializeMs = performance.now() - indexedSerializeStarted;
  const indexedDeserializeStarted = performance.now();
  const indexedReloaded = JSON.parse(indexedJson);
  const indexedReloadTree = engine.indexBoardTree(indexedReloaded);
  const indexedDeserializeAndReindexMs = performance.now() - indexedDeserializeStarted;

  const restoredWitness = engine.getSgfGraphWitness(
    canonicalBoard,
    loaded.firstGameTreeAstNodeCount,
  );
  const stringReloadedWitness = engine.getSgfGraphWitness(
    stringReloaded,
    loaded.firstGameTreeAstNodeCount,
  );
  const indexedReloadedWitness = engine.getSgfGraphWitness(
    indexedReloaded,
    loaded.firstGameTreeAstNodeCount,
  );
  if (
    restoredWitness.structuralChecksum !== graphWitness.structuralChecksum ||
    stringReloadedWitness.structuralChecksum !== graphWitness.structuralChecksum ||
    indexedReloadedWitness.structuralChecksum !== graphWitness.structuralChecksum
  ) {
    throw new Error('String or integer-index persistence round-trip changed the canonical graph witness.');
  }
  if (indexedReloadTree.registry.size !== graphWitness.engineNodeCount) {
    throw new Error('Integer-index rehydration changed the graph node count.');
  }
  if (stringJson.length !== indexedJson.length) {
    throw new Error(
      'Canonical string persistence byte length changed: string=' + stringJson.length +
      ', integer-index=' + indexedJson.length,
    );
  }
  if (stringReloaded.nodes && Object.keys(stringReloaded.nodes).length !== indexedReloadTree.registry.size) {
    throw new Error('String baseline serialization changed the graph node count.');
  }

  const stringOperationsMs = stringTotals.filterMs + stringTotals.layoutMs + stringTotals.projectionMs;
  const indexedOperationsMs = indexedTotals.filterMs + indexedTotals.layoutMs + indexedTotals.projectionMs;
  const stringEndToEndMs = stringOperationsMs + stringSerializeMs + stringDeserializeMs;
  const indexedEndToEndMs =
    indexBuildMs + indexedOperationsMs + restoreBoundaryMs +
    indexedSerializeMs + indexedDeserializeAndReindexMs;

  return {
    parseMs,
    graphWitness,
    pairedSamples,
    fork: { childCount: fork.children.length, variationChildCount: revealedChildIds.size },
    operations: {
      cycles,
      stateTransitionsPerRun: cycles * 2,
      string: {
        filterMs: stringTotals.filterMs,
        layoutMs: stringTotals.layoutMs,
        projectionMs: stringTotals.projectionMs,
        totalMs: stringOperationsMs,
        perCycleMs: stringOperationsMs / cycles,
      },
      integerIndex: {
        indexBuildMs,
        filterMs: indexedTotals.filterMs,
        layoutMs: indexedTotals.layoutMs,
        identityProjectionMs: indexedTotals.projectionMs,
        operationsTotalMs: indexedOperationsMs,
        perCycleMs: indexedOperationsMs / cycles,
      },
    },
    persistence: {
      canonicalStringJsonBytes: Buffer.byteLength(stringJson, 'utf8'),
      integerIndexBoundaryJsonBytes: Buffer.byteLength(indexedJson, 'utf8'),
      stringSerializeMs,
      stringDeserializeMs,
      integerIndexRestoreToCanonicalMs: restoreBoundaryMs,
      integerIndexSerializeMs: indexedSerializeMs,
      integerIndexDeserializeAndReindexMs: indexedDeserializeAndReindexMs,
    },
    endToEnd: {
      stringCanonicalMs: stringEndToEndMs,
      integerIndexWithBoundariesMs: indexedEndToEndMs,
      integerIndexDeltaMs: indexedEndToEndMs - stringEndToEndMs,
      integerIndexRatio: indexedEndToEndMs / stringEndToEndMs,
    },
  };
}

function summarizeRuns(runs, path) {
  const values = runs.map(run => path.split('.').reduce((value, key) => value?.[key], run));
  return summary(values.filter(value => typeof value === 'number' && Number.isFinite(value)));
}

let vite;
try {
  const content = await readFile(fixturePath, 'utf8');
  vite = await createServer({
    root: frontendRoot,
    configFile: resolve(frontendRoot, 'vite.config.ts'),
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'error',
  });
  const [
    { parseAndLoadSgf },
    { getSgfGraphWitness },
    { getActiveVariationPath },
    tree,
    integerIndex,
  ] = await Promise.all([
    vite.ssrLoadModule('/src/engine/sgf-load.ts'),
    vite.ssrLoadModule('/src/engine/sgf-load-witness.ts'),
    vite.ssrLoadModule('/src/engine/util.ts'),
    vite.ssrLoadModule('/src/engine/tree.ts'),
    vite.ssrLoadModule('/src/engine/node-id-index-experiment.ts'),
  ]);
  const engine = {
    parseAndLoadSgf,
    getSgfGraphWitness,
    getActiveVariationPath,
    filterToExpandedSubtree: tree.filterToExpandedSubtree,
    computeLayout: tree.computeLayout,
    ...integerIndex,
  };

  const warmups = [];
  for (let index = 0; index < warmupCount; index += 1) {
    warmups.push(await runOne(content, engine));
  }
  const measuredRuns = [];
  for (let index = 0; index < repetitionCount; index += 1) {
    measuredRuns.push(await runOne(content, engine));
  }

  const expected = measuredRuns[0]?.graphWitness;
  if (!expected) throw new Error('No measured integer-index comparison run was produced.');
  for (const run of measuredRuns) {
    if (
      run.graphWitness.structuralChecksum !== expected.structuralChecksum ||
      run.graphWitness.engineNodeCount !== expected.engineNodeCount ||
      run.graphWitness.firstGameTreeAstNodeCount !== expected.firstGameTreeAstNodeCount
    ) {
      throw new Error('Graph witnesses differ between measured repetitions.');
    }
  }

  const report = {
    schemaVersion: 1,
    benchmark: 'issue-746-integer-node-id-representation',
    fixture: {
      path: fixturePath,
      sourceBytes: Buffer.byteLength(content, 'utf8'),
      graphWitness: expected,
    },
    workload: {
      name: 'same main-line fork: collapsed -> expanded -> repeated',
      warmupCount,
      repetitionCount,
      cyclesPerRun: cycles,
      transitionsPerRun: cycles * 2,
      order: 'paired alternating order: string then integer-index on even cycles, integer-index then string on odd cycles',
      semanticWitnesses: 'visible node/edge counts, canonical identity checksum, layout columns/rows and positions',
    },
    runtime: {
      node: process.version,
      v8: process.versions.v8,
      platform: process.platform,
      architecture: process.arch,
      cpuCount: os.cpus().length,
      exposedGc: typeof globalThis.gc === 'function',
    },
    warmups,
    measuredRuns,
    pairedWitnesses: measuredRuns.map(run => run.pairedSamples),
    summary: {
      stringOperationPerCycle: summarizeRuns(measuredRuns, 'operations.string.perCycleMs'),
      integerIndexOperationPerCycle: summarizeRuns(measuredRuns, 'operations.integerIndex.perCycleMs'),
      integerIndexBuild: summarizeRuns(measuredRuns, 'operations.integerIndex.indexBuildMs'),
      stringSerialization: summarizeRuns(measuredRuns, 'persistence.stringSerializeMs'),
      integerIndexBoundaryRestore: summarizeRuns(measuredRuns, 'persistence.integerIndexRestoreToCanonicalMs'),
      integerIndexSerialization: summarizeRuns(measuredRuns, 'persistence.integerIndexSerializeMs'),
      integerIndexRehydration: summarizeRuns(measuredRuns, 'persistence.integerIndexDeserializeAndReindexMs'),
      stringEndToEnd: summarizeRuns(measuredRuns, 'endToEnd.stringCanonicalMs'),
      integerIndexEndToEnd: summarizeRuns(measuredRuns, 'endToEnd.integerIndexWithBoundariesMs'),
      integerIndexDelta: summarizeRuns(measuredRuns, 'endToEnd.integerIndexDeltaMs'),
      integerIndexRatio: summarizeRuns(measuredRuns, 'endToEnd.integerIndexRatio'),
    },
    interpretation: {
      productionChanged: false,
      persistenceRepresentation: 'canonical string NodeIds; integer handles are runtime-local and re-indexed after JSON load',
      knownLimit: 'The prototype measures dense array-indexed graph filtering/layout and NodeId projection. It does not substitute BoardState or process-wide stores in production.',
    },
  };

  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log('[perf:#746] integer NodeId representation comparison');
  console.log(JSON.stringify({
    graph: expected,
    cyclesPerRun: cycles,
    stringOperationPerCycleMs: report.summary.stringOperationPerCycle.medianMs,
    integerIndexOperationPerCycleMs: report.summary.integerIndexOperationPerCycle.medianMs,
    integerIndexBuildMs: report.summary.integerIndexBuild.medianMs,
    stringEndToEndMs: report.summary.stringEndToEnd.medianMs,
    integerIndexEndToEndMs: report.summary.integerIndexEndToEnd.medianMs,
    integerIndexRatio: report.summary.integerIndexRatio.medianMs,
    outputPath,
  }, null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.stack : String(error));
  process.exitCode = 1;
} finally {
  await vite?.close();
}
