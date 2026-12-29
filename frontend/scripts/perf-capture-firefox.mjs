#!/usr/bin/env node
/**
 * scripts/perf-capture-firefox.mjs
 *
 * Launch a fresh isolated Firefox BrowserContext for an issue #734 workload.
 * Gecko's native startup/shutdown profiler writes the raw profile directly
 * to a local JSON file; no DevTools viewer tab or external network exception
 * is needed. The in-SPA workload and closed API policy match Chromium.
 *
 * Usage (from frontend/):
 *   npm run perf:capture:firefox -- keyboard-autorepeat
 *   npm run perf:capture:firefox -- tree-expand-collapse --expansion-cycles 10
 *
 * License: Public Domain (The Unlicense)
 */
import { firefox } from 'playwright-core';
import { loadEnv } from 'vite';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { decodeFirefoxBrowserIdentity } from '../tools/issue-734-attribution/browserProvenance.ts';
import { currentCaptureHostIdentity } from './perf-capture-host.mjs';
import { fileURLToPath } from 'node:url';
import { errorToMessage } from '../src/lib/error-message.ts';
import {
  createIssue734Failure,
  parseIssue734FailurePayload,
} from '../src/composables/perf/issue-734/issue734Failure.ts';
import { createOwnedBenchmarkBrowserSession } from './perf-browser-session.ts';
import { inspectX11Display } from './perf-x11-display.mjs';
import {
  assertIssue734ApiAuditClean,
  installIssue734BrowserIsolation,
} from './perf-browser-api.ts';
import {
  assertIssue734FirefoxProfileJson,
  createIssue734FirefoxProfilerEnvironment,
  ISSUE_745_GECKO_PROFILE_FEATURES,
} from './perf-firefox-profiler.ts';
import { captureFirefoxMemoryReport } from './issue-745-memory-profile.ts';
import {
  acquireFirefoxRemoteAgentPort,
  connectFirefoxPrivilegedMemoryReporter,
  createFirefoxRemoteAgentArguments,
} from './issue-745-firefox-bidi.ts';

const argv = process.argv.slice(2);
const scenario = argv[0];
// Standalone Firefox capture remains headed by default; the full campaign
// explicitly supplies --headless to match its default Chromium launch.
const headless = argv.includes('--headless');
const memoryProfileEnabled = argv.includes('--memory-profile');
if (scenario !== 'keyboard-autorepeat' && scenario !== 'tree-expand-collapse') {
  console.error(
    'usage: npm run perf:capture:firefox -- <keyboard-autorepeat|tree-expand-collapse> [--url URL] [--api-origin URL] [--warmups N] [--repetitions N] [--expansion-cycles N] [--key-repeats N] [--key-initial-delay-ms N] [--key-repeat-hz N] [--headless] [--memory-profile]',
  );
  process.exit(2);
}
if (memoryProfileEnabled && scenario !== 'tree-expand-collapse') {
  throw new TypeError('--memory-profile is restricted to the tree-expand-collapse workload.');
}

function flag(name, fallback) {
  const index = argv.indexOf(`--${name}`);
  if (index < 0) return fallback;
  const value = argv[index + 1];
  if (value === undefined || value.startsWith('--')) throw new Error(`--${name} requires a value.`);
  return value;
}
function numericFlag(name) {
  const value = flag(name, undefined);
  if (value === undefined) return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new TypeError(`--${name} must be finite; received ${value}.`);
  return parsed;
}

const url = flag('url', 'http://localhost:5173');
const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const viteEnvironment = loadEnv('development', frontendRoot, '');
const apiBaseUrl = flag('api-origin', viteEnvironment.VITE_API_BASE_URL ?? 'http://localhost:8764');
const executableArgument = flag('executable', undefined);
const executableEnvironment = process.env.FIREFOX_EXECUTABLE;
const executablePath = executableArgument ?? executableEnvironment;
const resolvedExecutablePath = resolve(executablePath ?? firefox.executablePath());
const firefoxExecutableSource = executableArgument !== undefined
  ? 'explicit-cli'
  : executableEnvironment !== undefined
    ? 'explicit-environment'
    : 'playwright-managed';
