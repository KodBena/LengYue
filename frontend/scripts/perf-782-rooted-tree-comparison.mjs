#!/usr/bin/env node
/**
 * One-command #782 rooted-tree before/after measurement.
 *
 * Owns a temporary Vite dev server and eight isolated browser captures in the
 * admitted ABBA/ABBA order. Every capture uses the shared owned-context driver,
 * which blocks workspace-document writes. Output goes to a unique directory
 * outside the repository; partial evidence and a failure manifest are retained.
 *
 * Usage:
 *   npm run perf:782:compare
 *   npm run perf:782:compare -- --headless
 *   npm run perf:782:compare -- --out "$HOME/w/capture_output/782"
 *
 * Prerequisites: Node 26, installed frontend dependencies, Chrome/Chromium,
 * Playwright-managed Firefox (`npx playwright install firefox`), a working
 * display unless --headless, and the configured backend/API. A custom Firefox
 * executable is accepted only if its Playwright handshake and exact baseline
 * version pass preflight. This command starts/stops Vite only.
 *
 * License: Public Domain (The Unlicense)
 */
import { spawn, spawnSync } from 'node:child_process';
import { access, mkdir, mkdtemp, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { errorToMessage } from '../src/lib/error-message.ts';
import { chromium, firefox } from 'playwright-core';
import {
  preflightBrowserBuild,
  selectFirefoxExecutable,
} from './perf-browser-executable.mjs';

const FRONTEND_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REPOSITORY_ROOT = resolve(FRONTEND_ROOT, '..');
const VITE_ENTRY = join(FRONTEND_ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
const BASELINE_PATH = join(FRONTEND_ROOT, 'performance', 'benchmarks', '782', 'c5-baseline.json');
const CHROMIUM_SCRIPT = join(FRONTEND_ROOT, 'scripts', 'perf-capture.mjs');
const FIREFOX_SCRIPT = join(FRONTEND_ROOT, 'scripts', 'perf-capture-firefox.mjs');
const CAPTURE_TIMEOUT_MS = 240_000;
const VITE_START_TIMEOUT_MS = 45_000;
const MAX_CAPTURE_LOG_CHARS = 8 * 1024 * 1024;
const CAPTURE_ORDER = [
  'chromium', 'firefox', 'firefox', 'chromium',
  'chromium', 'firefox', 'firefox', 'chromium',
];
const METRIC_KEYS = [
  'expandVueFlushMs',
  'expandTwoFrameMs',
  'collapseVueFlushMs',
  'collapseTwoFrameMs',
];

function parseArguments(argv) {
  const values = new Map();
  let headless = false;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--headless') {
      headless = true;
      continue;
    }
    if (argument === '--help' || argument === '-h') return { help: true };
    if (
      argument !== '--out' &&
      argument !== '--chromium-executable' &&
      argument !== '--firefox-executable'
    ) {
      throw new Error('Unknown option: ' + argument);
    }
    const value = argv[index + 1];
    if (value === undefined || value.startsWith('--')) {
      throw new Error(argument + ' requires a value.');
    }
    values.set(argument, value);
    index += 1;
  }
  return {
    help: false,
    headless,
    out: values.get('--out'),
    chromiumExecutable: values.get('--chromium-executable'),
    firefoxExecutable: values.get('--firefox-executable'),
  };
}

function usage() {
  return [
    'Usage: npm run perf:782:compare [-- --headless] [--out DIR]',
    '       [--chromium-executable PATH] [--firefox-executable PATH]',
    '',
    'Default mode is headed (1280x720). Output is written below',
    '$HOME/w/capture_output/782 in a unique run directory.',
  ].join('\n');
}

