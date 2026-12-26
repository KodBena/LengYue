/**
 * src/benchmarks/sgf-import-browser-scenario.ts
 *
 * Browser-executed import stress witness used by scripts/sgf-load-browser.mjs.
 * Kept under the checked application TypeScript project so every benchmark
 * consumer is checked against the public composable/component contracts.
 *
 * The Playwright Node driver only loads this module through the Vite dev
 * server; this module is not imported by the application entry point.
 *
 * License: Public Domain (The Unlicense)
 */

import { createApp, h, nextTick } from 'vue';
import type { App, Component } from 'vue';
import LibraryImportPanel from '../components/library/LibraryImportPanel.vue';
import WizardStepSgfImport from '../components/wizard/steps/WizardStepSgfImport.vue';
import { useLibraryImport } from '../composables/library/useLibraryImport';
import { useSetupWizard } from '../composables/useSetupWizard';
import { libraryService } from '../services/library-service';
import { LIBRARY_IMPORT_BUDGET } from '../services/library-import-budget';
import type { LibraryImportBudget } from '../services/library-import-budget';
import type { LibraryImportSummary } from '../types';

export interface SgfImportBrowserScenarioReport {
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
    readonly stagedAfterCancel: number;
    readonly readsBeforeCancel: number;
    readonly readsAfterCancel: number;
    readonly serviceCallsBeforeCancel: number;
    readonly serviceCallsAfterCancel: number;
  };
  readonly memory: {
    readonly heapUsedBeforeBytes: number | null;
    readonly peakHeapUsedBytes: number | null;
    readonly heapUsedAfterBytes: number | null;
  };
  readonly budget: LibraryImportBudget;
}

function heapUsedBytes(): number | null {
  const memory: unknown = Reflect.get(performance, 'memory');
  if (typeof memory !== 'object' || memory === null) return null;
  const used: unknown = Reflect.get(memory, 'usedJSHeapSize');
  return typeof used === 'number' && Number.isFinite(used) ? used : null;
}

function mount(
  component: Component,
  props: Record<string, unknown>,
  translate: boolean,
  mountedApps: App[],
  mountedHosts: HTMLElement[],
): HTMLElement {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const app = createApp({ render: () => h(component, props) });
  if (translate) {
    Object.defineProperty(app.config.globalProperties, '$t', {
      configurable: true,
      value: (key: string, value?: unknown): string =>
        key === 'wizard.sgfImport.staged'
          ? 'Staged ' + String(value) + ' files'
          : key,
    });
  }
  app.mount(host);
  mountedApps.push(app);
  mountedHosts.push(host);
  return host;
}

