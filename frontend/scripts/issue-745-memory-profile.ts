/**
 * scripts/issue-745-memory-profile.ts
 *
 * Typed browser-profiler boundaries for the narrow Issue #745 tree workload.
 * Allocation samples and post-GC heap observations are deliberately distinct:
 * neither browser's sampling profile is an object-lifetime trace.
 *
 * License: Public Domain (The Unlicense)
 */
import type { CDPSession } from 'playwright-core';

export const ISSUE_745_V8_SAMPLING_INTERVAL_BYTES = 32 * 1024;
export const ISSUE_745_V8_STACK_DEPTH = 128;
export const FIREFOX_RETENTION_COLLECTION_BUTTON = 'Minimize memory usage';
export const FIREFOX_RETENTION_COLLECTION_COMPLETION = 'Memory minimization completed';

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requiredFiniteNonNegative(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new TypeError('Profiler response field "' + field + '" must be a finite non-negative number.');
  }
  return value;
}

function optionalFiniteNonNegative(value: unknown, field: string): number | null {
  if (value === undefined || value === null) return null;
  return requiredFiniteNonNegative(value, field);
}

function optionalSafeInteger(value: unknown, field: string): number | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new TypeError('Profiler response field "' + field + '" must be a safe integer when present.');
  }
  return value;
}

function optionalString(value: unknown, field: string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    throw new TypeError('Profiler response field "' + field + '" must be a string when present.');
  }
  return value;
}

export interface V8HeapUsage {
  readonly usedSizeBytes: number;
  readonly totalSizeBytes: number;
  readonly embedderHeapUsedSizeBytes: number | null;
  readonly backingStorageSizeBytes: number | null;
}

export interface V8AllocationFrame {
  readonly functionName: string | null;
  readonly url: string | null;
  readonly scriptId: string | null;
  readonly lineNumber: number | null;
  readonly columnNumber: number | null;
}

export interface V8AllocationStack {
  readonly framesLeafToRoot: readonly V8AllocationFrame[];
  readonly sampleCount: number;
  readonly estimatedSampledBytes: number;
}

export interface V8AllocationSummary {
  readonly sampleCount: number;
  readonly estimatedSampledBytes: number;
  readonly topStacks: readonly V8AllocationStack[];
}

export interface StartedChromiumMemoryCapture {
  readonly baselineHeap: V8HeapUsage;
  readonly startedAt: string;
}

export interface CompletedChromiumMemoryCapture {
  readonly baselineHeap: V8HeapUsage;
  readonly postGcHeap: V8HeapUsage;
  readonly postGcHeapDeltaBytes: number;
  readonly allocationSummary: V8AllocationSummary;
  readonly allocationProfile: unknown;
  readonly startedAt: string;
  readonly stoppedAt: string;
}

/** Strictly decode Runtime.getHeapUsage; absent optional counters stay absent. */
export function decodeV8HeapUsage(value: unknown): V8HeapUsage {
  if (!isRecord(value)) {
    throw new TypeError('Runtime.getHeapUsage must return an object.');
  }
  return {
    usedSizeBytes: requiredFiniteNonNegative(value.usedSize, 'usedSize'),
    totalSizeBytes: requiredFiniteNonNegative(value.totalSize, 'totalSize'),
    embedderHeapUsedSizeBytes: optionalFiniteNonNegative(
      value.embedderHeapUsedSize,
      'embedderHeapUsedSize',
    ),
    backingStorageSizeBytes: optionalFiniteNonNegative(
      value.backingStorageSize,
      'backingStorageSize',
    ),
  };
}

/**
 * Decode CDP's sampled profile and aggregate its weighted samples by complete
 * allocation stack. The CDP size field is a statistical sample weight, not
 * an exact byte count for an individually observed object.
 */