function gitValue(args) {
  const result = spawnSync('git', args, {
    cwd: REPOSITORY_ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (result.error || result.status !== 0) {
    throw new Error(
      'git ' + args.join(' ') + ' failed: ' +
      (result.error?.message ?? result.stderr.trim()),
    );
  }
  return result.stdout.trim();
}

async function requireExecutable(candidate, label) {
  if (!candidate) throw new Error(label + ' executable was not specified.');
  const resolved = resolve(candidate);
  try {
    await access(resolved, fsConstants.X_OK);
  } catch {
    throw new Error(label + ' executable is not accessible or executable: ' + resolved);
  }
  return resolved;
}

async function locateExecutable(explicit, environment, candidates, label, optionName) {
  if (explicit) return requireExecutable(explicit, label);
  if (environment) return requireExecutable(environment, label);
  for (const candidate of candidates) {
    try {
      return await requireExecutable(candidate, label);
    } catch {
      // Continue through the explicit system locations.
    }
  }
  throw new Error(
    'No ' + label + ' executable was found. Pass --' + optionName +
    '-executable PATH or set the corresponding environment variable.',
  );
}

function appendBounded(current, incoming) {
  const next = current + incoming;
  return next.length <= MAX_CAPTURE_LOG_CHARS
    ? next
    : next.slice(next.length - MAX_CAPTURE_LOG_CHARS);
}

function killProcessGroup(child, signal) {
  if (!child || child.pid === undefined) return;
  try {
    if (process.platform !== 'win32') {
      process.kill(-child.pid, signal);
    } else {
      child.kill(signal);
    }
  } catch (error) {
    if (error?.code !== 'ESRCH') throw error;
  }
}

function waitForClose(child) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise(resolveClose => child.once('close', resolveClose));
}

function delay(ms) {
  return new Promise(resolveDelay => setTimeout(resolveDelay, ms));
}

async function stopChild(child, label) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  killProcessGroup(child, 'SIGTERM');
  await Promise.race([waitForClose(child), delay(4_000)]);
  if (child.exitCode === null && child.signalCode === null) {
    killProcessGroup(child, 'SIGKILL');
    await Promise.race([waitForClose(child), delay(2_000)]);
  }
  if (child.exitCode === null && child.signalCode === null) {
    throw new Error('Could not stop owned ' + label + ' process group.');
  }
}

async function writeJsonAtomic(path, value) {
  const temporary = path + '.tmp-' + process.pid;
  try {
    await writeFile(temporary, JSON.stringify(value, null, 2) + '\n', 'utf8');
    await rename(temporary, path);
  } catch (error) {
    await unlink(temporary).catch(() => undefined);
    throw error;
  }
}

function startVite() {
  const child = spawn(
    process.execPath,
    [VITE_ENTRY, '--host', '127.0.0.1', '--port', '0', '--strictPort'],
    {
      cwd: FRONTEND_ROOT,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: process.platform !== 'win32',
    },
  );
  const server = { child, output: '' };
  child.stdout.on('data', chunk => {
    server.output = appendBounded(server.output, chunk.toString('utf8'));
  });
  child.stderr.on('data', chunk => {
    server.output = appendBounded(server.output, chunk.toString('utf8'));
  });
  return server;
}

async function waitForVite(server) {
  const deadline = Date.now() + VITE_START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (server.child.exitCode !== null) {
      throw new Error(
        'Vite exited before readiness (code=' + server.child.exitCode + ').\n' +
        server.output,
      );
    }
    const match = server.output.match(/http:\/\/127\.0\.0\.1:(\d+)\//) ??
      server.output.match(/http:\/\/localhost:(\d+)\//);
    if (match?.[1]) {
      const url = 'http://127.0.0.1:' + match[1] + '/';
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(1_500) });
        if (response.ok) return url;
      } catch {
        // Vite printed its address but may not yet be accepting requests.
      }
    }
    await delay(100);
  }
  throw new Error(
    'Timed out waiting for the owned Vite server after ' + VITE_START_TIMEOUT_MS +
    ' ms.\n' + server.output,
  );
}

