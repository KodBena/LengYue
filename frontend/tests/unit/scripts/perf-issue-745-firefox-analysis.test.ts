/**
 * tests/unit/scripts/perf-issue-745-firefox-analysis.test.ts
 *
 * Contract tests for workload-scoped Gecko allocation weights and retained
 * about:memory subtree reduction.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import {
  analyzeIssue745FirefoxMemory,
  analyzeIssue745GeckoAllocations,
  validateIssue745FirefoxCaptureAttestation,
} from '../../../scripts/issue-745-firefox-analysis';

const APP_ORIGIN = 'http://localhost:5173';

function userTiming(name: string) {
  return {
    type: 'UserTiming',
    name,
    entryType: 'mark',
  };
}

function allocation(
  size: number,
  inNursery: boolean,
  stackIndex: number | null = 0,
) {
  return {
    type: 'JS allocation',
    className: 'TreeNode',
    typeName: 'JSObject',
    coarseType: 'Object',
    size,
    inNursery,
    stack: {
      name: 'SyncProfile',
      pid: 7,
      tid: 9,
      processType: 'tab',
      markers: { schema: {}, data: [] },
      samples: {
        schema: { stack: 0, time: 1, eventDelay: 2 },
        data: [[stackIndex, 0, 0]],
      },
    },
  };
}

function marker(nameIndex: number, time: number, data: unknown) {
  return [nameIndex, time, null, 0, 0, data];
}

interface GeckoProfileOptions {
  readonly scenarioStart?: boolean;
  readonly scenarioEnd?: boolean;
  readonly duplicateScenarioStart?: boolean;
  readonly duplicateScenarioEnd?: boolean;
  readonly payloadlessMarker?: boolean;
  readonly measuredRepetitions?: number;
}

function geckoProfile(
  allocationSizes = [8, 64, 128, 32, 256],
  options: GeckoProfileOptions = {},
) {
  const strings = ['UserTiming', 'JS allocation', 'TreeNodeFactory', 'PlainMarker'];
  const markerRows: unknown[][] = [];
  const measuredRepetitions = options.measuredRepetitions ?? 1;
  if (!Number.isSafeInteger(measuredRepetitions) || measuredRepetitions < 1) {
    throw new RangeError('measuredRepetitions must be positive.');
  }
  if (options.scenarioStart !== false) {
    markerRows.push(marker(0, 2, userTiming('scenario:tree-expand-collapse:start')));
  }
  if (options.duplicateScenarioStart === true) {
    markerRows.push(marker(0, 3, userTiming('scenario:tree-expand-collapse:start')));
  }
  markerRows.push(marker(1, 1, allocation(allocationSizes[0] ?? 8, false)));
  if (options.payloadlessMarker === true) {
    // Gecko rows may omit the optional data cell when a marker has no payload.
    // The row still carries its required timing/category/name columns.
    markerRows.push([3, 4, null, 0, 0]);
  }

  let lastSampleEnd = 10;
  for (let index = 0; index < measuredRepetitions; index += 1) {
    const start = 5 + index * 6;
    const sampleName = 'sample-' + (index + 1);
    markerRows.push(marker(0, start, userTiming('scenario:tree-expand-collapse:' + sampleName + ':start')));
    markerRows.push(marker(1, start + 1, allocation(allocationSizes[1] ?? 64, true)));
    markerRows.push(marker(1, start + 3, allocation(allocationSizes[2] ?? 128, false)));
    markerRows.push(marker(0, start + 5, userTiming('scenario:tree-expand-collapse:' + sampleName + ':end')));
    lastSampleEnd = start + 5;
  }

  markerRows.push(marker(1, lastSampleEnd + 2, allocation(allocationSizes[3] ?? 32, true)));
  if (options.scenarioEnd !== false) {
    markerRows.push(marker(
      0,
      lastSampleEnd + 5,
      userTiming('scenario:tree-expand-collapse:end'),
    ));
  }
  if (options.duplicateScenarioEnd === true) {
    markerRows.push(marker(
      0,
      lastSampleEnd + 6,
      userTiming('scenario:tree-expand-collapse:end'),
    ));
  }
  markerRows.push(marker(1, lastSampleEnd + 8, allocation(allocationSizes[4] ?? 256, false)));
  markerRows.sort((left, right) => Number(left[1]) - Number(right[1]));

  return {
    meta: {
      version: 20,
      startTime: 1_000,
      interval: 1,
      product: 'Firefox',
      platform: 'Linux',
      categories: [{ name: 'JavaScript', subcategories: ['Other'] }],
    },
    threads: [{
      name: 'GeckoMain',
      processName: 'Web Content',
      processType: 'tab',
      pid: 7,
      tid: 9,
      samples: {
        schema: { stack: 0, time: 1 },
        data: [[null, 0], [null, 100]],
      },
      markers: {
        schema: { name: 0, startTime: 1, endTime: 2, phase: 3, category: 4, data: 5 },
        data: markerRows,
      },
      frameTable: {
        schema: { location: 0 },
        data: [[2]],
      },
      stackTable: {
        schema: { prefix: 0, frame: 1 },
        data: [[null, 0]],
      },
      stringTable: strings,
    }],
  };
}

function memorySnapshot(
  phase: 'baseline' | 'post-scenario',
  explicitMb: number,
  windowObjectsMb: number,
  appMb: number,
) {
  return {
    phase,
    measuredAt: phase === 'baseline' ? '2026-12-28T14:00:00.000Z' : '2026-12-28T14:02:00.000Z',
    appOrigin: APP_ORIGIN,
    reportText: [
      explicitMb.toFixed(2) + ' MB (100.0%) -- explicit',
      '├──' + windowObjectsMb.toFixed(2) + ' MB (50.0%) -- window-objects',
      '│  ├──' + appMb.toFixed(2) + ' MB (20.0%) -- top(' + APP_ORIGIN + '/, id=1)/active',
      '│  │  ├──' + (appMb / 2).toFixed(2) + ' MB (10.0%) -- js-compartment(shared)',
      '│  │  └──' + (appMb / 4).toFixed(2) + ' MB (5.0%) -- js-zone(shared)',
    ].join('\n'),
  };
}

describe('Issue #745 Gecko JS allocation analysis', () => {
  it('scopes byte-weighted allocation records to the scenario and measured repetition', () => {
    const result = analyzeIssue745GeckoAllocations(geckoProfile(), 1);
    expect(result.allocations.status).toBe('admitted');
    expect(result.allocations.scope).toMatchObject({
      kind: 'full-scenario',
      envelope: {
        startMs: 2,
        endMs: 15,
        durationMs: 13,
        sourceProcess: 'Web Content',
        sourceThread: 'GeckoMain',
      },
    });
    expect(result.allocations.allocationRecordsInProfile).toBe(5);
    expect(result.allocations.allocationRecordsInScenario).toBe(3);
    expect(result.allocations.allocationRecordsInSelectedScope).toBe(3);
    expect(result.allocations.allocationRecordsInMeasuredWindows).toBe(2);
    expect(result.allocations.allocationRecordsInScenarioOutsideMeasuredWindows).toBe(1);
    expect(result.allocations.allocationRecordsBeforeScenario).toBe(1);
    expect(result.allocations.allocationRecordsAfterScenario).toBe(1);
    expect(result.allocations.estimatedSampledBytesInScenario).toBe(224);
    expect(result.allocations.estimatedSampledBytesInMeasuredWindows).toBe(192);
    expect(result.allocations.estimatedSampledBytesInScenarioOutsideMeasuredWindows).toBe(32);
    expect(result.allocations.nursery).toEqual({
      allocationRecords: 2,
      estimatedSampledBytes: 96,
    });
    expect(result.allocations.byClass[0]).toMatchObject({
      name: 'TreeNode',
      sampleCount: 3,
      estimatedSampledBytes: 224,
    });
    expect(result.allocations.topStacks[0]).toMatchObject({
      framesLeafToRoot: ['TreeNodeFactory'],
      sampleCount: 3,
      estimatedSampledBytes: 224,
    });
    expect(result.allocations.measuredWindows).toEqual([{
      sampleName: 'sample-1',
      startMs: 5,
      endMs: 10,
      durationMs: 5,
      allocationCount: 2,
      estimatedSampledBytes: 192,
    }]);
  });

  it('normalizes an omitted optional data cell on a non-allocation marker row', () => {
    const result = analyzeIssue745GeckoAllocations(
      geckoProfile([8, 64, 128, 32, 256], { payloadlessMarker: true }),
      1,
    );
    expect(result.allocations.status).toBe('admitted');
    expect(result.allocations.allocationRecordsInProfile).toBe(5);
    expect(result.allocations.allocationRecordsInScenario).toBe(3);
    expect(result.allocations.allocationRecordsInMeasuredWindows).toBe(2);
    expect(result.allocations.estimatedSampledBytesInScenario).toBe(224);
  });

  it.each([
    {
      label: 'missing start',
      options: { scenarioStart: false },
      reason: 'found 0 start(s) and 1 end(s)',
    },
    {
      label: 'missing end',
      options: { scenarioEnd: false },
      reason: 'found 1 start(s) and 0 end(s)',
    },
    {
      label: 'duplicate start',
      options: { duplicateScenarioStart: true },
      reason: 'found 2 start(s) and 1 end(s)',
    },
    {
      label: 'duplicate end',
      options: { duplicateScenarioEnd: true },
      reason: 'found 1 start(s) and 2 end(s)',
    },
  ])('uses measured windows only when the scenario envelope has $label', ({ options, reason }) => {
    const result = analyzeIssue745GeckoAllocations(
      geckoProfile([8, 64, 128, 32, 256], { ...options, measuredRepetitions: 5 }),
      5,
    );
    expect(result.allocations.scope).toMatchObject({
      kind: 'measured-windows-only',
      expectedRepetitionCount: 5,
    });
    expect(result.allocations.scope.kind === 'measured-windows-only'
      ? result.allocations.scope.reason
      : '').toContain(reason);
    expect(result.allocations.measuredWindowStatus).toBe('admitted');
    expect(result.allocations.measuredWindows).toHaveLength(5);
    expect(result.allocations.allocationRecordsInScenario).toBeNull();
    expect(result.allocations.estimatedSampledBytesInScenario).toBeNull();
    expect(result.allocations.allocationRecordsBeforeScenario).toBeNull();
    expect(result.allocations.allocationRecordsAfterScenario).toBeNull();
    expect(result.allocations.allocationRecordsInScenarioOutsideMeasuredWindows).toBeNull();
    expect(result.allocations.allocationRecordsInMeasuredWindows).toBe(10);
    expect(result.allocations.allocationRecordsInSelectedScope).toBe(10);
    expect(result.allocations.estimatedSampledBytesInSelectedScope).toBe(960);
    expect(result.allocations.byClass[0]).toMatchObject({
      name: 'TreeNode',
      sampleCount: 10,
      estimatedSampledBytes: 960,
    });
    expect(result.allocations.nursery).toEqual({
      allocationRecords: 5,
      estimatedSampledBytes: 320,
    });
    expect(result.allocations.nonNursery).toEqual({
      allocationRecords: 5,
      estimatedSampledBytes: 640,
    });
  });

  it('does not fall back when the attested repetition set is incomplete', () => {
    expect(() => analyzeIssue745GeckoAllocations(
      geckoProfile([8, 64, 128, 32, 256], {
        scenarioStart: false,
        measuredRepetitions: 4,
      }),
      5,
    )).toThrow('Expected 5 measured repetition windows from the attested scenario summary; found 4');
  });

  it('rejects malformed or negative allocation weights instead of silently omitting records', () => {
    expect(() => analyzeIssue745GeckoAllocations(geckoProfile([8, -1, 128, 32, 256]), 1))
      .toThrow('JS allocation size must not be negative');
  });
});

const PROFILE_PATH = '/local/capture.profile.json';
const MEMORY_PATH = '/local/capture.memory.json';

function memorySidecar() {
  return {
    schemaVersion: 1,
    benchmark: 'issue-745-allocation-retention',
    browser: 'firefox',
    scenario: 'tree-expand-collapse',
    privilegedPageAccess: {
      environmentVariable: 'MOZ_REMOTE_ALLOW_SYSTEM_ACCESS',
      enabled: true,
      protocol: 'webdriver-bidi-remote-agent',
      bindAddress: '127.0.0.1',
      sessionConnected: true,
    },
    allocation: {
      kind: 'gecko-js-allocation-samples',
      feature: 'default,jsallocations',
      samplingWeightUnit: 'bytes',
      profilePath: PROFILE_PATH,
    },
    scope: {
      kind: 'scenario-run',
      allocationProfileWindow: [
        'scenario:tree-expand-collapse:start',
        'scenario:tree-expand-collapse:end',
      ],
    },
  };
}

function isolationAudit(repetitionCount: number) {
  return {
    schemaVersion: 6,
    benchmark: 'issue-734-browser-isolation',
    browser: 'firefox',
    scenario: 'tree-expand-collapse',
    valid: true,
    scenarioCompleted: true,
    scenarioSummaryAvailable: true,
    scenarioSummary: {
      scenario: 'tree-expand-collapse',
      repetitionCount,
    },
    auditInstalled: true,
    persistentStorageClearedBeforeBootstrap: true,
    syntheticIdentity: 'local_user (in-memory API stub only)',
    realBackendRequests: 0,
    failure: null,
    isolationFailure: null,
    scenarioFailure: null,
    requests: [],
    externalReadsRefused: [],
    webSockets: [],
    profile: {
      exists: true,
      jsonObjectParsed: true,
      writtenAtBrowserShutdown: true,
      path: PROFILE_PATH,
      bytes: 1234,
    },
    memoryProfile: {
      enabled: true,
      written: true,
      remoteAgentConnected: true,
      path: MEMORY_PATH,
      bytes: 5678,
    },
    browserVersion: '162.0.1',
    appOrigin: APP_ORIGIN,
    generatedAt: '2026-12-28T14:00:00.000Z',
  };
}

describe('Issue #745 Firefox capture attestation', () => {
  it('takes the expected measured repetition count from the admitted scenario summary', () => {
    const result = validateIssue745FirefoxCaptureAttestation(
      memorySidecar(),
      isolationAudit(5),
      PROFILE_PATH,
      MEMORY_PATH,
      1234,
      5678,
    );
    expect(result.expectedRepetitionCount).toBe(5);
  });

  it('rejects a missing or non-positive attested repetition count', () => {
    expect(() => validateIssue745FirefoxCaptureAttestation(
      memorySidecar(),
      isolationAudit(0),
      PROFILE_PATH,
      MEMORY_PATH,
      1234,
      5678,
    )).toThrow('scenarioSummary.repetitionCount must be positive');
  });
});

describe('Issue #745 about:memory analysis', () => {
  it('compares the explicit app-origin subtree without exporting the raw report', () => {
    const result = analyzeIssue745FirefoxMemory({
      retainedHeap: {
        kind: 'firefox-about-memory-report-after-global-heap-minimization',
        baseline: memorySnapshot('baseline', 10, 5, 2),
        postScenario: memorySnapshot('post-scenario', 11, 5.5, 2.5),
      },
    }, APP_ORIGIN);
    expect(result.baseline).toMatchObject({
      explicitBytes: 10 * 1024 * 1024,
      windowObjectsBytes: 5 * 1024 * 1024,
      appTopBytes: 2 * 1024 * 1024,
      appTopNodeCount: 1,
    });
    expect(result.postScenario.appTopBytes).toBe(2.5 * 1024 * 1024);
    expect(result.deltaBytes).toEqual({
      explicit: 1024 * 1024,
      windowObjects: 0.5 * 1024 * 1024,
      appTop: 0.5 * 1024 * 1024,
    });
    expect(result.baseline.appTopNodes[0]?.label).toContain('top(app origin)');
    expect(JSON.stringify(result)).not.toContain('reportText');
    expect(result.limitations.join(' ')).toContain('not proof of a leak');
  });

  it('finds the app-origin subtree in a later content-process explicit tree', () => {
    const baseline = memorySnapshot('baseline', 10, 5, 2);
    const postScenario = memorySnapshot('post-scenario', 11, 5.5, 2.5);
    baseline.reportText = [
      '1.00 MB (100.0%) -- explicit',
      '├──0.50 MB (50.0%) -- window-objects',
      '2.00 MB (100.0%) -- explicit',
      '├──1.00 MB (50.0%) -- window-objects',
      '│  └──0.25 MB (25.0%) -- top(' + APP_ORIGIN + '/, id=1)/active',
      '│     └──0.10 MB (10.0%) -- js-compartment(shared)',
    ].join('\n');
    postScenario.reportText = [
      '1.10 MB (100.0%) -- explicit',
      '├──0.55 MB (50.0%) -- window-objects',
      '2.20 MB (100.0%) -- explicit',
      '├──1.10 MB (50.0%) -- window-objects',
      '│  └──0.30 MB (25.0%) -- top(' + APP_ORIGIN + '/, id=1)/active',
      '│     └──0.12 MB (10.0%) -- js-compartment(shared)',
    ].join('\n');
    const result = analyzeIssue745FirefoxMemory({
      retainedHeap: {
        kind: 'firefox-about-memory-report-after-global-heap-minimization',
        baseline,
        postScenario,
      },
    }, APP_ORIGIN);
    expect(result.baseline.explicitTreeCount).toBe(2);
    expect(result.baseline.windowObjectsTreeCount).toBe(2);
    expect(result.baseline.explicitBytes).toBe(3 * 1024 * 1024);
    expect(result.baseline.windowObjectsBytes).toBe(1.5 * 1024 * 1024);
    expect(result.baseline.appTopBytes).toBe(0.25 * 1024 * 1024);
    expect(result.baseline.appTopNodes[0]?.processTreeIndex).toBe(2);
    expect(result.deltaBytes.appTop).toBe(Math.round(0.30 * 1024 * 1024) - Math.round(0.25 * 1024 * 1024));
  });

  it('admits Firefox’s compressed window-objects/top(app origin) path as both structural roles', () => {
    const baseline = memorySnapshot('baseline', 10, 5, 2);
    const postScenario = memorySnapshot('post-scenario', 11, 5.5, 2.5);
    baseline.reportText = [
      '10.00 MB (100.0%) -- explicit',
      '├──6.00 MB (60.0%) -- window-objects/top(' + APP_ORIGIN + '/, id=20)',
      '│  ├──4.00 MB (40.0%) -- js-compartment(shared',
      '│  └──1.00 MB (10.0%) -- js-zone(shared))',
    ].join('\n');
    postScenario.reportText = [
      '11.00 MB (100.0%) -- explicit',
      '├──6.25 MB (56.82%) -- window-objects/top(' + APP_ORIGIN + '/, id=20)',
      '│  ├──4.10 MB (37.27%) -- js-compartment(shared)',
      '│  └──1.10 MB (10.0%) -- js-zone(shared)',
    ].join('\n');

    const result = analyzeIssue745FirefoxMemory({
      retainedHeap: {
        kind: 'firefox-about-memory-report-after-global-heap-minimization',
        baseline,
        postScenario,
      },
    }, APP_ORIGIN);

    expect(result.baseline.explicitBytes).toBe(10 * 1024 * 1024);
    expect(result.baseline.windowObjectsBytes).toBe(6 * 1024 * 1024);
    expect(result.baseline.appTopBytes).toBe(6 * 1024 * 1024);
    expect(result.baseline.appTopNodeCount).toBe(1);
    expect(result.baseline.appTopNodes[0]?.label).toBe('window-objects/top(app origin)');
    expect(result.baseline.appTopNodes[0]?.largestDescendants.map(node => node.label))
      .toEqual(['js-compartment(shared', 'js-zone(shared))']);
    expect(result.deltaBytes.appTop).toBe(Math.round(0.25 * 1024 * 1024));
  });

  it.each([
    'window-objects/top(' + APP_ORIGIN + '/',
    'window-objects/top(' + APP_ORIGIN + '/, id=20))',
  ])('does not recognize a malformed app-origin top path segment: %s', path => {
    const baseline = memorySnapshot('baseline', 10, 5, 2);
    baseline.reportText = [
      '10.00 MB (100.0%) -- explicit',
      '├──5.00 MB (50.0%) -- ' + path,
    ].join('\n');
    expect(() => analyzeIssue745FirefoxMemory({
      retainedHeap: {
        kind: 'firefox-about-memory-report-after-global-heap-minimization',
        baseline,
        postScenario: memorySnapshot('post-scenario', 11, 5.5, 2.5),
      },
    }, APP_ORIGIN)).toThrow('no top(app origin) descendant');
  });

  it('does not admit an app-origin top row outside the window-objects subtree', () => {  it('does not admit an app-origin top row outside the window-objects subtree', () => {
    const baseline = memorySnapshot('baseline', 10, 5, 2);
    baseline.reportText = [
      '10.00 MB (100.0%) -- explicit',
      '├──5.00 MB (50.0%) -- window-objects',
      '└──2.00 MB (20.0%) -- top(' + APP_ORIGIN + '/, id=20)',
    ].join('\n');
    expect(() => analyzeIssue745FirefoxMemory({
      retainedHeap: {
        kind: 'firefox-about-memory-report-after-global-heap-minimization',
        baseline,
        postScenario: memorySnapshot('post-scenario', 11, 5.5, 2.5),
      },
    }, APP_ORIGIN)).toThrow('no top(app origin) descendant');
  });

  it('rejects a memory report that does not contain the attested app-origin subtree', () => {
    expect(() => analyzeIssue745FirefoxMemory({
      retainedHeap: {
        kind: 'firefox-about-memory-report-after-global-heap-minimization',
        baseline: {
          ...memorySnapshot('baseline', 10, 5, 2),
          reportText: [
            '10.00 MB (100.0%) -- explicit',
            '├──5.00 MB (50.0%) -- window-objects',
          ].join('\n'),
        },
        postScenario: memorySnapshot('post-scenario', 11, 5.5, 2.5),
      },
    }, APP_ORIGIN)).toThrow('no top(app origin) descendant');
  });
});