export function summarizeV8AllocationProfile(value: unknown): V8AllocationSummary {
  if (!isRecord(value) || !isRecord(value.head) || !Array.isArray(value.samples)) {
    throw new TypeError('HeapProfiler sampling profile must contain a head node and samples array.');
  }

  interface NodeEntry {
    readonly parentId: number | null;
    readonly frame: V8AllocationFrame;
  }

  const nodes = new Map<number, NodeEntry>();
  const visitNode = (nodeValue: unknown, parentId: number | null): void => {
    if (!isRecord(nodeValue) || !isRecord(nodeValue.callFrame)) {
      throw new TypeError('HeapProfiler profile contains a malformed node or callFrame.');
    }
    const id = nodeValue.id;
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 0) {
      throw new TypeError('HeapProfiler profile node id must be a non-negative safe integer.');
    }
    if (nodes.has(id)) {
      throw new TypeError('HeapProfiler profile contains duplicate node id ' + id + '.');
    }
    const callFrame = nodeValue.callFrame;
    const lineNumber = optionalSafeInteger(callFrame.lineNumber, 'callFrame.lineNumber');
    const columnNumber = optionalSafeInteger(callFrame.columnNumber, 'callFrame.columnNumber');
    nodes.set(id, {
      parentId,
      frame: {
        functionName: optionalString(callFrame.functionName, 'callFrame.functionName'),
        url: optionalString(callFrame.url, 'callFrame.url'),
        scriptId: optionalString(callFrame.scriptId, 'callFrame.scriptId'),
        lineNumber,
        columnNumber,
      },
    });
    const childrenValue = nodeValue.children;
    if (childrenValue !== undefined && !Array.isArray(childrenValue)) {
      throw new TypeError('HeapProfiler profile node children must be an array when present.');
    }
    if (Array.isArray(childrenValue)) {
      const children: readonly unknown[] = childrenValue;
      for (const child of children) visitNode(child, id);
    }
  };
  visitNode(value.head, null);

  const stacks = new Map<string, {
    readonly framesLeafToRoot: readonly V8AllocationFrame[];
    sampleCount: number;
    estimatedSampledBytes: number;
  }>();
  const samples: readonly unknown[] = value.samples;
  let totalSampledBytes = 0;

  for (const [sampleIndex, sampleValue] of samples.entries()) {
    if (!isRecord(sampleValue)) {
      throw new TypeError('HeapProfiler sample ' + sampleIndex + ' must be an object.');
    }
    const nodeId = sampleValue.nodeId;
    if (typeof nodeId !== 'number' || !Number.isSafeInteger(nodeId) || nodeId < 0) {
      throw new TypeError('HeapProfiler sample ' + sampleIndex + ' has an invalid nodeId.');
    }
    const size = requiredFiniteNonNegative(sampleValue.size, 'samples[' + sampleIndex + '].size');
    requiredFiniteNonNegative(sampleValue.ordinal, 'samples[' + sampleIndex + '].ordinal');

    const framesLeafToRoot: V8AllocationFrame[] = [];
    const visited = new Set<number>();
    let cursor: number | null = nodeId;
    while (cursor !== null) {
      if (visited.has(cursor)) {
        throw new TypeError('HeapProfiler profile node ancestry contains a cycle.');
      }
      visited.add(cursor);
      const entry = nodes.get(cursor);
      if (entry === undefined) {
        throw new TypeError('HeapProfiler sample references absent node id ' + cursor + '.');
      }
      framesLeafToRoot.push(entry.frame);
      cursor = entry.parentId;
    }

    const key = JSON.stringify(framesLeafToRoot);
    const aggregate = stacks.get(key) ?? {
      framesLeafToRoot,
      sampleCount: 0,
      estimatedSampledBytes: 0,
    };
    aggregate.sampleCount += 1;
    aggregate.estimatedSampledBytes += size;
    totalSampledBytes += size;
    if (!Number.isFinite(aggregate.estimatedSampledBytes) || !Number.isFinite(totalSampledBytes)) {
      throw new RangeError('HeapProfiler sampled-byte total exceeds the finite numeric range.');
    }
    stacks.set(key, aggregate);
  }

  const topStacks = [...stacks.values()]
    .map(stack => ({
      framesLeafToRoot: stack.framesLeafToRoot,
      sampleCount: stack.sampleCount,
      estimatedSampledBytes: stack.estimatedSampledBytes,
    }))
    .sort((left, right) =>
      right.estimatedSampledBytes - left.estimatedSampledBytes ||
      JSON.stringify(left.framesLeafToRoot).localeCompare(JSON.stringify(right.framesLeafToRoot)),
    )
    .slice(0, 30);

  return {
    sampleCount: samples.length,
    estimatedSampledBytes: totalSampledBytes,
    topStacks,
  };
}

/** Begin after SPA bootstrap; includes samples from objects later collected by GC. */
export async function startChromiumMemoryCapture(
  session: CDPSession,
): Promise<StartedChromiumMemoryCapture> {
  await session.send('HeapProfiler.enable');
  await session.send('HeapProfiler.collectGarbage');
  const baselineHeap = decodeV8HeapUsage(await session.send('Runtime.getHeapUsage'));
  await session.send('HeapProfiler.startSampling', {
    samplingInterval: ISSUE_745_V8_SAMPLING_INTERVAL_BYTES,
    stackDepth: ISSUE_745_V8_STACK_DEPTH,
    includeObjectsCollectedByMajorGC: true,
    includeObjectsCollectedByMinorGC: true,
  });
  return { baselineHeap, startedAt: new Date().toISOString() };
}

/** Stop at scenario return, then force GC before recording the retained heap. */
export async function stopChromiumMemoryCapture(
  session: CDPSession,
  started: StartedChromiumMemoryCapture,
): Promise<CompletedChromiumMemoryCapture> {
  const response = await session.send('HeapProfiler.stopSampling');
  const allocationProfile: unknown = response.profile;
  const allocationSummary = summarizeV8AllocationProfile(allocationProfile);
  await session.send('HeapProfiler.collectGarbage');
  const postGcHeap = decodeV8HeapUsage(await session.send('Runtime.getHeapUsage'));
  return {
    baselineHeap: started.baselineHeap,
    postGcHeap,
    postGcHeapDeltaBytes: postGcHeap.usedSizeBytes - started.baselineHeap.usedSizeBytes,
    allocationSummary,
    allocationProfile,
    startedAt: started.startedAt,
    stoppedAt: new Date().toISOString(),
  };
}

