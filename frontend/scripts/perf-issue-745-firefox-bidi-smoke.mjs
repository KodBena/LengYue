#!/usr/bin/env node
/**
 * scripts/perf-issue-745-firefox-bidi-smoke.mjs
 *
 * Bounded, artifact-free smoke test for Playwright/Juggler plus Firefox's
 * loopback WebDriver BiDi Remote Agent in one Firefox process. It verifies
 * that BiDi's about:memory report sees the SPA loaded and controlled by
 * Juggler. It does not run the benchmark workload or write capture artefacts.
 *
 * Usage (from frontend/):
 *   node scripts/perf-issue-745-firefox-bidi-smoke.mjs
 *
 * License: Public Domain (The Unlicense)
 */
import { firefox } from 'playwright-core';
import { loadEnv } from 'vite';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { errorToMessage } from '../src/lib/error-message.ts';
import {
  assertIssue734ApiAuditClean,
  installIssue734BrowserIsolation,
} from './perf-browser-api.ts';
import {
  acquireFirefoxRemoteAgentPort,
  connectFirefoxPrivilegedMemoryReporter,
  createFirefoxRemoteAgentArguments,
  createFirefoxRemoteAgentEnvironment,
} from './issue-745-firefox-bidi.ts';

const argv = process.argv.slice(2);

function flag(name, fallback) {
  const index = argv.indexOf('--' + name);
  if (index < 0) return fallback;
  const value = argv[index + 1];
  if (value === undefined || value.startsWith('--')) {
    throw new Error('--' + name + ' requires a value.');
  }
  return value;
}

const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const viteEnvironment = loadEnv('development', frontendRoot, '');
const appUrl = flag('url', 'http://localhost:5173');
const apiBaseUrl = flag('api-origin', viteEnvironment.VITE_API_BASE_URL ?? 'http://localhost:8764');
const executableArgument = flag('executable', undefined);
const executableEnvironment = process.env.FIREFOX_EXECUTABLE;
const executablePath = executableArgument ?? executableEnvironment;
const resolvedExecutablePath = executablePath === undefined
  ? firefox.executablePath()
  : resolve(executablePath);
const overallTimeoutMs = 40_000;
const cleanupTimeoutMs = 3_000;
const deadline = Date.now() + overallTimeoutMs;

let stage = 'preflight';
let browserServer;
let browser;
let context;
let page;
let reporter;
let audit;
let browserVersion;
let remoteAgentPort;

function remainingMs() {
  const remaining = deadline - Date.now();
  if (remaining <= 0) {
    throw new Error('Smoke-test deadline of ' + overallTimeoutMs + ' ms was exceeded.');
  }
  return remaining;
}

async function withinDeadline(promise, timeoutMs, description) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(description + ' exceeded ' + timeoutMs + ' ms.')),
          Math.min(timeoutMs, remainingMs()),
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function boundedClose(description, close) {
  try {
    await withinDeadline(close(), cleanupTimeoutMs, description);
  } catch (error) {
    console.error('[perf:#745:firefox-smoke] cleanup warning: ' + description + ': ' + errorToMessage(error));
  }
}