function parseBrowserMetadata(stdout, expectedBrowser) {
  const records = [...stdout.matchAll(/^PERF782_BROWSER_METADATA=(\{[^\r\n]*\})$/gmu)];
  if (records.length !== 1) {
    throw new Error(
      expectedBrowser + ' capture emitted ' + records.length +
      ' browser metadata records; exactly one is required.',
    );
  }
  let metadata;
  try {
    metadata = JSON.parse(records[0][1]);
  } catch (error) {
    throw new Error('Could not parse ' + expectedBrowser + ' browser metadata: ' + errorToMessage(error));
  }
  if (
    metadata?.browser !== expectedBrowser ||
    typeof metadata.version !== 'string' ||
    metadata.version.length === 0
  ) {
    throw new Error(expectedBrowser + ' capture emitted invalid browser build metadata.');
  }
  return metadata;
}

function percentile(values, fraction) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)] ?? null;
}

function validateScenarioResult(result, browser) {
  if (
    typeof result !== 'object' ||
    result === null ||
    result.schemaVersion !== 1 ||
    result.scenario !== 'tree-expand-collapse'
  ) {
    throw new Error(browser + ' emitted an unexpected rooted-tree scenario result contract.');
  }
  if (
    result.fixture?.engineNodeCount !== 9302 ||
    result.fixture?.sourceGitBlobSha !== '5df74e5b0674d8b602b77c922bbe7391162c814e' ||
    result.visibleTreeWitness?.collapsed?.visibleNodeCount !== 302 ||
    result.visibleTreeWitness?.collapsed?.visibleEdgeCount !== 301 ||
    result.visibleTreeWitness?.expanded?.visibleNodeCount !== 332 ||
    result.visibleTreeWitness?.expanded?.visibleEdgeCount !== 331
  ) {
    throw new Error(browser + ' fixture or rendered-tree witness does not match c5.');
  }
  if (
    result.workload?.warmupRepetitions !== 1 ||
    result.workload?.measuredRepetitions !== 5 ||
    result.workload?.cyclesPerRepetition !== 10 ||
    result.workload?.measuredExpandCollapseCycles !== 50
  ) {
    throw new Error(browser + ' workload counts do not match the fixed c5 protocol.');
  }
  if (
    result.environment?.viewport?.width !== 1280 ||
    result.environment?.viewport?.height !== 720
  ) {
    throw new Error(browser + ' capture viewport is not 1280x720.');
  }
  for (const phase of ['visibleSubtreeFilter', 'treeLayout']) {
    if (result.aggregate?.treeLayoutPhases?.[phase]?.combined?.sampleCount !== 100) {
      throw new Error(browser + ' ' + phase + ' phase did not yield exactly 100 measured toggle samples.');
    }
  }
  for (const key of METRIC_KEYS) {
    const metric = result.aggregate?.[key];
    if (
      typeof metric?.median !== 'number' ||
      !Number.isFinite(metric.median) ||
      typeof metric?.p90 !== 'number' ||
      !Number.isFinite(metric.p90)
    ) {
      throw new Error(browser + ' result is missing valid aggregate metric ' + key + '.');
    }
  }
}

function summarizeBrowser(captures, browser) {
  const selected = captures.filter(capture => capture.browser === browser);
  if (selected.length !== 4) {
    throw new Error('Expected four ' + browser + ' captures, found ' + selected.length + '.');
  }
  const metrics = {};
  for (const key of METRIC_KEYS) {
    const medians = selected.map(capture => capture.result.aggregate[key].median);
    metrics[key] = {
      medianOfCaptureMedians: percentile(medians, 0.5),
      captureMediansMs: medians,
    };
  }
  const phaseMetrics = {};
  for (const phase of ['visibleSubtreeFilter', 'treeLayout']) {
    phaseMetrics[phase] = {};
    for (const direction of ['expand', 'collapse', 'combined']) {
      const medians = selected.map(
        capture => capture.result.aggregate.treeLayoutPhases[phase][direction].median,
      );
      phaseMetrics[phase][direction] = {
        medianOfCaptureMedians: percentile(medians, 0.5),
        captureMediansMs: medians,
      };
    }
  }
  const versions = selected.map(capture => capture.browserVersion);
  const userAgents = selected.map(capture => capture.result.environment.userAgent);
  if (new Set(versions).size !== 1 || versions[0] === null) {
    throw new Error(browser + ' browser version changed within the ABBA capture set.');
  }
  if (new Set(userAgents).size !== 1) {
    throw new Error(browser + ' user-agent changed within the ABBA capture set.');
  }
  return {
    browserVersion: versions[0],
    userAgent: userAgents[0],
    captures: selected.length,
    metrics,
    treeLayoutPhases: phaseMetrics,
  };
}

