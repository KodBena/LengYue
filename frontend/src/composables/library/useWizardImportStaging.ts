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
import { computed, ref, shallowReadonly } from 'vue';
import type { Ref } from 'vue';
import { libraryService } from '../../services/library-service';
import { emptyLibraryImportSummary } from '../../services/library-import-pipeline';
import { LIBRARY_IMPORT_BUDGET } from '../../services/library-import-budget';
import { classifyLibraryImportSourceAdmission } from '../../services/library-import-planner';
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

export interface WizardImportStagingView {
  readonly totalFiles: number;
  /** Bounded presentation projection; the renderer never receives the handle collection. */
  readonly previewFileNames: readonly string[];
  readonly omittedPreviewCount: number;
  readonly requestBudgetRejectedFileCount: number;
}

export interface WizardImportStaging {
  readonly phase: Readonly<Ref<StagingPhase>>;
  readonly view: Readonly<Ref<WizardImportStagingView>>;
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


const MAX_STAGED_FILE_PREVIEW_ITEMS = 100;

export function useWizardImportStaging(): WizardImportStaging {
  const phase = ref<StagingPhase>('idle');
  const plan = ref<StagedImportFile[]>([]);
  const view = computed<WizardImportStagingView>(() => {
    const staged = plan.value;
    const preview = staged.slice(0, MAX_STAGED_FILE_PREVIEW_ITEMS);
    return {
      totalFiles: staged.length,
      previewFileNames: preview.map(source => source.file.name),
      omittedPreviewCount: staged.length - preview.length,
      requestBudgetRejectedFileCount: staged.filter(source => {
        const admission = classifyLibraryImportSourceAdmission(
          source.file.size,
          source,
          LIBRARY_IMPORT_BUDGET,
        );
        return admission.kind === 'rejected' && admission.reason === 'request-byte-budget';
      }).length,
    };
  });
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
    if (plan.value.length === 0) return emptyLibraryImportSummary();
    return libraryService.importGames(plan.value, onProgress);
  }

  return {
    phase: shallowReadonly(phase),
    view,
    errorMessage: shallowReadonly(errorMessage),
    stageFiles,
    pickFiles,
    pickDirectory,
    dropItems,
    clear,
    commit,
  };
}
