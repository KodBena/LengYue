#!/usr/bin/env node
/**
 * scripts/perf-capture.mjs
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
 *        [--popover-target queue|sliders] [--key-repeats N] [--key-initial-delay-ms N] [--key-repeat-hz N] [--expansion-cycles N] [--warmups N] [--repetitions N] [--api-origin URL] [--headed] [--connect CDP_URL]
 *        [--wait-engine-ms N]
 *
 * Faithfulness modes (rendering path):
 *   (default)   headless Chromium — fast, CI-friendly, but no real X11
 *               compositor / vsync; least faithful to felt latency.
 *   --headed    our own Chromium window on X11 — real paint + vsync,
 *               observable on the desktop, isolated storage.
 *   --connect http://localhost:9222
 *               attach to a Chromium YOU launched
 *               (`chromium --remote-debugging-port=9222`) — observable live.
 *               Each run creates a fresh non-persistent BrowserContext, opens
 *               its page, closes that context, then disconnects. Existing
 *               contexts, pages, storage, and the browser process stay untouched.
 *
 * Examples:
 *   node scripts/perf-capture.mjs nav-only
 *   node scripts/perf-capture.mjs full-stress --model b10 --visits 1000 --headed
 *   node scripts/perf-capture.mjs full-stress --model b10 --sgf ~/games/342-turn.sgf --connect http://localhost:9222
 *
 * License: Public Domain (The Unlicense)
 */
import { chromium } from 'playwright-core';
import { loadEnv } from 'vite';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { errorToMessage } from '../src/lib/error-message.ts';
import { inspectX11Display } from './perf-x11-display.mjs';
import {
  createIssue734Failure,
  parseIssue734FailurePayload,
} from '../src/composables/perf/issue-734/issue734Failure.ts';
import { createOwnedBenchmarkBrowserSession } from './perf-browser-session.ts';
import {
  assertIssue734ApiAuditClean,
  installIssue734BrowserIsolation,
} from './perf-browser-api.ts';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { decodeChromiumBrowserIdentity } from '../tools/issue-734-attribution/browserProvenance.ts';
import { currentCaptureHostIdentity } from './perf-capture-host.mjs';
import {
  ISSUE_745_V8_SAMPLING_INTERVAL_BYTES,
  ISSUE_745_V8_STACK_DEPTH,
  startChromiumMemoryCapture,
  stopChromiumMemoryCapture,
} from './issue-745-memory-profile.ts';

