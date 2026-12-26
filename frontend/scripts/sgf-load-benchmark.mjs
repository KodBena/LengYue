#!/usr/bin/env node
/**
 * Pure Node SGF loading benchmark for issue #733.
 *
 * Usage (from frontend/):
 *   node scripts/sgf-load-benchmark.mjs public/performance/sgf-load/fixtures
 *     [--warmups 2] [--repetitions 7] [--json-out .benchmarks/sgf-load/node.json]
 *
 * This imports the production parser and engine loader through Vite's SSR
 * module loader. It does not contain a second parser or graph transform.
 */
import { createServer } from 'vite';
import { readFile, readdir, mkdir, writeFile, stat } from 'node:fs/promises';
import { resolve, relative, dirname, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import inspector from 'node:inspector';
import { errorToMessage } from '../src/lib/error-message.ts';

const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);

function option(name, fallback) {
  const index = args.indexOf(`--${name}`);
  return index < 0 ? fallback : args[index + 1];
}

function integerOption(name, fallback, minimum) {
  const raw = option(name, String(fallback));
  const value = Number(raw);
  if (!Number.isInteger(value) || value < minimum) {
    throw new RangeError(`--${name} must be an integer >= ${minimum}; received ${raw}.`);
  }
  return value;
}

function usage() {
  console.log('Usage: node scripts/sgf-load-benchmark.mjs ROOT [--warmups 2] [--repetitions 7] [--json-out FILE]');
}

if (args.includes('--help') || args.includes('-h')) {
  usage();
  process.exit(0);
}

const rootArgument = args.find(value => !value.startsWith('--'));
if (!rootArgument) {
  usage();
  process.exit(2);
}

const fixtureRoot = resolve(process.cwd(), rootArgument);
const warmupCount = integerOption('warmups', 2, 0);
const repetitionCount = integerOption('repetitions', 7, 5);
const outputPath = resolve(process.cwd(), option(
  'json-out',
  '.benchmarks/sgf-load/node-benchmark.json',
));

async function discoverSgfFiles(root) {
  const rootStat = await stat(root).catch(() => null);
  if (!rootStat) {
    throw new Error(`Fixture path is not accessible: ${root}`);
  }
  if (rootStat.isFile()) {
    if (extname(root).toLowerCase() !== '.sgf') {
      throw new Error(`Explicit fixture path must name an .sgf file: ${root}`);
    }
    return { sourceRoot: dirname(root), files: [root] };
  }
  if (!rootStat.isDirectory()) {
    throw new Error(`Fixture path is neither a directory nor a regular file: ${root}`);
  }
  const found = [];
  async function visit(directory) {
    const entries = await readdir(directory, { withFileTypes: true });
    entries.sort((left, right) => left.name < right.name ? -1 : left.name > right.name ? 1 : 0);
    for (const entry of entries) {
      const absolute = resolve(directory, entry.name);
      if (entry.isDirectory()) await visit(absolute);
      else if (entry.isFile() && extname(entry.name).toLowerCase() === '.sgf') {
        found.push(absolute);
      }
    }
  }
  await visit(root);
  found.sort((left, right) => {
    const a = relative(root, left).split(sep).join('/');
    const b = relative(root, right).split(sep).join('/');
    return a < b ? -1 : a > b ? 1 : 0;
  });
  if (found.length === 0) throw new Error(`No .sgf fixtures found recursively under ${root}`);
  return { sourceRoot: root, files: found };
}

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

