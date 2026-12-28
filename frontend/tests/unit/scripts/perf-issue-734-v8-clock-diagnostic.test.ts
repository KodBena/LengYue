import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const diagnosticScript = fileURLToPath(
  new URL('../../../scripts/perf-issue-734-v8-clock-diagnostic.ts', import.meta.url),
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
          sampleCount: number;
          timeDeltaCount: number;
          cumulativeTimeDeltaUs: number;
          startClockOffsetUs: number | null;
          endClockOffsetUs: number | null;
          clockOffsetDriftUs: number | null;
          traceMinusDeltaUs: number | null;
          monotonicMinusDeltaUs: number | null;
          samplesByWorkloadWindow: Array<{
            sampleName: string;
            sampleCount: number;
            selectedDeltaUs: number;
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
          cumulativeTimeDeltaUs: 400,
          startClockOffsetUs: 99500,
          endClockOffsetUs: 99500,
          clockOffsetDriftUs: 0,
          traceMinusDeltaUs: 100,
          monotonicMinusDeltaUs: 100,
          samplesByWorkloadWindow: [{
            sampleName: 'sample-1',
            sampleCount: 2,
            selectedDeltaUs: 200,
          }],
        }],
      }],
    });
    expect(diagnostic.captures[0]?.error).toBeUndefined();
  });
});