// ── arg parsing (minimal; fail loud on the obvious mistakes) ──────────────────
const argv = process.argv.slice(2);
const scenario = argv[0];
if (!scenario || scenario.startsWith('--')) {
  console.error('usage: node scripts/perf-capture.mjs <scenario> [--url U] [--out DIR] [--visits N] [--model SUBSTR] [--proxy-url WS] [--adapt] [--sgf FILE] [--popover-target T] [--api-origin URL] [--headed] [--connect CDP_URL] [--executable PATH] [--wait-engine-ms N] [--memory-profile]');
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
const executableEnvironment = process.env.CHROMIUM_EXECUTABLE;
if (connectUrl !== undefined && (executableArgument !== undefined || executableEnvironment !== undefined)) {
  throw new TypeError('--executable/CHROMIUM_EXECUTABLE cannot be combined with --connect; the connected browser owns its binary.');
}
const chromiumExecutablePath = resolve(executableArgument ?? executableEnvironment ?? '/usr/bin/chromium');
const chromiumExecutableSource = executableArgument !== undefined
  ? 'explicit-cli'
  : executableEnvironment !== undefined
    ? 'explicit-environment'
    : 'default-system';
const chromiumExecutableProvenance = connectUrl !== undefined
  ? { kind: 'cdp-attached', path: null }
  : { kind: 'launched', path: chromiumExecutablePath, source: chromiumExecutableSource };
const captureHost = currentCaptureHostIdentity();
const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const viteEnvironment = loadEnv('development', frontendRoot, '');
const apiBaseUrl = flag(
  'api-origin',
  viteEnvironment.VITE_API_BASE_URL ?? 'http://localhost:8764',
);
const issue734ScenarioName = scenario === 'keyboard-autorepeat'
  ? 'keyboard-autorepeat'
  : scenario === 'tree-expand-collapse'
    ? 'tree-expand-collapse'
    : null;
const issue734Scenario = issue734ScenarioName !== null;
const memoryProfileEnabled = argv.includes('--memory-profile');
if (memoryProfileEnabled && scenario !== 'tree-expand-collapse') {
  throw new TypeError('--memory-profile is restricted to the tree-expand-collapse workload.');
}
// The analysis scenarios connect the engine themselves (ctx.connectEngine);
// this optional pre-wait is only for scenarios that assume an already-connected
// engine. Default 0 (off).
const waitEngineMs = Number(flag('wait-engine-ms', '0'));
const cfg = {};
if (flag('visits', undefined) !== undefined) cfg.visits = Number(flag('visits'));
// close-at-scale: target board count (default 230 in the scenario). Ignored by
// the other scenarios.
if (flag('boards', undefined) !== undefined) cfg.boards = Number(flag('boards'));
if (flag('key-repeats', undefined) !== undefined) cfg.keyboardRepeats = Number(flag('key-repeats'));
if (flag('key-initial-delay-ms', undefined) !== undefined) {
  cfg.keyboardInitialDelayMs = Number(flag('key-initial-delay-ms'));
}
if (flag('key-repeat-hz', undefined) !== undefined) cfg.keyboardRepeatHz = Number(flag('key-repeat-hz'));
if (flag('expansion-cycles', undefined) !== undefined) cfg.expansionCycles = Number(flag('expansion-cycles'));
if (flag('warmups', undefined) !== undefined) cfg.warmups = Number(flag('warmups'));
if (flag('repetitions', undefined) !== undefined) cfg.repetitions = Number(flag('repetitions'));
if (flag('popover-target', undefined) !== undefined) cfg.popoverTarget = flag('popover-target');
if (flag('proxy-url', undefined) !== undefined) cfg.proxyUrl = flag('proxy-url');
if (flag('model', undefined) !== undefined) cfg.model = flag('model');
// Adaptive defaults OFF in the scenarios (the green-arc protocol); --adapt opts in.
if (argv.includes('--adapt')) cfg.adaptive = true;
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
  ...(issue734Scenario ? ['disabled-by-default-v8.gc'] : []),
  ...(cpuProfile ? ['disabled-by-default-v8.cpu_profiler'] : []),
].join(',');

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const outPath = join(outDir, `${scenario}-${stamp}.json`);
const memoryProfilePath = memoryProfileEnabled
  ? outPath.replace(/\.json$/u, '.memory.json')
  : null;

console.log(`[perf-capture] scenario=${scenario} url=${url} out=${outPath} ${connectUrl ? `connect=${connectUrl}` : `headed=${headed}`}`);

// Attach to a user-launched Chromium or launch our own. In either mode the
// session factory creates a fresh non-persistent context; a CDP connection's
// pre-existing contexts are deliberately outside this driver's capability.
let browser;
let browserVersion = null;
let browserIdentity = null;
let browserIdentityFailure = null;
let benchmarkSession = null;
let issue734ApiAudit = null;
let issue734AuditWritten = false;
let issue734CaptureFailure = null;
let issue734ScenarioFailure = null;
let issue734IsolationFailure = null;
let issue734ScenarioSummary = null;
let issue734ScenarioCompleted = false;
let issue734TraceWritten = false;
let issue734TraceBytes = 0;
let appPageLoaded = false;
let x11DisplayAttestation = null;
let pagePresentation = null;
let captureStage = 'capture-setup';
let page = null;
let client = null;
let memoryCaptureStarted = null;
let memoryCaptureResult = null;
let memoryProfileWritten = false;
let memoryProfileBytes = 0;

