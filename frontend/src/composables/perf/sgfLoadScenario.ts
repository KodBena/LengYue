/**
 * src/composables/perf/sgfLoadScenario.ts
 *
 * Full SPA-side measurement of the actual SGF File -> BoardState -> TreeWidget
 * path. Uses the same File loader and engine phases as the user's file picker.
 *
 * License: Public Domain (The Unlicense)
 */

import { nextTick } from 'vue';
import { closeBoard } from '../../store';
import { getSgfGraphWitness, type SgfGraphWitness } from '../../engine/sgf-load-witness';
import {
  SGF_LOAD_PHASES,
  type SgfLoadObserver,
  type SgfLoadPhase,
} from '../../engine/sgf-load-observer';
import { loadSgfFile } from '../sgf/loadSgfFile';
import { unregisterSgfLoadObserver } from '../sgf/sgfLoadObserverRegistry';

export type SgfLoadFixtureId = 'variation-rich' | 'mainline-control';

interface BrowserPhaseSample {
  readonly durationMs: number;
  readonly heapUsedBeforeBytes: number | null;
  readonly heapUsedAfterBytes: number | null;
  readonly heapUsedDeltaBytes: number | null;
}

interface BrowserPhaseReport {
  readonly status: 'measured' | 'not-observed';
  readonly samples: readonly BrowserPhaseSample[];
  readonly medianMs: number | null;
  readonly p90Ms: number | null;
  readonly medianHeapDeltaBytes: number | null;
}

export interface SgfLoadBrowserRun {
  readonly elapsedMs: number;
  readonly sourceBytes: number;
  readonly graphWitness: SgfGraphWitness;
  readonly phases: Readonly<Record<SgfLoadPhase, BrowserPhaseReport>>;
  readonly memoryBefore: number | null;
  readonly memoryAfter: number | null;
}

export interface SgfLoadPhaseSummary {
  readonly status: 'measured' | 'not-observed';
  readonly repetitionSamplesMs: readonly number[];
  readonly medianMs: number | null;
  readonly p90Ms: number | null;
}

export interface SgfLoadBrowserReport {
  readonly schemaVersion: 1;
  readonly fixture: SgfLoadFixtureId;
  readonly warmupCount: number;
  readonly repetitionCount: number;
  readonly warmups: readonly SgfLoadBrowserRun[];
  readonly warmupSummary: Readonly<Record<SgfLoadPhase, SgfLoadPhaseSummary>>;
  readonly measuredRuns: readonly SgfLoadBrowserRun[];
  readonly summary: Readonly<Record<SgfLoadPhase, SgfLoadPhaseSummary>>;
  readonly environment: {
    readonly userAgent: string;
    readonly platform: string;
    readonly hardwareConcurrency: number | null;
    readonly deviceMemoryGiB: number | null;
  };
  readonly isolation: {
    readonly fileContentIncluded: false;
    readonly backendWrites: 'blocked by browser driver';
    readonly engineQueries: 'not used';
  };
}

function memoryUsed(): number | null {
  const performanceWithMemory = performance as Performance & {
    memory?: { readonly usedJSHeapSize: number };
  };
  return performanceWithMemory.memory?.usedJSHeapSize ?? null;
}

function percentile(values: readonly number[], fraction: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)] ?? null;
}

class BrowserSgfLoadObserver implements SgfLoadObserver {
  private readonly samples = new Map<SgfLoadPhase, BrowserPhaseSample[]>();

  measure<T>(phase: SgfLoadPhase, operation: () => T): T {
    const memoryBefore = memoryUsed();
    const startedAt = performance.now();
    const finish = (): void => {
      const endedAt = performance.now();
      const memoryAfter = memoryUsed();
      this.recordSample({
        phase,
        durationMs: endedAt - startedAt,
        heapUsedBeforeBytes: memoryBefore,
        heapUsedAfterBytes: memoryAfter,
        heapUsedDeltaBytes:
          memoryBefore === null || memoryAfter === null ? null : memoryAfter - memoryBefore,
      });
    };

    let result: T;
    try {
      result = operation();
    } catch (error) {
      finish();
      throw error;
    }

    const maybePromise = result as unknown as { then?: unknown } | null;
    if (maybePromise && typeof maybePromise.then === 'function') {
      return (Promise.resolve(result).then(
        value => { finish(); return value; },
        error => { finish(); throw error; },
      ) as unknown) as T;
    }

    finish();
    return result;
  }