async function run() {
  stage = 'reserve-loopback-port';
  remoteAgentPort = await withinDeadline(
    acquireFirefoxRemoteAgentPort(),
    2_000,
    'loopback port reservation',
  );

  stage = 'launch-firefox-with-juggler-and-remote-agent';
  const launchMode = {
    kind: 'issue-745-memory-report',
    port: remoteAgentPort,
  };
  const env = createFirefoxRemoteAgentEnvironment(process.env, launchMode);
  const remoteAgentArguments = createFirefoxRemoteAgentArguments(launchMode);
  browserServer = await withinDeadline(
    firefox.launchServer({
      headless: true,
      timeout: 8_000,
      env,
      args: [...remoteAgentArguments],
      executablePath: resolvedExecutablePath,
    }),
    9_000,
    'Firefox launch',
  );
  browser = await withinDeadline(
    firefox.connect(browserServer.wsEndpoint(), { timeout: 3_000 }),
    4_000,
    'Playwright/Juggler connection to Firefox',
  );
  browserVersion = browser.version();

  stage = 'create-isolated-workload-context';
  context = await withinDeadline(browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
    serviceWorkers: 'block',
  }), 3_000, 'Playwright BrowserContext creation');
  audit = await withinDeadline(
    installIssue734BrowserIsolation(context, appUrl, apiBaseUrl),
    3_000,
    'closed app network-policy installation',
  );
  page = await withinDeadline(context.newPage(), 3_000, 'Playwright workload page creation');

  stage = 'load-spa-through-juggler';
  await page.goto(appUrl, {
    waitUntil: 'load',
    timeout: Math.min(8_000, remainingMs()),
  });
  await page.waitForFunction(
    () => !!window.__perfScenario &&
      window.store?.workspaceLoadState?.kind === 'loaded',
    null,
    { timeout: Math.min(6_000, remainingMs()) },
  );

  stage = 'connect-second-protocol';
  reporter = await withinDeadline(
    connectFirefoxPrivilegedMemoryReporter(remoteAgentPort, browserVersion, {
      timeouts: {
        socketOpenMs: 2_500,
        commandMs: 2_500,
        reportReadyMs: 5_000,
        memoryMinimizeMs: 12_000,
        reportMeasureMs: 8_000,
        pollIntervalMs: 100,
      },
    }),
    4_000,
    'loopback WebDriver BiDi session',
  );

  stage = 'measure-same-process-spa-with-about-memory';
  const reportText = await withinDeadline(
    reporter.captureReport(appUrl),
    Math.min(29_000, remainingMs()),
    'Firefox about:memory report acquisition',
  );
  const originPresent = reportText.includes(new URL(appUrl).origin);
  const explicitTreePresent = reportText.includes('explicit') &&
    reportText.includes('window-objects');
  if (!originPresent || !explicitTreePresent) {
    throw new Error('about:memory report did not include the loaded SPA origin and explicit/window-objects tree.');
  }

  stage = 'verify-juggler-remains-live';
  const workloadWitness = await withinDeadline(
    page.evaluate(() => ({
      url: location.href,
      title: document.title,
      scenarioHarnessPresent: !!window.__perfScenario,
      workspaceLoaded: window.store?.workspaceLoadState?.kind === 'loaded',
    })),
    2_500,
    'post-BiDi Juggler page evaluation',
  );
  if (
    page.isClosed() ||
    !workloadWitness.scenarioHarnessPresent ||
    !workloadWitness.workspaceLoaded ||
    new URL(workloadWitness.url).origin !== new URL(appUrl).origin
  ) {
    throw new Error('Playwright/Juggler did not retain control of the loaded SPA after the BiDi report.');
  }

  stage = 'verify-network-audit';
  assertIssue734ApiAuditClean(audit);

  return {
    result: 'passed',
    browser: 'Firefox/' + browserVersion,
    executable: resolvedExecutablePath,
    remoteAgent: {
      protocol: 'WebDriver BiDi',
      bindAddress: '127.0.0.1',
      port: remoteAgentPort,
      privilegedSystemAccess: true,
    },
    juggler: {
      protocol: 'Playwright Firefox Juggler',
      workloadPageRemainedOpen: !page.isClosed(),
      workloadWitness,
    },
    aboutMemory: {
      reportTextBytes: Buffer.byteLength(reportText),
      appOriginPresent: originPresent,
      explicitWindowObjectsTreePresent: explicitTreePresent,
    },
    isolation: {
      auditPassed: true,
      apiRequests: audit.requests.length,
      externalReadsRefused: audit.externalReadsRefused.length,
      webSockets: audit.webSockets.length,
    },
  };
}

let result;
let failure;
try {
  result = await run();
} catch (error) {
  failure = {
    result: 'failed',
    stage,
    message: errorToMessage(error),
  };
} finally {
  await boundedClose('WebDriver BiDi session', async () => reporter?.close());
  await boundedClose('Playwright workload context', async () => context?.close());
  await boundedClose('Playwright/Juggler connection', async () => browser?.close());
  if (browserServer !== undefined) {
    try {
      await withinDeadline(browserServer.close(), 2_500, 'graceful Firefox process close');
    } catch (error) {
      console.error('[perf:#745:firefox-smoke] graceful Firefox close failed: ' + errorToMessage(error));
      try {
        await withinDeadline(browserServer.kill(), 2_500, 'Firefox process kill');
      } catch (killError) {
        console.error('[perf:#745:firefox-smoke] BrowserServer kill failed: ' + errorToMessage(killError));
        const child = browserServer.process();
        if (child.exitCode === null && child.signalCode === null) {
          child.kill('SIGKILL');
        }
      }
    }
  }
}

const output = result ?? failure ?? {
  result: 'failed',
  stage,
  message: 'Smoke test ended without a result.',
};
console.log(JSON.stringify(output, null, 2));
if (output.result !== 'passed') process.exitCode = 1;
