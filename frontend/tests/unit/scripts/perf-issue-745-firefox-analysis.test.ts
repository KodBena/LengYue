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

function geckoProfile(allocationSizes = [8, 64, 128, 32, 256]) {
  const strings = ['UserTiming', 'JS allocation', 'TreeNodeFactory'];
  const markerRows = [
    marker(0, 2, userTiming('scenario:tree-expand-collapse:start')),
    marker(1, 1, allocation(allocationSizes[0] ?? 8, false)),
    marker(0, 5, userTiming('scenario:tree-expand-collapse:sample-1:start')),
    marker(1, 6, allocation(allocationSizes[1] ?? 64, true)),
    marker(1, 8, allocation(allocationSizes[2] ?? 128, false)),
    marker(0, 10, userTiming('scenario:tree-expand-collapse:sample-1:end')),
    marker(1, 12, allocation(allocationSizes[3] ?? 32, true)),
    marker(0, 15, userTiming('scenario:tree-expand-collapse:end')),
    marker(1, 18, allocation(allocationSizes[4] ?? 256, false)),
  ];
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
        data: [[null, 0], [null, 20]],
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
    const result = analyzeIssue745GeckoAllocations(geckoProfile());
    expect(result.allocations.status).toBe('admitted');
    expect(result.allocations.scenarioEnvelope).toMatchObject({
      startMs: 2,
      endMs: 15,
      durationMs: 13,
      sourceProcess: 'Web Content',
      sourceThread: 'GeckoMain',
    });
    expect(result.allocations.allocationRecordsInProfile).toBe(5);
    expect(result.allocations.allocationRecordsInScenario).toBe(3);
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

  it('rejects malformed or negative allocation weights instead of silently omitting records', () => {
    expect(() => analyzeIssue745GeckoAllocations(geckoProfile([8, -1, 128, 32, 256])))
      .toThrow('JS allocation size must not be negative');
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
    ].join('\\n');
    postScenario.reportText = [
      '1.10 MB (100.0%) -- explicit',
      '├──0.55 MB (50.0%) -- window-objects',
      '2.20 MB (100.0%) -- explicit',
      '├──1.10 MB (50.0%) -- window-objects',
      '│  └──0.30 MB (25.0%) -- top(' + APP_ORIGIN + '/, id=1)/active',
      '│     └──0.12 MB (10.0%) -- js-compartment(shared)',
    ].join('\\n');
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

  it('rejects a memory report that does not contain the attested app-origin subtree', () => {
    expect(() => analyzeIssue745FirefoxMemory({
      retainedHeap: {
        kind: 'firefox-about-memory-report-after-global-heap-minimization',
        baseline: {
          ...memorySnapshot('baseline', 10, 5, 2),
          reportText: '10 MB (100.0%) -- explicit\n5 MB (50.0%) -- window-objects',
        },
        postScenario: memorySnapshot('post-scenario', 11, 5.5, 2.5),
      },
    }, APP_ORIGIN)).toThrow('lacks explicit, window-objects, or the app origin witness');
  });
});