  record(phase: SgfLoadPhase, durationMs: number): void {
    this.recordSample({
      phase,
      durationMs,
      heapUsedBeforeBytes: null,
      heapUsedAfterBytes: memoryUsed(),
      heapUsedDeltaBytes: null,
    });
  }

  private recordSample(sample: BrowserPhaseSample & { readonly phase: SgfLoadPhase }): void {
    const existing = this.samples.get(sample.phase) ?? [];
    existing.push({
      durationMs: sample.durationMs,
      heapUsedBeforeBytes: sample.heapUsedBeforeBytes,
      heapUsedAfterBytes: sample.heapUsedAfterBytes,
      heapUsedDeltaBytes: sample.heapUsedDeltaBytes,
    });
    this.samples.set(sample.phase, existing);
  }

  count(phase: SgfLoadPhase): number {
    return this.samples.get(phase)?.length ?? 0;
  }

  async waitFor(phase: SgfLoadPhase, minimumSamples: number, timeoutMs: number): Promise<void> {
    const deadline = performance.now() + timeoutMs;
    while (this.count(phase) < minimumSamples && performance.now() < deadline) {
      await new Promise<void>(resolve => window.setTimeout(resolve, 16));
    }
    if (this.count(phase) < minimumSamples) {
      throw new Error(
        `Timed out waiting for ${phase}: observed ${this.count(phase)}, expected ${minimumSamples}.`,
      );
    }
  }

  report(): Readonly<Record<SgfLoadPhase, BrowserPhaseReport>> {
    const reports: Record<SgfLoadPhase, BrowserPhaseReport> = {} as Record<
      SgfLoadPhase,
      BrowserPhaseReport
    >;
    for (const phase of SGF_LOAD_PHASES) {
      const samples = this.samples.get(phase) ?? [];
      reports[phase] = {
        status: samples.length > 0 ? 'measured' : 'not-observed',
        samples,
        medianMs: percentile(samples.map(sample => sample.durationMs), 0.5),
        p90Ms: percentile(samples.map(sample => sample.durationMs), 0.9),
        medianHeapDeltaBytes: percentile(
          samples.flatMap(sample =>
            sample.heapUsedDeltaBytes === null ? [] : [sample.heapUsedDeltaBytes],
          ),
          0.5,
        ),
      };
    }
    return reports;
  }
}

function frame(): Promise<void> {
  return new Promise(resolve => requestAnimationFrame(() => resolve()));
}

async function runOne(
  fixture: SgfLoadFixtureId,
  content: string,
): Promise<SgfLoadBrowserRun> {
  const observer = new BrowserSgfLoadObserver();
  const memoryBefore = memoryUsed();
  const startedAt = performance.now();
  let boardId: string | null = null;
  let boardForClose: Awaited<ReturnType<typeof loadSgfFile>>['board'] | null = null;
  try {
    const file = new File([content], `synthetic-${fixture}.sgf`, {
      type: 'application/x-go-sgf',
    });
    const receipt = await loadSgfFile(file, { observer });
    boardForClose = receipt.board;
    boardId = receipt.board.id;

    await observer.measure('first-stable-frame', async () => {
      await nextTick();
      await frame();
      await frame();
    });

    if (!document.querySelector('.tree-svg')) {
      throw new Error('TreeWidget did not mount after publishing the benchmark board.');
    }
    await observer.waitFor('visible-subtree-filter', 1, 10_000);
    await observer.waitFor('tree-layout', 1, 10_000);
    await observer.waitFor('node-edge-projection', 2, 10_000);
    await observer.waitFor('vue-render-patch', 1, 10_000);
    await observer.waitFor('delayed-node-position-hash-fill', 1, 10_000);

    const graphWitness = getSgfGraphWitness(receipt.board, receipt.parsedAstNodeCount);
    const phases = observer.report();
    for (const phase of SGF_LOAD_PHASES) {
      if (phases[phase].status === 'not-observed') {
        throw new Error(`Required browser phase ${phase} was not observed.`);
      }
    }

    return {
      elapsedMs: performance.now() - startedAt,
      sourceBytes: new TextEncoder().encode(content).byteLength,
      graphWitness,
      phases,
      memoryBefore,
      memoryAfter: memoryUsed(),
    };
  } finally {
    if (boardId !== null) unregisterSgfLoadObserver(boardForClose!.id, observer);
    if (boardForClose) {
      closeBoard(boardForClose.id);
      await nextTick();
      await frame();
    }
  }
}

