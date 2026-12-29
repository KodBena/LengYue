import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const diagnosticScript = fileURLToPath(
  new URL('../../../../tools/issue-734-attribution/v8-clock-diagnostic.ts', import.meta.url),
);
const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map(path =>
    rm(path, { recursive: true, force: true }),
  ));
});

describe('Issue #741 V8 clock diagnostic CLI', () => {
  it('projects a typed profile result and scopes samples to trace-clock workload marks', async () => {
    const inputRoot = await mkdtemp(join(tmpdir(), 'issue-741-v8-clock-'));
    temporaryRoots.push(inputRoot);

    const tracePath = join(inputRoot, 'tree-expand-collapse-fixture.json');
    const sidecarPath = join(inputRoot, 'tree-expand-collapse-fixture.isolation.json');
    const outputPath = join(inputRoot, 'v8-clock-diagnostic.json');

    const trace = {
      traceEvents: [
        {
          name: 'scenario:tree-expand-collapse:sample-1:start',
          cat: 'blink.user_timing',
          ph: 'I',
          ts: 100150,
        },
        {
          name: 'scenario:tree-expand-collapse:sample-1:end',
          cat: 'blink.user_timing',
          ph: 'I',
          ts: 100350,
        },
        {
          name: 'Profile',
          ph: 'P',
          pid: 42,
          tid: 420,
          id: '0x1',
          ts: 100000,
          args: { data: { startTime: 500 } },
        },
        {
          name: 'ProfileChunk',
          ph: 'P',
          pid: 42,
          tid: 421,
          id: '0x1',
          ts: 100200,
          args: {
            data: {
              cpuProfile: { samples: [1, 2] },
              timeDeltas: [100, 100],
            },
          },
        },
        {
          name: 'ProfileChunk',
          ph: 'P',
          pid: 42,
          tid: 422,
          id: '0x1',
          ts: 100500,
          args: {
            data: {
              cpuProfile: { samples: [3, 4] },
              timeDeltas: [100, 100],
              endTime: 1000,
            },
          },
        },
      ],
    };

    await writeFile(tracePath, JSON.stringify(trace));
    await writeFile(sidecarPath, JSON.stringify({
      browser: 'chromium',
      browserVersion: 'fixture',
      trace: { path: tracePath },
    }));

    const stdout = execFileSync(process.execPath, [
      diagnosticScript,
      '--input',
      inputRoot,
      '--output',
      outputPath,
    ], { encoding: 'utf8' });
    expect(stdout).toContain('capture errors: 0');
    expect(stdout).toContain('incomplete V8 profiles: 0');

    const diagnostic = JSON.parse(await readFile(outputPath, 'utf8')) as {
      treeSidecarCount: number;
      chromiumCaptureCount: number;
      captures: Array<{
        error?: string;
        profiles?: Array<{
          reconciliationStatus: string;
          sampledThreadId: number | null;
          chunkThreadIds: number[];
          profileTerminationStatus: string;
          sampleCount: number;
          timeDeltaCount: number;
          mappedSampleCount: number;
          cumulativeTimeDeltaUs: number | null;
          positiveDeltaCount: number;
          zeroDeltaCount: number;
          negativeDeltaCount: number;
          sampleTimestampRegressionCount: number;
          totalBackwardStepUs: number;
          minimumSampleTimestampUs: number | null;
          maximumSampleTimestampUs: number | null;
          endTimeFieldPresentCount: number;
          finalBoundaryTraceTimestampUs: number | null;
          finalChunkSampleResidualUs: number | null;
          firstSampleTimestampUs: number | null;
          lastSampleTimestampUs: number | null;
          chunkClockResiduals: {
            count: number;
            negativeCount: number;
            minUs: number | null;
            p50Us: number | null;
            p90Us: number | null;
            maxUs: number | null;
          };
          invalidDeltaExamples: Array<{
            chunkTraceTimestampUs: number | null;
            sampleIndexInChunk: number;
            sampleIndexInProfile: number;
            valueKind: string;
            value: string;
          }>;
          startClockOffsetUs: number | null;
          endClockOffsetUs: number | null;
          clockOffsetDriftUs: number | null;
          traceMinusDeltaUs: number | null;
          monotonicMinusDeltaUs: number | null;
          samplesByWorkloadWindow: Array<{
            sampleName: string;
            sampleCount: number;
            selectedSignedDeltaUs: number;
          }>;
        }>;
      }>;
    };

    expect(diagnostic).toMatchObject({
      treeSidecarCount: 1,
      chromiumCaptureCount: 1,
      captures: [{
        profiles: [{
          reconciliationStatus: 'measured-complete',
          sampledThreadId: 420,
          chunkThreadIds: [421, 422],
          sampleCount: 4,
          timeDeltaCount: 4,
          mappedSampleCount: 4,
          profileTerminationStatus: 'terminated',
          cumulativeTimeDeltaUs: 400,
          positiveDeltaCount: 4,
          zeroDeltaCount: 0,
          negativeDeltaCount: 0,
          sampleTimestampRegressionCount: 0,
          totalBackwardStepUs: 0,
          minimumSampleTimestampUs: 100100,
          maximumSampleTimestampUs: 100400,
          nonFiniteDeltaCount: 0,
          nonNumericDeltaCount: 0,
          nonIntegerDeltaCount: 0,
          endTimeFieldPresentCount: 1,
          finalBoundaryTraceTimestampUs: 100500,
          finalChunkSampleResidualUs: 100,
          firstSampleTimestampUs: 100100,
          lastSampleTimestampUs: 100400,
          chunkClockResiduals: {
            count: 2,
            negativeCount: 0,
            minUs: 0,
            p50Us: 50,
            p90Us: 90,
            maxUs: 100,
          },
          invalidDeltaExamples: [],
          startClockOffsetUs: 99500,
          endClockOffsetUs: 99500,
          clockOffsetDriftUs: 0,
          traceMinusDeltaUs: 100,
          monotonicMinusDeltaUs: 100,
          samplesByWorkloadWindow: [{
            sampleName: 'sample-1',
            sampleCount: 2,
            selectedSignedDeltaUs: 200,
          }],
        }],
      }],
    });
    expect(diagnostic.captures[0]?.error).toBeUndefined();
  });

  it('reconstructs signed V8 sample-time differences and does not require an endTime terminator', async () => {
    const inputRoot = await mkdtemp(join(tmpdir(), 'issue-741-v8-clock-signed-'));
    temporaryRoots.push(inputRoot);

    const tracePath = join(inputRoot, 'tree-expand-collapse-signed-fixture.json');
    const sidecarPath = join(inputRoot, 'tree-expand-collapse-signed-fixture.isolation.json');
    const outputPath = join(inputRoot, 'v8-clock-diagnostic.json');

    const trace = {
      traceEvents: [
        {
          name: 'scenario:tree-expand-collapse:sample-1:start',
          cat: 'blink.user_timing',
          ph: 'I',
          ts: 100150,
        },
        {
          name: 'scenario:tree-expand-collapse:sample-1:end',
          cat: 'blink.user_timing',
          ph: 'I',
          ts: 100250,
        },
        {
          name: 'Profile',
          ph: 'P',
          pid: 43,
          tid: 430,
          id: '0x2',
          ts: 100000,
          args: { data: { startTime: 500 } },
        },
        {
          name: 'ProfileChunk',
          ph: 'P',
          pid: 43,
          tid: 431,
          id: '0x2',
          ts: 100220,
          args: {
            data: {
              cpuProfile: { samples: [1, 2] },
              timeDeltas: [100, 100],
            },
          },
        },
        {
          name: 'ProfileChunk',
          ph: 'P',
          pid: 43,
          tid: 432,
          id: '0x2',
          ts: 100300,
          args: {
            data: {
              cpuProfile: { samples: [3, 4] },
              timeDeltas: [-50, 100],
            },
          },
        },
      ],
    };

    await writeFile(tracePath, JSON.stringify(trace));
    await writeFile(sidecarPath, JSON.stringify({
      browser: 'chromium',
      browserVersion: 'fixture',
      trace: { path: tracePath },
    }));

    const stdout = execFileSync(process.execPath, [
      diagnosticScript,
      '--input', inputRoot,
      '--output', outputPath,
    ], { encoding: 'utf8' });
    expect(stdout).toContain('incomplete V8 profiles: 0');

    const diagnostic = JSON.parse(await readFile(outputPath, 'utf8')) as {
      captures: Array<{
        profiles?: Array<{
          reconciliationStatus: string;
          profileTerminationStatus: string;
          sampleCount: number;
          mappedSampleCount: number;
          cumulativeTimeDeltaUs: number | null;
          negativeDeltaCount: number;
          sampleTimestampRegressionCount: number;
          totalBackwardStepUs: number;
          firstSampleTimestampUs: number | null;
          lastSampleTimestampUs: number | null;
          minimumSampleTimestampUs: number | null;
          maximumSampleTimestampUs: number | null;
          finalChunkSampleResidualUs: number | null;
          chunkClockResiduals: { count: number; negativeCount: number; minUs: number | null; maxUs: number | null };
          samplesByWorkloadWindow: Array<{ sampleName: string; sampleCount: number; selectedSignedDeltaUs: number }>;
        }>;
      }>;
    };

    expect(diagnostic.captures[0]?.profiles?.[0]).toMatchObject({
      reconciliationStatus: 'measured-complete',
      profileTerminationStatus: 'not-observed',
      sampleCount: 4,
      mappedSampleCount: 4,
      cumulativeTimeDeltaUs: 250,
      negativeDeltaCount: 1,
      sampleTimestampRegressionCount: 1,
      totalBackwardStepUs: 50,
      firstSampleTimestampUs: 100100,
      lastSampleTimestampUs: 100250,
      minimumSampleTimestampUs: 100100,
      maximumSampleTimestampUs: 100250,
      finalChunkSampleResidualUs: 50,
      chunkClockResiduals: {
        count: 2,
        negativeCount: 0,
        minUs: 20,
        maxUs: 50,
      },
      samplesByWorkloadWindow: [{
        sampleName: 'sample-1',
        sampleCount: 2,
        selectedSignedDeltaUs: 50,
      }],
    });
  });

  it('preserves the valid timestamp prefix when a delta has the wrong representation', async () => {
    const inputRoot = await mkdtemp(join(tmpdir(), 'issue-741-v8-clock-invalid-'));
    temporaryRoots.push(inputRoot);

    const tracePath = join(inputRoot, 'tree-expand-collapse-invalid-fixture.json');
    const sidecarPath = join(inputRoot, 'tree-expand-collapse-invalid-fixture.isolation.json');
    const outputPath = join(inputRoot, 'v8-clock-diagnostic.json');

    const trace = {
      traceEvents: [
        {
          name: 'scenario:tree-expand-collapse:sample-1:start',
          cat: 'blink.user_timing',
          ph: 'I',
          ts: 100150,
        },
        {
          name: 'scenario:tree-expand-collapse:sample-1:end',
          cat: 'blink.user_timing',
          ph: 'I',
          ts: 100250,
        },
        {
          name: 'Profile',
          ph: 'P',
          pid: 44,
          tid: 440,
          id: '0x3',
          ts: 100000,
          args: { data: { startTime: 500 } },
        },
        {
          name: 'ProfileChunk',
          ph: 'P',
          pid: 44,
          tid: 441,
          id: '0x3',
          ts: 100220,
          args: {
            data: {
              cpuProfile: { samples: [1, 2] },
              timeDeltas: [100, 100],
            },
          },
        },
        {
          name: 'ProfileChunk',
          ph: 'P',
          pid: 44,
          tid: 442,
          id: '0x3',
          ts: 100400,
          args: {
            data: {
              cpuProfile: { samples: [3] },
              timeDeltas: ['bad'],
            },
          },
        },
      ],
    };

    await writeFile(tracePath, JSON.stringify(trace));
    await writeFile(sidecarPath, JSON.stringify({
      browser: 'chromium',
      browserVersion: 'fixture',
      trace: { path: tracePath },
    }));

    execFileSync(process.execPath, [
      diagnosticScript,
      '--input', inputRoot,
      '--output', outputPath,
    ], { encoding: 'utf8' });

    const diagnostic = JSON.parse(await readFile(outputPath, 'utf8')) as {
      captures: Array<{
        profiles?: Array<{
          reconciliationStatus: string;
          profileTerminationStatus: string;
          sampleCount: number;
          mappedSampleCount: number;
          cumulativeTimeDeltaUs: number | null;
          nonNumericDeltaCount: number;
          nonIntegerDeltaCount: number;
          invalidDeltaExamples: Array<{
            sampleIndexInChunk: number;
            sampleIndexInProfile: number;
            valueKind: string;
            value: string;
          }>;
          firstSampleTimestampUs: number | null;
          lastSampleTimestampUs: number | null;
          samplesByWorkloadWindow: Array<{ sampleName: string; sampleCount: number; selectedSignedDeltaUs: number }>;
        }>;
      }>;
    };

    expect(diagnostic.captures[0]?.profiles?.[0]).toMatchObject({
      reconciliationStatus: 'incomplete',
      profileTerminationStatus: 'not-observed',
      sampleCount: 3,
      mappedSampleCount: 2,
      cumulativeTimeDeltaUs: null,
      nonNumericDeltaCount: 1,
      nonIntegerDeltaCount: 0,
      invalidDeltaExamples: [{
        sampleIndexInChunk: 1,
        sampleIndexInProfile: 3,
        valueKind: 'string',
        value: 'bad',
      }],
      firstSampleTimestampUs: 100100,
      lastSampleTimestampUs: 100200,
      samplesByWorkloadWindow: [{
        sampleName: 'sample-1',
        sampleCount: 1,
        selectedSignedDeltaUs: 100,
      }],
    });
  });

});