function createComparison(baseline, captures, headless) {
  const current = {
    chromium: summarizeBrowser(captures, 'chromium'),
    firefox: summarizeBrowser(captures, 'firefox'),
  };
  const comparability = {
    browserVersionsMatch: {
      chromium: current.chromium.browserVersion === baseline.browserVersions.chromium,
      firefox: current.firefox.browserVersion === baseline.browserVersions.firefox,
    },
    browserModeMatches: !headless && baseline.browserMode === 'headed',
    viewportMatches: captures.every(capture =>
      capture.result.environment.viewport.width === baseline.viewport.width &&
      capture.result.environment.viewport.height === baseline.viewport.height),
    fixtureAndWorkloadMatch: captures.every(capture =>
      capture.result.fixture.engineNodeCount === baseline.workload.fixtureEngineNodeCount &&
      capture.result.fixture.sourceGitBlobSha === baseline.workload.fixtureGitBlobSha &&
      capture.result.visibleTreeWitness.collapsed.visibleNodeCount === baseline.workload.collapsedVisibleNodes &&
      capture.result.visibleTreeWitness.collapsed.visibleEdgeCount === baseline.workload.collapsedVisibleEdges &&
      capture.result.visibleTreeWitness.expanded.visibleNodeCount === baseline.workload.expandedVisibleNodes &&
      capture.result.visibleTreeWitness.expanded.visibleEdgeCount === baseline.workload.expandedVisibleEdges &&
      capture.result.workload.warmupRepetitions === baseline.workload.warmupRepetitions &&
      capture.result.workload.measuredRepetitions === baseline.workload.measuredRepetitions &&
      capture.result.workload.cyclesPerRepetition === baseline.workload.cyclesPerRepetition),
    baselineHostIdentityAvailable: false,
  };
  const measurementDimensionsMatch =
    comparability.browserVersionsMatch.chromium &&
    comparability.browserVersionsMatch.firefox &&
    comparability.browserModeMatches &&
    comparability.viewportMatches &&
    comparability.fixtureAndWorkloadMatch;
  const beforeAfterComparisonAdmitted =
    measurementDimensionsMatch && comparability.baselineHostIdentityAvailable;

  const deltas = {};
  for (const browser of ['chromium', 'firefox']) {
    deltas[browser] = {};
    for (const key of METRIC_KEYS) {
      const before = baseline.aggregate[browser][key];
      const after = current[browser].metrics[key].medianOfCaptureMedians;
      deltas[browser][key] = {
        baselineMedianMs: before,
        currentMedianMs: after,
        deltaMs: after - before,
        deltaPercent: beforeAfterComparisonAdmitted && before !== 0
          ? ((after / before) - 1) * 100
          : null,
      };
    }
  }

  return {
    schemaVersion: 1,
    benchmark: 'rooted-tree-expand-collapse',
    baseline: {
      id: baseline.baselineId,
      capturedOn: baseline.capturedOn,
      source: baseline.source,
      captureProtocol: baseline.captureProtocol,
    },
    current,
    deltas,
    comparability: {
      ...comparability,
      assessment: !measurementDimensionsMatch
        ? 'One or more browser/workload dimensions differ from c5. Treat all elapsed-time differences as descriptive; use the current phase timings as post-change measurements.'
        : 'Browser versions, mode, viewport, fixture and workload match c5, but c5 did not record a host fingerprint. Elapsed-time differences are descriptive only; percentage deltas are withheld because same-host identity cannot be verified.',
    },
    interpretationLimits: [
      'The c5 native profiles repeatedly attributed root discovery through Object.values(nodes), but did not isolate per-call CPU time.',
      'The c5 report contains no numeric visible-subtree-filter or tree-layout phase baseline; current phase values are post-change measurements only.',
      'Chromium CDP traces and Firefox native profiler files are not treated as equivalent profile formats. The cross-browser comparison uses the common scenario User Timing measurements.',
    ],
  };
}

