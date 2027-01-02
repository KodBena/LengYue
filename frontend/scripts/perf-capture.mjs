#!/usr/bin/env node
/**
 * frontend/scripts/perf-capture.mjs
 *
 * Drive a pluggable performance scenario in a real Chromium and capture a
 * Chrome DevTools performance trace via CDP (the "CDP via Playwright" path,
 * not raw CDP). Launches the system Chromium through playwright-core, loads
 * the running dev build, invokes `window.__perfScenario.run(name, cfg)`,
 * and records a trace carrying the ADR-0009 signals — per-component
 * `<C> render` / `<C> patch` user-timing marks (Vue's `app.config.
 * performance`), plus the `scenario:*` / `autonav:*` / `popover:*` harness
 * marks. The trace is written under ~/w/vdc/chromium_profiles/ (space;
 * overrides ADR-0009's ~/perf-profiles/) for analysis by
 * `scripts/perf-trace-parse.mjs` or Chrome DevTools.
 *
 * Prerequisites (the harness measures the REAL app, so the stack must be up):
 *   - `npm run dev` serving the dev build (DEV gate installs
 *     `window.__perfScenario`); default URL http://localhost:5173.
 *   - For nav-range / full-stress: the SPA connected to a proxy (the
 *     SELECTOR stack), so the streaming range analysis actually runs.
 *
 * Usage:
 *   node scripts/perf-capture.mjs <scenario> [--url U] [--out DIR]
 *        [--visits N] [--model SUBSTR] [--proxy-url WS] [--adapt] [--sgf FILE]
 *        [--popover-target queue|sliders] [--headed] [--connect CDP_URL] [--executable PATH] [--persist]
 *        [--wait-engine-ms N] [--diagnostic] [--diagnostic-timeout-ms N]
 *
 * Faithfulness modes (rendering path):
 *   (default)   headless Chromium — fast, CI-friendly, but no real X11
 *               compositor / vsync; least faithful to felt latency.
 *   --headed    our own Chromium window on X11 — real paint + vsync,
 *               observable on the desktop, isolated storage.
 *   --connect http://localhost:9222
 *               attach to a Chromium YOU launched
 *               (`chromium --remote-debugging-port=9222`). The capture uses a
 *               fresh BrowserContext; existing tabs, cookies, and storage are
 *               not reused. Only the CDP connection is disconnected.
 *
 * Workspace writes through /documents/** are blocked by default in the
 * capture context. --persist explicitly allows them. Other API reads and the
 * configured engine connection remain live; this is not a closed API sandbox.
 *
 * Examples:
 *   node scripts/perf-capture.mjs nav-only
 *   node scripts/perf-capture.mjs full-stress --model b10 --visits 1000 --headed
 *   node scripts/perf-capture.mjs full-stress --model b10 --sgf ~/games/342-turn.sgf --connect http://localhost:9222
 *
 * License: Public Domain (The Unlicense)
 */
import { chromium } from 'playwright-core';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { createOwnedBenchmarkBrowserSession } from './perf-browser-session.ts';
import { createBrowserMetadata, formatBrowserMetadataRecord } from './perf-browser-metadata.ts';

