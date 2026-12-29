#!/usr/bin/env node
/**
 * Isolated SPA benchmark driver for issue #733.
 *
 * Optional live mode:
 *   node scripts/sgf-load-browser.mjs --fixture variation-rich --connect http://127.0.0.1:9222
 *
 * Local launch uses Playwright's managed Chromium by default. Set
 * SGF_BENCH_CHROMIUM=/path/to/chromium to select a system executable.
 *
 * A new non-persistent BrowserContext is ALWAYS created. In CDP mode this
 * never borrows the connected browser's default/user context or pre-existing
 * pages, and teardown closes only the new context.
 */
import { chromium } from 'playwright-core';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';
import { errorToMessage } from '../src/lib/error-message.ts';
import {
  isWithinLibraryImportSourceByteBudget,
  LIBRARY_IMPORT_BUDGET,
} from '../src/services/library-import-budget.ts';
import { chromiumLaunchOptions, readFlagValue } from './sgf-load-cli.mjs';
import {
  readNodeReportInput,
  selectNodeReportFixture,
  selectNodeReportInput,
} from './sgf-load-report-input.mjs';

const argv = process.argv.slice(2);

function flag(name, fallback) {
  return readFlagValue(argv, name, fallback);
}
function integerFlag(name, fallback, minimum) {
  const raw = flag(name, String(fallback));
  const value = Number(raw);
  if (!Number.isInteger(value) || value < minimum) {
    throw new RangeError(`--${name} must be an integer >= ${minimum}; received ${raw}.`);
  }
  return value;
}

const fixture = flag('fixture', 'variation-rich');
const url = flag('url', 'http://localhost:5173');
const connectUrl = flag('connect', undefined);
const headed = argv.includes('--headed');
const warmups = integerFlag('warmups', 2, 0);
const repetitions = integerFlag('repetitions', 5, 5);
const importFileCount = integerFlag('import-files', 0, 0);
const importFileBytes = integerFlag('import-file-bytes', 10 * 1024, 64);
const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const viteEnvironment = loadEnv('development', frontendRoot, '');
const apiOrigin = new URL(flag(
  'api-origin',
  viteEnvironment.VITE_API_BASE_URL ?? 'http://localhost:8764',
)).origin;
const appOrigin = new URL(url).origin;
const outputPath = resolve(process.cwd(), flag(
  'out',
  `.benchmarks/sgf-load/browser-${fixture}-benchmark.json`,
));
const nodeReportSelection = selectNodeReportInput(argv, process.cwd());
const nodeReportPath = nodeReportSelection.path;

if (!['variation-rich', 'mainline-control'].includes(fixture)) {
  throw new TypeError(`Unknown fixture "${fixture}".`);
}

let browser;
let context;
let page;
let cdp;
const blockedMutations = [];
const refusedExternalReads = [];
const locallyFulfilledRequests = [];
const boundedImportRequests = [];
let nextSyntheticGameId = 1;
const browserConsoleDiagnostics = [];
let cpuProfile;
let heapProfile;
const profileErrors = [];


async function runImportScenarioInPage(page, fileCount, fileBytes) {
  return page.evaluate(async ({ fileCount: count, fileBytes: size }) => {
    const { runSgfImportBrowserScenario } = await import(
      '/src/benchmarks/sgf-import-browser-scenario.ts'
    );
    return runSgfImportBrowserScenario(count, size);
  }, { fileCount, fileBytes });
}

function frameName(node) {
  const frame = node.callFrame ?? {};
  return {
    functionName: frame.functionName || '(anonymous)',
    url: frame.url || null,
    lineNumber: frame.lineNumber ?? null,
    columnNumber: frame.columnNumber ?? null,
  };
}

function summarizeCpuProfile(profile) {
  if (!profile?.nodes) return [];
  return [...profile.nodes]
    .filter(node => (node.hitCount ?? 0) > 0)
    .sort((left, right) => (right.hitCount ?? 0) - (left.hitCount ?? 0))
    .slice(0, 30)
    .map(node => ({ ...frameName(node), hitCount: node.hitCount ?? 0 }));
}

function summarizeHeapProfile(profile) {
  if (!profile?.head) return [];
  const totals = new Map();
  const stack = [profile.head];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node) continue;
    const frame = frameName(node);
    const key = `${frame.functionName}|${frame.url}|${frame.lineNumber}|${frame.columnNumber}`;
    const current = totals.get(key) ?? { ...frame, sampledBytes: 0 };
    current.sampledBytes += node.selfSize ?? 0;
    totals.set(key, current);
    for (const child of node.children ?? []) stack.push(child);
  }
  return [...totals.values()]
    .sort((left, right) => right.sampledBytes - left.sampledBytes)
    .slice(0, 30);
}

