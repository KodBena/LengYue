/**
 * src/composables/library/useWizardImportStaging.ts
 *
 * Pure-staging core for the setup wizard's optional SGF import step.
 * Selection and drag/drop capture deferred LibraryImportSource handles
 * only; they do not call File.text(), the backend, or the library service.
 * The only irreversible effect is commit(), invoked solely by
 * useSetupWizard.finish(). Cancel/clear discards handles without a write.
 *
 * The Library tab and wizard share filesToSources, collectDroppedFiles,
 * LibraryService.importGames and the same byte-bounded pipeline. The
 * wizard's distinct ownership boundary is its Finish-only commit, not a
 * second importer or a second source representation.
 *
 * License: Public Domain (The Unlicense)
 */

import { errorToMessage } from '../../lib/error-message';
import { ref, shallowReadonly } from 'vue';
import type { Ref } from 'vue';
import { libraryService } from '../../services/library-service';
import type {
  LibraryImportProgress,
  LibraryImportSummary,
  StagedImportFile,
} from '../../types';
import {
  collectDroppedFiles,
  filesToSources,
  isSgfFile,
  openNativeFilePicker,
} from './useLibraryImport';

export type StagingPhase = 'idle' | 'staged' | 'errored';

export interface WizardImportStaging {
  readonly phase: Readonly<Ref<StagingPhase>>;
  /** File handles + metadata only; raw content is deferred until commit(). */
  readonly plan: Readonly<Ref<readonly StagedImportFile[]>>;
  readonly errorMessage: Readonly<Ref<string | null>>;

  /** Capture accepted file handles into the in-memory plan without reading. */
  stageFiles: (files: readonly File[]) => Promise<void>;
  /** OS picker for individual SGF files. */
  pickFiles: () => void;
  /** OS picker in directory mode. */
  pickDirectory: () => void;
  /** Walk a drop event's entries into the handle-only plan. */
  dropItems: (items: DataTransferItemList) => Promise<void>;
  /** Discard every staged handle; performs no backend write. */
  clear: () => void;
  /** The only import effect; useSetupWizard.finish() is its sole caller. */
  commit: (
    onProgress?: (event: LibraryImportProgress) => void,
  ) => Promise<LibraryImportSummary>;
}

function emptySummary(): LibraryImportSummary {
  return {
    totalFiles: 0,
    filesRead: 0,
    filesCompleted: 0,
    counts: { created: 0, deduplicated: 0, errored: 0 },
    errorSamples: [],
    omittedErrorSamples: 0,
    metrics: {
      requestCount: 0,
      peakBatchFiles: 0,
      peakBatchSourceBytes: 0,
      peakRawStringBytes: 0,
      peakRequestBodyBytes: 0,
      peakConcurrentReads: 0,
    },
  };
}

export function useWizardImportStaging(): WizardImportStaging {
  const phase = ref<StagingPhase>('idle');
  const plan = ref<StagedImportFile[]>([]);
  const errorMessage = ref<string | null>(null);

  async function stageFiles(rawFiles: readonly File[]): Promise<void> {
    const files = rawFiles.filter(file => isSgfFile(file.name));
    if (files.length === 0) return;
    try {
      const staged = filesToSources(files);
      // Rebind, not mutate (ADR-0001): one fresh array of deferred handles.
      plan.value = [...plan.value, ...staged];
      phase.value = 'staged';
      errorMessage.value = null;
    } catch (error) {
      phase.value = 'errored';
      errorMessage.value = errorToMessage(error);
    }
  }

  function pickFiles(): void {
    openNativeFilePicker({ directory: false }, files => { void stageFiles(files); });
  }

  function pickDirectory(): void {
    openNativeFilePicker({ directory: true }, files => { void stageFiles(files); });
  }

  async function dropItems(items: DataTransferItemList): Promise<void> {
    await stageFiles(await collectDroppedFiles(items));
  }

  function clear(): void {
    plan.value = [];
    phase.value = 'idle';
    errorMessage.value = null;
  }

  async function commit(
    onProgress?: (event: LibraryImportProgress) => void,
  ): Promise<LibraryImportSummary> {
    if (plan.value.length === 0) return emptySummary();
    return libraryService.importGames(plan.value, onProgress);
  }

  return {
    phase: shallowReadonly(phase),
    plan: shallowReadonly(plan),
    errorMessage: shallowReadonly(errorMessage),
    stageFiles,
    pickFiles,
    pickDirectory,
    dropItems,
    clear,
    commit,
  };
}
