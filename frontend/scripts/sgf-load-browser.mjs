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
import { errorToMessage } from '../src/lib/error-message.ts';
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
const locallyFulfilledRequests = [];
const browserConsoleDiagnostics = [];
let cpuProfile;
let heapProfile;
const profileErrors = [];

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
  // browser.contexts()[0]. All benchmark requests/pages belong to this context.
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

    // The app bootstrap requests the tag dictionary even when the harness
    // deliberately refuses local-user authentication. An empty local
    // dictionary is sufficient for the SGF benchmark and avoids an
    // unrelated unauthenticated backend read.
    if (method === 'GET' && pathname === '/stats/tags') {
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

    if (method === 'POST' && pathname.endsWith('/positions/hash-batch')) {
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

    // closeBoard invokes the persistence owner for local cache cleanup.
    // A local 204 preserves the service's complete success path (including
    // forgetBoard) without issuing a DELETE to the backend.
    if (method === 'DELETE' && pathname.startsWith('/analysis-bundles/')) {
      locallyFulfilledRequests.push({
        method,
        pathname,
        status: 204,
        reason: 'local synthetic-board teardown; no backend DELETE',
      });
      await route.fulfill({ status: 204, body: '' });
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
    `[sgf-load-browser] url=${url} fixture=${fixture} ${connectUrl ? `connect=${connectUrl}` : `headed=${headed}`}`,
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
      // The Node runner also accepts one explicit .sgf path, in which case
      // its report's relativePath is just that filename. Preserve that useful
      // single-file mode without pretending a cross-runtime comparison ran.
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
      locallyFulfilledRequests,
      browserConsoleDiagnostics,
      hashBatchRequests: 'satisfied locally by deterministic stub; no backend request was sent',
    },
  };

  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, JSON.stringify(completed, null, 2) + '\n', 'utf8');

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