function createObserver() {
  const samples = new Map();
  function add(phase, sample) {
    const values = samples.get(phase) ?? [];
    values.push(sample);
    samples.set(phase, values);
  }
  return {
    async measureAsync(phase, operation) {
      const before = memorySnapshot();
      const startedAt = performance.now();
      const finish = () => {
        const endedAt = performance.now();
        const after = memorySnapshot();
        add(phase, {
          durationMs: endedAt - startedAt,
          heapUsedBeforeBytes: before.heapUsedBytes,
          heapUsedAfterBytes: after.heapUsedBytes,
          heapUsedDeltaBytes: after.heapUsedBytes - before.heapUsedBytes,
          rssBeforeBytes: before.rssBytes,
          rssAfterBytes: after.rssBytes,
          rssDeltaBytes: after.rssBytes - before.rssBytes,
        });
      };
      try {
        const result = await operation();
        finish();
        return result;
      } catch (error) {
        finish();
        throw error;
      }
    },
    measure(phase, operation) {
      const before = memorySnapshot();
      const startedAt = performance.now();
      const finish = () => {
        const endedAt = performance.now();
        const after = memorySnapshot();
        add(phase, {
          durationMs: endedAt - startedAt,
          heapUsedBeforeBytes: before.heapUsedBytes,
          heapUsedAfterBytes: after.heapUsedBytes,
          heapUsedDeltaBytes: after.heapUsedBytes - before.heapUsedBytes,
          rssBeforeBytes: before.rssBytes,
          rssAfterBytes: after.rssBytes,
          rssDeltaBytes: after.rssBytes - before.rssBytes,
        });
      };
      let result;
      try {
        result = operation();
      } catch (error) {
        finish();
        throw error;
      }
      if (result && typeof result.then === 'function') {
        return result.then(
          value => { finish(); return value; },
          error => { finish(); throw error; },
        );
      }
      finish();
      return result;
    },
    record(phase, durationMs) {
      add(phase, {
        durationMs,
        heapUsedBeforeBytes: null,
        heapUsedAfterBytes: null,
        heapUsedDeltaBytes: null,
        rssBeforeBytes: null,
        rssAfterBytes: null,
        rssDeltaBytes: null,
      });
    },
    report() {
      return Object.fromEntries([...samples.entries()].map(([phase, values]) => [phase, values]));
    },
  };
}

function percentile(values, fraction) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)] ?? null;
}

function summarizePhaseSamples(runSamples) {
  const phases = new Set(runSamples.flatMap(run => Object.keys(run.phases)));
  return Object.fromEntries([...phases].sort().map(phase => {
    const values = runSamples.flatMap(run =>
      (run.phases[phase] ?? []).map(sample => sample.durationMs),
    );
    const heapDeltas = runSamples.flatMap(run =>
      (run.phases[phase] ?? []).flatMap(sample =>
        sample.heapUsedDeltaBytes === null ? [] : [sample.heapUsedDeltaBytes],
      ),
    );
    const rssDeltas = runSamples.flatMap(run =>
      (run.phases[phase] ?? []).flatMap(sample =>
        sample.rssDeltaBytes === null ? [] : [sample.rssDeltaBytes],
      ),
    );
    return [phase, {
      sampleCount: values.length,
      medianMs: percentile(values, 0.5),
      p90Ms: percentile(values, 0.9),
      medianHeapUsedDeltaBytes: percentile(heapDeltas, 0.5),
      medianRssDeltaBytes: percentile(rssDeltas, 0.5),
      rawDurationSamplesMs: values,
    }];
  }));
}

async function postInspector(session, method, params = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    session.post(method, params, (error, result) => {
      if (error) rejectPromise(error);
      else resolvePromise(result);
    });
  });
}

function collectAllocationFrames(profile) {
  if (!profile?.head) return [];
  const totals = new Map();
  const stack = [profile.head];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node) continue;
    const frame = node.callFrame ?? {};
    const key = [
      frame.functionName || '(anonymous)',
      frame.url || '',
      frame.lineNumber ?? -1,
      frame.columnNumber ?? -1,
    ].join('|');
    const current = totals.get(key) ?? {
      functionName: frame.functionName || '(anonymous)',
      url: frame.url || null,
      lineNumber: frame.lineNumber ?? null,
      columnNumber: frame.columnNumber ?? null,
      sampledBytes: 0,
    };
    current.sampledBytes += node.selfSize ?? 0;
    totals.set(key, current);
    for (const child of node.children ?? []) stack.push(child);
  }
  return [...totals.values()]
    .sort((left, right) => right.sampledBytes - left.sampledBytes)
    .slice(0, 30);
}