async function writeIssue745MemoryArtifact() {
  if (!memoryProfileEnabled || memoryProfileWritten) return;
  if (memoryCaptureResult === null || memoryProfilePath === null) {
    throw new Error('Issue #745 memory sampling completed without a profile result.');
  }
  const artifact = {
    schemaVersion: 1,
    benchmark: 'issue-745-allocation-retention',
    browser: 'chromium',
    scenario: 'tree-expand-collapse',
    scope: {
      kind: 'scenario-run',
      includes: 'fixture setup, warmups, measured repetitions, and scenario teardown',
      excludes: 'browser startup, SPA bootstrap, baseline GC, and post-run GC',
    },
    allocation: {
      kind: 'v8-sampled-allocation-estimate',
      unit: 'estimated sampled bytes',
      samplingIntervalBytes: ISSUE_745_V8_SAMPLING_INTERVAL_BYTES,
      stackDepth: ISSUE_745_V8_STACK_DEPTH,
      includesObjectsCollectedByMajorGC: true,
      includesObjectsCollectedByMinorGC: true,
      sampleOrdinalsAreNotWallClockTimestamps: true,
      summary: memoryCaptureResult.allocationSummary,
      profile: memoryCaptureResult.allocationProfile,
    },
    retainedHeap: {
      kind: 'v8-isolate-used-heap-after-forced-gc',
      unit: 'bytes',
      baseline: memoryCaptureResult.baselineHeap,
      postScenario: memoryCaptureResult.postGcHeap,
      deltaBytes: memoryCaptureResult.postGcHeapDeltaBytes,
      interpretation: 'Aggregate V8 heap usage after forced collection; not object counts or a source-attributed retained-object profile.',
    },
    profilerWindow: {
      startedAt: memoryCaptureResult.startedAt,
      stoppedAt: memoryCaptureResult.stoppedAt,
    },
  };
  const serialized = JSON.stringify(artifact, null, 2) + '\n';
  await mkdir(outDir, { recursive: true });
  await writeFile(memoryProfilePath, serialized, 'utf8');
  memoryProfileBytes = Buffer.byteLength(serialized);
  memoryProfileWritten = memoryProfileBytes > 0;
  if (!memoryProfileWritten) throw new Error('Issue #745 memory sidecar was empty after writing.');
  console.log(`[perf:#745] wrote memory evidence → ${memoryProfilePath} (${memoryProfileBytes} bytes)`);
}

async function writeIssue734IsolationAudit() {
  if (!issue734Scenario || issue734AuditWritten) return;
  const auditPath = outPath.replace(/\.json$/u, '.isolation.json');
  const failure =
    issue734ScenarioFailure ?? issue734IsolationFailure ?? issue734CaptureFailure;
  const valid =
    issue734ApiAudit !== null &&
    issue734ScenarioCompleted &&
    issue734TraceWritten &&
    issue734ScenarioFailure === null &&
    issue734IsolationFailure === null &&
    issue734CaptureFailure === null &&
    issue734ScenarioSummary !== null &&
    (!memoryProfileEnabled || memoryProfileWritten);
  await mkdir(outDir, { recursive: true });
  await writeFile(auditPath, JSON.stringify({
    schemaVersion: 6,
    benchmark: 'issue-734-browser-isolation',
    generatedAt: new Date().toISOString(),
    browser: 'chromium',
    browserMode: connectUrl !== undefined ? 'attached-cdp' : headed ? 'headed' : 'headless',
    x11Display: x11DisplayAttestation,
    pagePresentation,
    browserVersion,
    browserIdentity,
    browserIdentityFailure,
    captureHost,
    scenario: issue734ScenarioName,
    apiOrigin: issue734ApiAudit?.apiOrigin ?? null,
    appOrigin: issue734ApiAudit?.appOrigin ?? null,
    auditInstalled: issue734ApiAudit !== null,
    syntheticIdentity: 'local_user (in-memory API stub only)',
    persistentStorageClearedBeforeBootstrap: issue734ApiAudit !== null,
    realBackendRequests: 0,
    requests: issue734ApiAudit?.requests ?? [],
    webSockets: issue734ApiAudit?.webSockets ?? [],
    externalReadsRefused: issue734ApiAudit?.externalReadsRefused ?? [],
    trace: {
      path: outPath,
      exists: issue734TraceWritten,
      bytes: issue734TraceBytes,
      categories: TRACE_CATEGORIES.split(','),
    },
    memoryProfile: {
      enabled: memoryProfileEnabled,
      path: memoryProfilePath,
      written: memoryProfileWritten,
      bytes: memoryProfileBytes,
    },
    scenarioCompleted: issue734ScenarioCompleted,
    scenarioSummaryAvailable: issue734ScenarioSummary !== null,
    scenarioSummary: issue734ScenarioSummary,
    scenarioFailure: issue734ScenarioFailure,
    isolationFailure: issue734IsolationFailure,
    captureFailure: issue734CaptureFailure,
    failure,
    valid,
  }, null, 2) + '\n', 'utf8');
  issue734AuditWritten = true;
  console.log(`[perf-capture] wrote isolation audit → ${auditPath}`);
}