export async function runSgfImportBrowserScenario(
  count: number,
  size: number,
): Promise<SgfImportBrowserScenarioReport> {
  if (!Number.isSafeInteger(count) || count < 1) {
    throw new RangeError('Import benchmark file count must be a positive safe integer.');
  }
  if (!Number.isSafeInteger(size) || size < 64) {
    throw new RangeError('Import benchmark file size must be a safe integer >= 64.');
  }
  if (size > LIBRARY_IMPORT_BUDGET.maxSourceBytesPerBatch) {
    throw new RangeError('Synthetic File size exceeds the import source-byte budget.');
  }

  const prefix = '(;FF[4]C[';
  const suffix = '])';
  const reads = { count: 0 };
  const heapUsedBeforeBytes = heapUsedBytes();
  let peakHeapUsedBytes = heapUsedBeforeBytes;
  const sampleHeap = (): void => {
    const current = heapUsedBytes();
    if (current !== null) {
      peakHeapUsedBytes = peakHeapUsedBytes === null
        ? current
        : Math.max(peakHeapUsedBytes, current);
    }
  };

  // Actual File objects, but with empty native Blob storage. Their declared
  // size and text() implementation model a file-picker handle whose body is
  // materialized lazily, so the 200 MiB logical corpus is not preloaded.
  const files = Array.from({ length: count }, (_, index) => {
    const file = new File([], 'synthetic-' + index + '.sgf', {
      type: 'application/x-go-sgf',
    });
    Object.defineProperty(file, 'size', { value: size, configurable: true });
    Object.defineProperty(file, 'text', {
      configurable: true,
      value: async (): Promise<string> => {
        reads.count += 1;
        const content = prefix + 'x'.repeat(size - prefix.length - suffix.length) + suffix;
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

  const mountedApps: App[] = [];
  const mountedHosts: HTMLElement[] = [];

  try {
    // Mount the production Library import panel and drive the same composable
    // owned by LibraryTab. The endpoint remains locally stubbed by Playwright.
    const importer = useLibraryImport();
    const libraryHost = mount(
      LibraryImportPanel,
      { imp: importer },
      false,
      mountedApps,
      mountedHosts,
    );
    await importer.importFiles(files);
    await nextTick();
    const librarySummary = importer.lastSummary.value;
    if (importer.phase.value !== 'done' || librarySummary === null) {
      throw new Error(
        'Library import failed: ' +
        (importer.errorMessage.value ?? importer.phase.value),
      );
    }
    if (!libraryHost.textContent?.includes('Imported ' + count + ' new game(s).')) {
      throw new Error('LibraryImportPanel did not render the completed import summary.');
    }

    // Mount the real wizard step. Selection stages handles without reading;
    // the actual useSetupWizard.finish() owns the one import effect.
    const wizard = useSetupWizard();
    const wizardHost = mount(
      WizardStepSgfImport,
      { staging: wizard.importStaging },
      true,
      mountedApps,
      mountedHosts,
    );
    const readsBeforeStage = reads.count;
    await wizard.importStaging.stageFiles(files);
    await nextTick();

    const stagedView = wizard.importStaging.view.value;
    const stagedBeforeFinish = stagedView.totalFiles;
    const expectedPreviewCount = Math.min(count, 100);
    const renderedStagedItems = wizardHost.querySelectorAll('li.staged-item').length;
    if (
      stagedBeforeFinish !== count ||
      stagedView.previewFileNames.length !== expectedPreviewCount ||
      stagedView.omittedPreviewCount !== count - expectedPreviewCount ||
      renderedStagedItems !== expectedPreviewCount ||
      reads.count !== readsBeforeStage
    ) {
      throw new Error('Wizard staging did not preserve the handle-only, 100-item bounded-view contract.');
    }
    if (!wizardHost.textContent?.includes('synthetic-0.sgf')) {
      throw new Error('Wizard import step did not render the staged file preview.');
    }
    await wizard.finish();
    await nextTick();
    const wizardSummary = summaries[1];
    if (wizardSummary === undefined) {
      throw new Error('Wizard Finish did not complete the shared import pipeline.');
    }
    if (wizard.importStaging.view.value.totalFiles !== 0 ||
        wizardHost.textContent?.includes('synthetic-0.sgf')) {
      throw new Error('Wizard Finish retained the staged File handle plan.');
    }

    // Discard path: a separately staged plan is cleared by cancel(); it must
    // neither materialize content nor invoke the import service.
    const cancelWizard = useSetupWizard();
    const cancelHost = mount(
      WizardStepSgfImport,
      { staging: cancelWizard.importStaging },
      true,
      mountedApps,
      mountedHosts,
    );
    await cancelWizard.importStaging.stageFiles(files);
    await nextTick();
    const stagedForCancel = cancelWizard.importStaging.view.value.totalFiles;
    const readsBeforeCancel = reads.count;
    const serviceCallsBeforeCancel = summaries.length;
    cancelWizard.cancel();
    await nextTick();
    const readsAfterCancel = reads.count;
    const serviceCallsAfterCancel = summaries.length;
    const stagedAfterCancel = cancelWizard.importStaging.view.value.totalFiles;
    if (cancelHost.textContent?.includes('synthetic-0.sgf')) {
      throw new Error('Wizard cancellation did not clear the rendered staged list.');
    }

    const expectedSummaries: ReadonlyArray<readonly [string, LibraryImportSummary]> = [
      ['Library', librarySummary],
      ['wizard Finish', wizardSummary],
    ];
    for (const [label, summary] of expectedSummaries) {
      if (
        summary.totalFiles !== count ||
        summary.filesRead !== count ||
        summary.filesCompleted !== count ||
        summary.counts.created !== count ||
        summary.counts.errored !== 0
      ) {
        throw new Error(label + ' summary did not account for every synthetic file.');
      }
      if (
        summary.metrics.peakBatchFiles > LIBRARY_IMPORT_BUDGET.maxFilesPerBatch ||
        summary.metrics.peakBatchSourceBytes > LIBRARY_IMPORT_BUDGET.maxSourceBytesPerBatch ||
        summary.metrics.peakRequestBodyBytes > LIBRARY_IMPORT_BUDGET.maxRequestBodyBytes ||
        summary.metrics.peakConcurrentReads > LIBRARY_IMPORT_BUDGET.maxConcurrentReads ||
        summary.errorSamples.length > LIBRARY_IMPORT_BUDGET.maxErrorSamples
      ) {
        throw new Error(label + ' exceeded a declared import budget.');
      }
    }

    if (stagedForCancel !== count || readsBeforeCancel !== readsAfterCancel) {
      throw new Error('Wizard cancellation materialized staged source content.');
    }
    if (
      serviceCallsAfterCancel !== serviceCallsBeforeCancel ||
      stagedAfterCancel !== 0
    ) {
      throw new Error('Wizard cancellation did not discard its plan without an import call.');
    }
    if (summaries.length !== 2) {
      throw new Error('Expected exactly one Library import and one wizard Finish import.');
    }
    if (reads.count !== count * 2) {
      throw new Error(
        'Expected two File.text() reads per source (Library + Finish), observed ' +
        reads.count + '.',
      );
    }

    sampleHeap();
    const heapUsedAfterBytes = heapUsedBytes();
    return {
      schemaVersion: 1,
      fileCount: count,
      fileBytes: size,
      logicalSourceBytes: count * size,
      logicalSourceMiB: (count * size) / (1024 * 1024),
      fileTextReads: reads.count,
      library: librarySummary,
      wizardFinish: wizardSummary,
      cancel: {
        stagedCount: stagedForCancel,
        stagedAfterCancel,
        readsBeforeCancel,
        readsAfterCancel,
        serviceCallsBeforeCancel,
        serviceCallsAfterCancel,
      },
      memory: {
        heapUsedBeforeBytes,
        peakHeapUsedBytes,
        heapUsedAfterBytes,
      },
      budget: { ...LIBRARY_IMPORT_BUDGET },
    };
  } finally {
    for (const app of mountedApps.reverse()) app.unmount();
    for (const host of mountedHosts) host.remove();
    libraryService.importGames = originalImportGames;
  }
}
