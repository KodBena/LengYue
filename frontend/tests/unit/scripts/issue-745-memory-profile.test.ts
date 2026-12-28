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
  type FirefoxMemoryReportBrowser,
  type FirefoxMemoryReportContext,
  type FirefoxMemoryReportPage,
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
  it('admits a report only when its explicit tree contains the benchmark app origin', () => {
    const report = decodeFirefoxMemoryReport(
      'explicit\n └── window-objects\n └── top(http://localhost:5173, id=1)\n',
      'http://localhost:5173/',
      'baseline',
      '2026-12-28T12:00:00.000Z',
    );
    expect(report).toMatchObject({
      kind: 'firefox-about-memory-report',
      captureContext: 'isolated-unrouted-sibling',
      phase: 'baseline',
      appOrigin: 'http://localhost:5173',
      collectionOperation: 'global-heap-minimization',
    });
  });


  it('uses an unrouted sibling context and readiness witnesses instead of the load event', async () => {
    const operations: string[] = [];
    let contextClosed = false;
    const reportText =
      'explicit\\n └── window-objects\\n └── top(http://localhost:5173, id=1)\\n';

    const page: FirefoxMemoryReportPage = {
      goto: async (url, options) => {
        operations.push(`goto:${url}:${options.waitUntil}`);
      },
      waitForSelector: async (selector, options) => {
        operations.push(`visible:${selector}:${options.state}`);
      },
      getByRole: (role, options) => ({
        click: async () => operations.push(`click:${role}:${options.name}`),
      }),
      waitForFunction: async (_predicate, argument) => {
        operations.push(`wait:${argument}`);
      },
      locator: selector => ({
        click: async () => operations.push(`click:${selector}`),
        innerText: async () => {
          operations.push(`read:${selector}`);
          return selector === 'body'
            ? 'live measurement\\n' + reportText
            : '';
        },
      }),
    };
    const context: FirefoxMemoryReportContext = {
      newPage: async () => page,
      close: async () => {
        contextClosed = true;
        operations.push('close-context');
      },
    };
    const browser: FirefoxMemoryReportBrowser = {
      newContext: async () => {
        operations.push('new-sibling-context');
        return context;
      },
    };

    const report = await captureFirefoxMemoryReport(
      browser,
      'http://localhost:5173/',
      'baseline',
    );

    expect(operations).toEqual([
      'new-sibling-context',
      'goto:about:memory:commit',
      'visible:#measureButton:visible',
      'click:button:Minimize memory usage',
      'wait:Memory minimization completed',
      'click:#measureButton',
      'wait:http://localhost:5173',
      'read:body',
      'close-context',
    ]);
    expect(contextClosed).toBe(true);
    expect(report.captureContext).toBe('isolated-unrouted-sibling');
    expect(report.appOrigin).toBe('http://localhost:5173');
  });

  it('closes the sibling context if internal-page navigation fails', async () => {
    let contextClosed = false;
    const context: FirefoxMemoryReportContext = {
      newPage: async () => ({
        goto: async () => {
          throw new Error('about:memory navigation failed');
        },
        waitForSelector: async () => undefined,
        getByRole: () => ({ click: async () => undefined }),
        waitForFunction: async () => undefined,
        locator: () => ({
          click: async () => undefined,
          innerText: async () => '',
        }),
      }),
      close: async () => {
        contextClosed = true;
      },
    };
    const browser: FirefoxMemoryReportBrowser = {
      newContext: async () => context,
    };

    await expect(captureFirefoxMemoryReport(
      browser,
      'http://localhost:5173/',
      'post-scenario',
    )).rejects.toThrow('about:memory navigation failed');
    expect(contextClosed).toBe(true);
  });

  it('rejects reports that omit the benchmark window', () => {
    expect(() => decodeFirefoxMemoryReport(
      'explicit\n └── window-objects\n └── top(about:memory, id=1)\n',
      'http://localhost:5173/',
      'post-scenario',
      '2026-12-28T12:00:00.000Z',
    )).toThrow('benchmark app origin');
  });
});