const firefoxExecutableProvenance = firefoxExecutableSource === 'playwright-managed'
  ? { kind: 'playwright-managed', path: resolvedExecutablePath }
  : { kind: 'explicit-path', path: resolvedExecutablePath, source: firefoxExecutableSource };
const captureHost = currentCaptureHostIdentity();
const outDir = resolve(flag('out', join(frontendRoot, '.benchmarks', 'firefox_profiles')));
const cfg = {};
for (const [option, property] of [
  ['warmups', 'warmups'],
  ['repetitions', 'repetitions'],
  ['expansion-cycles', 'expansionCycles'],
  ['key-repeats', 'keyboardRepeats'],
  ['key-initial-delay-ms', 'keyboardInitialDelayMs'],
  ['key-repeat-hz', 'keyboardRepeatHz'],
]) {
  const value = numericFlag(option);
  if (value !== undefined) cfg[property] = value;
}

const stamp = new Date().toISOString().replace(/[:.]/gu, '-');
const captureId = `${scenario}-${stamp}-${process.pid}`;
const profilePath = join(outDir, `${captureId}.profile.json`);
const memoryProfilePath = memoryProfileEnabled
  ? join(outDir, `${captureId}.memory.json`)
  : null;
const auditPath = join(outDir, `${captureId}.isolation.json`);

let browser;
let benchmarkSession;
let memoryReporter = null;
let page;
let audit = null;
let remoteAgentPort = null;
let remoteAgentConnected = false;
let memoryBaseline = null;
let memoryPostScenario = null;
let memoryProfileWritten = false;
let memoryProfileBytes = 0;
let browserVersion = null;
let browserIdentity = null;
let browserIdentityFailure = null;
let scenarioSummary = null;
let scenarioCompleted = false;
let scenarioFailure = null;
let captureFailure = null;
let finalizationFailure = null;
let isolationFailure = null;
let profileFailure = null;
let profileBytes = 0;
let profileExists = false;
let profileJsonObjectParsed = false;
let appPageLoaded = false;
let profilerEnvironmentConfigured = false;
let x11DisplayAttestation = null;
let pagePresentation = null;
let phase = 'capture-setup';

function typedFailure(kind, message, errorName = 'Error') {
  return createIssue734Failure(scenario, kind, message, errorName);
}

async function writeIssue745MemoryArtifact() {
  if (!memoryProfileEnabled) return;
  if (
    memoryProfilePath === null ||
    memoryBaseline === null ||
    memoryPostScenario === null
  ) {
    throw new Error('Issue #745 Firefox memory capture is missing its baseline or post-scenario report.');
  }
  const artifact = {
    schemaVersion: 1,
    benchmark: 'issue-745-allocation-retention',
    browser: 'firefox',
    scenario: 'tree-expand-collapse',
    privilegedPageAccess: {
      environmentVariable: 'MOZ_REMOTE_ALLOW_SYSTEM_ACCESS',
      enabled: true,
      protocol: 'webdriver-bidi-remote-agent',
      bindAddress: '127.0.0.1',
      port: remoteAgentPort,
      sessionConnected: remoteAgentConnected,
      purpose: 'Open Firefox about:memory in a separate tab in the same Firefox process.',
    },
    scope: {
      kind: 'scenario-run',
      allocationProfileWindow: [
        'scenario:tree-expand-collapse:start',
        'scenario:tree-expand-collapse:end',
      ],
      note: 'The Gecko profiler starts with the browser; JS allocation markers must be filtered to the scenario envelope. Fixture setup, warmups, measured repetitions, and scenario teardown are inside that envelope.',
    },
    allocation: {
      kind: 'gecko-js-allocation-samples',
      feature: ISSUE_745_GECKO_PROFILE_FEATURES,
      samplingWeightUnit: 'bytes',
      profilePath,
      limitations: [
        'Allocation samples are statistical byte weights, not exact per-object allocation sizes.',
        'The JS allocation feature records allocations and stacks, not frees or object lifetimes.',
        'Startup and post-scenario profiler events must be excluded using the scenario User Timing marks.',
      ],
    },
    retainedHeap: {
      kind: 'firefox-about-memory-report-after-global-heap-minimization',
      baseline: memoryBaseline,
      postScenario: memoryPostScenario,
      interpretation: 'The report follows completed global heap minimization (three GC/CC passes plus cache flushing). Use the explicit/window-objects/top(app origin) subtree and its js-compartment/js-zone children. The raw report is retained so browser-version-specific tree structure is not silently normalized.',
      privacyNotice: 'about:memory text contains URLs for pages in this Firefox process; treat the raw report as privacy-sensitive.',
    },
  };
  const serialized = JSON.stringify(artifact, null, 2) + '\n';
  await mkdir(outDir, { recursive: true });
  await writeFile(memoryProfilePath, serialized, 'utf8');
  memoryProfileBytes = Buffer.byteLength(serialized);
  memoryProfileWritten = memoryProfileBytes > 0;
  if (!memoryProfileWritten) throw new Error('Issue #745 Firefox memory sidecar was empty after writing.');
  console.log(`[perf:#745] wrote memory evidence → ${memoryProfilePath} (${memoryProfileBytes} bytes)`);
}

