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
import { SGF_LOAD_BENCHMARK_SCHEMA_VERSION } from '../../engine/sgf-load-benchmark-schema';
import {
  SGF_LOAD_PHASES,
  type SgfLoadObserver,
  type SgfLoadPhase,
} from '../../engine/sgf-load-observer';
import { loadSgfFile } from '../sgf/loadSgfFile';
import { unregisterSgfLoadObserver } from '../sgf/sgfLoadObserverRegistry';
import type { LibraryImportSummary } from '../../types';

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
  readonly schemaVersion: typeof SGF_LOAD_BENCHMARK_SCHEMA_VERSION;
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

export interface SgfImportBrowserReport {
  readonly schemaVersion: 1;
  readonly fileCount: number;
  readonly fileBytes: number;
  readonly logicalSourceBytes: number;
  readonly logicalSourceMiB: number;
  readonly fileTextReads: number;
  readonly library: LibraryImportSummary;
  readonly wizardFinish: LibraryImportSummary;
  readonly cancel: {
    readonly stagedCount: number;
    readonly readsBeforeCancel: number;
    readonly readsAfterCancel: number;
    readonly serviceCallsBeforeCancel: number;
    readonly serviceCallsAfterCancel: number;
    readonly planEntriesAfterCancel: number;
  };
  readonly memory: {
    readonly heapUsedBeforeBytes: number | null;
    readonly peakHeapUsedBytes: number | null;
    readonly heapUsedAfterBytes: number | null;
  };
  readonly budget: {
    readonly maxFilesPerBatch: number;
    readonly maxSourceBytesPerBatch: number;
    readonly maxRequestBodyBytes: number;
    readonly maxConcurrentReads: number;
    readonly maxErrorSamples: number;
    readonly maxErrorMessageChars: number;
  };
}

function hasUsedHeapSize(value: unknown): value is { readonly usedJSHeapSize: number } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'usedJSHeapSize' in value &&
    typeof value.usedJSHeapSize === 'number'
  );
}

function memoryUsed(): number | null {
  if (!('memory' in performance)) return null;
  const memory = performance.memory;
  return hasUsedHeapSize(memory) ? memory.usedJSHeapSize : null;
}

