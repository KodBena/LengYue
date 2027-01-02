#!/usr/bin/env node
/**
 * Reproduce one first entry into one hidden SGF variation in the real SPA.
 *
 * The driver may live in a stable runner worktree. --url addresses the
 * candidate checkout's Vite server; --repo-root records that checkout's Git
 * identity. --branch-path fixes the same mainline fork across revisions.
 *
 * The measured interval starts after app/SGF startup and after positioning the
 * cursor so that one ArrowRight-style navigateVariation(1) selects the target.
 * It ends after Vue has rendered the newly revealed branch. Browser startup,
 * app startup, SGF parsing and initial tree rendering are excluded.
 *
 * Branch paths are zero-based child indices from the SGF root. All indices
 * except the last are 0 (mainline); the last must be 1 (first variation).
 * Example: 0.0.1 means the first variation at the fork two mainline edges
 * below the root. Without a path, choose the mainline variation with the
 * longest mainline continuation (ties: shallowest fork).
 *
 * Exit codes: 0 = below --threshold-ms; 1 = at/above threshold or ordinary
 * failure; 125 = unmeasurable candidate when --bisect is supplied.
 *
 * License: Public Domain (The Unlicense).
 */
import { chromium } from 'playwright-core';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createOwnedBenchmarkBrowserSession } from './perf-browser-session.ts';

const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const defaultRepoRoot = resolve(frontendRoot, '..');
const args = process.argv.slice(2);

function flag(name) { return args.includes('--' + name); }
function option(name, fallback) {
  const index = args.indexOf('--' + name);
  if (index < 0) return fallback;
  const value = args[index + 1];
  if (value === undefined || value.startsWith('--')) throw new TypeError('--' + name + ' requires a value.');
  return value;
}
function positive(name, fallback) {
  const raw = option(name, String(fallback));
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) throw new RangeError('--' + name + ' must be positive and finite.');
  return value;
}
function branchPath(raw) {
  if (raw === undefined) return null;
  const values = raw.split('.').map(Number);
  if (values.some(value => !Number.isSafeInteger(value) || value < 0) || values.at(-1) !== 1) {
    throw new TypeError('--branch-path must be mainline child indices followed by child index 1.');
  }
  if (values.slice(0, -1).some(value => value !== 0)) {
    throw new TypeError('--branch-path must follow the mainline (all preceding indices are 0).');
  }
  return values;
}
function git(args, cwd) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch { return null; }
}
function usage() {
  console.log('node scripts/perf-787-first-visit.mjs --sgf FILE [options]');
  console.log('  --url URL                 Candidate Vite server (default http://localhost:5173)');
  console.log('  --repo-root DIR           Candidate checkout for Git provenance (default script checkout)');
  console.log('  --branch-path 0.0.1       Fixed mainline fork path; last index is first variation');
  console.log('  --connect CDP_URL         Reuse an existing Chromium over CDP');
  console.log('  --executable PATH         Chromium executable (default /usr/bin/google-chrome)');
  console.log('  --headless                Run without a visible window (default is headed)');
  console.log('  --threshold-ms N          Exit 1 at/above N ms, otherwise exit 0');
  console.log('  --bisect                  Use exit 125 for an unmeasurable revision; requires threshold');
  console.log('  --timeout-ms N            Readiness timeout (default 60000)');
  console.log('  --json-out FILE           JSON report (default ~/w/capture_output/787/...)');
}
if (flag('help') || flag('h')) { usage(); process.exit(0); }

const sgfArg = option('sgf', undefined);
if (sgfArg === undefined) { usage(); process.exit(2); }
const sgfPath = resolve(process.cwd(), sgfArg);
const repoRoot = resolve(option('repo-root', defaultRepoRoot));
const url = option('url', 'http://localhost:5173');
const connectUrl = option('connect', undefined);
const executablePath = resolve(option('executable', '/usr/bin/google-chrome'));
const timeoutMs = positive('timeout-ms', 60_000);
const thresholdArg = option('threshold-ms', undefined);
const thresholdMs = thresholdArg === undefined ? null : positive('threshold-ms', 1);
const requestedPath = branchPath(option('branch-path', undefined));
if (flag('bisect') && thresholdMs === null) {
  console.error('--bisect requires --threshold-ms.');
  process.exit(2);
}
const headed = !flag('headless');
const defaultOutput = resolve(homedir(), 'w', 'capture_output', '787',
  'first-visit-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json');
const outputPath = resolve(option('json-out', defaultOutput));