export interface FirefoxMemoryReportPage {
  goto(url: string, options: { readonly waitUntil: 'commit'; readonly timeout: number }): Promise<unknown>;
  waitForSelector(
    selector: string,
    options: { readonly state: 'visible'; readonly timeout: number },
  ): Promise<unknown>;
  getByRole(
    role: 'button',
    options: { readonly name: string; readonly exact: true },
  ): { click(): Promise<void> };
  waitForFunction(
    predicate: (argument: string) => boolean,
    argument: string,
    options: { readonly timeout: number },
  ): Promise<unknown>;
  locator(selector: string): {
    click(): Promise<void>;
    innerText(): Promise<string>;
  };
}

export interface FirefoxMemoryReportContext {
  newPage(): Promise<FirefoxMemoryReportPage>;
  close(): Promise<void>;
}

export interface FirefoxMemoryReportBrowser {
  newContext(): Promise<FirefoxMemoryReportContext>;
}

export type FirefoxMemoryReportPhase = 'baseline' | 'post-scenario';

export interface FirefoxMemoryReport {
  readonly kind: 'firefox-about-memory-report';
  readonly captureContext: 'isolated-unrouted-sibling';
  readonly phase: FirefoxMemoryReportPhase;
  readonly appOrigin: string;
  readonly measuredAt: string;
  readonly collectionOperation: 'global-heap-minimization';
  readonly reportText: string;
}

/** Translate the raw about:memory page into a validated report contract. */
export function decodeFirefoxMemoryReport(
  reportText: string,
  appUrl: string,
  phase: FirefoxMemoryReportPhase,
  measuredAt: string,
): FirefoxMemoryReport {
  const appOrigin = new URL(appUrl).origin;
  if (
    !reportText.includes('explicit') ||
    !reportText.includes('window-objects') ||
    !reportText.includes(appOrigin)
  ) {
    throw new TypeError(
      'Firefox about:memory report is missing the explicit/window-objects tree or the benchmark app origin.',
    );
  }
  if (reportText.trim().length === 0 || measuredAt.length === 0) {
    throw new TypeError('Firefox about:memory report text and timestamp must be non-empty.');
  }
  return {
    kind: 'firefox-about-memory-report',
    captureContext: 'isolated-unrouted-sibling',
    phase,
    appOrigin,
    measuredAt,
    collectionOperation: 'global-heap-minimization',
    reportText,
  };
}

/**
 * Capture one report in a fresh about:memory page. The fresh page matters:
 * Mozilla documents that repeatedly measuring in one about:memory page makes
 * the measurement page itself grow as its report DOM is rebuilt.
 */
export async function captureFirefoxMemoryReport(
  browser: FirefoxMemoryReportBrowser,
  appUrl: string,
  phase: FirefoxMemoryReportPhase,
): Promise<FirefoxMemoryReport> {
  // Do not reuse the workload BrowserContext: its global request-deny route
  // intentionally blocks non-app origins and would prevent about:memory from
  // loading Firefox's own `chrome://global/` stylesheets and scripts. A sibling context is isolated
  // from that route while Firefox's global memory reporters still observe
  // the application page across the same browser instance.
  const reportContext = await browser.newContext();
  try {
    const reportPage = await reportContext.newPage();
    await reportPage.goto('about:memory', { waitUntil: 'commit', timeout: 30_000 });
    // about:memory builds its controls from window.onload. The commit event is
    // only a navigation boundary; the visible control is the readiness witness.
    await reportPage.waitForSelector('#measureButton', { state: 'visible', timeout: 30_000 });
    await reportPage.getByRole('button', {
      name: FIREFOX_RETENTION_COLLECTION_BUTTON,
      exact: true,
    }).click();
    await reportPage.waitForFunction(
      completion => document.body?.innerText.includes(completion) ?? false,
      FIREFOX_RETENTION_COLLECTION_COMPLETION,
      { timeout: 60_000 },
    );
    await reportPage.locator('#measureButton').click();
    const appOrigin = new URL(appUrl).origin;
    await reportPage.waitForFunction(
      origin => {
        const text = document.body?.innerText ?? '';
        return document.title.includes('live measurement') &&
          text.includes(origin) &&
          text.includes('explicit') &&
          text.includes('window-objects');
      },
      appOrigin,
      { timeout: 60_000 },
    );
    const reportText = await reportPage.locator('body').innerText();
    return decodeFirefoxMemoryReport(
      reportText,
      appUrl,
      phase,
      new Date().toISOString(),
    );
  } finally {
    await reportContext.close();
  }
}
