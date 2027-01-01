#!/usr/bin/env node
/**
 * Pure Node measurements for issue #670.
 *
 * Measures the production rooted-tree filter and layout functions against
 * deterministic representative SGF graph shapes. This is not a browser
 * navigation benchmark: the SPA cursor/scroll path has a separate scenario.
 *
 * Usage (from frontend/):
 *   node scripts/tree-filter-layout-benchmark.mjs
 *     [--warmups 2] [--repetitions 7] [--iterations 10]
 *     [--allocation-iterations 40] [--json-out FILE]
 *
 * Pass --expose-gc to Node to include post-GC retained-heap observations.
 * Allocation profiles are V8 sampling estimates, not exact byte accounting.
 * License: Public Domain (The Unlicense).
 */
import { createServer } from 'vite';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve, relative } from 'node:path';
import { homedir, cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import inspector from 'node:inspector';
import { PerformanceObserver } from 'node:perf_hooks';
import { errorToMessage } from '../src/lib/error-message.ts';
import { summarizeAllocationProfile } from './sgf-load-allocation-profile.mjs';
import { summarizeTimingSamples } from '../src/lib/performance-statistics.ts';

const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const FIXTURE_ROOT = resolve(frontendRoot, 'performance/sgf-load/fixtures');
const SMALL_FIXTURE = resolve(FIXTURE_ROOT, 'self-test/small.sgf');

const WORKLOADS = [
  {
    id: 'short',
    fixture: 'self-test/small.sgf',
    expected: {
      engineNodeCount: 6,
      mainLineMoveCount: 3,
      variationNodeCount: 2,
      branchingNodeCount: 1,
      maximumDepth: 3,
      fanOut: { '2': 1 },
    },
  },
  {
    id: 'deep-mainline',
    fixture: 'shared/mainline-control.sgf',
    expected: {
      engineNodeCount: 302,
      mainLineMoveCount: 301,
      variationNodeCount: 0,
      branchingNodeCount: 0,
      maximumDepth: 301,
    },
  },
  {
    id: 'single-high-fan-out',
    fixture: 'shared/high-fanout.sgf',
    expected: {
      engineNodeCount: 1049,
      mainLineMoveCount: 24,
      variationNodeCount: 1024,
      branchingNodeCount: 1,
      maximumDepth: 24,
      fanOut: { '129': 1 },
    },
  },
  {
    id: 'variation-heavy',
    fixture: 'shared/variation-rich.sgf',
    expected: {
      engineNodeCount: 9302,
      mainLineMoveCount: 301,
      variationNodeCount: 9000,
      branchingNodeCount: 300,
      maximumDepth: 310,
      fanOut: { '4': 300 },
    },
  },
];

const noopSgfObserver = {
  measure(_phase, operation) { return operation(); },
  measureAsync(_phase, operation) { return operation(); },
  record() {},
};

function option(name, fallback) {
  const index = args.indexOf('--' + name);
  if (index < 0) return fallback;
  const value = args[index + 1];
  if (!value || value.startsWith('--')) {
    throw new TypeError('--' + name + ' requires a value.');
  }
  return value;
}

function integerOption(name, fallback, minimum) {
  const raw = option(name, String(fallback));
  const value = Number(raw);
  if (!Number.isInteger(value) || value < minimum) {
    throw new RangeError('--' + name + ' must be an integer >= ' + minimum + '; received ' + raw + '.');
  }
  return value;
}

function usage() {
  console.log('Usage: node scripts/tree-filter-layout-benchmark.mjs');
  console.log('  [--warmups 2] [--repetitions 7] [--iterations 10]');
  console.log('  [--allocation-iterations 40] [--json-out FILE] [--no-allocation-profile]');
  console.log('Four pinned workloads are loaded from performance/sgf-load/fixtures.');
  console.log('Pass --expose-gc to Node for post-GC retained-heap observations.');
}

if (args.includes('--help') || args.includes('-h')) {
  usage();
  process.exit(0);
}

const warmupCount = integerOption('warmups', 2, 0);
const repetitionCount = integerOption('repetitions', 7, 5);
const iterationsPerRepetition = integerOption('iterations', 10, 1);
const allocationIterations = integerOption('allocation-iterations', 40, 1);
const allocationEnabled = !args.includes('--no-allocation-profile');
const defaultOutput = resolve(
  homedir(),
  'w',
  'capture_output',
  '670',
  'tree-filter-layout-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json',
);
const outputPath = resolve(process.cwd(), option('json-out', defaultOutput));

function memorySnapshot() {
  const memory = process.memoryUsage();
  return {
    heapUsedBytes: memory.heapUsed,
    heapTotalBytes: memory.heapTotal,
    rssBytes: memory.rss,
    externalBytes: memory.external,
    arrayBuffersBytes: memory.arrayBuffers,
  };
}

function forceGc() {
  if (typeof globalThis.gc !== 'function') return false;
  globalThis.gc();
  globalThis.gc();
  return true;
}

function summarize(values) {
  return {
    ...summarizeTimingSamples(values),
    rawSamplesMs: values,
  };
}

function processCpuElapsedMs(startedAt) {
  const elapsed = process.cpuUsage(startedAt);
  return {
    totalMs: (elapsed.user + elapsed.system) / 1000,
    userMs: elapsed.user / 1000,
    systemMs: elapsed.system / 1000,
  };
}

function observedMonotonicClockResolutionMs() {
  let previous = performance.now();
  let minimumPositiveDelta = Number.POSITIVE_INFINITY;
  for (let index = 0; index < 10_000; index += 1) {
    const current = performance.now();
    const delta = current - previous;
    if (delta > 0) minimumPositiveDelta = Math.min(minimumPositiveDelta, delta);
    previous = current;
  }
  return Number.isFinite(minimumPositiveDelta) ? minimumPositiveDelta : null;
}

function gitValue(args) {
  try {
    return execFileSync('git', args, {
      cwd: frontendRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

function gitBlobSha(path) {
  try {
    return execFileSync('git', ['hash-object', path], {
      cwd: frontendRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch (error) {
    throw new Error('Unable to calculate Git blob identity for ' + relative(frontendRoot, path) + ': ' + String(error));
  }
}

function assertExpectedGraph(witness, expected, workloadId) {
  for (const [field, value] of Object.entries(expected)) {
    if (field === 'fanOut') {
      for (const [degree, count] of Object.entries(value)) {
        const actual = witness.fanOutDistribution[degree] ?? 0;
        if (actual !== count) {
          throw new Error(
            workloadId + ' fixture drift: fan-out degree ' + degree +
            ' expected ' + count + ' node(s), found ' + actual + '.',
          );
        }
      }
      continue;
    }
    if (witness[field] !== value) {
      throw new Error(
        workloadId + ' fixture drift: ' + field +
        ' expected ' + value + ', found ' + witness[field] + '.',
      );
    }
  }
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

/**
 * Refuse malformed, cyclic, shared-child, or disconnected filtered graphs.
 * Coordinates are sorted without NodeIds so independently loaded copies of
 * the same SGF yield the same layout witness.
 */
function layoutWitness(tree, layout) {
  const seen = new Set();
  const coordinates = [];
  const occupiedCells = new Set();
  const pending = [{ id: tree.rootNodeId, depth: 0 }];
  let edgeCount = 0;
  let maximumDepth = 0;
  let maximumFanOut = 0;

  while (pending.length > 0) {
    const current = pending.pop();
    if (!current) throw new Error('Tree witness traversal stack underflow.');
    if (seen.has(current.id)) {
      throw new Error('Filtered tree contains a cycle or shared child at ' + current.id + '.');
    }
    const node = tree.nodes[current.id];
    if (!node) throw new Error('Filtered tree references missing node ' + current.id + '.');
    seen.add(current.id);
    maximumDepth = Math.max(maximumDepth, current.depth);
    maximumFanOut = Math.max(maximumFanOut, node.children.length);

    for (const childId of node.children) {
      if (!tree.nodes[childId]) {
        throw new Error('Filtered parent ' + current.id + ' retains an absent child ' + childId + '.');
      }
      edgeCount += 1;
      pending.push({ id: childId, depth: current.depth + 1 });
    }
  }

  if (seen.size !== Object.keys(tree.nodes).length) {
    throw new Error(
      'Filtered tree contains disconnected nodes: visited ' + seen.size +
      ' of ' + Object.keys(tree.nodes).length + '.',
    );
  }
  if (layout.positions.size !== seen.size) {
    throw new Error(
      'Layout position count ' + layout.positions.size +
      ' differs from filtered graph node count ' + seen.size + '.',
    );
  }

  for (const position of layout.positions.values()) {
    const cell = position.gx + ':' + position.gy;
    if (occupiedCells.has(cell)) {
      throw new Error('Layout assigns two nodes to grid cell ' + cell + '.');
    }
    occupiedCells.add(cell);
    coordinates.push(cell);
  }
  coordinates.sort();

  return {
    rootNodeIdPresent: Object.hasOwn(tree.nodes, tree.rootNodeId),
    visibleNodeCount: seen.size,
    visibleEdgeCount: edgeCount,
    maximumDepth,
    maximumFanOut,
    layoutColumns: layout.cols,
    layoutRows: layout.rows,
    layoutChecksum: fnv1a64(coordinates.join('\n')),
  };
}

function leafAlongMainline(nodes, startId) {
  let currentId = startId;
  for (;;) {
    const node = nodes[currentId];
    if (!node || node.children.length === 0) return currentId;
    const nextId = node.children[0];
    if (nextId === undefined) return currentId;
    currentId = nextId;
  }
}

function variationTargets(board) {
  const targets = [];
  const pending = [board.rootNodeId];
  const visited = new Set();
  while (pending.length > 0) {
    const parentId = pending.pop();
    if (!parentId) continue;
    if (visited.has(parentId)) {
      throw new Error('Source graph repeats node identity ' + parentId + '.');
    }
    visited.add(parentId);
    const parent = board.nodes[parentId];
    if (!parent) throw new Error('Source graph is missing node ' + parentId + '.');
    for (let index = 1; index < parent.children.length; index += 1) {
      const childId = parent.children[index];
      if (childId === undefined) throw new Error('Empty variation child at ' + parentId + '.');
      targets.push(leafAlongMainline(board.nodes, childId));
    }
    for (const childId of parent.children) pending.push(childId);
  }
  return targets;
}

function currentCursorVariationTarget(board, getActiveVariationPath) {
  const path = getActiveVariationPath(board);
  let forkId = null;
  for (const nodeId of path) {
    if ((board.nodes[nodeId]?.children.length ?? 0) > 1) forkId = nodeId;
  }
  if (forkId === null) return null;
  const fork = board.nodes[forkId];
  const variationChild = fork?.children[fork.children.length - 1];
  if (!variationChild) return null;
  return leafAlongMainline(board.nodes, variationChild);
}

function visibilityStats(expansion, board) {
  const visible = expansion.expandedBranches.value;
  let edgeCount = 0;
  let staleEdgeCount = 0;
  let staleParentCount = 0;

  for (const [parentId, children] of visible) {
    const parent = board.nodes[parentId];
    let parentIsStale = !parent;
    for (const childId of children) {
      edgeCount += 1;
      if (!parent || !parent.children.includes(childId) || !board.nodes[childId]) {
        staleEdgeCount += 1;
        parentIsStale = true;
      }
    }
    if (parentIsStale) staleParentCount += 1;
  }

  return {
    parentEntryCount: visible.size,
    edgeEntryCount: edgeCount,
    staleParentEntryCount: staleParentCount,
    staleEdgeEntryCount: staleEdgeCount,
  };
}

function buildVisibilityStates(board, getActiveVariationPath, useTreeExpansion) {
  const collapsed = useTreeExpansion();

  const cursorPath = useTreeExpansion();
  const cursorTarget = currentCursorVariationTarget(board, getActiveVariationPath);
  let cursorRevealMs = 0;
  if (cursorTarget !== null) {
    const startedAt = performance.now();
    cursorPath.ensureVisible(board.nodes, cursorTarget);
    cursorRevealMs = performance.now() - startedAt;
  }

  const accumulatedHistory = useTreeExpansion();
  const targets = variationTargets(board);
  const startedAt = performance.now();
  for (const target of targets) {
    accumulatedHistory.ensureVisible(board.nodes, target);
  }
  const accumulatedRevealMs = performance.now() - startedAt;

  return [
    {
      id: 'collapsed',
      reveal: collapsed.isBranchRevealed,
      state: visibilityStats(collapsed, board),
      preparationMs: 0,
    },
    {
      id: 'cursor-path',
      reveal: cursorPath.isBranchRevealed,
      state: visibilityStats(cursorPath, board),
      preparationMs: cursorRevealMs,
    },
    {
      id: 'accumulated-variation-history',
      reveal: accumulatedHistory.isBranchRevealed,
      state: visibilityStats(accumulatedHistory, board),
      preparationMs: accumulatedRevealMs,
      visitedVariationPaths: targets.length,
    },
    {
      id: 'fully-expanded',
      reveal: () => true,
      state: null,
      preparationMs: 0,
    },
  ];
}

function runBatch(tree, reveal, filterToExpandedSubtree, computeLayout, iterations) {
  const filterSamples = [];
  const layoutSamples = [];
  const combinedSamples = [];
  const filterProcessCpuSamples = [];
  const layoutProcessCpuSamples = [];
  const combinedProcessCpuSamples = [];
  let lastFiltered;
  let lastLayout;

  for (let index = 0; index < iterations; index += 1) {
    const filterCpuStart = process.cpuUsage();
    const filterStartedAt = performance.now();
    lastFiltered = filterToExpandedSubtree(tree, reveal);
    const filterDuration = performance.now() - filterStartedAt;
    const filterCpu = processCpuElapsedMs(filterCpuStart);

    const layoutCpuStart = process.cpuUsage();
    const layoutStartedAt = performance.now();
    lastLayout = computeLayout(lastFiltered);
    const layoutDuration = performance.now() - layoutStartedAt;
    const layoutCpu = processCpuElapsedMs(layoutCpuStart);

    filterSamples.push(filterDuration);
    layoutSamples.push(layoutDuration);
    combinedSamples.push(filterDuration + layoutDuration);
    filterProcessCpuSamples.push(filterCpu.totalMs);
    layoutProcessCpuSamples.push(layoutCpu.totalMs);
    combinedProcessCpuSamples.push(filterCpu.totalMs + layoutCpu.totalMs);
  }

  return {
    filterSamples,
    layoutSamples,
    combinedSamples,
    filterProcessCpuSamples,
    layoutProcessCpuSamples,
    combinedProcessCpuSamples,
    lastFiltered,
    lastLayout,
  };
}

function stableJson(value) {
  return JSON.stringify(value);
}

async function postInspector(session, method, params = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    session.post(method, params, (error, result) => {
      if (error) rejectPromise(error);
      else resolvePromise(result);
    });
  });
}

async function captureAllocationProfile(operation, iterations, samplingIntervalBytes = 16384) {
  const session = new inspector.Session();
  session.connect();
  let retainedResult;
  try {
    await postInspector(session, 'HeapProfiler.enable');
    await postInspector(session, 'HeapProfiler.startSampling', {
      samplingInterval: samplingIntervalBytes,
    });
    for (let index = 0; index < iterations; index += 1) {
      retainedResult = operation();
    }
    const result = await postInspector(session, 'HeapProfiler.stopSampling');
    const summary = summarizeAllocationProfile(result.profile);
    return {
      available: summary.sampledBytes > 0,
      samplingIntervalBytes,
      iterations,
      sampledBytes: summary.sampledBytes,
      estimatedSampledBytesPerOperation: summary.sampledBytes > 0
        ? summary.sampledBytes / iterations
        : null,
      hotFrames: summary.hotFrames,
    };
  } catch (error) {
    try { await postInspector(session, 'HeapProfiler.stopSampling'); } catch { /* sampling already stopped */ }
    return {
      available: false,
      iterations,
      error: String(error),
      hotFrames: [],
    };
  } finally {
    // Keep the last produced value alive until sampling has stopped.
    void retainedResult;
    session.disconnect();
  }
}

async function measureRetainedVisibilityState(
  sourceContent,
  replacementContent,
  parseAndLoadSgf,
  useTreeExpansion,
  getActiveVariationPath,
) {
  const replacementBoard = parseAndLoadSgf(replacementContent, noopSgfObserver).board;
  const replacementPath = getActiveVariationPath(replacementBoard);
  const replacementTarget = replacementPath[replacementPath.length - 1];
  if (!replacementTarget) throw new Error('Replacement graph has no active-path leaf.');

  const emptyControl = useTreeExpansion();
  void emptyControl; // Keep the empty-control owner alive through the post-GC comparison.
  const gcAvailable = forceGc();
  const controlHeapUsedBytes = gcAvailable ? process.memoryUsage().heapUsed : null;

  // This helper returns only the expansion owner. The original BoardState and
  // its node table become unreachable before post-GC retention is measured.
  function populateAndReleaseSourceGraph() {
    const sourceBoard = parseAndLoadSgf(sourceContent, noopSgfObserver).board;
    const expansion = useTreeExpansion();
    const targets = variationTargets(sourceBoard);
    for (const target of targets) {
      expansion.ensureVisible(sourceBoard.nodes, target);
    }
    return {
      expansion,
      sourceVariationPathCount: targets.length,
      sourceState: visibilityStats(expansion, sourceBoard),
    };
  }

  const populated = populateAndReleaseSourceGraph();
  // loadSgfIntoBoard keeps the board/component owner identity while replacing
  // the graph; TreeWidget's current-node watcher subsequently calls ensureVisible.
  populated.expansion.ensureVisible(replacementBoard.nodes, replacementTarget);
  const replacementState = visibilityStats(populated.expansion, replacementBoard);
  forceGc();
  const afterReplacementHeapUsedBytes = gcAvailable
    ? process.memoryUsage().heapUsed
    : null;

  return {
    replacementModel: 'same TreeExpansionState owner across BoardState graph replacement',
    replacementFixture: 'self-test/small.sgf',
    sourceVariationPathCount: populated.sourceVariationPathCount,
    sourceState: populated.sourceState,
    afterReplacementState: replacementState,
    postGcHeapUsedBytes: afterReplacementHeapUsedBytes,
    emptyControlHeapUsedBytes: controlHeapUsedBytes,
    retainedHeapDeltaBytes:
      afterReplacementHeapUsedBytes === null || controlHeapUsedBytes === null
        ? null
        : afterReplacementHeapUsedBytes - controlHeapUsedBytes,
    heapComparisonNote: gcAvailable
      ? 'Approximate post-GC process heap difference against an empty expansion owner and the same replacement graph; not a per-object size measurement.'
      : 'Unavailable without Node --expose-gc; structural retained-entry counts remain available.',
    undoRedo: {
      status: 'not-measured',
      reason: 'This harness measures same-owner graph replacement. An undo/redo lifecycle witness is not inferred from that replacement model.',
    },
  };
}

async function benchmarkWorkload(
  workload,
  modules,
  settings,
  gcEntries,
) {
  const fixturePath = resolve(FIXTURE_ROOT, workload.fixture);
  const content = await readFile(fixturePath, 'utf8');
  const loaded = modules.parseAndLoadSgf(content, noopSgfObserver);
  if (loaded.astWitness.kind !== 'measured') {
    throw new Error('SGF loader did not return the structural AST witness for ' + workload.id + '.');
  }

  const graphWitness = modules.getSgfGraphWitness(
    loaded.board,
    loaded.astWitness.firstGameTreeAstNodeCount,
  );
  assertExpectedGraph(graphWitness, workload.expected, workload.id);
  const rootedTree = modules.createRootedGameTree(loaded.board);
  const states = buildVisibilityStates(loaded.board, modules.getActiveVariationPath, modules.useTreeExpansion);
  const workloadGcStart = gcEntries.length;

  const stateReports = [];
  for (const state of states) {
    // Establish a structural baseline before timing, then require every timed
    // batch to preserve precisely the same visible graph and layout witness.
    const initial = runBatch(
      rootedTree, state.reveal, modules.filterToExpandedSubtree, modules.computeLayout, 1,
    );
    const expectedLayoutWitness = layoutWitness(initial.lastFiltered, initial.lastLayout);
    const warmups = [];
    for (let index = 0; index < settings.warmups; index += 1) {
      const result = runBatch(
        rootedTree, state.reveal, modules.filterToExpandedSubtree, modules.computeLayout,
        settings.iterations,
      );
      const witness = layoutWitness(result.lastFiltered, result.lastLayout);
      if (stableJson(witness) !== stableJson(expectedLayoutWitness)) {
        throw new Error(workload.id + '/' + state.id + ' changed its graph/layout witness during warm-up.');
      }
      warmups.push({
        filterWallMedianMs: summarize(result.filterSamples).medianMs,
        layoutWallMedianMs: summarize(result.layoutSamples).medianMs,
        filterProcessCpuMedianMs: summarize(result.filterProcessCpuSamples).medianMs,
        layoutProcessCpuMedianMs: summarize(result.layoutProcessCpuSamples).medianMs,
      });
    }

    const filterSamples = [];
    const layoutSamples = [];
    const combinedSamples = [];
    const filterProcessCpuSamples = [];
    const layoutProcessCpuSamples = [];
    const combinedProcessCpuSamples = [];
    const repetitionReports = [];
    for (let repetition = 0; repetition < settings.repetitions; repetition += 1) {
      forceGc();
      const result = runBatch(
        rootedTree, state.reveal, modules.filterToExpandedSubtree, modules.computeLayout,
        settings.iterations,
      );
      const witness = layoutWitness(result.lastFiltered, result.lastLayout);
      if (stableJson(witness) !== stableJson(expectedLayoutWitness)) {
        throw new Error(workload.id + '/' + state.id + ' changed its graph/layout witness during measurement.');
      }
      filterSamples.push(...result.filterSamples);
      layoutSamples.push(...result.layoutSamples);
      combinedSamples.push(...result.combinedSamples);
      filterProcessCpuSamples.push(...result.filterProcessCpuSamples);
      layoutProcessCpuSamples.push(...result.layoutProcessCpuSamples);
      combinedProcessCpuSamples.push(...result.combinedProcessCpuSamples);
      repetitionReports.push({
        repetition: repetition + 1,
        iterations: settings.iterations,
        visibleSubtreeFilterWall: summarize(result.filterSamples),
        treeLayoutWall: summarize(result.layoutSamples),
        combinedPurePathWall: summarize(result.combinedSamples),
        visibleSubtreeFilterProcessCpu: summarize(result.filterProcessCpuSamples),
        treeLayoutProcessCpu: summarize(result.layoutProcessCpuSamples),
        combinedPurePathProcessCpu: summarize(result.combinedProcessCpuSamples),
      });
    }

    let allocation = null;
    if (settings.allocationProfile && state.id !== 'collapsed' && state.id !== 'cursor-path') {
      const filtered = modules.filterToExpandedSubtree(rootedTree, state.reveal);
      allocation = {
        visibleSubtreeFilter: await captureAllocationProfile(
          () => modules.filterToExpandedSubtree(rootedTree, state.reveal),
          settings.allocationIterations,
        ),
        treeLayout: await captureAllocationProfile(
          () => modules.computeLayout(filtered),
          settings.allocationIterations,
        ),
      };
    }

    stateReports.push({
      id: state.id,
      state: state.state,
      preparation: {
        durationMs: state.preparationMs,
        visitedVariationPaths: state.visitedVariationPaths ?? null,
      },
      visibleGraph: expectedLayoutWitness,
      repetitions: repetitionReports,
      phases: {
        wallClock: {
          visibleSubtreeFilter: summarize(filterSamples),
          treeLayout: summarize(layoutSamples),
          combinedPurePath: summarize(combinedSamples),
        },
        processCpu: {
          visibleSubtreeFilter: summarize(filterProcessCpuSamples),
          treeLayout: summarize(layoutProcessCpuSamples),
          combinedPurePath: summarize(combinedProcessCpuSamples),
          meaning: 'Node process user+system CPU time charged during each synchronous-operation window; it is not thread-isolated and may include other concurrent activity within the same process, but excludes CPU consumed by other processes.',
        },
      },
      allocationProfile: allocation,
      allocationProfileScope: allocation === null
        ? 'not-captured-for-this-visibility-state'
        : 'separate V8 sampling run; estimated sampled allocations, not exact allocation bytes',
    });
  }

  await new Promise(resolvePromise => setImmediate(resolvePromise));
  const workloadGc = gcEntries.slice(workloadGcStart);
  return {
    id: workload.id,
    fixture: workload.fixture,
    fixtureGitBlobSha: gitBlobSha(fixturePath),
    fileSizeBytes: Buffer.byteLength(content, 'utf8'),
    sourceGraph: graphWitness,
    warmupCount: settings.warmups,
    measuredRepetitionCount: settings.repetitions,
    iterationsPerRepetition: settings.iterations,
    states: stateReports,
    garbageCollection: {
      observedEventCount: workloadGc.length,
      totalObservedDurationMs: workloadGc.reduce((sum, entry) => sum + entry.durationMs, 0),
      events: workloadGc.map(entry => ({
        durationMs: entry.durationMs,
        kind: entry.kind,
        flags: entry.flags,
      })),
      note: 'Node PerformanceObserver GC entries observed during warm-up, timing and allocation-profile work; event delivery can be asynchronous.',
    },
  };
}

let vite;
let gcObserver;
const gcEntries = [];
try {
  if (Number(process.versions.node.split('.')[0]) !== 26) {
    throw new Error('This benchmark requires Node 26; found ' + process.versions.node + '.');
  }

  gcObserver = new PerformanceObserver(list => {
    for (const entry of list.getEntries()) {
      gcEntries.push({
        durationMs: entry.duration,
        kind: entry.detail?.kind ?? null,
        flags: entry.detail?.flags ?? null,
      });
    }
  });
  gcObserver.observe({ entryTypes: ['gc'] });

  console.log('[tree-filter-layout] loading production engine modules through Vite SSR');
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
    { createRootedGameTree },
    { filterToExpandedSubtree, computeLayout },
    { useTreeExpansion },
  ] = await Promise.all([
    vite.ssrLoadModule('/src/engine/sgf-load.ts'),
    vite.ssrLoadModule('/src/engine/sgf-load-witness.ts'),
    vite.ssrLoadModule('/src/engine/util.ts'),
    vite.ssrLoadModule('/src/types/game.ts'),
    vite.ssrLoadModule('/src/engine/tree.ts'),
    vite.ssrLoadModule('/src/composables/forest/useTreeExpansion.ts'),
  ]);

  const modules = {
    parseAndLoadSgf,
    getSgfGraphWitness,
    getActiveVariationPath,
    createRootedGameTree,
    filterToExpandedSubtree,
    computeLayout,
    useTreeExpansion,
  };
  const settings = {
    warmups: warmupCount,
    repetitions: repetitionCount,
    iterations: iterationsPerRepetition,
    allocationIterations,
    allocationProfile: allocationEnabled,
  };

  const reports = [];
  for (const workload of WORKLOADS) {
    console.log('[tree-filter-layout] ' + workload.id + ' — ' + workload.fixture);
    const report = await benchmarkWorkload(workload, modules, settings, gcEntries);
    reports.push(report);
    for (const state of report.states) {
      console.log(
        '  ' + state.id.padEnd(30) +
        ' filter=' + String(state.phases.wallClock.visibleSubtreeFilter.medianMs?.toFixed(3) ?? 'n/a') + 'ms' +
        ' layout=' + String(state.phases.wallClock.treeLayout.medianMs?.toFixed(3) ?? 'n/a') + 'ms' +
        ' cpu=' + String(state.phases.processCpu.combinedPurePath.medianMs?.toFixed(3) ?? 'n/a') + 'ms' +
        ' nodes=' + state.visibleGraph.visibleNodeCount,
      );
    }
  }

  const smallContent = await readFile(SMALL_FIXTURE, 'utf8');
  const retention = [];
  for (const workload of WORKLOADS) {
    const sourceContent = await readFile(resolve(FIXTURE_ROOT, workload.fixture), 'utf8');
    // Keep this experiment outside benchmarkWorkload so its graph references
    // cannot affect timing/allocation measurements for the source workload.
    const result = await measureRetainedVisibilityState(
      sourceContent,
      smallContent,
      parseAndLoadSgf,
      useTreeExpansion,
      getActiveVariationPath,
    );
    retention.push({ workload: workload.id, ...result });
    console.log(
      '  retention ' + workload.id +
      ': staleEdges=' + result.afterReplacementState.staleEdgeEntryCount +
      ' retainedHeapDelta=' + String(result.retainedHeapDeltaBytes),
    );
  }

  // Let queued GC PerformanceObserver entries reach the report before teardown.
  await new Promise(resolvePromise => setImmediate(resolvePromise));
  gcObserver.disconnect();

  const report = {
    schemaVersion: 1,
    benchmark: 'issue-670-pure-tree-filter-layout',
    baseline: {
      implementation: 'merged PR #668 plus rooted-game-tree contract from #782',
      sourceCommitSha: gitValue(['rev-parse', 'HEAD']),
      measuredSourceModules: {
        rootedGameTreeContract: gitBlobSha(resolve(frontendRoot, 'src/types/game.ts')),
        filterAndLayout: gitBlobSha(resolve(frontendRoot, 'src/engine/tree.ts')),
        visibilityState: gitBlobSha(resolve(frontendRoot, 'src/composables/forest/useTreeExpansion.ts')),
      },
      workingTreeClean: (gitValue(['status', '--porcelain', '--untracked-files=all']) ?? null) === '',
      meaning: 'This report is the pre-optimization #670 baseline. It is not a before/after comparison against #668 pre-merge.',
    },
    generatedAt: new Date().toISOString(),
    runtime: {
      node: process.versions.node,
      v8: process.versions.v8,
      platform: process.platform,
      architecture: process.arch,
      cpuModel: cpus()[0]?.model ?? null,
      cpuCount: cpus().length,
      observedMonotonicClockResolutionMs: observedMonotonicClockResolutionMs(),
      gcExposed: typeof globalThis.gc === 'function',
    },
    protocol: {
      warmups: warmupCount,
      measuredRepetitions: repetitionCount,
      iterationsPerRepetition: iterationsPerRepetition,
      allocationIterations: allocationIterations,
      allocationSamplingIntervalBytes: 16384,
      visibilityStates: [
        'collapsed',
        'cursor-path',
        'accumulated-variation-history',
        'fully-expanded',
      ],
      purePhases: [
        'visible-subtree-filter',
        'tree-layout',
        'combinedPurePath',
      ],
      timeDomains: {
        wallClock: 'performance.now elapsed milliseconds',
        processCpu: 'process.cpuUsage user+system milliseconds charged to this Node process during each synchronous-operation window; not thread-isolated',
        median: 'conventional median; arithmetic mean of the two central observations for even sample counts',
        percentile: 'nearest-rank percentile',
      },
      browserNavigation: 'Not measured by this Node runner; use the companion real-SPA scenario and capture driver.',
      retainedVisibility: 'Same-owner state retained across graph replacement; this does not stand in for an undo/redo lifecycle measurement.',
    },
    workloadReports: reports,
    retainedVisibilityReports: retention,
  };

  const outputDirectory = dirname(outputPath);
  await mkdir(outputDirectory, { recursive: true });
  await writeFile(outputPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log('[tree-filter-layout] wrote ' + outputPath);
} catch (error) {
  console.error('[tree-filter-layout] FAILED: ' + errorToMessage(error));
  process.exitCode = 1;
} finally {
  gcObserver?.disconnect();
  if (vite) await vite.close();
}
