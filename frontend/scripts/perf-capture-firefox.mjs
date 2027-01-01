#!/usr/bin/env node
/**
 * Generic Gecko native-profiler capture for the existing DEV scenario registry.
 *
 * Firefox writes its profiler document during browser shutdown. The raw
 * profile is therefore process-wide (startup through shutdown); use the
 * scenario User Timing marks to identify the workload interval.
 *
 * Usage:
 *   npm run perf:capture:firefox -- <scenario> [--url URL] [--out DIR]
 *        [--visits N] [--boards N] [--model SUBSTR] [--proxy-url WS]
 *        [--adapt] [--sgf FILE] [--popover-target TARGET] [--headed]
 *        [--executable PATH] [--wait-engine-ms N] [--persist]
 *
 * A fresh BrowserContext is always used. Workspace-document mutations are
 * blocked by default; --persist explicitly opts out. This is not a closed
 * API sandbox: reads, other API routes, and the engine WebSocket remain live.
 *
 * License: Public Domain (The Unlicense)
 */
import { firefox } from 'playwright-core';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createOwnedBenchmarkBrowserSession } from './perf-browser-session.ts';
import { createBrowserMetadata, formatBrowserMetadataRecord } from './perf-browser-metadata.ts';
import {
  assertFirefoxProfileJson,
  createFirefoxProfilerEnvironment,
  isFirefoxProfileCaptureValid,
} from './perf-firefox-profiler.ts';

const argv = process.argv.slice(2);
const scenario = argv[0];
if (scenario === undefined || scenario.startsWith('--')) {
  console.error('usage: npm run perf:capture:firefox -- <scenario> [--url URL] [--out DIR] [--visits N] [--boards N] [--model SUBSTR] [--proxy-url WS] [--adapt] [--sgf FILE] [--popover-target TARGET] [--headed] [--executable PATH] [--wait-engine-ms N] [--persist]');
  process.exit(2);
}

function flag(name, fallback) {
  const index = argv.indexOf(`--${name}`);
  if (index < 0) return fallback;
  const value = argv[index + 1];
  if (value === undefined || value.startsWith('--')) {
    throw new Error(`--${name} requires a value.`);
  }
  return value;
}

function numericFlag(name) {
  const value = flag(name, undefined);
  if (value === undefined) return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    throw new TypeError(`--${name} must be finite; received ${value}.`);
  }
  return parsed;
}

function requirePositiveInteger(value, name) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError(`--${name} must be a positive safe integer; received ${value}.`);
  }
  return value;
}

const url = flag('url', 'http://localhost:5173');
const outDir = resolve(flag('out', join(homedir(), 'w', 'vdc', 'firefox_profiles')));
const headed = argv.includes('--headed');
const headless = !headed;
if (headed && argv.includes('--headless')) {
  throw new TypeError('--headed and --headless are mutually exclusive.');
}
const persist = argv.includes('--persist');
const config = {};

const visits = numericFlag('visits');
if (visits !== undefined) config.visits = requirePositiveInteger(visits, 'visits');
const boards = numericFlag('boards');
if (boards !== undefined) config.boards = requirePositiveInteger(boards, 'boards');
const waitEngineMs = numericFlag('wait-engine-ms') ?? 0;
if (waitEngineMs < 0) throw new RangeError('--wait-engine-ms must not be negative.');
const popoverTarget = flag('popover-target', undefined);
if (popoverTarget !== undefined) config.popoverTarget = popoverTarget;
const proxyUrl = flag('proxy-url', undefined);
if (proxyUrl !== undefined) config.proxyUrl = proxyUrl;
const model = flag('model', undefined);
if (model !== undefined) config.model = model;
if (argv.includes('--adapt')) config.adaptive = true;

const sgfPath = flag('sgf', undefined);
if (sgfPath !== undefined) config.sgf = await readFile(resolve(sgfPath), 'utf8');

const executableArgument = flag('executable', undefined);
const executableEnvironment = process.env.FIREFOX_EXECUTABLE;
const executablePath = executableArgument ?? executableEnvironment;
const executableSource = executableArgument !== undefined
  ? 'explicit-cli'
  : executableEnvironment !== undefined
    ? 'explicit-environment'
    : 'playwright-managed';

const stamp = new Date().toISOString().replace(/[:.]/gu, '-');
const captureId = `${scenario}-${stamp}-${process.pid}`;
const profilePath = join(outDir, `${captureId}.profile.json`);
const auditPath = join(outDir, `${captureId}.audit.json`);
const profilerEnvironment = createFirefoxProfilerEnvironment(process.env, profilePath);

const failures = [];
let browser = null;
let benchmarkSession = null;
let page = null;
let browserVersion = null;
let scenarioCompleted = false;
let browserShutdown = false;
let profileExists = false;
let profileBytes = 0;
let profileJsonObjectParsed = false;

function describeFailure(error) {
  if (error instanceof Error) {
    return { name: error.name, message: error.message };
  }
  return { name: 'NonErrorThrown', message: String(error) };
}

function recordFailure(stage, error) {
  failures.push({ stage, ...describeFailure(error) });
}

console.log(
  `[perf:capture:firefox] scenario=${scenario} url=${url} out=${profilePath} ${headless ? 'headless' : 'headed'}`,
);