function deviceMemoryGiB(): number | null {
  if (!('deviceMemory' in navigator)) return null;
  const value = navigator.deviceMemory;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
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

    try {
      const result = operation();
      finish();
      return result;
    } catch (error) {
      finish();
      throw error;
    }
  }

  async measureAsync<T>(
    phase: SgfLoadPhase,
    operation: () => Promise<T>,
  ): Promise<T> {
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

    try {
      const result = await operation();
      finish();
      return result;
    } catch (error) {
      finish();
      throw error;
    }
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

  private reportFor(phase: SgfLoadPhase): BrowserPhaseReport {
    const samples = this.samples.get(phase) ?? [];
    return {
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

  report(): Readonly<Record<SgfLoadPhase, BrowserPhaseReport>> {
    return {
      'file-read': this.reportFor('file-read'),
      'sgf-parse': this.reportFor('sgf-parse'),
      'ast-to-engine-transform': this.reportFor('ast-to-engine-transform'),
      'leading-setup-normalization': this.reportFor('leading-setup-normalization'),
      'full-graph-hydration': this.reportFor('full-graph-hydration'),
      'active-path-selection': this.reportFor('active-path-selection'),
      'board-publication': this.reportFor('board-publication'),
      'visible-subtree-filter': this.reportFor('visible-subtree-filter'),
      'tree-layout': this.reportFor('tree-layout'),
      'node-edge-projection': this.reportFor('node-edge-projection'),
      'vue-render-patch': this.reportFor('vue-render-patch'),
      'first-stable-frame': this.reportFor('first-stable-frame'),
      'node-position-hash-fill-debounce': this.reportFor('node-position-hash-fill-debounce'),
      'node-position-hash-fill-flush': this.reportFor('node-position-hash-fill-flush'),
      'delayed-node-position-hash-fill': this.reportFor('delayed-node-position-hash-fill'),
    };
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
  let boardForClose: Awaited<ReturnType<typeof loadSgfFile>>['board'] | null = null;
  try {
    const file = new File([content], `synthetic-${fixture}.sgf`, {
      type: 'application/x-go-sgf',
    });
    const receipt = await loadSgfFile(file, { observer });
    boardForClose = receipt.board;

    await observer.measureAsync('first-stable-frame', async () => {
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
    await observer.waitFor('node-position-hash-fill-debounce', 1, 10_000);
    await observer.waitFor('node-position-hash-fill-flush', 1, 10_000);
    await observer.waitFor('delayed-node-position-hash-fill', 1, 10_000);

    const graphWitness = getSgfGraphWitness(receipt.board, receipt.firstGameTreeAstNodeCount);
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
    if (boardForClose) {
      unregisterSgfLoadObserver(boardForClose.id, observer);
      closeBoard(boardForClose.id);
      await nextTick();
      await frame();
    }
  }
}

function summarizePhase(phase: SgfLoadPhase, runs: readonly SgfLoadBrowserRun[]): SgfLoadPhaseSummary {
  const repetitionSamplesMs = runs.flatMap(run => {
    const value = run.phases[phase].medianMs;
    return value === null ? [] : [value];
  });
  return {
    status: repetitionSamplesMs.length > 0 ? 'measured' : 'not-observed',
    repetitionSamplesMs,
    medianMs: percentile(repetitionSamplesMs, 0.5),
    p90Ms: percentile(repetitionSamplesMs, 0.9),
  };
}

function summaryForRuns(
  runs: readonly SgfLoadBrowserRun[],
): Readonly<Record<SgfLoadPhase, SgfLoadPhaseSummary>> {
  return {
    'file-read': summarizePhase('file-read', runs),
    'sgf-parse': summarizePhase('sgf-parse', runs),
    'ast-to-engine-transform': summarizePhase('ast-to-engine-transform', runs),
    'leading-setup-normalization': summarizePhase('leading-setup-normalization', runs),
    'full-graph-hydration': summarizePhase('full-graph-hydration', runs),
    'active-path-selection': summarizePhase('active-path-selection', runs),
    'board-publication': summarizePhase('board-publication', runs),
    'visible-subtree-filter': summarizePhase('visible-subtree-filter', runs),
    'tree-layout': summarizePhase('tree-layout', runs),
    'node-edge-projection': summarizePhase('node-edge-projection', runs),
    'vue-render-patch': summarizePhase('vue-render-patch', runs),
    'first-stable-frame': summarizePhase('first-stable-frame', runs),
    'node-position-hash-fill-debounce': summarizePhase('node-position-hash-fill-debounce', runs),
    'node-position-hash-fill-flush': summarizePhase('node-position-hash-fill-flush', runs),
    'delayed-node-position-hash-fill': summarizePhase('delayed-node-position-hash-fill', runs),
  };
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
      run.graphWitness.firstGameTreeAstNodeCount !== firstWitness.firstGameTreeAstNodeCount
    ) {
      throw new Error('Browser SGF graph witness changed between measured repetitions.');
    }
  }

  return {
    schemaVersion: SGF_LOAD_BENCHMARK_SCHEMA_VERSION,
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
      deviceMemoryGiB: deviceMemoryGiB(),
    },
    isolation: {
      fileContentIncluded: false,
      backendWrites: 'blocked by browser driver',
      engineQueries: 'not used',
    },
  };
}


export async function runSgfImportBrowserBenchmark(
  fileCount = 20_000,
  fileBytes = 10 * 1024,
): Promise<SgfImportBrowserReport> {
  if (!Number.isSafeInteger(fileCount) || fileCount < 1) {
    throw new RangeError('fileCount must be a positive safe integer.');
  }
  if (!Number.isSafeInteger(fileBytes) || fileBytes < 64) {
    throw new RangeError('fileBytes must be a safe integer >= 64.');
  }

  const [
    { useLibraryImport },
    { useSetupWizard },
    { libraryService },
    { LIBRARY_IMPORT_BUDGET },
  ] = await Promise.all([
    import('../library/useLibraryImport'),
    import('../useSetupWizard'),
    import('../../services/library-service'),
    import('../../services/library-import-pipeline'),
  ]);
  if (fileBytes > LIBRARY_IMPORT_BUDGET.maxSourceBytesPerBatch) {
    throw new RangeError('fileBytes exceeds the per-batch source byte budget.');
  }

  const prefix = '(;FF[4]C[';
  const suffix = '])';
  const textReadCount = { value: 0 };
  const heapUsedBeforeBytes = memoryUsed();
  let peakHeapUsedBytes = heapUsedBeforeBytes;

  const sampleHeap = (): void => {
    const current = memoryUsed();
    if (current !== null) {
      peakHeapUsedBytes = peakHeapUsedBytes === null
        ? current
        : Math.max(peakHeapUsedBytes, current);
    }
  };

  // Each object is a real File instance with lazy text production. File
  // bodies are not supplied to the File constructor, so the 200 MiB corpus
  // is never preloaded in Blob storage; each body is created only when the
  // shared importer invokes that File's text() method.
  const files = Array.from({ length: fileCount }, (_, index) => {
    const file = new File([], 'synthetic-' + index + '.sgf', {
      type: 'application/x-go-sgf',
    });
    Object.defineProperty(file, 'size', {
      value: fileBytes,
      configurable: true,
    });
    Object.defineProperty(file, 'text', {
      configurable: true,
      value: async (): Promise<string> => {
        textReadCount.value += 1;
        const content = prefix + 'x'.repeat(fileBytes - prefix.length - suffix.length) + suffix;
        sampleHeap();
        await Promise.resolve();
        return content;
      },
    });
    if (index % 1000 === 0) {
      Object.defineProperty(file, 'webkitRelativePath', {
        value: 'synthetic/' + Math.floor(index / 1000) + '/' + file.name,
        configurable: true,
      });
    }
    return file;
  });

  const summaries: LibraryImportSummary[] = [];
  const originalImportGames = libraryService.importGames;
  const invokeOriginalImportGames = originalImportGames.bind(libraryService);
  libraryService.importGames = async (sources, onProgress) => {
    const summary = await invokeOriginalImportGames(sources, onProgress);
    summaries.push(summary);
    sampleHeap();
    return summary;
  };

  try {
    const libraryImporter = useLibraryImport();
    await libraryImporter.importFiles(files);
    if (libraryImporter.phase.value !== 'done' || libraryImporter.lastSummary.value === null) {
      throw new Error(
        'Library import did not complete: ' + (libraryImporter.errorMessage.value ?? libraryImporter.phase.value),
      );
    }
    const librarySummary = libraryImporter.lastSummary.value;
    sampleHeap();

    const wizard = useSetupWizard();
    const readsBeforeWizardStage = textReadCount.value;
    await wizard.importStaging.stageFiles(files);
    if (wizard.importStaging.plan.value.length !== fileCount) {
      throw new Error('Wizard staging did not retain the complete source-handle set.');
    }
    if (textReadCount.value !== readsBeforeWizardStage) {
      throw new Error('Wizard staging materialized file content before Finish.');
    }
    await wizard.finish();
    const wizardSummary = summaries[1];
    if (wizardSummary === undefined) {
      throw new Error('Wizard Finish did not invoke the shared importer successfully.');
    }
    wizard.importStaging.clear();
    sampleHeap();

    const cancelWizard = useSetupWizard();
    await cancelWizard.importStaging.stageFiles(files);
    const stagedCount = cancelWizard.importStaging.plan.value.length;
    const readsBeforeCancel = textReadCount.value;
    const serviceCallsBeforeCancel = summaries.length;
    cancelWizard.cancel();
    const readsAfterCancel = textReadCount.value;
    const serviceCallsAfterCancel = summaries.length;
    const planEntriesAfterCancel = cancelWizard.importStaging.plan.value.length;

    const summariesToCheck = [
      ['Library', librarySummary],
      ['wizard Finish', wizardSummary],
    ] as const;
    for (const [label, summary] of summariesToCheck) {
      if (
        summary.totalFiles !== fileCount ||
        summary.filesRead !== fileCount ||
        summary.filesCompleted !== fileCount ||
        summary.counts.created !== fileCount ||
        summary.counts.errored !== 0
      ) {
        throw new Error(label + ' import summary did not account for every synthetic file.');
      }
      if (
        summary.metrics.peakBatchFiles > LIBRARY_IMPORT_BUDGET.maxFilesPerBatch ||
        summary.metrics.peakBatchSourceBytes > LIBRARY_IMPORT_BUDGET.maxSourceBytesPerBatch ||
        summary.metrics.peakRequestBodyBytes > LIBRARY_IMPORT_BUDGET.maxRequestBodyBytes ||
        summary.metrics.peakConcurrentReads > LIBRARY_IMPORT_BUDGET.maxConcurrentReads ||
        summary.errorSamples.length > LIBRARY_IMPORT_BUDGET.maxErrorSamples
      ) {
        throw new Error(label + ' import exceeded a declared bounded-pipeline budget.');
      }
    }

    if (stagedCount !== fileCount || readsBeforeCancel !== readsAfterCancel) {
      throw new Error('Wizard cancellation read staged source content.');
    }
    if (serviceCallsAfterCancel !== serviceCallsBeforeCancel || planEntriesAfterCancel !== 0) {
      throw new Error('Wizard cancellation did not discard the staged plan without an import call.');
    }
    if (summaries.length !== 2) {
      throw new Error('Expected exactly one Library import and one wizard Finish import.');
    }
    if (textReadCount.value !== fileCount * 2) {
      throw new Error(
        'Expected exactly two content reads per source (Library + Finish); observed ' +
          textReadCount.value + '.',
      );
    }

    sampleHeap();
    return {
      schemaVersion: 1,
      fileCount,
      fileBytes,
      logicalSourceBytes: fileCount * fileBytes,
      logicalSourceMiB: (fileCount * fileBytes) / (1024 * 1024),
      fileTextReads: textReadCount.value,
      library: librarySummary,
      wizardFinish: wizardSummary,
      cancel: {
        stagedCount,
        readsBeforeCancel,
        readsAfterCancel,
        serviceCallsBeforeCancel,
        serviceCallsAfterCancel,
        planEntriesAfterCancel,
      },
      memory: {
        heapUsedBeforeBytes,
        peakHeapUsedBytes,
        heapUsedAfterBytes: memoryUsed(),
      },
      budget: { ...LIBRARY_IMPORT_BUDGET },
    };
  } finally {
    libraryService.importGames = originalImportGames;
  }
}

export interface SgfLoadBrowserBenchmarkGlobal {
  run(
    fixture: SgfLoadFixtureId,
    warmupCount?: number,
    repetitionCount?: number,
  ): Promise<SgfLoadBrowserReport>;
  runImport(fileCount?: number, fileBytes?: number): Promise<SgfImportBrowserReport>;
}

declare global {
  interface Window {
    __sgfLoadBenchmark?: SgfLoadBrowserBenchmarkGlobal;
  }
}

export function installSgfLoadBrowserBenchmark(): void {
  if (!import.meta.env.DEV) return;
  window.__sgfLoadBenchmark = {
    run: runSgfLoadBrowserBenchmark,
    runImport: runSgfImportBrowserBenchmark,
  };
}