async function writeAudit() {
  const failures = [
    scenarioFailure,
    isolationFailure,
    profileFailure,
    captureFailure,
    finalizationFailure,
  ].filter(failure => failure !== null);
  const primaryFailure =
    scenarioFailure ?? isolationFailure ?? profileFailure ?? captureFailure ?? finalizationFailure;
  const valid =
    scenarioCompleted &&
    scenarioFailure === null &&
    isolationFailure === null &&
    profileFailure === null &&
    captureFailure === null &&
    finalizationFailure === null &&
    audit !== null &&
    profileExists &&
    profileBytes > 0 &&
    profileJsonObjectParsed &&
    scenarioSummary !== null &&
    (!memoryProfileEnabled || (memoryProfileWritten && remoteAgentConnected));
  await mkdir(dirname(auditPath), { recursive: true });
  await writeFile(auditPath, JSON.stringify({
    schemaVersion: 6,
    benchmark: 'issue-734-browser-isolation',
    generatedAt: new Date().toISOString(),
    browser: 'firefox',
    browserMode: headless ? 'headless' : 'headed',
    x11Display: x11DisplayAttestation,
    pagePresentation,
    browserVersion,
    browserIdentity,
    browserIdentityFailure,
    captureHost,
    scenario,
    apiOrigin: audit?.apiOrigin ?? null,
    appOrigin: audit?.appOrigin ?? null,
    syntheticIdentity: 'local_user (in-memory API stub only)',
    persistentStorageClearedBeforeBootstrap: audit !== null,
    realBackendRequests: 0,
    requests: audit?.requests ?? [],
    webSockets: audit?.webSockets ?? [],
    externalReadsRefused: audit?.externalReadsRefused ?? [],
    auditInstalled: audit !== null,
    memoryProfile: {
      enabled: memoryProfileEnabled,
      privilegedPageAccessEnabled: memoryProfileEnabled,
      captureProtocol: memoryProfileEnabled ? 'webdriver-bidi-remote-agent' : null,
      remoteAgentBindAddress: memoryProfileEnabled ? '127.0.0.1' : null,
      remoteAgentPort,
      remoteAgentConnected,
      path: memoryProfilePath,
      written: memoryProfileWritten,
      bytes: memoryProfileBytes,
      allocationFeature: memoryProfileEnabled ? ISSUE_745_GECKO_PROFILE_FEATURES : null,
    },
    profile: {
      mode: 'MOZ_PROFILER_STARTUP + MOZ_PROFILER_SHUTDOWN',
      environmentConfigured: profilerEnvironmentConfigured,
      path: profilePath,
      exists: profileExists,
      bytes: profileBytes,
      jsonObjectParsed: profileJsonObjectParsed,
      writtenAtBrowserShutdown: profileExists && profileBytes > 0,
    },
    applicationPageLoaded: appPageLoaded,
    scenarioCompleted,
    scenarioSummaryAvailable: scenarioSummary !== null,
    scenarioSummary,
    scenarioFailure,
    isolationFailure,
    profileFailure,
    captureFailure,
    finalizationFailure,
    failure: primaryFailure,
    failures,
    valid,
  }, null, 2) + '\n', 'utf8');
  console.log(`[perf:#734:firefox] wrote isolation audit → ${auditPath}`);
}