try {
  const nodeReportContent = await readNodeReportInput(nodeReportSelection);
  const nodeReport = nodeReportContent === null ? null : JSON.parse(nodeReportContent);
  // An explicitly selected report is validated before launching Chromium.
  // The selector preserves the one-file Node-runner mode, then the full
  // witness/byte comparison below verifies that sole entry against this fixture.
  const nodeFixture = nodeReport === null
    ? undefined
    : selectNodeReportFixture(nodeReport, nodeReportSelection, fixture);

  browser = connectUrl
    ? await chromium.connectOverCDP(connectUrl)
    : await chromium.launch(chromiumLaunchOptions(process.env.SGF_BENCH_CHROMIUM, !headed));

  // Critical isolation invariant: even when connected over CDP, never use
  // ambient browser contexts. All benchmark requests/pages belong to this context.
  context = await browser.newContext();
  page = await context.newPage();

  page.on('console', message => {
    if (message.type() === 'error') {
      const location = message.location();
      const diagnostic = {
        kind: 'console-error',
        text: message.text(),
        url: location.url || null,
        lineNumber: location.lineNumber ?? null,
        columnNumber: location.columnNumber ?? null,
      };
      browserConsoleDiagnostics.push(diagnostic);
      console.error(
        `[browser:console] ${diagnostic.url ?? '(no source URL)'}:${diagnostic.lineNumber ?? '?'} ${diagnostic.text}`,
      );
    }
  });
  page.on('pageerror', error => {
    const diagnostic = { kind: 'page-error', message: error.message };
    browserConsoleDiagnostics.push(diagnostic);
    console.error(`[browser:pageerror] ${error.message}`);
  });

  await page.route('**/*', async route => {
    const request = route.request();
    const method = request.method().toUpperCase();
    const requestUrl = new URL(request.url());
    const pathname = requestUrl.pathname;

    // All backend traffic in this harness is isolated to deterministic local
    // API responses. The configured API origin is explicit so a custom
    // VITE_API_BASE_URL can be supplied with --api-origin.
    const isBackendRequest = requestUrl.origin === apiOrigin;
    const isAppRequest = requestUrl.origin === appOrigin;
    if (!isBackendRequest && !isAppRequest) {
      refusedExternalReads.push(`${method} ${request.url()}`);
      await route.abort('blockedbyclient');
      return;
    }

    // The app bootstrap requests the tag dictionary even though this harness
    // deliberately does not authenticate a real user. An empty local
    // dictionary is sufficient for the import benchmark.
    if (isBackendRequest && method === 'GET' && pathname === '/stats/tags') {
      locallyFulfilledRequests.push({
        method,
        pathname,
        status: 200,
        reason: 'empty tag dictionary for isolated benchmark bootstrap',
      });
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: '[]',
      });
      return;
    }

    if (isBackendRequest && method === 'POST' && pathname.endsWith('/positions/hash-batch')) {
      let body = {};
      try { body = request.postDataJSON() ?? {}; } catch { /* invalid body is returned empty */ }
      const rawContents = Array.isArray(body.raw_contents) ? body.raw_contents : [];
      const contentHashes = rawContents.map((_, index) =>
        (index + 1).toString(16).padStart(64, '0'),
      );
      locallyFulfilledRequests.push({
        method,
        pathname,
        status: 200,
        itemCount: rawContents.length,
        reason: 'deterministic local hash-batch response; no backend request',
      });
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ content_hashes: contentHashes }),
      });
      return;
    }

    if (isBackendRequest && method === 'POST' && pathname.endsWith('/library/games/import')) {
      const requestBytes = request.postDataBuffer()?.byteLength ?? 0;
      let body;
      try {
        body = request.postDataJSON();
      } catch (error) {
        throw new Error('Synthetic import endpoint received invalid JSON.', { cause: error });
      }
      if (typeof body !== 'object' || body === null || !Array.isArray(body.games)) {
        throw new TypeError('Synthetic import request must contain a games array.');
      }
      const games = body.games;
      if (games.length === 0 || games.length > LIBRARY_IMPORT_BUDGET.maxFilesPerBatch) {
        throw new RangeError(
          'Synthetic import request file count is outside its budget: ' + games.length,
        );
      }
      if (
        !Number.isSafeInteger(requestBytes) ||
        requestBytes <= 0 ||
        requestBytes > LIBRARY_IMPORT_BUDGET.maxRequestBodyBytes
      ) {
        throw new RangeError(
          'Synthetic import request body exceeds its byte budget: ' + requestBytes,
        );
      }

      let sourceBytes = 0;
      for (let index = 0; index < games.length; index += 1) {
        const game = games[index];
        if (typeof game !== 'object' || game === null || typeof game.raw_content !== 'string') {
          throw new TypeError('Synthetic import item ' + index + ' must carry raw_content text.');
        }
        if (game.source_path !== null && typeof game.source_path !== 'string') {
          throw new TypeError('Synthetic import item ' + index + ' has an invalid source_path.');
        }
        sourceBytes += Buffer.byteLength(game.raw_content, 'utf8');
      }
      if (!isWithinLibraryImportSourceByteBudget(games.length, sourceBytes, LIBRARY_IMPORT_BUDGET)) {
        throw new RangeError(
          'Synthetic multi-file import source bytes exceed their batch budget: ' +
            sourceBytes + ' > ' + LIBRARY_IMPORT_BUDGET.maxSourceBytesPerBatch,
        );
      }

      const requestRecord = {
        method,
        pathname,
        status: 200,
        fileCount: games.length,
        sourceBytes,
        bodyBytes: requestBytes,
        reason: 'validated deterministic local import response; no backend request',
      };
      boundedImportRequests.push(requestRecord);
      locallyFulfilledRequests.push(requestRecord);
      const outcomes = games.map(() => {
        const gameId = nextSyntheticGameId++;
        return {
          status: 'created',
          game_id: gameId,
          client_game_id: '11111111-2222-3333-4444-555555555555',
          display_ordinal: gameId,
        };
      });
      if (outcomes.length !== games.length) {
        throw new Error('Synthetic import stub lost per-file outcome cardinality.');
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ outcomes }),
      });
      return;
    }

    // closeBoard invokes the persistence owner for local cache cleanup.
    // A local 204 preserves the service's complete success path (including
    // forgetBoard) without issuing a DELETE to the backend.
    if (isBackendRequest && method === 'DELETE' && pathname.startsWith('/analysis-bundles/')) {
      locallyFulfilledRequests.push({
        method,
        pathname,
        status: 204,
        reason: 'local synthetic-board teardown; no backend DELETE',
      });
      await route.fulfill({ status: 204, body: '' });
      return;
    }

    if (isBackendRequest) {
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
        blockedMutations.push({ method, pathname });
        await route.abort('blockedbyclient');
        return;
      }
      const stub = {
        method,
        pathname,
        status: 404,
        reason: 'unmodeled backend read refused by the isolated benchmark API stub',
      };
      locallyFulfilledRequests.push(stub);
      await route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({ detail: 'isolated SGF benchmark: no stub for this read endpoint' }),
      });
      return;
    }
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      blockedMutations.push({ method, pathname });
      await route.abort('blockedbyclient');
      return;
    }
    await route.continue();
  });

  console.log(
    `[sgf-load-browser] url=${url} apiOrigin=${apiOrigin} fixture=${fixture} ${connectUrl ? `connect=${connectUrl}` : `headed=${headed}`}`,
  );
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 });
  await page.waitForFunction(() => !!window.__sgfLoadBenchmark, null, { timeout: 30_000 });

  cdp = await context.newCDPSession(page);
  try {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.start');
    await cdp.send('HeapProfiler.enable');
    await cdp.send('HeapProfiler.startSampling', { samplingInterval: 16384 });
  } catch (error) {
    profileErrors.push(String(error));
  }

  const report = await page.evaluate(
    ({ fixtureId, warmupCount, repetitionCount }) =>
      window.__sgfLoadBenchmark.run(fixtureId, warmupCount, repetitionCount),
    { fixtureId: fixture, warmupCount: warmups, repetitionCount: repetitions },
  );

  const importRequestStart = boundedImportRequests.length;
  const importReport = importFileCount > 0
    ? await runImportScenarioInPage(page, importFileCount, importFileBytes)
    : null;
  const importRequests = boundedImportRequests.slice(importRequestStart);
  if (importReport !== null) {
    const expectedRequests =
      importReport.library.metrics.requestCount +
      importReport.wizardFinish.metrics.requestCount;
    const actualFileCount = importRequests.reduce(
      (total, request) => total + request.fileCount,
      0,
    );
    const peakRequestBodyBytes = Math.max(0, ...importRequests.map(request => request.bodyBytes));
    if (importRequests.length !== expectedRequests) {
      throw new Error(
        'Browser import transport count mismatch: expected ' +
          expectedRequests + ', observed ' + importRequests.length + '.',
      );
    }
    if (actualFileCount !== importFileCount * 2) {
      throw new Error(
        'Browser import transport cardinality mismatch: expected ' +
          (importFileCount * 2) + ', observed ' + actualFileCount + '.',
      );
    }
    if (peakRequestBodyBytes > importReport.budget.maxRequestBodyBytes) {
      throw new Error('Browser import transport exceeded the serialized request byte budget.');
    }
  }

  try {
    if (profileErrors.length === 0) {
      const stoppedHeap = await cdp.send('HeapProfiler.stopSampling');
      heapProfile = summarizeHeapProfile(stoppedHeap.profile);
      const stoppedCpu = await cdp.send('Profiler.stop');
      cpuProfile = summarizeCpuProfile(stoppedCpu.profile);
    }
  } catch (error) {
    profileErrors.push(String(error));
  }

  let nodeComparison = { status: 'not-provided', reportPath: nodeReportPath };
  if (nodeReport !== null) {
    const expectedRelativePath = `shared/${fixture}.sgf`;
    const browserRun = report.measuredRuns[0];
    if (!browserRun) throw new Error('The browser report has no measured run.');
    if (!nodeFixture) {
      // Only the implicit default report is optional. Explicit single-file
      // reports are selected and fully compared before being marked matched.
      nodeComparison = {
        status: 'fixture-not-in-node-report',
        reportPath: nodeReportPath,
        expectedRelativePath,
      };
    } else {
      const graphMatches =
        JSON.stringify(nodeFixture.graphWitness) === JSON.stringify(browserRun.graphWitness);
      const sizeMatches = nodeFixture.fileSizeBytes === browserRun.sourceBytes;
      if (!graphMatches || !sizeMatches) {
        throw new Error(
          `Node/browser fixture mismatch for ${expectedRelativePath}: ` +
          `Node checksum=${nodeFixture.graphWitness?.structuralChecksum}, ` +
          `browser checksum=${browserRun.graphWitness.structuralChecksum}, ` +
          `Node bytes=${nodeFixture.fileSizeBytes}, browser bytes=${browserRun.sourceBytes}.`,
        );
      }
      nodeComparison = {
        status: 'matched',
        reportPath: nodeReportPath,
        relativePath: nodeFixture.relativePath,
        structuralChecksum: browserRun.graphWitness.structuralChecksum,
        sourceBytes: browserRun.sourceBytes,
      };
    }
  }

  const completed = {
    ...report,
    importReport,
    importTransport: {
      requests: importRequests,
      requestCount: importRequests.length,
      totalFilesSent: importRequests.reduce((total, request) => total + request.fileCount, 0),
      peakRequestBodyBytes: Math.max(0, ...importRequests.map(request => request.bodyBytes)),
    },
    nodeComparison,
    profiling: {
      available: profileErrors.length === 0,
      errors: profileErrors,
      cpuHotFrames: cpuProfile ?? [],
      allocationHotFrames: heapProfile ?? [],
    },
    transportSafety: {
      freshNonPersistentContext: true,
      connectedDefaultContextUsed: false,
      preExistingPagesTouched: false,
      blockedMutatingRequests: blockedMutations,
      externalRequestsRefused: refusedExternalReads,
      appOrigin,
      apiOrigin,
      locallyFulfilledRequests,
      boundedImportRequests,
      browserConsoleDiagnostics,
      hashBatchRequests: 'satisfied locally by deterministic stub; no backend request was sent',
    },
  };

  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, JSON.stringify(completed, null, 2) + '\n', 'utf8');
  if (refusedExternalReads.length > 0) {
    throw new Error(
      `Capture refused ${refusedExternalReads.length} request(s) outside the configured app/API origins; see transportSafety.externalRequestsRefused in ${outputPath}.`,
    );
  }

  console.log(
    `[sgf-load-browser] fixture=${fixture} graphNodes=${report.measuredRuns[0].graphWitness.engineNodeCount}` +
    ` repetitions=${report.repetitionCount} checksum=${report.measuredRuns[0].graphWitness.structuralChecksum}`,
  );
  for (const [phase, summary] of Object.entries(report.summary)) {
    if (summary.status !== 'measured') continue;
    console.log(
      `  ${phase.padEnd(36)} median=${summary.medianMs?.toFixed(3) ?? 'n/a'}ms` +
      ` p90=${summary.p90Ms?.toFixed(3) ?? 'n/a'}ms`,
    );
  }
  if (importReport !== null) {
    console.log(
      `[sgf-import-browser] files=${importReport.fileCount} logicalMiB=${importReport.logicalSourceMiB.toFixed(1)}` +
      ` reads=${importReport.fileTextReads} requests=${importRequests.length}` +
      ` peakRequestMiB=${(Math.max(0, ...importRequests.map(request => request.bodyBytes)) / (1024 * 1024)).toFixed(2)}`,
    );
  }
  console.log(`[sgf-load-browser] wrote JSON report: ${outputPath}`);
} catch (error) {
  console.error(`[sgf-load-browser] FAILED: ${errorToMessage(error)}`);
  process.exitCode = 1;
} finally {
  if (cdp) {
    try { await cdp.detach(); } catch { /* page/context may have ended */ }
  }
  if (context) {
    try { await context.close(); } catch { /* page/context may have ended */ }
  }
  // With connectOverCDP Playwright closes only its connection. The remote
  // Chromium process and all contexts/pages not created here remain untouched.
  if (browser) await browser.close();
}