function renderMarkdown(report, runDirectory, source) {
  const lines = [
    '# #782 rooted-tree expansion comparison',
    '',
    'Run: ' + runDirectory,
    'Source: ' + (source.branch || '(detached)') + ' @ ' + source.commit,
    '',
    'c5 baseline: ' + report.baseline.source.report + ' (2026-12-28)',
    '',
    'Comparability: ' + report.comparability.assessment,
    '',
    '## End-to-end expansion measurements',
    '',
    '| Browser | Measurement | c5 median (ms) | Current median (ms) | Delta |',
    '|---|---|---:|---:|---:|',
  ];
  for (const browser of ['chromium', 'firefox']) {
    for (const pair of [
      ['expandVueFlushMs', 'Expand Vue flush'],
      ['expandTwoFrameMs', 'Expand two-frame settling'],
      ['collapseVueFlushMs', 'Collapse Vue flush'],
      ['collapseTwoFrameMs', 'Collapse two-frame settling'],
    ]) {
      const key = pair[0];
      const label = pair[1];
      const metric = report.deltas[browser][key];
      const delta = (metric.deltaMs >= 0 ? '+' : '') + metric.deltaMs.toFixed(2) +
        ' ms (descriptive; same-host comparison not admitted)' +
        (metric.deltaPercent === null ? '' : ' / ' + metric.deltaPercent.toFixed(1) + '%');
      lines.push(
        '| ' + browser + ' | ' + label + ' | ' +
        metric.baselineMedianMs.toFixed(2) + ' | ' +
        metric.currentMedianMs.toFixed(2) + ' | ' + delta + ' |',
      );
    }
  }
  lines.push(
    '',
    '## Current filter/layout phase measurements',
    '',
    'These are direct timings from the new observer on the rooted-tree implementation. c5 did not publish numeric per-call phase baselines, so no before/after delta is asserted.',
    '',
    '| Browser | Phase | Expand median (ms) | Collapse median (ms) | Combined median (ms) |',
    '|---|---|---:|---:|---:|',
  );
  for (const browser of ['chromium', 'firefox']) {
    for (const pair of [
      ['visibleSubtreeFilter', 'Visible-subtree filter'],
      ['treeLayout', 'Tree layout'],
    ]) {
      const values = report.current[browser].treeLayoutPhases[pair[0]];
      lines.push(
        '| ' + browser + ' | ' + pair[1] + ' | ' +
        values.expand.medianOfCaptureMedians.toFixed(3) + ' | ' +
        values.collapse.medianOfCaptureMedians.toFixed(3) + ' | ' +
        values.combined.medianOfCaptureMedians.toFixed(3) + ' |',
      );
    }
  }
  lines.push(
    '',
    '## Workload admission',
    '',
    '- Eight owned browser captures, two ABBA blocks (Chromium, Firefox, Firefox, Chromium).',
    '- Each capture: 1 warm-up repetition, 5 measured repetitions, 10 expand/collapse cycles per repetition.',
    '- Fixture: 9,302 engine nodes; collapsed tree 302 nodes / 301 edges; expanded tree 332 nodes / 331 edges.',
    '- Each measured capture must contain exactly 100 filter and 100 layout phase samples.',
    '- Fresh Playwright BrowserContext per capture; writes to /documents/** blocked; Vite and browser processes owned by the runner.',
    '- Raw traces, Firefox profiles, audit sidecars, logs and JSON reports remain outside the repository.',
    '',
    '## Interpretation limits',
    '',
  );
  for (const limit of report.interpretationLimits) lines.push('- ' + limit);
  lines.push('');
  return lines.join('\n');
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  if (options.help) {
    console.log(usage());
    return;
  }

  if (Number(process.versions.node.split('.')[0]) !== 26) {
    throw new Error('This frontend toolchain requires Node 26; found ' + process.versions.node + '.');
  }
  if (!options.headless && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) {
    throw new Error('Headed c5-comparable capture requires DISPLAY or WAYLAND_DISPLAY; pass --headless for a non-comparable diagnostic run.');
  }
  await access(VITE_ENTRY);

  const dirtyFrontend = gitValue(['status', '--porcelain=v1', '--', 'frontend']);
  if (dirtyFrontend.length > 0) {
    throw new Error(
      'Refusing to measure a dirty frontend checkout. Commit or stash frontend changes first; no files were changed by this command.',
    );
  }

  const source = {
    commit: gitValue(['rev-parse', 'HEAD']),
    branch: gitValue(['branch', '--show-current']),
    frontendWorkingTree: 'clean',
  };
  const baseline = JSON.parse(await readFile(BASELINE_PATH, 'utf8'));
  const actualFixtureGitBlobSha = gitValue([
    'hash-object',
    'frontend/performance/sgf-load/fixtures/shared/variation-rich.sgf',
  ]);
  if (actualFixtureGitBlobSha !== baseline.workload.fixtureGitBlobSha) {
    throw new Error(
      'The variation-rich SGF fixture does not match the admitted c5 Git blob: expected ' +
      baseline.workload.fixtureGitBlobSha + ', found ' + actualFixtureGitBlobSha + '.',
    );
  }
  const chromiumExecutable = await locateExecutable(
    options.chromiumExecutable,
    process.env.CHROMIUM_EXECUTABLE ?? process.env.CHROME_EXECUTABLE,
    ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'],
    'Chromium',
    'chromium',
  );
  const firefoxSelection = selectFirefoxExecutable(
    options.firefoxExecutable,
    process.env.FIREFOX_EXECUTABLE,
    firefox.executablePath(),
  );
  const firefoxExecutable = await requireExecutable(
    firefoxSelection.executablePath,
    'Firefox',
  );

  const outputRoot = resolve(
    options.out ?? join(homedir(), 'w', 'capture_output', '782'),
  );
  const relativeOutputPath = relative(REPOSITORY_ROOT, outputRoot);
  if (relativeOutputPath === '' || (!relativeOutputPath.startsWith('..' + sep) && relativeOutputPath !== '..' && !isAbsolute(relativeOutputPath))) {
    throw new Error('Evidence output must be outside the repository so captures cannot enter Git status.');
  }
  await mkdir(outputRoot, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/gu, '-');
  const runDirectory = await mkdtemp(join(outputRoot, 'rooted-tree-' + stamp + '-'));
  const manifestPath = join(runDirectory, 'manifest.json');
  const manifest = {
    schemaVersion: 1,
    benchmark: 'rooted-tree-expand-collapse',
    runDirectory,
    createdAt: new Date().toISOString(),
    status: 'running',
    source,
    options: {
      browserMode: options.headless ? 'headless' : 'headed',
      viewport: { width: 1280, height: 720 },
      chromiumExecutable,
      firefoxExecutable,
      firefoxExecutableKind: firefoxSelection.kind,
      workspaceDocumentWrites: 'blocked',
    },
    baseline: {
      id: baseline.baselineId,
      source: baseline.source,
      fixtureGitBlobSha: actualFixtureGitBlobSha,
    },
    browserPreflight: null,
    captureOrder: CAPTURE_ORDER,
    captures: [],
    failures: [],
  };
  let server = null;
  let activeCapture = null;
  let activeEntry = null;
  let currentStage = 'manifest-initialization';
  let interruption = false;
  const interrupt = () => {
    interruption = true;
    if (activeCapture) killProcessGroup(activeCapture, 'SIGTERM');
    if (server) killProcessGroup(server.child, 'SIGTERM');
  };
  process.once('SIGINT', interrupt);
  process.once('SIGTERM', interrupt);

  await writeJsonAtomic(manifestPath, manifest);
  console.log('[perf:782] evidence directory: ' + runDirectory);
  console.log('[perf:782] source: ' + (source.branch || '(detached)') + ' @ ' + source.commit);

  try {
    // Refuse browser incompatibility or version drift before Vite starts or
    // any measured capture is spent. The same resolved executable paths are
    // passed to all eight capture drivers below.
    currentStage = 'browser-preflight';
    const chromiumBuild = await preflightBrowserBuild(
      chromium,
      chromiumExecutable,
      'chromium',
      baseline.browserVersions.chromium,
      'explicit',
    );
    const firefoxBuild = await preflightBrowserBuild(
      firefox,
      firefoxExecutable,
      'firefox',
      baseline.browserVersions.firefox,
      firefoxSelection.kind,
    );
    manifest.browserPreflight = {
      chromium: chromiumBuild,
      firefox: firefoxBuild,
      protocolHandshake: 'passed',
      baselineVersionsMatch: true,
    };
    await writeJsonAtomic(manifestPath, manifest);

    currentStage = 'vite-start';
    server = startVite();
    const url = await waitForVite(server);
    console.log('[perf:782] owned Vite server ready: ' + url);

    for (let index = 0; index < CAPTURE_ORDER.length; index += 1) {
      if (interruption) throw new Error('Measurement interrupted by signal.');
      const browser = CAPTURE_ORDER[index];
      const captureName = String(index + 1).padStart(2, '0') + '-' + browser;
      const captureDirectory = join(runDirectory, captureName);
      await mkdir(captureDirectory, { recursive: false });
      const entry = {
        index: index + 1,
        browser,
        captureDirectory,
        status: 'running',
        startedAt: new Date().toISOString(),
      };
      manifest.captures.push(entry);
      activeEntry = entry;
      currentStage = 'capture-' + captureName;
      await writeJsonAtomic(manifestPath, manifest);
      console.log('[perf:782] ' + (index + 1) + '/8 ' + browser + ': starting fixed expansion workload');

      const args = browser === 'chromium'
        ? [
            CHROMIUM_SCRIPT,
            'tree-expand-collapse',
            '--url', url,
            '--out', captureDirectory,
            '--cpu-profile',
            ...(options.headless ? [] : ['--headed']),
            '--executable', chromiumExecutable,
          ]
        : [
            FIREFOX_SCRIPT,
            'tree-expand-collapse',
            '--url', url,
            '--out', captureDirectory,
            ...(options.headless ? [] : ['--headed']),
            '--executable', firefoxExecutable,
          ];

      const child = spawn(process.execPath, args, {
        cwd: FRONTEND_ROOT,
        env: process.env,
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: process.platform !== 'win32',
      });
      activeCapture = child;
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', chunk => { stdout = appendBounded(stdout, chunk.toString('utf8')); });
      child.stderr.on('data', chunk => { stderr = appendBounded(stderr, chunk.toString('utf8')); });

      const closed = new Promise((resolveClose, rejectClose) => {
        child.once('error', rejectClose);
        child.once('close', (code, signal) => resolveClose({ code, signal }));
      });
      let timeout;
      let capture;
      try {
        const outcome = await Promise.race([
          closed,
          new Promise((_, rejectTimeout) => {
            timeout = setTimeout(
              () => rejectTimeout(new Error(browser + ' capture exceeded ' + CAPTURE_TIMEOUT_MS + ' ms.')),
              CAPTURE_TIMEOUT_MS,
            );
          }),
        ]);
        await writeFile(join(captureDirectory, 'driver.stdout.log'), stdout, 'utf8');
        await writeFile(join(captureDirectory, 'driver.stderr.log'), stderr, 'utf8');
        if (outcome.code !== 0) {
          throw new Error(
            browser + ' capture failed (code=' + outcome.code +
            ', signal=' + (outcome.signal ?? 'none') + ').\n' + stderr + '\n' + stdout,
          );
        }
        const resultText = [...stdout.matchAll(/PERF782_RESULT=(\{[^\r\n]*\})/g)].at(-1)?.[1];
        if (!resultText) throw new Error(browser + ' did not emit PERF782_RESULT.\n' + stdout);
        const result = JSON.parse(resultText);
        validateScenarioResult(result, browser);
        const browserMetadata = parseBrowserMetadata(stdout, browser);
        const expectedBuild = manifest.browserPreflight[browser];
        if (browserMetadata.version !== expectedBuild.version) {
          throw new Error(
            browser + ' capture build changed after preflight: expected ' +
            expectedBuild.version + ', capture reported ' + browserMetadata.version + '.',
          );
        }
        await writeJsonAtomic(join(captureDirectory, 'scenario-result.json'), result);
        capture = {
          result,
          browserVersion: browserMetadata.version,
          artifactFiles: await readdir(captureDirectory),
        };
      } catch (error) {
        await stopChild(child, browser + ' capture').catch(() => undefined);
        await writeFile(join(captureDirectory, 'driver.stdout.log'), stdout, 'utf8').catch(() => undefined);
        await writeFile(join(captureDirectory, 'driver.stderr.log'), stderr, 'utf8').catch(() => undefined);
        throw error;
      } finally {
        if (timeout !== undefined) clearTimeout(timeout);
      }
      activeCapture = null;

      entry.status = 'complete';
      entry.completedAt = new Date().toISOString();
      entry.result = capture.result;
      entry.browserVersion = capture.browserVersion;
      entry.artifactFiles = capture.artifactFiles;
      console.log(
        '[perf:782] ' + (index + 1) + '/8 ' + browser + ' complete: ' +
        entry.browserVersion + '; ' + capture.artifactFiles.length + ' evidence files',
      );
      await writeJsonAtomic(manifestPath, manifest);
      activeEntry = null;
    }

    currentStage = 'comparison';
    const report = createComparison(baseline, manifest.captures, options.headless);
    await writeJsonAtomic(join(runDirectory, 'comparison.json'), report);
    await writeFile(
      join(runDirectory, 'summary.md'),
      renderMarkdown(report, runDirectory, source),
      'utf8',
    );
    manifest.status = 'completed';
    manifest.completedAt = new Date().toISOString();
    manifest.comparison = {
      path: join(runDirectory, 'comparison.json'),
      summary: join(runDirectory, 'summary.md'),
      comparability: report.comparability,
    };
    console.log('[perf:782] comparison written: ' + join(runDirectory, 'summary.md'));
  } catch (error) {
    manifest.status = 'failed';
    if (activeEntry !== null && activeEntry.status === 'running') {
      activeEntry.status = 'failed';
      activeEntry.failedAt = new Date().toISOString();
      activeEntry.failure = errorToMessage(error);
    }
    manifest.failedAt = new Date().toISOString();
    manifest.failedStage = currentStage;
    manifest.failures.push({
      stage: currentStage,
      name: error instanceof Error ? error.name : 'NonErrorThrown',
      message: errorToMessage(error),
    });
    throw error;
  } finally {
    if (activeCapture) {
      await stopChild(activeCapture, 'active browser capture').catch(error => {
        manifest.failures.push({ stage: 'capture-process-cleanup', message: error.message });
        manifest.status = 'failed';
      });
    }
    if (server) {
      try {
        await stopChild(server.child, 'owned Vite server');
      } catch (error) {
        manifest.failures.push({ stage: 'vite-cleanup', message: error.message });
        manifest.status = 'failed';
      }
      await writeFile(join(runDirectory, 'vite.log'), server.output, 'utf8').catch(error => {
        manifest.failures.push({ stage: 'vite-log-write', message: error.message });
        manifest.status = 'failed';
      });
    }
    manifest.finishedAt = new Date().toISOString();
    await writeJsonAtomic(manifestPath, manifest);
    process.removeListener('SIGINT', interrupt);
    process.removeListener('SIGTERM', interrupt);
  }

  if (manifest.status !== 'completed') {
    throw new Error('Measurement run ended with status ' + manifest.status + '; see ' + manifestPath);
  }
  console.log('[perf:782] completed; evidence preserved at ' + runDirectory);
}

try {
  await main();
} catch (error) {
  console.error('[perf:782] FAILED: ' + (errorToMessage(error)));
  process.exitCode = 1;
}