try {
  await mkdir(outDir, { recursive: true });
  browser = await firefox.launch({
    headless,
    env: profilerEnvironment,
    ...(executablePath === undefined ? {} : { executablePath: resolve(executablePath) }),
  });
  browserVersion = browser.version();
  console.log(formatBrowserMetadataRecord(createBrowserMetadata('firefox', browserVersion)));

  benchmarkSession = await createOwnedBenchmarkBrowserSession(browser, {
    workspaceWrites: persist ? 'allowed' : 'blocked',
  });
  const context = benchmarkSession.context;
  page = await context.newPage();
  page.on('console', message => console.log(`  [page:${message.type()}] ${message.text()}`));
  page.on('pageerror', error => console.error(`  [page:error] ${error.message}`));

  console.log(`[perf:capture:firefox] loading ${url}`);
  await page.goto(url, { waitUntil: 'load', timeout: 30_000 });
  await page.waitForFunction(() => !!window.__perfScenario, null, { timeout: 30_000 });
  const scenarios = await page.evaluate(() => window.__perfScenario.list());
  if (!scenarios.includes(scenario)) {
    throw new Error(`unknown scenario "${scenario}"; available: ${scenarios.join(', ')}`);
  }

  // Match Chromium's bootstrap settling rule before scenario execution.
  await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});

  if (waitEngineMs > 0) {
    const connected = await page
      .waitForFunction(
        () => window.store?.engine?.status === 'connected',
        null,
        { timeout: waitEngineMs },
      )
      .then(() => true)
      .catch(() => false);
    console.log(`[perf:capture:firefox] engine connected before scenario: ${connected}`);
  }

  console.log(`[perf:capture:firefox] running ${scenario}`);
  await page.evaluate(
    ({ name, config }) => window.__perfScenario.run(name, config),
    { name: scenario, config },
  );
  scenarioCompleted = true;
  console.log('[perf:capture:firefox] scenario completed; shutting down Firefox to export profile');
} catch (error) {
  recordFailure('capture', error);
} finally {
  try {
    if (page !== null) {
      await page.evaluate(() => window.__perfScenario?.disconnect?.());
    }
  } catch (error) {
    recordFailure('engine-disconnect', error);
  }

  try {
    await benchmarkSession?.close();
  } catch (error) {
    recordFailure('browser-context-close', error);
  }

  try {
    if (browser !== null) {
      await browser.close();
      browserShutdown = true;
    }
  } catch (error) {
    recordFailure('browser-shutdown', error);
  }

  // Gecko writes MOZ_PROFILER_SHUTDOWN only after the process has exited.
  // Never inspect a potentially incomplete profile after a failed shutdown.
  if (browserShutdown) {
    try {
      const profile = await stat(profilePath);
      profileExists = profile.isFile();
      profileBytes = profile.size;
      if (!profileExists || profileBytes === 0) {
        throw new Error('Firefox shutdown did not produce a non-empty profile JSON file.');
      }
      assertFirefoxProfileJson(await readFile(profilePath, 'utf8'));
      profileJsonObjectParsed = true;
    } catch (error) {
      recordFailure('profile-export', error);
    }
  } else {
    recordFailure(
      'profile-export',
      new Error('Profile inspection refused because Firefox shutdown was not confirmed.'),
    );
  }

  const audit = {
    schemaVersion: 1,
    benchmark: 'generic-firefox-profiler-capture',
    generatedAt: new Date().toISOString(),
    browser: 'firefox',
    browserVersion,
    executableSource,
    browserMode: headless ? 'headless' : 'headed',
    scenario,
    scenarioCompleted,
    isolation: {
      freshBrowserContext: benchmarkSession !== null,
      workspaceDocumentWrites: persist ? 'allowed-explicit-opt-out' : 'blocked',
      serviceWorkers: 'blocked',
      backendReadsAndOtherApiRoutes: 'not-isolated',
      engineWebSocket: 'live',
    },
    profiler: {
      mode: 'MOZ_PROFILER_STARTUP + MOZ_PROFILER_SHUTDOWN',
      processShutdownConfirmed: browserShutdown,
      path: profilePath,
      exists: profileExists,
      bytes: profileBytes,
      topLevelJsonObjectParsed: profileJsonObjectParsed,
      scope: 'process-startup-through-shutdown; use scenario User Timing marks to select the workload interval',
    },
    limitations: [
      'This native Gecko profile is not equivalent to a Chromium CDP trace.',
      'Profiler output includes browser startup and shutdown, not only the scenario.',
      'The capture blocks workspace-document mutations but does not sandbox backend reads, other API routes, or engine WebSocket traffic.',
      'No privileged Remote Agent or about:memory access is enabled by this runner.',
    ],
    failures,
    // A failed best-effort engine disconnect remains recorded and keeps the
    // CLI exit non-zero, but the subsequent context/browser shutdown terminates
    // that connection and does not invalidate an otherwise complete profile.
    valid: isFirefoxProfileCaptureValid({
      scenarioCompleted,
      browserShutdown,
      profileExists,
      profileBytes,
      profileJsonObjectParsed,
      failures,
    }),
  };

  try {
    await writeFile(auditPath, JSON.stringify(audit, null, 2) + '\n', 'utf8');
  } catch (error) {
    recordFailure('audit-write', error);
  }
}

if (failures.length > 0) {
  for (const failure of failures) {
    console.error(`[perf:capture:firefox] ${failure.stage}: ${failure.name}: ${failure.message}`);
  }
  process.exitCode = 1;
} else {
  console.log(
    `[perf:capture:firefox] captured ${scenario}; profile=${profilePath} (${profileBytes} bytes); audit=${auditPath}`,
  );
}
