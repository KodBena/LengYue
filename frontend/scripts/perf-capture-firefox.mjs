#!/usr/bin/env node
/**
 * scripts/perf-capture-firefox.mjs
 *
 * Launch a fresh, isolated Playwright Firefox context for issue #734. The
 * script applies the same synthetic identity and closed API policy as the
 * Chromium harness, then pauses so Firefox DevTools Performance can record
 * the exact same deterministic SPA workload.
 *
 * Usage (from frontend/):
 *   npm run perf:capture:firefox -- keyboard-autorepeat
 *   npm run perf:capture:firefox -- tree-expand-collapse --expansion-cycles 10
 *
 * Start DevTools Performance recording at the first prompt; stop and save the
 * profile at the second. The launched context is never backed by a user
 * Firefox profile and never connects to the configured backend.
 *
 * License: Public Domain (The Unlicense)
 */
import { firefox } from 'playwright-core';
import { loadEnv } from 'vite';
import { createOwnedBenchmarkBrowserSession } from './perf-browser-session.ts';
import {
  assertIssue734ApiAuditClean,
  installIssue734BrowserIsolation,
} from './perf-browser-api.ts';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
const scenario = argv[0];
const supportedScenarios = ['keyboard-autorepeat', 'tree-expand-collapse'] as const;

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
  if (!Number.isFinite(parsed)) throw new TypeError(`--${name} must be finite; received ${value}.`);
  return parsed;
}

if (!scenario || !supportedScenarios.includes(scenario)) {
  console.error(
    `usage: npm run perf:capture:firefox -- <${supportedScenarios.join('|')}> [--url URL] [--api-origin URL] [--warmups N] [--repetitions N] [--expansion-cycles N] [--key-repeats N] [--key-initial-delay-ms N] [--key-repeat-hz N]`,
  );
  process.exit(2);
}

const url = flag('url', 'http://localhost:5173');
const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const viteEnvironment = loadEnv('development', frontendRoot, '');
const apiBaseUrl = flag(
  'api-origin',
  viteEnvironment.VITE_API_BASE_URL ?? 'http://localhost:8764',
);
const executablePath = flag('executable', process.env.FIREFOX_EXECUTABLE);
const outDir = resolve(flag('out', join(homedir(), 'w', 'vdc', 'firefox_profiles')));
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

const readline = createInterface({ input: process.stdin, output: process.stdout });
const pause = prompt => new Promise(resolveAnswer => readline.question(prompt, resolveAnswer));
const stamp = new Date().toISOString().replace(/[:.]/gu, '-');
const auditPath = join(outDir, `${scenario}-${stamp}.isolation.json`);

let browser;
let benchmarkSession;
let page;
let audit;
let auditWritten = false;
let scenarioCompleted = false;
let scenarioFailure = null;

async function writeAudit(failure) {
  if (!audit || auditWritten) return;
  await mkdir(dirname(auditPath), { recursive: true });
  await writeFile(auditPath, JSON.stringify({
    schemaVersion: 1,
    benchmark: 'issue-734-browser-isolation',
    browser: 'firefox',
    apiOrigin: audit.apiOrigin,
    appOrigin: audit.appOrigin,
    syntheticIdentity: 'local_user (in-memory API stub only)',
    persistentStorageClearedBeforeBootstrap: true,
    realBackendRequests: 0,
    requests: audit.requests,
    webSockets: audit.webSockets,
    externalReadsRefused: audit.externalReadsRefused,
    valid: scenarioCompleted && failure === null,
    failure,
  }, null, 2) + '\n', 'utf8');
  auditWritten = true;
  console.log(`[perf:#734:firefox] wrote isolation audit → ${auditPath}`);
}

try {
  const launchOptions = {
    headless: false,
    ...(executablePath === undefined ? {} : { executablePath }),
  };
  browser = await firefox.launch(launchOptions);
  benchmarkSession = await createOwnedBenchmarkBrowserSession(browser);
  const context = benchmarkSession.context;
  audit = await installIssue734BrowserIsolation(context, url, apiBaseUrl);

  page = await context.newPage();
  await page.bringToFront();
  page.on('console', message => console.log(`  [page:${message.type()}] ${message.text()}`));
  page.on('pageerror', error => console.error(`  [page:error] ${error.message}`));

  console.log(`[perf:#734:firefox] loading ${url}`);
  await page.goto(url, { waitUntil: 'load', timeout: 30_000 });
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

  await page.evaluate(config => {
    window.__issue734BenchmarkConfig = config;
  }, cfg);
  console.log('[perf:#734:firefox] fresh isolated page is ready.');
  console.log('[perf:#734:firefox] open DevTools → Performance and start recording this page.');
  await pause('Press ENTER here to start the scenario… ');

  console.log(`[perf:#734:firefox] running ${scenario} through the in-SPA DEBUG control`);
  try {
    await page.getByRole('button', { name: 'DEBUG' }).click();
    await page.getByTestId(`issue734-run-${scenario}`).click();
    await page.waitForFunction(() => {
      const state = document
        .querySelector('[data-testid="issue734-benchmark-status"]')
        ?.getAttribute('data-state');
      return state === 'complete' || state === 'failed';
    }, null, { timeout: 10 * 60_000 });
    const runState = await page
      .getByTestId('issue734-benchmark-status')
      .getAttribute('data-state');
    if (runState !== 'complete') {
      throw new Error('in-SPA #734 control reported a failed workload');
    }
    scenarioCompleted = true;
  } catch (error) {
    scenarioFailure = error instanceof Error ? error.message : String(error);
    console.error(`[perf:#734:firefox] scenario failed: ${scenarioFailure}`);
  }

  let auditFailure = null;
  try {
    assertIssue734ApiAuditClean(audit);
  } catch (error) {
    auditFailure = error instanceof Error ? error.message : String(error);
    console.error(`[perf:#734:firefox] isolation audit failed: ${auditFailure}`);
  }
  await writeAudit(auditFailure ?? scenarioFailure);
  console.log('[perf:#734:firefox] stop the Performance recording and save the raw profile.');
  await pause('Press ENTER here after saving the profile to close Firefox… ');

  if (scenarioFailure !== null) throw new Error(scenarioFailure);
  if (auditFailure !== null) throw new Error(auditFailure);
  console.log('[perf:#734:firefox] capture completed; preserve the profile, console summary, and isolation audit together.');
} finally {
  if (page) {
    try {
      await page.evaluate(() => window.__perfScenario?.disconnect?.());
    } catch (error) {
      console.warn(`[perf:#734:firefox] scenario disconnect during teardown failed: ${error?.message ?? error}`);
    }
  }

  if (audit && !auditWritten) {
    let auditFailure = scenarioFailure;
    try {
      assertIssue734ApiAuditClean(audit);
    } catch (error) {
      auditFailure ??= error instanceof Error ? error.message : String(error);
    }
    await writeAudit(auditFailure ?? 'scenario did not complete');
  }

  try {
    await benchmarkSession?.close();
  } finally {
    try {
      await browser?.close();
    } finally {
      readline.close();
    }
  }
}