// ── arg parsing (minimal; fail loud on the obvious mistakes) ──────────────────
const argv = process.argv.slice(2);
const scenario = argv[0];
if (!scenario || scenario.startsWith('--')) {
  console.error('usage: node scripts/perf-capture.mjs <scenario> [--url U] [--out DIR] [--visits N] [--model SUBSTR] [--proxy-url WS] [--adapt] [--sgf FILE] [--popover-target T] [--headed] [--connect CDP_URL] [--executable PATH] [--persist] [--wait-engine-ms N] [--cpu-profile] [--diagnostic] [--diagnostic-timeout-ms N]');
  process.exit(2);
}
function flag(name, fallback) {
  const i = argv.indexOf(`--${name}`);
  return i !== -1 && argv[i + 1] !== undefined ? argv[i + 1] : fallback;
}
const url = flag('url', 'http://localhost:5173');
const outDir = flag('out', join(homedir(), 'w', 'vdc', 'chromium_profiles'));
const headed = argv.includes('--headed');
// Attach to an already-running Chromium (launched with
// --remote-debugging-port=N) instead of launching one. Use this to capture
// in a real desktop/X11 session — the faithful "what the user observes"
// rendering path (real compositor + vsync + paint), vs the headless default.
const connectUrl = flag('connect', undefined);
const executableArgument = flag('executable', undefined);
const executablePath = executableArgument === undefined ? '/usr/bin/chromium' : resolve(executableArgument);
const persist = argv.includes('--persist');
// The analysis scenarios connect the engine themselves (ctx.connectEngine);
// this optional pre-wait is only for scenarios that assume an already-connected
// engine. Default 0 (off).
const waitEngineMs = Number(flag('wait-engine-ms', '0'));
const diagnostic = argv.includes('--diagnostic');
const diagnosticTimeoutMs = Number(flag('diagnostic-timeout-ms', '180000'));
const diagnosticPollMs = 5_000;
const diagnosticProbeTimeoutMs = 1_500;
if (diagnostic && scenario !== 'tree-filter-layout-navigation') {
  throw new Error('--diagnostic is currently defined only for tree-filter-layout-navigation.');
}
if (diagnostic && (!Number.isSafeInteger(diagnosticTimeoutMs) || diagnosticTimeoutMs <= 0)) {
  throw new Error('--diagnostic-timeout-ms must be a positive safe integer.');
}
function gitValue(args) {
  try {
    return execFileSync('git', args, {
      cwd: process.cwd(),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

function gitBlobShaFromText(content) {
  const bytes = Buffer.from(content, 'utf8');
  return createHash('sha1')
    .update(Buffer.from('blob ' + bytes.length + ' '))
    .update(Buffer.from([0]))
    .update(bytes)
    .digest('hex');
}

const cfg = {};
if (flag('visits', undefined) !== undefined) cfg.visits = Number(flag('visits'));
// close-at-scale: target board count (default 230 in the scenario). Ignored by
// the other scenarios.
if (flag('boards', undefined) !== undefined) cfg.boards = Number(flag('boards'));
if (flag('popover-target', undefined) !== undefined) cfg.popoverTarget = flag('popover-target');
if (flag('proxy-url', undefined) !== undefined) cfg.proxyUrl = flag('proxy-url');
if (flag('model', undefined) !== undefined) cfg.model = flag('model');
// Adaptive defaults OFF in the scenarios (the green-arc protocol); --adapt opts in.
if (argv.includes('--adapt')) cfg.adaptive = true;
if (diagnostic) cfg.diagnostic = true;
// Load a real SGF file as the fixture (e.g. capture a 342-turn game at its
// real depth, rather than the generated 100-move grid fixture).
const sgfPath = flag('sgf', undefined);
if (sgfPath !== undefined) cfg.sgf = await readFile(sgfPath, 'utf8');

// --cpu-profile: append the V8 sampling-profiler category so the trace carries
// `Profile` / `ProfileChunk` events (per-function self-time samples, ~1 kHz, on
// the same clock as the scenario marks so they window cleanly to a phase). Off
// by default — it inflates the trace and the standing battery doesn't need it;
// opt in when category-level timing (Scripting vs Layout) is too coarse to name
// the hot function.
const cpuProfile = argv.includes('--cpu-profile');

// magic-literal: Chrome trace categories. `blink.user_timing` is the
// load-bearing one — it carries every `performance.mark`/`measure`, i.e.
// Vue's per-component render/patch and our scenario marks. The rest mirror
// DevTools' Performance recording for frame/timeline/CPU context.
const TRACE_CATEGORIES = [
  'devtools.timeline',
  'disabled-by-default-devtools.timeline',
  'disabled-by-default-devtools.timeline.frame',
  'blink.user_timing',
  'v8.execute',
  'toplevel',
  'blink',
  'cc',
  ...(cpuProfile ? ['disabled-by-default-v8.cpu_profiler'] : []),
].join(',');

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const outPath = join(outDir, `${scenario}-${stamp}.json`);

console.log(`[perf-capture] scenario=${scenario} url=${url} ${diagnostic ? 'diagnostic=true' : `out=${outPath}`} ${connectUrl ? `connect=${connectUrl}` : `headed=${headed}`}`);

// Attach to a user-launched Chromium or launch an owned one. In either mode,
// the benchmark acquires a fresh context and never selects an ambient context.
const browser = connectUrl
  ? await chromium.connectOverCDP(connectUrl)
  : await chromium.launch({ executablePath, headless: !headed });
const browserMetadata = createBrowserMetadata('chromium', browser.version());
console.log(formatBrowserMetadataRecord(browserMetadata));

let benchmarkSession = null;
let page = null;
try {
  benchmarkSession = await createOwnedBenchmarkBrowserSession(browser, {
    workspaceWrites: persist ? 'allowed' : 'blocked',
  });
  const context = benchmarkSession.context;
  if (!persist) {
    console.log('[perf-capture] workspace-document writes blocked (--persist to allow)');
  }
  page = await context.newPage();
  const scenarioResultLines = [];
  const scenarioProgress = [];
  const pageErrors = [];
  page.on('console', (m) => {
    const message = m.text();
    if (diagnostic && message.startsWith('PERF670_NAVIGATION_PROGRESS=')) {
      const record = message.slice('PERF670_NAVIGATION_PROGRESS='.length);
      scenarioProgress.push(record);
      if (scenarioProgress.length > 8) scenarioProgress.shift();
      console.log('PERF670_CAPTURE_PROGRESS=' + record);
      return;
    }
    if (message.startsWith('PERF670_NAVIGATION_RESULT=')) {
      scenarioResultLines.push(message.slice('PERF670_NAVIGATION_RESULT='.length));
      if (diagnostic) {
        try {
          const result = JSON.parse(scenarioResultLines[scenarioResultLines.length - 1]);
          console.log('PERF670_CAPTURE_RESULT=' + JSON.stringify({
            engineNodeCount: result.fixture?.engineNodeCount ?? null,
            variationEdges: result.protocol?.totalVariationEdges ?? null,
            measuredVariationEdges: result.protocol?.measuredVariationEdges ?? null,
            variationDurationMs: result.protocol?.measuredDurationMs ?? null,
            recomputes: result.treeLayoutPhases?.pairedRecomputeCount ?? null,
            filterMedianMs: result.treeLayoutPhases?.visibleSubtreeFilter?.medianMs ?? null,
            layoutMedianMs: result.treeLayoutPhases?.treeLayout?.medianMs ?? null,
            navigationActions: result.scrolling?.actionCount ?? null,
          }));
        } catch (error) {
          console.error('[capture-diagnostic] invalid scenario result: ' + String(error));
        }
      } else {
        console.log(`  [page:${m.type()}] ${message}`);
      }
      return;
    }
    if (!diagnostic || m.type() === 'error' || m.type() === 'warning') {
      console.log(`  [page:${m.type()}] ${message}`);
    }
  });
  page.on('pageerror', (e) => {
    const message = e.message;
    pageErrors.push(message);
    if (pageErrors.length > 8) pageErrors.shift();
    console.error(`  [page:error] ${message}`);
  });

  console.log('[perf-capture] loading app…');
  await page.goto(url, { waitUntil: 'load', timeout: 30_000 });

  // The DEV gate installs window.__perfScenario at bootstrap.
  await page.waitForFunction(() => !!window.__perfScenario, null, { timeout: 30_000 });
  const scenarios = await page.evaluate(() => window.__perfScenario.list());
  if (!scenarios.includes(scenario)) {
    throw new Error(`unknown scenario "${scenario}"; available: ${scenarios.join(', ')}`);
  }

  // Wait for the cold-start bootstrap (auth → sync-hydrate → preload) to
  // settle BEFORE running the scenario. The hydrate path calls
  // resetWorkspace() (store.boards = [fresh]); if it fires after the
  // scenario creates its board, analyzeRange can't find the board. Quiet
  // network ≈ bootstrap HTTP done; best-effort (don't abort if a poll keeps
  // the network from ever going fully idle).
  await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});

  // Best-effort wait for the engine to connect (nav-range / full-stress need
  // it; nav-only does not). Log the outcome rather than aborting — the
  // scenario itself fail-louds if it tries to analyze while disconnected.
  if (waitEngineMs > 0) {
    const connected = await page
      .waitForFunction(() => window.store?.engine?.status === 'connected', null, { timeout: waitEngineMs })
      .then(() => true)
      .catch(() => false);
    console.log(`[perf-capture] engine connected: ${connected}`);
  }

  let client = null;
  let scenarioStatus = { kind: 'not-started' };
  if (diagnostic) {
    console.log('[perf-capture] diagnostic mode: trace recording disabled; output is bounded and pasteable.');
    const diagnosticRunStartedAt = Date.now();
    const scenarioPromise = page.evaluate(
      ({ name, c }) => window.__perfScenario.run(name, c),
      { name: scenario, c: cfg },
    ).then(
      () => ({ kind: 'completed' }),
      error => ({ kind: 'failed', error: error?.message ?? String(error) }),
    );
    const deadline = diagnosticRunStartedAt + diagnosticTimeoutMs;
    const watchdog = [];
    let rendererResponsive = null;
    let lastProbeError = null;
    let pendingProbe = null;
    let scenarioOutcome = null;

    while (Date.now() < deadline) {
      scenarioOutcome = await Promise.race([
        scenarioPromise,
        new Promise(resolve => setTimeout(() => resolve(null), diagnosticPollMs)),
      ]);
      if (scenarioOutcome !== null) break;

      let probeOutcome = null;
      if (pendingProbe !== null) {
        if (pendingProbe.settled) {
          probeOutcome = await pendingProbe.promise;
          pendingProbe = null;
        } else {
          // Keep one timed-out evaluation outstanding. Do not enqueue more
          // CDP evaluations behind a renderer that has stopped servicing JS.
          probeOutcome = {
            kind: 'unresponsive',
            startedAt: pendingProbe.startedAt,
          };
        }
      }

      if (probeOutcome === null) {
        const probeStartedAt = Date.now();
        const probe = page.evaluate(() => {
          const marks = performance.getEntriesByType('mark')
            .filter(entry => entry.name.startsWith('scenario:tree-filter-layout-navigation:progress:'));
          return {
            pageNow: performance.now(),
            documentReadyState: document.readyState,
            visibilityState: document.visibilityState,
            renderedTreeNodes: document.querySelectorAll('[data-tree-node-id]').length,
            progressMarks: marks.slice(-6).map(entry => entry.name),
          };
        }).then(
          value => ({ kind: 'responsive', value, startedAt: probeStartedAt }),
          error => ({ kind: 'probe-error', error: error?.message ?? String(error), startedAt: probeStartedAt }),
        );
        const probeState = {
          startedAt: probeStartedAt,
          settled: false,
          promise: null,
        };
        probeState.promise = probe.then(outcome => {
          probeState.settled = true;
          return outcome;
        });
        let probeTimer;
        const probeTimeout = new Promise(resolve => {
          probeTimer = setTimeout(
            () => resolve({ kind: 'unresponsive', startedAt: probeStartedAt }),
            diagnosticProbeTimeoutMs,
          );
        });
        probeOutcome = await Promise.race([probeState.promise, probeTimeout]);
        clearTimeout(probeTimer);
        if (probeOutcome.kind === 'unresponsive' && !probeState.settled) {
          pendingProbe = probeState;
        }
      }

      rendererResponsive = probeOutcome.kind === 'responsive';
      if (probeOutcome.kind === 'probe-error') lastProbeError = probeOutcome.error;
      const sample = {
        elapsedMs: Date.now() - diagnosticRunStartedAt,
        rendererResponsive,
        probeMs: rendererResponsive ? Date.now() - probeOutcome.startedAt : null,
        pageNowMs: rendererResponsive ? probeOutcome.value.pageNow : null,
        documentReadyState: rendererResponsive ? probeOutcome.value.documentReadyState : null,
        visibilityState: rendererResponsive ? probeOutcome.value.visibilityState : null,
        renderedTreeNodes: rendererResponsive ? probeOutcome.value.renderedTreeNodes : null,
        progressMarks: rendererResponsive ? probeOutcome.value.progressMarks : [],
        probeError: lastProbeError,
      };
      watchdog.push(sample);
      if (watchdog.length > 5) watchdog.shift();
      console.log('PERF670_CAPTURE_WATCHDOG=' + JSON.stringify(sample));
    }

    if (scenarioOutcome === null) {
      scenarioStatus = { kind: 'timed-out', timeoutMs: diagnosticTimeoutMs };
    } else {
      scenarioStatus = scenarioOutcome;
    }
    const workingTreeStatus = gitValue(['status', '--porcelain', '--untracked-files=all']);
    const summary = {
      status: scenarioStatus,
      elapsedMs: Date.now() - diagnosticRunStartedAt,
      browser: browserMetadata,
      source: {
        commitSha: gitValue(['rev-parse', 'HEAD']),
        workingTreeClean: workingTreeStatus === null ? null : workingTreeStatus === '',
        fixture: sgfPath === undefined ? null : {
          path: resolve(sgfPath),
          gitBlobSha: gitBlobShaFromText(cfg.sgf),
        },
      },
      lastProgress: scenarioProgress,
      watchdog,
      pageErrors,
    };
    console.log('PERF670_CAPTURE_DIAGNOSTIC_SUMMARY=' + JSON.stringify(summary));
    if (scenarioStatus.kind !== 'completed') {
      throw new Error(
        scenarioStatus.kind === 'timed-out'
          ? 'Diagnostic scenario exceeded --diagnostic-timeout-ms.'
          : 'Diagnostic scenario failed: ' + (scenarioStatus.error ?? scenarioStatus.kind),
      );
    }
    console.log('[perf-capture] diagnostic scenario complete.');
  } else {
    client = await context.newCDPSession(page);
    console.log('[perf-capture] starting trace…');
    await client.send('Tracing.start', {
      transferMode: 'ReturnAsStream',
      categories: TRACE_CATEGORIES,
    });

    console.log('[perf-capture] running scenario…');
    await page.evaluate(
      ({ name, c }) => window.__perfScenario.run(name, c),
      { name: scenario, c: cfg },
    );
    console.log('[perf-capture] scenario complete; ending trace…');

    // Stop tracing and drain the trace stream (robust for large traces).
    const completed = new Promise((resolve) =>
      client.once('Tracing.tracingComplete', resolve),
    );
    await client.send('Tracing.end');
    const { stream } = await completed;

    let data = '';
    for (;;) {
      const { data: chunk, eof, base64Encoded } = await client.send('IO.read', { handle: stream });
      data += base64Encoded ? Buffer.from(chunk, 'base64').toString('utf8') : chunk;
      if (eof) break;
    }
    await client.send('IO.close', { handle: stream });

    await mkdir(outDir, { recursive: true });
    await writeFile(outPath, data);
    const mb = (Buffer.byteLength(data) / (1024 * 1024)).toFixed(1);
    console.log(`[perf-capture] wrote ${mb} MB → ${outPath}`);
  }

  if (scenario === 'tree-filter-layout-navigation' && !diagnostic) {
    if (scenarioResultLines.length !== 1) {
      throw new Error(
        'Expected exactly one PERF670_NAVIGATION_RESULT console record; observed ' +
        scenarioResultLines.length + '.',
      );
    }
    let scenarioResult;
    try {
      scenarioResult = JSON.parse(scenarioResultLines[0]);
    } catch (error) {
      throw new Error('PERF670_NAVIGATION_RESULT was not valid JSON: ' + String(error));
    }
    const summaryPath = outPath.endsWith('.json') ? outPath.slice(0, -5) + '.summary.json' : outPath + '.summary.json';
    const summary = {
      schemaVersion: 1,
      capturedAt: new Date().toISOString(),
      source: {
        commitSha: gitValue(['rev-parse', 'HEAD']),
        workingTreeClean: (gitValue(['status', '--porcelain', '--untracked-files=all']) ?? null) === '',
        fixture: sgfPath === undefined ? null : {
          path: resolve(sgfPath),
          gitBlobSha: gitBlobShaFromText(cfg.sgf),
        },
      },
      browser: browserMetadata,
      tracePath: outPath,
      result: scenarioResult,
    };
    await writeFile(summaryPath, JSON.stringify(summary, null, 2) + '\n', 'utf8');
    console.log(`[perf-capture] wrote #670 machine-readable summary → ${summaryPath}`);
  }

  if (!diagnostic) {
    console.log(`[perf-capture] analyze: node scripts/perf-trace-parse.mjs ${outPath}`);
  }
} finally {
  // Terminate any in-flight query before tearing down: disconnect implicitly
  // terminates every query on the WS, so a heavy range analysis (e.g. 1000
  // visits × 100 turns) is not left churning on the proxy. The scenario's
  // own q.stop() already covers the success path; this is the safety net for
  // the throw path (and a graceful close vs an abrupt WS drop). Best-effort —
  // the page may be unusable after a crash.
  try {
    if (page) {
      if (diagnostic) {
        let teardownTimer;
        await Promise.race([
          page.evaluate(() => window.__perfScenario?.disconnect?.()),
          new Promise((_, reject) => {
            teardownTimer = setTimeout(
              () => reject(new Error('diagnostic teardown probe timed out')),
              diagnosticProbeTimeoutMs,
            );
          }),
        ]);
        clearTimeout(teardownTimer);
      } else {
        await page.evaluate(() => window.__perfScenario?.disconnect?.());
      }
    }
    console.log('[perf-capture] engine disconnected (queries terminated).');
  } catch (err) {
    console.warn(`[perf-capture] disconnect on teardown failed: ${err?.message ?? err}`);
  }
  // Close the exact fresh context acquired above before disconnecting CDP.
  // browser.close() only disconnects in connect mode; the user's browser stays up.
  try {
    await benchmarkSession?.close();
  } finally {
    await browser.close();
  }
}