async function captureAllocationProfile(content, parseAndLoadSgf) {
  const session = new inspector.Session();
  session.connect();
  try {
    await postInspector(session, 'HeapProfiler.enable');
    await postInspector(session, 'HeapProfiler.startSampling', { samplingInterval: 16384 });
    const loaded = parseAndLoadSgf(content);
    const engineNodeCountBefore = Object.keys(loaded.board.nodes).length;
    const result = await postInspector(session, 'HeapProfiler.stopSampling');

    // Keep the parsed graph strongly reachable until after sampling stops.
    // Otherwise an unused result can be collected during the profile window,
    // leaving a successful-looking profile with no allocation evidence.
    const engineNodeCountAfter = Object.keys(loaded.board.nodes).length;
    if (engineNodeCountAfter !== engineNodeCountBefore) {
      throw new Error('The retained SGF graph changed during allocation profiling.');
    }

    const hotFrames = collectAllocationFrames(result.profile);
    const sampledBytes = hotFrames.reduce((total, frame) => total + frame.sampledBytes, 0);
    if (sampledBytes === 0) {
      return {
        available: false,
        reason: 'V8 heap sampling returned no positive sampled allocation bytes.',
        engineNodeCount: engineNodeCountAfter,
        samplingIntervalBytes: 16384,
        sampledBytes,
        hotFrames,
      };
    }
    return {
      available: true,
      engineNodeCount: engineNodeCountAfter,
      samplingIntervalBytes: 16384,
      sampledBytes,
      hotFrames,
    };
  } catch (error) {
    try { await postInspector(session, 'HeapProfiler.stopSampling'); } catch { /* profile unavailable */ }
    return { available: false, error: String(error), hotFrames: [] };
  } finally {
    session.disconnect();
  }
}

async function runOnce(filePath, parseAndLoadSgf, getSgfGraphWitness, getActiveVariationPath) {
  if (typeof globalThis.gc === 'function') globalThis.gc();
  const observer = createObserver();
  const memoryBefore = memorySnapshot();
  const startedAt = performance.now();
  const content = await observer.measureAsync('file-read', () => readFile(filePath, 'utf8'));
  const loaded = parseAndLoadSgf(content, observer);
  observer.measure('active-path-selection', () => getActiveVariationPath(loaded.board));
  const graphWitness = getSgfGraphWitness(loaded.board, loaded.parsedAstNodeCount);
  return {
    elapsedMs: performance.now() - startedAt,
    fileSizeBytes: Buffer.byteLength(content, 'utf8'),
    graphWitness,
    phases: observer.report(),
    memoryBefore,
    memoryAfter: memorySnapshot(),
  };
}

const browserOnlyPhases = [
  'board-publication',
  'visible-subtree-filter',
  'tree-layout',
  'node-edge-projection',
  'vue-render-patch',
  'first-stable-frame',
  'node-position-hash-fill-debounce',
  'node-position-hash-fill-flush',
  'delayed-node-position-hash-fill',
];