try {
  if (headed && connectUrl === undefined) {
    const display = inspectX11Display();
    if (display.kind === 'rejected') {
      throw new Error('Headed Chromium capture requires an attested X11 display: ' + display.reason);
    }
    x11DisplayAttestation = display.evidence;
  }
  browser = connectUrl
    ? await chromium.connectOverCDP(connectUrl)
    : await chromium.launch({
        executablePath: chromiumExecutablePath,
        headless: !headed,
        ...(headed ? { args: ['--ozone-platform=x11'] } : {}),
      });
  browserVersion = browser.version();
  try {
    const browserCdp = await browser.newBrowserCDPSession();
    try {
      const versionInfo = await browserCdp.send('Browser.getVersion');
      const decoded = decodeChromiumBrowserIdentity(versionInfo, chromiumExecutableProvenance);
      if (decoded.kind === 'admitted') {
        browserIdentity = decoded.identity;
      } else {
        browserIdentityFailure = decoded.reason;
      }
    } finally {
      await browserCdp.detach();
    }
  } catch (error) {
    browserIdentityFailure = 'could not establish browser identity through CDP: ' + errorToMessage(error);
  }
  if (browserIdentity !== null) {
    console.log('[perf-capture] browser identity=' + browserIdentity.product.rawProduct +
      '; executable=' + (browserIdentity.executable.path ?? 'attached binary path unknown'));
  } else {
    console.warn('[perf-capture] browser product attribution unavailable: ' + browserIdentityFailure);
  }
  benchmarkSession = await createOwnedBenchmarkBrowserSession(browser);
  const context = benchmarkSession.context;
  if (issue734Scenario) {
    issue734ApiAudit = await installIssue734BrowserIsolation(context, url, apiBaseUrl);
  }
  page = await context.newPage();
  // Bring only the fresh benchmark page forward. The context is session-owned,
  // so this does not change focus or state inside any pre-existing user tab.
  await page.bringToFront();
  page.on('console', (m) => console.log(`  [page:${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => console.error(`  [page:error] ${e.message}`));

  console.log('[perf-capture] loading app…');
  await page.goto(url, { waitUntil: 'load', timeout: 30_000 });
  appPageLoaded = true;
  pagePresentation = await page.evaluate(() => ({
    visibilityState: document.visibilityState,
    outerWidth: window.outerWidth,
    outerHeight: window.outerHeight,
    screenWidth: window.screen.width,
    screenHeight: window.screen.height,
  }));
  if (headed && connectUrl === undefined && (
    pagePresentation.visibilityState !== 'visible' ||
    pagePresentation.outerWidth <= 0 ||
    pagePresentation.outerHeight <= 0 ||
    pagePresentation.screenWidth <= 0 ||
    pagePresentation.screenHeight <= 0
  )) {
    throw new Error('Headed Chromium page did not expose a visible, non-zero X11 window/screen witness.');
  }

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

  // Issue #734 uses the real window keyboard listener and mounted TreeWidget.
  // Wait for the workspace hydration gate explicitly; network-idle alone is
  // not proof that the keyboard registry is active or the render tree exists.
  if (scenario === 'keyboard-autorepeat' || scenario === 'tree-expand-collapse') {
    await page.waitForFunction(
      () => window.store?.workspaceLoadState?.kind === 'loaded',
      null,
      { timeout: 30_000 },
    );
  }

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

  client = await context.newCDPSession(page);
  console.log('[perf-capture] starting trace…');
  await client.send('Tracing.start', {
    transferMode: 'ReturnAsStream',
    categories: TRACE_CATEGORIES,
  });
  if (memoryProfileEnabled) {
    memoryCaptureStarted = await startChromiumMemoryCapture(client);
  }

  console.log('[perf-capture] running scenario…');
  captureStage = 'scenario';
  try {
    await page.evaluate(
      ({ name, c }) => window.__perfScenario.run(name, c),
      { name: scenario, c: cfg },
    );
    if (memoryProfileEnabled && memoryCaptureStarted !== null && client !== null) {
      memoryCaptureResult = await stopChromiumMemoryCapture(client, memoryCaptureStarted);
      memoryCaptureStarted = null;
      await writeIssue745MemoryArtifact();
    }
    if (issue734Scenario) {
      issue734ScenarioCompleted = true;
      const summaryMarkName = issue734ScenarioName === 'keyboard-autorepeat'
        ? 'scenario:keyboard-autorepeat:keyboard-summary'
        : 'scenario:tree-expand-collapse:tree-expansion-summary';
      try {
        issue734ScenarioSummary = await page.evaluate(markName => {
          const entries = performance.getEntriesByName(markName, 'mark');
          const detail = entries[entries.length - 1]?.detail;
          return typeof detail === 'object' && detail !== null && !Array.isArray(detail)
            ? detail
            : null;
        }, summaryMarkName);
      } catch {
        issue734ScenarioSummary = null;
      }
      if (issue734ScenarioSummary === null && issue734ScenarioName !== null) {
        issue734CaptureFailure = createIssue734Failure(
          issue734ScenarioName,
          'capture-finalization',
          `Completed ${scenario} without its required structured User Timing summary mark (${summaryMarkName}).`,
          'MissingScenarioSummary',
        );
        console.error(`[perf:capture] capture invalid: ${issue734CaptureFailure.message}`);
      }
    }
  } catch (error) {
    if (issue734ScenarioName !== null) {
      let rawFailure = null;
      try {
        rawFailure = await page.evaluate(() => window.__issue734LastFailure ?? null);
      } catch {
        rawFailure = null;
      }
      issue734ScenarioFailure = parseIssue734FailurePayload(rawFailure, issue734ScenarioName) ??
        createIssue734Failure(
          issue734ScenarioName,
          'scenario-execution',
          errorToMessage(error),
          error instanceof Error ? error.name : 'NonErrorThrown',
        );
    }
    throw error;
  }
  captureStage = 'trace-finalization';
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
  issue734TraceWritten = issue734Scenario;
  issue734TraceBytes = Buffer.byteLength(data);
  const mb = (issue734TraceBytes / (1024 * 1024)).toFixed(1);
  console.log(`[perf-capture] wrote ${mb} MB → ${outPath}`);
  console.log(`[perf-capture] analyze: node scripts/perf-trace-parse.mjs ${outPath}`);
} catch (error) {
  if (issue734ScenarioName !== null) {
    if (issue734ScenarioFailure === null) {
      const kind = captureStage === 'trace-finalization' ? 'capture-finalization' : 'capture-setup';
      issue734CaptureFailure = createIssue734Failure(
        issue734ScenarioName,
        kind,
        errorToMessage(error),
        error instanceof Error ? error.name : 'NonErrorThrown',
      );
    }
  } else {
    issue734CaptureFailure = errorToMessage(error);
  }
  throw error;
} finally {
  if (memoryProfileEnabled && memoryCaptureStarted !== null && client !== null) {
    try {
      memoryCaptureResult = await stopChromiumMemoryCapture(client, memoryCaptureStarted);
      memoryCaptureStarted = null;
      await writeIssue745MemoryArtifact();
    } catch (error) {
      issue734CaptureFailure ??= createIssue734Failure(
        'tree-expand-collapse',
        'capture-finalization',
        'Issue #745 memory profiler finalization failed: ' + errorToMessage(error),
        error instanceof Error ? error.name : 'NonErrorThrown',
      );
    }
  }
  // Terminate any in-flight query before tearing down: disconnect implicitly
  // terminates every query on the WS, so a heavy range analysis (e.g. 1000
  // visits × 100 turns) is not left churning on the proxy. The scenario's
  // own q.stop() already covers the success path; this is the safety net for
  // the throw path (and a graceful close vs an abrupt WS drop). Best-effort —
  // the page may be unusable after a crash.
  try {
    if (page) await page.evaluate(() => window.__perfScenario?.disconnect?.());
    console.log('[perf-capture] engine disconnected (queries terminated).');
  } catch (err) {
    console.warn(`[perf-capture] disconnect on teardown failed: ${errorToMessage(err)}`);
  }
  // Close the exact isolated context acquired above before evaluating the
  // audit: route logs are final only after this owner has released the page.
  try {
    await benchmarkSession?.close();
  } catch (error) {
    if (issue734CaptureFailure === null && issue734ScenarioName !== null) {
      issue734CaptureFailure = createIssue734Failure(
        issue734ScenarioName,
        'capture-finalization',
        `benchmark BrowserContext close failed: ${errorToMessage(error)}`,
        error instanceof Error ? error.name : 'NonErrorThrown',
      );
    }
  }
  try {
    await browser?.close();
  } catch (error) {
    if (issue734CaptureFailure === null && issue734ScenarioName !== null) {
      issue734CaptureFailure = createIssue734Failure(
        issue734ScenarioName,
        'capture-finalization',
        `browser close failed: ${errorToMessage(error)}`,
        error instanceof Error ? error.name : 'NonErrorThrown',
      );
    }
  }

  if (issue734ApiAudit) {
    try {
      assertIssue734ApiAuditClean(issue734ApiAudit);
    } catch (error) {
      issue734IsolationFailure = issue734ScenarioName === null
        ? errorToMessage(error)
        : createIssue734Failure(
          issue734ScenarioName,
          'isolation-audit',
          errorToMessage(error),
          error instanceof Error ? error.name : 'NonErrorThrown',
        );
    }
    try {
      await writeIssue734IsolationAudit();
    } catch (error) {
      console.error(
        `[perf-capture] failed to write isolation audit: ${errorToMessage(error)}`,
      );
      if (issue734CaptureFailure === null && issue734ScenarioName !== null) {
        issue734CaptureFailure = createIssue734Failure(
          issue734ScenarioName,
          'capture-finalization',
          `isolation sidecar write failed: ${errorToMessage(error)}`,
          error instanceof Error ? error.name : 'NonErrorThrown',
        );
      }
    }
  } else if (issue734Scenario) {
    try {
      await writeIssue734IsolationAudit();
    } catch (error) {
      issue734CaptureFailure = createIssue734Failure(
        issue734ScenarioName,
        'capture-finalization',
        `setup-failure isolation sidecar write failed: ${errorToMessage(error)}`,
        error instanceof Error ? error.name : 'NonErrorThrown',
      );
      console.error(`[perf-capture] unable to write setup-failure isolation sidecar: ${errorToMessage(error)}`);
    }
  }
}

if (issue734ScenarioName !== null) {
  const finalFailure =
    issue734ScenarioFailure ?? issue734IsolationFailure ?? issue734CaptureFailure;
  if (finalFailure !== null) {
    throw new Error(
      typeof finalFailure === 'string' ? finalFailure : finalFailure.message,
    );
  }
}