function summaryForRuns(
  runs: readonly SgfLoadBrowserRun[],
): Readonly<Record<SgfLoadPhase, SgfLoadPhaseSummary>> {
  const summaries: Record<SgfLoadPhase, SgfLoadPhaseSummary> = {} as Record<
    SgfLoadPhase,
    SgfLoadPhaseSummary
  >;
  for (const phase of SGF_LOAD_PHASES) {
    const repetitionSamplesMs = runs.flatMap(run => {
      const value = run.phases[phase].medianMs;
      return value === null ? [] : [value];
    });
    summaries[phase] = {
      status: repetitionSamplesMs.length > 0 ? 'measured' : 'not-observed',
      repetitionSamplesMs,
      medianMs: percentile(repetitionSamplesMs, 0.5),
      p90Ms: percentile(repetitionSamplesMs, 0.9),
    };
  }
  return summaries;
}

export async function runSgfLoadBrowserBenchmark(
  fixture: SgfLoadFixtureId,
  warmupCount = 2,
  repetitionCount = 5,
): Promise<SgfLoadBrowserReport> {
  if (fixture !== 'variation-rich' && fixture !== 'mainline-control') {
    throw new TypeError(`Unknown SGF-load fixture: ${String(fixture)}.`);
  }
  if (!Number.isInteger(warmupCount) || warmupCount < 0) {
    throw new RangeError('warmupCount must be a non-negative integer.');
  }
  if (!Number.isInteger(repetitionCount) || repetitionCount < 5) {
    throw new RangeError('repetitionCount must be at least five.');
  }

  const relativePath = fixture === 'variation-rich'
    ? 'shared/variation-rich.sgf'
    : 'shared/mainline-control.sgf';
  const url = `/performance/sgf-load/fixtures/${relativePath}`;
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`Fixture fetch failed (${response.status}): ${url}`);
  const content = await response.text();

  const warmups: SgfLoadBrowserRun[] = [];
  for (let index = 0; index < warmupCount; index += 1) {
    warmups.push(await runOne(fixture, content));
  }

  const measuredRuns: SgfLoadBrowserRun[] = [];
  for (let index = 0; index < repetitionCount; index += 1) {
    measuredRuns.push(await runOne(fixture, content));
  }

  const firstWitness = measuredRuns[0]?.graphWitness;
  if (!firstWitness) throw new Error('No measured browser run was produced.');
  for (const run of measuredRuns) {
    if (
      run.graphWitness.structuralChecksum !== firstWitness.structuralChecksum ||
      run.graphWitness.engineNodeCount !== firstWitness.engineNodeCount ||
      run.graphWitness.parsedAstNodeCount !== firstWitness.parsedAstNodeCount
    ) {
      throw new Error('Browser SGF graph witness changed between measured repetitions.');
    }
  }

  return {
    schemaVersion: 1,
    fixture,
    warmupCount,
    repetitionCount,
    warmups,
    warmupSummary: summaryForRuns(warmups),
    measuredRuns,
    summary: summaryForRuns(measuredRuns),
    environment: {
      userAgent: navigator.userAgent,
      platform: navigator.platform,
      hardwareConcurrency: navigator.hardwareConcurrency || null,
      deviceMemoryGiB: (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? null,
    },
    isolation: {
      fileContentIncluded: false,
      backendWrites: 'blocked by browser driver',
      engineQueries: 'not used',
    },
  };
}

export interface SgfLoadBrowserBenchmarkGlobal {
  run(
    fixture: SgfLoadFixtureId,
    warmupCount?: number,
    repetitionCount?: number,
  ): Promise<SgfLoadBrowserReport>;
}

declare global {
  interface Window {
    __sgfLoadBenchmark?: SgfLoadBrowserBenchmarkGlobal;
  }
}

export function installSgfLoadBrowserBenchmark(): void {
  if (!import.meta.env.DEV) return;
  window.__sgfLoadBenchmark = { run: runSgfLoadBrowserBenchmark };
}
