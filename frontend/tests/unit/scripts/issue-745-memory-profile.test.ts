/**
 * tests/unit/scripts/issue-745-memory-profile.test.ts
 *
 * Contract tests for the Issue #745 allocation and post-GC memory boundaries.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import {
  captureFirefoxMemoryReport,
  decodeFirefoxMemoryReport,
  decodeV8HeapUsage,
  summarizeV8AllocationProfile,
  type FirefoxPrivilegedMemoryReporter,
} from '../../../scripts/issue-745-memory-profile';

describe('Issue #745 V8 heap usage boundary', () => {
  it('preserves distinct heap counters and keeps unavailable optional metrics absent', () => {
    expect(decodeV8HeapUsage({
      usedSize: 1024,
      totalSize: 4096,
      embedderHeapUsedSize: 128,
    })).toEqual({
      usedSizeBytes: 1024,
      totalSizeBytes: 4096,
      embedderHeapUsedSizeBytes: 128,
      backingStorageSizeBytes: null,
    });
  });

  it.each([
    null,
    [],
    { totalSize: 4096 },
    { usedSize: -1, totalSize: 4096 },
    { usedSize: 1024, totalSize: Number.POSITIVE_INFINITY },
  ])('rejects malformed or incomplete Runtime.getHeapUsage data: %o', value => {
    expect(() => decodeV8HeapUsage(value)).toThrow();
  });
});

describe('Issue #745 V8 sampled-allocation boundary', () => {
  const profile = {
    head: {
      id: 1,
      callFrame: { functionName: '(root)', url: '', scriptId: '0' },
      children: [{
        id: 2,
        callFrame: {
          functionName: 'allocateTreeNodes',
          url: 'http://localhost:5173/src/tree.ts',
          scriptId: '17',
          lineNumber: 40,
          columnNumber: 8,
        },
        children: [{
          id: 3,
          callFrame: {
            functionName: 'newNode',
            url: 'http://localhost:5173/src/tree.ts',
            scriptId: '17',
            lineNumber: 12,
            columnNumber: 2,
          },
          children: [],
        }],
      }],
    },
    samples: [
      { nodeId: 3, size: 8192, ordinal: 1 },
      { nodeId: 3, size: 4096, ordinal: 2 },
      { nodeId: 2, size: 2048, ordinal: 3 },
    ],
  };

  it('aggregates weighted samples by their complete allocation stack', () => {
    const summary = summarizeV8AllocationProfile(profile);
    expect(summary.sampleCount).toBe(3);
    expect(summary.estimatedSampledBytes).toBe(14_336);
    expect(summary.topStacks).toHaveLength(2);
    expect(summary.topStacks[0]).toMatchObject({
      sampleCount: 2,
      estimatedSampledBytes: 12_288,
      framesLeafToRoot: [
        { functionName: 'newNode', lineNumber: 12 },
        { functionName: 'allocateTreeNodes', lineNumber: 40 },
        { functionName: '(root)' },
      ],
    });
  });

  it('rejects a sample whose node id is absent from the profile tree', () => {
    const malformed = {
      ...profile,
      samples: [{ nodeId: 99, size: 1024, ordinal: 1 }],
    };
    expect(() => summarizeV8AllocationProfile(malformed))
      .toThrow('references absent node id 99');
  });

  it('rejects duplicate profile node identities', () => {
    const malformed = {
      head: {
        ...profile.head,
        children: [
          ...profile.head.children,
          {
            id: 2,
            callFrame: {
              functionName: 'duplicate',
              url: 'http://localhost:5173/src/tree.ts',
              scriptId: '18',
              lineNumber: 1,
              columnNumber: 1,
            },
            children: [],
          },
        ],
      },
      samples: [],
    };
    expect(() => summarizeV8AllocationProfile(malformed))
      .toThrow('duplicate node id 2');
  });
});

describe('Issue #745 Firefox post-GC memory report boundary', () => {
  const reportText = [
    '10.00 MB (100.0%) -- explicit',
    '├──5.00 MB (50.0%) -- window-objects/top(http://localhost:5173/, id=1)',
    '│  └──2.00 MB (20.0%) -- js-compartment(shared',
  ].join('\n');

  it('admits a report only when its explicit tree contains the benchmark app origin', () => {
    const report = decodeFirefoxMemoryReport(
      reportText,
      'http://localhost:5173/',
      'baseline',
      '2026-12-28T12:00:00.000Z',
    );
    expect(report).toMatchObject({
      kind: 'firefox-about-memory-report',
      captureContext: 'same-firefox-process-separate-tab',
      captureProtocol: 'webdriver-bidi-remote-agent',
      privilegedSystemAccess: true,
      phase: 'baseline',
      appOrigin: 'http://localhost:5173',
      collectionOperation: 'global-heap-minimization',
    });
  });

  it('obtains the raw report from the BiDi-owned privileged reporter', async () => {
    const calls: string[] = [];
    const reporter: FirefoxPrivilegedMemoryReporter = {
      captureReport: async appUrl => {
        calls.push('capture:' + appUrl);
        return reportText;
      },
      close: async () => {
        calls.push('close');
      },
    };

    const report = await captureFirefoxMemoryReport(
      reporter,
      'http://localhost:5173/',
      'baseline',
    );

    expect(calls).toEqual(['capture:http://localhost:5173/']);
    expect(report.reportText).toBe(reportText);
    expect(report.captureProtocol).toBe('webdriver-bidi-remote-agent');
    expect(report.appOrigin).toBe('http://localhost:5173');
  });

  it.each([
    'top(http://localhost:5173/',
    'top(http://localhost:5173/, id=1))',
  ])('rejects malformed app-origin top path segments: %s', topSegment => {
    const malformedTopPath = [
      '10.00 MB (100.0%) -- explicit',
      '├──5.00 MB (50.0%) -- window-objects/' + topSegment,
    ].join('\n');
    expect(() => decodeFirefoxMemoryReport(
      malformedTopPath,
      'http://localhost:5173/',
      'post-scenario',
      '2026-12-28T12:00:00.000Z',
    )).toThrow('explicit/window-objects/top(app origin)');
  });


});