let vite;
try {
  const { sourceRoot, files } = await discoverSgfFiles(fixtureRoot);
  vite = await createServer({
    root: frontendRoot,
    configFile: resolve(frontendRoot, 'vite.config.ts'),
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'error',
  });
  const [{ parseAndLoadSgf }, { getSgfGraphWitness }, { getActiveVariationPath }] =
    await Promise.all([
      vite.ssrLoadModule('/src/engine/sgf-load.ts'),
      vite.ssrLoadModule('/src/engine/sgf-load-witness.ts'),
      vite.ssrLoadModule('/src/engine/util.ts'),
    ]);

  const reports = [];
  for (const filePath of files) {
    const relativePath = relative(sourceRoot, filePath).split(sep).join('/');
    console.log(`[sgf-load] ${relativePath}`);

    const warmups = [];
    for (let index = 0; index < warmupCount; index += 1) {
      warmups.push(await runOnce(filePath, parseAndLoadSgf, getSgfGraphWitness, getActiveVariationPath));
    }

    const measuredRuns = [];
    for (let index = 0; index < repetitionCount; index += 1) {
      measuredRuns.push(await runOnce(filePath, parseAndLoadSgf, getSgfGraphWitness, getActiveVariationPath));
    }

    const expectedWitness = measuredRuns[0]?.graphWitness;
    if (!expectedWitness) throw new Error(`No measured runs for ${relativePath}`);
    for (const run of measuredRuns) {
      if (
        run.graphWitness.structuralChecksum !== expectedWitness.structuralChecksum ||
        run.graphWitness.engineNodeCount !== expectedWitness.engineNodeCount ||
        run.graphWitness.parsedAstNodeCount !== expectedWitness.parsedAstNodeCount
      ) {
        throw new Error(`Graph witness changed between repetitions for ${relativePath}`);
      }
    }

    const contentForProfile = await readFile(filePath, 'utf8');
    const allocationProfile = await captureAllocationProfile(contentForProfile, parseAndLoadSgf);
    const warmupPhaseSummary = summarizePhaseSamples(warmups);
    const phases = summarizePhaseSamples(measuredRuns);
    for (const phase of browserOnlyPhases) {
      phases[phase] = { status: 'browser-only', sampleCount: 0, medianMs: null, p90Ms: null };
    }

    const report = {
      relativePath,
      fileSizeBytes: measuredRuns[0].fileSizeBytes,
      graphWitness: expectedWitness,
      warmupCount,
      repetitionCount,
      warmups: warmups.map(run => ({ elapsedMs: run.elapsedMs, phases: run.phases })),
      warmupPhaseSummary,
      measuredRuns,
      phaseSummary: phases,
      allocationProfile,
    };
    reports.push(report);

    console.log(
      `  bytes=${report.fileSizeBytes} parsedAST=${expectedWitness.parsedAstNodeCount}` +
      ` engineNodes=${expectedWitness.engineNodeCount} branches=${expectedWitness.branchingNodeCount}` +
      ` mainlineMoves=${expectedWitness.mainLineMoveCount} checksum=${expectedWitness.structuralChecksum}`,
    );
    for (const [phase, summary] of Object.entries(phases)) {
      if (summary.status === 'browser-only' || summary.sampleCount === 0) continue;
      console.log(
        `  ${phase.padEnd(34)} median=${summary.medianMs?.toFixed(3) ?? 'n/a'}ms` +
        ` p90=${summary.p90Ms?.toFixed(3) ?? 'n/a'}ms`,
      );
    }
  }

  const report = {
    schemaVersion: 1,
    benchmark: 'issue-733-sgf-load',
    generatedAt: new Date().toISOString(),
    fixtureRoot: relative(process.cwd(), fixtureRoot).split(sep).join('/'),
    warmupCount,
    repetitionCount,
    runtime: {
      node: process.versions.node,
      v8: process.versions.v8,
      platform: process.platform,
      architecture: process.arch,
      cpuCount: globalThis.navigator?.hardwareConcurrency ?? null,
    },
    phaseApplicability: {
      browserOnly: browserOnlyPhases,
      meaning: 'Browser-only phases are explicitly marked; they are not inferred from Node timings.',
    },
    files: reports,
  };

  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log(`[sgf-load] wrote JSON report: ${outputPath}`);
} catch (error) {
  console.error(`[sgf-load] FAILED: ${errorToMessage(error)}`);
  process.exitCode = 1;
} finally {
  if (vite) await vite.close();
}