try {
  await mkdir(outDir, { recursive: true });
  if (!headless) {
    const display = inspectX11Display();
    if (display.kind === 'rejected') {
      throw new Error('Headed Firefox capture requires an attested X11 display: ' + display.reason);
    }
    x11DisplayAttestation = display.evidence;
  }
  if (memoryProfileEnabled) {
    remoteAgentPort = await acquireFirefoxRemoteAgentPort();
  }
  const remoteAgentMode = remoteAgentPort === null
    ? { kind: 'standard' }
    : { kind: 'issue-745-memory-report', port: remoteAgentPort };
  const remoteAgentArguments = createFirefoxRemoteAgentArguments(remoteAgentMode);
  const profilerEnvironment = createIssue734FirefoxProfilerEnvironment(
    process.env,
    profilePath,
    remoteAgentMode,
  );
  if (!headless) profilerEnvironment.GDK_BACKEND = 'x11';
  profilerEnvironmentConfigured = true;
  const launchOptions = {
    headless,
    env: profilerEnvironment,
    ...(remoteAgentArguments.length === 0 ? {} : {
      // Playwright's Firefox launcher still starts Juggler with -juggler-pipe.
      // This separate loopback listener enables privileged about:memory only.
      args: [...remoteAgentArguments],
    }),
    ...(executablePath === undefined ? {} : { executablePath: resolvedExecutablePath }),
  };
  browser = await firefox.launch(launchOptions);
  browserVersion = browser.version();
  const identity = decodeFirefoxBrowserIdentity(browserVersion, firefoxExecutableProvenance);
  if (identity.kind === 'admitted') {
    browserIdentity = identity.identity;
  } else {
    browserIdentityFailure = identity.reason;
  }
  if (browserIdentity !== null) {
    console.log('[perf:#734:firefox] browser identity=Firefox/' + browserIdentity.version +
      '; executable=' + browserIdentity.executable.path);
  } else {
    console.warn('[perf:#734:firefox] browser product attribution unavailable: ' + browserIdentityFailure);
  }
  benchmarkSession = await createOwnedBenchmarkBrowserSession(browser);
  const context = benchmarkSession.context;
  audit = await installIssue734BrowserIsolation(context, url, apiBaseUrl);
  page = await context.newPage();
  await page.bringToFront();
  page.on('console', message => console.log(`  [page:${message.type()}] ${message.text()}`));
  page.on('pageerror', error => console.error(`  [page:error] ${error.message}`));

  console.log(`[perf:#734:firefox] loading ${url}`);
  await page.goto(url, { waitUntil: 'load', timeout: 30_000 });
  appPageLoaded = true;
  pagePresentation = await page.evaluate(() => ({
    visibilityState: document.visibilityState,
    outerWidth: window.outerWidth,
    outerHeight: window.outerHeight,
    screenWidth: window.screen.width,
    screenHeight: window.screen.height,
  }));
  if (!headless && (
    pagePresentation.visibilityState !== 'visible' ||
    pagePresentation.outerWidth <= 0 ||
    pagePresentation.outerHeight <= 0 ||
    pagePresentation.screenWidth <= 0 ||
    pagePresentation.screenHeight <= 0
  )) {
    throw new Error('Headed Firefox page did not expose a visible, non-zero X11 window/screen witness.');
  }
  await page.waitForFunction(() => !!window.__perfScenario, null, { timeout: 30_000 });
  const scenarios = await page.evaluate(() => window.__perfScenario.list());
  if (!scenarios.includes(scenario)) {
    throw new Error(`unknown scenario "${scenario}"; available: ${scenarios.join(', ')}`);
  }
  await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
  await page.waitForFunction(
    () => window.store?.workspaceLoadState?.kind === 'loaded',
    null,
    { timeout: 30_000 },
  );
  if (memoryProfileEnabled) {
    if (remoteAgentPort === null) {
      throw new Error('Issue #745 Firefox memory mode requires a reserved loopback Remote Agent port.');
    }
    memoryReporter = await connectFirefoxPrivilegedMemoryReporter(
      remoteAgentPort,
      browserVersion,
    );
    remoteAgentConnected = true;
    memoryBaseline = await captureFirefoxMemoryReport(memoryReporter, url, 'baseline');
    await page.bringToFront();
  }
  await page.evaluate(config => { window.__issue734BenchmarkConfig = config; }, cfg);

  phase = 'scenario';
  console.log(`[perf:#734:firefox] running ${scenario} through the in-SPA DEBUG control`);
  try {
    await page.getByRole('button', { name: 'DEBUG' }).click();
    await page.getByTestId(`issue734-run-${scenario}`).click();
    await page.waitForFunction(() => {
      const state = document.querySelector('[data-testid="issue734-benchmark-status"]')
        ?.getAttribute('data-state');
      return state === 'complete' || state === 'failed';
    }, null, { timeout: 10 * 60_000 });
    const status = page.getByTestId('issue734-benchmark-status');
    const runState = await status.getAttribute('data-state');
    if (runState !== 'complete') {
      const serializedFailure = await status.getAttribute('data-failure-payload');
      let decodedFailure = null;
      if (serializedFailure !== null) {
        try {
          decodedFailure = parseIssue734FailurePayload(JSON.parse(serializedFailure), scenario);
        } catch {
          decodedFailure = null;
        }
      }
      const message = (await status.textContent())?.trim() ||
        'in-SPA #734 control failed without a status message';
      scenarioFailure = decodedFailure ??
        typedFailure('scenario-execution', message, 'UnstructuredScenarioFailure');
      console.error(`[perf:#734:firefox] scenario failed: ${scenarioFailure.message}`);
    } else {
      scenarioCompleted = true;
      const summaryMarkName = scenario === 'keyboard-autorepeat'
        ? 'scenario:keyboard-autorepeat:keyboard-summary'
        : 'scenario:tree-expand-collapse:tree-expansion-summary';
      try {
        scenarioSummary = await page.evaluate(markName => {
          const entries = performance.getEntriesByName(markName, 'mark');
          const detail = entries[entries.length - 1]?.detail;
          return typeof detail === 'object' && detail !== null && !Array.isArray(detail)
            ? detail
            : null;
        }, summaryMarkName);
      } catch {
        scenarioSummary = null;
      }
      if (scenarioSummary === null) {
        captureFailure = typedFailure(
          'capture-finalization',
          `Completed ${scenario} without its required structured User Timing summary mark (${summaryMarkName}).`,
          'MissingScenarioSummary',
        );
        console.error(`[perf:#734:firefox] capture invalid: ${captureFailure.message}`);
      }
      if (memoryProfileEnabled && captureFailure === null) {
        try {
          if (memoryReporter === null) {
            throw new Error('Issue #745 Firefox post-scenario report has no connected BiDi reporter.');
          }
          memoryPostScenario = await captureFirefoxMemoryReport(memoryReporter, url, 'post-scenario');
          await page.bringToFront();
        } catch (error) {
          captureFailure = typedFailure(
            'capture-finalization',
            'Issue #745 post-scenario Firefox memory report failed: ' + errorToMessage(error),
            error instanceof Error ? error.name : 'NonErrorThrown',
          );
          console.error(`[perf:#734:firefox] memory report failed: ${captureFailure.message}`);
        }
      }
    }
  } catch (error) {
    scenarioFailure ??= typedFailure(
      'scenario-execution',
      errorToMessage(error),
      error instanceof Error ? error.name : 'NonErrorThrown',
    );
    console.error(`[perf:#734:firefox] scenario failed: ${scenarioFailure.message}`);
  }
} catch (error) {
  captureFailure = typedFailure(
    phase === 'scenario' ? 'scenario-execution' : 'capture-setup',
    errorToMessage(error),
    error instanceof Error ? error.name : 'NonErrorThrown',
  );
  console.error(`[perf:#734:firefox] ${phase} failed: ${captureFailure.message}`);
} finally {
  try {
    await memoryReporter?.close();
  } catch (error) {
    finalizationFailure ??= typedFailure(
      'capture-finalization',
      `Firefox WebDriver BiDi session close failed: ${errorToMessage(error)}`,
      error instanceof Error ? error.name : 'NonErrorThrown',
    );
  }
  if (page) {
    try {
      await page.evaluate(() => window.__perfScenario?.disconnect?.());
    } catch (error) {
      finalizationFailure ??= typedFailure(
        'capture-finalization',
        `scenario disconnect during teardown failed: ${errorToMessage(error)}`,
        error instanceof Error ? error.name : 'NonErrorThrown',
      );
    }
  }
  try {
    await benchmarkSession?.close();
  } catch (error) {
    finalizationFailure ??= typedFailure(
      'capture-finalization',
      `isolated BrowserContext close failed: ${errorToMessage(error)}`,
      error instanceof Error ? error.name : 'NonErrorThrown',
    );
  }
  try {
    await browser?.close();
  } catch (error) {
    finalizationFailure ??= typedFailure(
      'capture-finalization',
      `Firefox process close failed: ${errorToMessage(error)}`,
      error instanceof Error ? error.name : 'NonErrorThrown',
    );
  }

  if (memoryProfileEnabled && memoryBaseline !== null && memoryPostScenario !== null) {
    try {
      await writeIssue745MemoryArtifact();
    } catch (error) {
      captureFailure ??= typedFailure(
        'capture-finalization',
        'Issue #745 Firefox memory sidecar failed: ' + errorToMessage(error),
        error instanceof Error ? error.name : 'NonErrorThrown',
      );
    }
  }

  // Gecko writes its raw profile during process shutdown. Require both a
  // non-empty file and syntactically valid top-level JSON before qualifying it.
  try {
    const profile = await stat(profilePath);
    profileExists = profile.isFile();
    profileBytes = profile.size;
    if (!profileExists || profileBytes === 0) {
      profileFailure = typedFailure(
        'profile-export',
        'Gecko profiler shutdown did not produce a non-empty profile JSON file.',
        'MissingFirefoxProfile',
      );
    } else {
      assertIssue734FirefoxProfileJson(await readFile(profilePath, 'utf8'));
      profileJsonObjectParsed = true;
    }
  } catch (error) {
    profileFailure = typedFailure(
      'profile-export',
      `Gecko profiler shutdown output is unavailable or invalid: ${errorToMessage(error)}`,
      error instanceof Error ? error.name : 'NonErrorThrown',
    );
  }

  if (audit !== null) {
    try {
      assertIssue734ApiAuditClean(audit);
    } catch (error) {
      isolationFailure = typedFailure(
        'isolation-audit',
        errorToMessage(error),
        error instanceof Error ? error.name : 'NonErrorThrown',
      );
    }
  }
  try {
    await writeAudit();
  } catch (error) {
    finalizationFailure ??= typedFailure(
      'capture-finalization',
      `isolation sidecar write failed: ${errorToMessage(error)}`,
      error instanceof Error ? error.name : 'NonErrorThrown',
    );
    console.error(`[perf:#734:firefox] sidecar write failed: ${finalizationFailure.message}`);
  }
}

const primaryFailure =
  scenarioFailure ?? isolationFailure ?? profileFailure ?? captureFailure ?? finalizationFailure;
if (primaryFailure !== null) {
  console.error(`[perf:#734:firefox] capture invalid: ${primaryFailure.kind}: ${primaryFailure.message}`);
  process.exitCode = 1;
} else {
  console.log(
    `[perf:#734:firefox] captured ${scenario}; profile=${profilePath} (${profileBytes} bytes); preserve the profile, console summary, and isolation audit together.`,
  );
}