const source = {
  repositoryRoot: repoRoot,
  branch: git(['branch', '--show-current'], repoRoot),
  commit: git(['rev-parse', 'HEAD'], repoRoot),
  dirtyFrontend: (() => {
    const status = git(['status', '--porcelain', '--', 'frontend'], repoRoot);
    return status === null ? null : status.length > 0;
  })(),
};
let sgf;
try {
  sgf = await readFile(sgfPath, 'utf8');
  if (sgf.trim().length === 0) throw new Error('SGF file is empty.');
} catch (error) {
  console.error('[perf-787] Cannot read SGF: ' + String(error));
  process.exit(flag('bisect') ? 125 : 1);
}
const fixture = {
  path: sgfPath,
  bytes: Buffer.byteLength(sgf, 'utf8'),
  sha256: createHash('sha256').update(sgf).digest('hex'),
  gitBlobSha: git(['hash-object', sgfPath], repoRoot),
};

let browser;
let session;
let report;
let pageErrors = [];
let failure;
try {
  browser = connectUrl
    ? await chromium.connectOverCDP(connectUrl)
    : await chromium.launch({ executablePath, headless: !headed });
  const browserVersion = browser.version();
  session = await createOwnedBenchmarkBrowserSession(browser, { workspaceWrites: 'blocked' });
  const page = await session.context.newPage();
  page.on('pageerror', error => pageErrors.push(String(error)));
  await page.goto(url, { waitUntil: 'load', timeout: timeoutMs });
  await page.waitForFunction(() => {
    const currentStore = window.store;
    const ready = Boolean(currentStore) &&
      (!currentStore.workspaceLoadState || currentStore.workspaceLoadState.kind === 'loaded');
    return ready && Boolean(document.querySelector('.tree-svg'));
  }, null, { timeout: timeoutMs });

  report = await page.evaluate(async ({ sgfText, path, budget }) => {
    const started = performance.now();
    const samples = new Map();
    const active = new Map();
    const add = (phase, duration) => {
      const values = samples.get(phase) ?? [];
      values.push(duration);
      samples.set(phase, values);
    };
    const observer = {
      measure(phase, operation) {
        const before = performance.now();
        try { return operation(); }
        finally { add(phase, performance.now() - before); }
      },
      async measureAsync(phase, operation) {
        const before = performance.now();
        active.set(phase, (active.get(phase) ?? 0) + 1);
        try { return await operation(); }
        finally {
          add(phase, performance.now() - before);
          active.set(phase, Math.max(0, (active.get(phase) ?? 1) - 1));
        }
      },
    };
    const frame = () => new Promise(resolveFrame => requestAnimationFrame(resolveFrame));
    const settle = async () => { await Promise.resolve(); await frame(); await frame(); };
    const waitUntil = async (test, label) => {
      const deadline = performance.now() + budget;
      while (performance.now() < deadline) {
        if (test()) return;
        await frame();
      }
      throw new Error('Timed out waiting for ' + label + '.');
    };
    const quiesce = async (quietMs = 250) => {
      const deadline = performance.now() + budget;
      let count = [...samples.values()].reduce((sum, values) => sum + values.length, 0);
      let quietSince = performance.now();
      while (performance.now() < deadline) {
        await new Promise(resolveTimer => window.setTimeout(resolveTimer, 20));
        const nextCount = [...samples.values()].reduce((sum, values) => sum + values.length, 0);
        const inFlight = [...active.values()].some(value => value > 0);
        const now = performance.now();
        if (nextCount !== count || inFlight) quietSince = now;
        count = nextCount;
        if (!inFlight && now - quietSince >= quietMs) return;
      }
      throw new Error('Timed out waiting for asynchronous TreeWidget work to settle.');
    };

    const storeModule = await import('/src/store/index.ts');
    const boardFactory = await import('/src/store/board-factory.ts');
    const loader = await import('/src/composables/sgf/loadIntoBoard.ts');
    const navigator = await import('/src/engine/navigator.ts');
    const registry = await import('/src/composables/perf/treeLayoutObserverRegistry.ts').catch(() => null);
    const api = {
      addBoard: storeModule.addBoard,
      closeBoard: storeModule.closeBoard,
      mutateBoard: storeModule.mutateBoard,
      createInitialBoard: boardFactory.createInitialBoard,
      loadSgfIntoBoard: loader.loadSgfIntoBoard,
      navigateTo: navigator.navigateTo,
      navigateVariation: navigator.navigateVariation,
    };
    for (const [name, value] of Object.entries(api)) {
      if (typeof value !== 'function') throw new Error('Candidate lacks required API: ' + name + '.');
    }
    const treeViewport = () => document.querySelector('.tree-svg');
    if (!treeViewport()) throw new Error('No active TreeWidget is mounted.');

    let boardId;
    let registered = false;
    try {
      const board = api.createInitialBoard();
      boardId = board.id;
      if (registry && typeof registry.registerTreeLayoutObserver === 'function') {
        registry.registerTreeLayoutObserver(boardId, observer);
        registered = true;
      }
      api.addBoard(board);
      api.loadSgfIntoBoard(boardId, sgfText);
      const getBoard = () => storeModule.store.boards.find(candidate => candidate.id === boardId);
      const loaded = getBoard();
      if (!loaded) throw new Error('Temporary board disappeared during SGF load.');
      // The loader leaves the cursor on the SGF active line. Return to root in
      // this same synchronous turn, before Vue can process that path and reveal it.
      api.mutateBoard(boardId, draft => api.navigateTo(draft, draft.rootNodeId));

      const countNodes = () => {
        const svg = document.querySelector('.tree-svg');
        if (!svg) return 0;
        const witnesses = svg.querySelectorAll('[data-tree-node-id]').length;
        return witnesses || svg.querySelectorAll('.node-circle').length;
      };
      const hasNode = nodeId => {
        const svg = document.querySelector('.tree-svg');
        if (!svg) return false;
        const nodes = [...svg.querySelectorAll('[data-tree-node-id]')];
        return nodes.length === 0 ? null : nodes.some(el => el.getAttribute('data-tree-node-id') === nodeId);
      };
      const node = (state, id) => {
        const value = state.nodes[id];
        if (!value) throw new Error('Missing SGF node ' + id + '.');
        return value;
      };
      const mainline = state => {
        const result = [];
        const seen = new Set();
        let id = state.rootNodeId;
        for (;;) {
          if (seen.has(id)) throw new Error('Cycle on mainline at ' + id + '.');
          seen.add(id);
          result.push(id);
          const next = node(state, id).children[0];
          if (next === undefined) return result;
          id = next;
        }
      };
      const state = getBoard();
      if (!state) throw new Error('Temporary board disappeared after SGF load.');
      const line = mainline(state);
      const continuationMemo = new Map();
      const continuationLength = (state, start) => {
        const known = continuationMemo.get(start);
        if (known !== undefined) return known;
        const path = [];
        const seen = new Set();
        let id = start;
        let length = 0;
        for (;;) {
          const cached = continuationMemo.get(id);
          if (cached !== undefined) { length = cached; break; }
          if (seen.has(id)) throw new Error('Cycle in variation mainline at ' + id + '.');
          seen.add(id);
          path.push(id);
          const next = node(state, id).children[0];
          if (next === undefined) break;
          id = next;
        }
        for (let index = path.length - 1; index >= 0; index -= 1) {
          continuationMemo.set(path[index], ++length);
        }
        return continuationMemo.get(start);
      };
      const mainlineChildAfterFork = (line, depth) => {
        // navigateVariation searches from currentNodeId's PARENT, so the
        // cursor must be on the fork's mainline child. Starting deeper could
        // select a nearer nested fork instead of the fork under test.
        const id = line[depth + 1];
        if (id === undefined) {
          throw new Error('Selected fork has no mainline child.');
        }
        return id;
      };
      const select = (state, line) => {
        if (path !== null) {
          let forkId = state.rootNodeId;
          for (let index = 0; index < path.length - 1; index += 1) {
            const next = node(state, forkId).children[0];
            if (next === undefined) throw new Error('Branch path has no mainline child at depth ' + index + '.');
            forkId = next;
          }
          const depth = path.length - 1;
          const targetId = node(state, forkId).children[1];
          if (targetId === undefined || line[depth] !== forkId) {
            throw new Error('Branch path does not identify a present first variation on the mainline.');
          }
          return {
            path: path.join('.'), depth, variationIndex: 1, forkId, targetId,
            cursorId: mainlineChildAfterFork(line, depth),
            continuationNodes: continuationLength(state, targetId),
            targetMove: node(state, targetId).move ?? null,
            selection: 'explicit',
          };
        }
        let best = null;
        for (let depth = 0; depth < line.length; depth += 1) {
          const forkId = line[depth];
          const targetId = node(state, forkId).children[1];
          if (targetId === undefined) continue;
          const candidate = {
            path: [...Array(depth).fill(0), 1].join('.'),
            depth, variationIndex: 1, forkId, targetId,
            cursorId: mainlineChildAfterFork(line, depth),
            continuationNodes: continuationLength(state, targetId),
            targetMove: node(state, targetId).move ?? null,
            selection: 'longest-mainline-continuation',
          };
          if (best === null || candidate.continuationNodes > best.continuationNodes ||
              (candidate.continuationNodes === best.continuationNodes && candidate.depth < best.depth)) best = candidate;
        }
        if (best === null) throw new Error('SGF has no variation edge on its mainline.');
        return best;
      };

      await waitUntil(() => {
        const active = storeModule.store.boards[storeModule.store.activeBoardIndex];
        return active?.id === boardId && treeViewport() !== null;
      }, 'the temporary board becoming the active TreeWidget owner');
      await settle();
      await waitUntil(() => {
        const svg = treeViewport();
        if (!svg || !svg.querySelector('.node-circle')) return false;
        const witnesses = [...svg.querySelectorAll('[data-tree-node-id]')];
        if (witnesses.length > 0) {
          return witnesses.some(el => el.getAttribute('data-tree-node-id') === loaded.rootNodeId);
        }
        // Older revisions lack the node-id witness. At a root cursor, the
        // visible tree is exactly the mainline, so its node count is a
        // structural readiness witness rather than a stale-SVG identity guess.
        return svg.querySelectorAll('.node-circle').length === line.length;
      }, 'the temporary board root appearing in the TreeWidget');
      const branch = select(state, line);
      api.mutateBoard(boardId, draft => api.navigateTo(draft, branch.cursorId));
      await settle();
      await quiesce();

      const beforeCount = countNodes();
      const targetBefore = hasNode(branch.targetId);
      if (targetBefore === true) throw new Error('Selected branch is already rendered; choose another path.');
      const phaseOffset = Object.fromEntries([...samples.entries()].map(([key, values]) => [key, values.length]));
      const measureCount = performance.getEntriesByType('measure').length;
      const longTasks = [];
      let longTaskObserver;
      if (PerformanceObserver.supportedEntryTypes?.includes('longtask')) {
        longTaskObserver = new PerformanceObserver(list => {
          for (const entry of list.getEntries()) longTasks.push({ startTime: entry.startTime, durationMs: entry.duration });
        });
        longTaskObserver.observe({ type: 'longtask', buffered: false });
      }

      const firstStart = performance.now();
      const dispatchStart = performance.now();
      let firstOutcome;
      api.mutateBoard(boardId, draft => { firstOutcome = api.navigateVariation(draft, 1); });
      const dispatchMs = performance.now() - dispatchStart;
      if (firstOutcome && !firstOutcome.ok) throw new Error('navigateVariation refused: ' + firstOutcome.reason + '.');
      await settle();
      await waitUntil(() => countNodes() > beforeCount, 'first-visit variation nodes to render');
      const elapsedMs = performance.now() - firstStart;
      const afterCount = countNodes();
      const targetAfter = hasNode(branch.targetId);
      longTaskObserver?.disconnect();
      if (targetAfter === false) throw new Error('Selected branch head did not render.');

      // The synchronous interaction timer has stopped. Hash-fill is measured
      // separately through the same observer and is allowed to quiesce here.
      await quiesce();
      const vueMeasures = performance.getEntriesByType('measure').slice(measureCount)
        .filter(entry => /TreeWidget/i.test(entry.name))
        .map(entry => ({ name: entry.name, durationMs: entry.duration, startTime: entry.startTime }));
      const firstSamples = Object.fromEntries([...samples.entries()].map(([key, values]) =>
        [key, values.slice(phaseOffset[key] ?? 0)]));
      const firstVisit = {
        dispatchMs, elapsedMs, postDispatchSettleMs: Math.max(0, elapsedMs - dispatchMs),
        renderedNodesBefore: beforeCount, renderedNodesAfter: afterCount,
        renderedNodeDelta: afterCount - beforeCount,
        targetRenderedBefore: targetBefore, targetRenderedAfter: targetAfter,
        layoutPhasesMs: firstSamples, treeWidgetMeasures: vueMeasures, longTasks,
      };

      api.mutateBoard(boardId, draft => api.navigateTo(draft, branch.cursorId));
      await settle();
      const warmOffset = Object.fromEntries([...samples.entries()].map(([key, values]) => [key, values.length]));
      const warmStart = performance.now();
      const warmDispatchStart = performance.now();
      let warmOutcome;
      api.mutateBoard(boardId, draft => { warmOutcome = api.navigateVariation(draft, 1); });
      const warmDispatchMs = performance.now() - warmDispatchStart;
      if (warmOutcome && !warmOutcome.ok) throw new Error('Warm navigateVariation refused: ' + warmOutcome.reason + '.');
      await settle();
      const warmElapsedMs = performance.now() - warmStart;
      await quiesce();
      const warmSamples = Object.fromEntries([...samples.entries()].map(([key, values]) =>
        [key, values.slice(warmOffset[key] ?? 0)]));
      return {
        schemaVersion: 1, scenario: 'issue-787-first-visit', generatedAt: new Date().toISOString(),
        environment: {
          userAgent: navigator.userAgent, platform: navigator.platform,
          viewport: { width: innerWidth, height: innerHeight }, deviceScaleFactor: devicePixelRatio,
        },
        fixture: { engineNodeCount: Object.keys(state.nodes).length, mainlineNodeCount: line.length, rootNodeId: state.rootNodeId },
        selection: {
          path: branch.path, method: branch.selection, forkDepth: branch.depth,
          variationIndex: branch.variationIndex, forkNodeId: branch.forkId, targetNodeId: branch.targetId,
          cursorStartNodeId: branch.cursorId, cursorStartMainlineIndex: line.indexOf(branch.cursorId),
          branchMainlineContinuationNodes: branch.continuationNodes, targetMove: branch.targetMove,
          forkChildCount: node(state, branch.forkId).children.length,
        },
        instrumentation: {
          layoutObserverAvailable: Boolean(registry && registry.registerTreeLayoutObserver),
          nodeIdentityWitnessAvailable: targetBefore !== null,
        },
        firstVisit,
        warmRevisit: {
          dispatchMs: warmDispatchMs, elapsedMs: warmElapsedMs,
          postDispatchSettleMs: Math.max(0, warmElapsedMs - warmDispatchMs), layoutPhasesMs: warmSamples,
        },
        sampleCounts: Object.fromEntries([...samples.entries()].map(([key, values]) => [key, values.length])),
      };
    } finally {
      if (registered && registry && typeof registry.unregisterTreeLayoutObserver === 'function') {
        registry.unregisterTreeLayoutObserver(boardId, observer);
      }
      if (boardId !== undefined) api.closeBoard(boardId);
    }
  }, { sgfText: sgf, path: requestedPath, budget: timeoutMs });

  report.source = source;
  report.fixture = { ...report.fixture, ...fixture };
  report.browser = {
    name: 'chromium', version: browserVersion,
    launchedHeaded: connectUrl ? null : headed, connectedOverCdp: connectUrl !== undefined, url,
  };
  report.pageErrors = pageErrors;
} catch (error) {
  failure = error;
} finally {
  if (session) await session.close().catch(() => undefined);
  if (browser) await browser.close().catch(() => undefined);
}
if (failure !== undefined) {
  console.error('[perf-787] REPRODUCER FAILED: ' + String(failure));
  process.exit(flag('bisect') ? 125 : 1);
}
report.threshold = thresholdMs === null
  ? { enabled: false, classification: 'not-requested', exitCode: 0 }
  : {
      enabled: true, milliseconds: thresholdMs,
      classification: report.firstVisit.elapsedMs >= thresholdMs ? 'bad' : 'good',
      exitCode: report.firstVisit.elapsedMs >= thresholdMs ? 1 : 0,
    };
await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
console.log('[perf-787] source=' + (source.commit ?? 'unavailable') + ' fixtureSha256=' + fixture.sha256);
console.log('[perf-787] branchPath=' + report.selection.path + ' forkDepth=' + report.selection.forkDepth);
console.log('[perf-787] firstVisit=' + report.firstVisit.elapsedMs.toFixed(2) + 'ms dispatch=' + report.firstVisit.dispatchMs.toFixed(2) + 'ms nodes=' + report.firstVisit.renderedNodesBefore + '->' + report.firstVisit.renderedNodesAfter);
console.log('[perf-787] warmRevisit=' + report.warmRevisit.elapsedMs.toFixed(2) + 'ms dispatch=' + report.warmRevisit.dispatchMs.toFixed(2) + 'ms');
for (const [phase, values] of Object.entries(report.firstVisit.layoutPhasesMs)) {
  console.log('[perf-787] phase=' + phase + ' samples=' + values.map(value => value.toFixed(3)).join(',') + 'ms');
}
console.log('[perf-787] report=' + outputPath);
if (pageErrors.length) console.error('[perf-787] page errors: ' + pageErrors.join(' | '));
if (thresholdMs !== null && report.firstVisit.elapsedMs >= thresholdMs) process.exitCode = 1;
