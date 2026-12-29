/**
 * src/composables/library/useLibraryImport.ts
 *
 * Drives the SGF library's import surface: file picker,
 * directory picker, drag-and-drop, recursive directory walk via
 * `webkitGetAsEntry`, default `.sgf` admission policy, `webkitRelativePath`
 * capture on deferred File handles, then bounded upload via the shared
 * `libraryService.importGames` pipeline with progressive status emission.
 *
 * Three entry points:
 *
 *   - `pickFiles()`: opens the OS file picker for individual
 *     files (multi-select). The browser accept hint is `.sgf` for
 *     the default policy; an injected policy removes that hint and
 *     remains the admission authority. Source paths are null — the
 *     picker doesn't expose containing-folder structure for this mode.
 *
 *   - `pickDirectory()`: opens the OS picker in directory-mode
 *     (`<input webkitdirectory>`). The configured admission policy
 *     filters the yielded files; accepted files retain
 *     `webkitRelativePath` as `sourcePath`, preserving the chosen
 *     directory layout in `metadata_extra.source_path`. The default
 *     SGF use remains the primary path for the 25k-files-by-year case.
 *
 *   - `dropItems(items)`: handles `DragEvent.dataTransfer.items`.
 *     Walks dropped directories recursively via
 *     `webkitGetAsEntry()` (universally supported despite the
 *     name; standardised as `getAsEntry()` but the prefixed form
 *     is what the major browsers expose today).
 *
 * Phase state machine: `idle → reading → uploading → done`
 * (or `errored`). `reset()` returns to `idle`. The component
 * renders progress + a bounded aggregate summary off this state.
 *
 * Exported helpers (`isSgfFile`, `filesToSources`,
 * `collectDroppedFiles`, `openNativeFilePicker`) give both import
 * surfaces one file-admission and source-handle construction path.
 * `filesToSources` stores File handles and metadata only; it does not
 * read content. The wizard stages these same handles until Finish —
 * this file's own
 * EFFECTFUL `importFiles`/pickers/`dropItems` path (and the Library
 * tab's import UI that drives it) retains SGF defaults while accepting
 * a caller-supplied filename predicate for a different content domain.
 *
 * License: Public Domain (The Unlicense)
 */

import { errorToMessage } from '../../lib/error-message';
import { reactive, ref, shallowReadonly } from 'vue';
import type { Ref } from 'vue';
import { libraryService } from '../../services/library-service';
import type {
  LibraryImportCounts,
  LibraryImportErrorSample,
  LibraryImportProgress,
  LibraryImportSource,
  LibraryImportSummary,
} from '../../types';

export type ImportPhase = 'idle' | 'reading' | 'uploading' | 'done' | 'errored';

/** File-admission policy shared by all library-import ingress paths. */
export type LibraryImportFileFilter = (fileName: string) => boolean;

// UI progress is a reactive state container; derive its mutable projection
// from the immutable result DTO rather than weakening the shared contract.
export type ImportCounts = {
  -readonly [Property in keyof LibraryImportCounts]: LibraryImportCounts[Property];
};

export interface ImportProgressState {
  filesRead: number;
  filesTotal: number;
  filesCompleted: number;
  requestsStarted: number;
  counts: ImportCounts;
  errorSamples: LibraryImportErrorSample[];
  omittedErrorSamples: number;
}

export interface LibraryImport {
  readonly phase: Readonly<Ref<ImportPhase>>;
  readonly progress: Readonly<ImportProgressState>;
  readonly lastSummary: Readonly<Ref<LibraryImportSummary | null>>;
  readonly errorMessage: Readonly<Ref<string | null>>;
  /** Notice that a second submission was refused while an import was active. */
  readonly busyNotice: Readonly<Ref<string | null>>;

  /** OS picker for individual SGF files. Multi-select; no source path captured. */
  pickFiles: () => void;

  /** OS picker in directory mode. Source path captured per file. */
  pickDirectory: () => void;

  /**
   * Walk `DataTransferItemList` entries (from a `drop` event),
   * recursing into dropped directories. Synthesises a
   * source path matching the dropped directory layout.
   */
  dropItems: (items: DataTransferItemList) => Promise<void>;

  /**
   * Direct file-feed point: import an already-resolved File
   * array. The three pickers above converge into this verb; a
   * custom drop handler or a test harness can call it
   * directly. Files rejected by the configured admission policy are filtered out internally.
   */
  importFiles: (files: readonly File[]) => Promise<void>;

  /** Reset to `idle`, clearing progress and outcomes. */
  reset: () => void;
}

// Default case-insensitive `.sgf` admission policy. Filters out
// `.DS_Store`, READMEs, thumbnails, and other directory detritus.
export function isSgfFile(name: string): boolean {
  return name.toLowerCase().endsWith('.sgf');
}

// Capture only the native File handle and its immutable metadata. Content
// is materialized by the shared pipeline after the source has been admitted
// into a count- and byte-bounded batch.
export function filesToSources(files: readonly File[]): LibraryImportSource[] {
  return files.map(file => ({ file }));
}

// FileSystemEntry types aren't standardised in lib.dom but
// every major browser exposes them under the `webkit` prefix.
// These types are pruned to the surface we actually use.
interface FsEntry {
  readonly isFile: boolean;
  readonly isDirectory: boolean;
  readonly fullPath: string;
}
interface FsFileEntry extends FsEntry {
  readonly isFile: true;
  file: (cb: (f: File) => void, errCb?: (e: unknown) => void) => void;
}
interface FsDirectoryEntry extends FsEntry {
  readonly isDirectory: true;
  createReader: () => FsDirectoryReader;
}
interface FsDirectoryReader {
  readEntries: (cb: (entries: FsEntry[]) => void, errCb?: (e: unknown) => void) => void;
}

function readEntries(reader: FsDirectoryReader): Promise<FsEntry[]> {
  return new Promise((resolve, reject) => {
    reader.readEntries(resolve, reject);
  });
}

function readFile(entry: FsFileEntry): Promise<File> {
  return new Promise((resolve, reject) => {
    entry.file(resolve, reject);
  });
}

// A file filter receives the basename, matching `File.name` on
// the picker/direct-feed paths rather than the entry's full path.
function fileNameFromEntry(entry: FsEntry): string {
  const separator = entry.fullPath.lastIndexOf('/');
  return entry.fullPath.slice(separator + 1);
}

// Synthesise a webkitRelativePath-equivalent for a dropped file.
// `entry.fullPath` is "/dropped-root/sub/name.sgf"; strip the
// leading slash so it matches the file-picker's format.
function pathFromEntry(entry: FsEntry): string {
  return entry.fullPath.startsWith('/') ? entry.fullPath.slice(1) : entry.fullPath;
}

async function walkEntry(
  entry: FsEntry,
  out: File[],
  extensionFilter: LibraryImportFileFilter,
): Promise<void> {
  if (entry.isFile && extensionFilter(fileNameFromEntry(entry))) { // checked entry.isFile; FsEntry.isFile is boolean (no literal discriminator) so TS can't auto-narrow
    const f = await readFile(entry as FsFileEntry); // same isFile-checked narrowing
    // Synthesise webkitRelativePath via Object.defineProperty —
    // the File constructor doesn't accept it directly. Drop
    // events expose entries without populating this field; we
    // fill it so the downstream `filesToSources` path treats
    // dropped directories identically to picked directories.
    Object.defineProperty(f, 'webkitRelativePath', {
      value: pathFromEntry(entry),
      configurable: true,
    });
    out.push(f);
  } else if (entry.isDirectory) {
    const reader = (entry as FsDirectoryEntry).createReader(); // checked entry.isDirectory; FsEntry.isDirectory is boolean so TS can't auto-narrow
    // readEntries returns at most ~100 entries per call; loop
    // until empty to drain the full directory.
    for (;;) {
      const batch = await readEntries(reader);
      if (batch.length === 0) break;
      for (const child of batch) await walkEntry(child, out, extensionFilter);
    }
  }
}

/**
 * Walk `DataTransferItemList` entries (from a `drop` event) into a
 * flat `File[]`, recursing into dropped directories via `walkEntry`.
 * Pure gather step — applies the supplied admission policy while walking,
 * but does not read file contents or upload. `useWizardImportStaging.ts` can drive this
 * without going through this file's EFFECTFUL `dropItems`/`importFiles`.
 */
export async function collectDroppedFiles(
  items: DataTransferItemList,
  extensionFilter: LibraryImportFileFilter = isSgfFile,
): Promise<File[]> {
  const collected: File[] = [];
  // DataTransferItemList isn't iterable in older lib.dom; index manually.
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    // `webkitGetAsEntry` is the cross-browser shape; the
    // standardised `getAsEntry` is not yet ubiquitous.
    const entry = (item as unknown as {
      webkitGetAsEntry?: () => FsEntry | null;
    }).webkitGetAsEntry?.();
    if (entry) await walkEntry(entry, collected, extensionFilter);
  }
  return collected;
}

/**
 * Open the OS file picker (multi-file `.sgf` mode, or directory mode
 * via `webkitdirectory`) and hand the chosen `File[]` to `onFiles`.
 * Pure DOM plumbing, no read/upload — shared by this file's own
 * `pickFiles`/`pickDirectory` and by `useWizardImportStaging.ts`'s
 * identical pickers.
 */
/**
 * Open a native file picker. `accept: false` deliberately removes the
 * browser's extension hint when the caller uses a custom admission
 * predicate; the predicate, not a stale `.sgf` accept value, decides.
 */
export function openNativeFilePicker(
  opts: { readonly directory: boolean; readonly accept?: string | false },
  onFiles: (files: File[]) => void,
): void {
  const input = document.createElement('input');
  input.type = 'file';
  if (opts.directory) {
    // `webkitdirectory` is the standardised attribute today
    // despite the prefix; supported in Chrome / Firefox / Safari.
    (input as unknown as { webkitdirectory: boolean }).webkitdirectory = true;
  } else {
    input.multiple = true;
    if (opts.accept !== false) input.accept = opts.accept ?? '.sgf';
  }
  input.onchange = (e) => {
    const files = Array.from((e.target as HTMLInputElement).files ?? []); // DOM: onchange set on the file <input> just created, so target is it
    onFiles(files);
  };
  input.click();
}

const INITIAL_PROGRESS: ImportProgressState = {
  filesRead: 0,
  filesTotal: 0,
  filesCompleted: 0,
  requestsStarted: 0,
  counts: { created: 0, deduplicated: 0, errored: 0 },
  errorSamples: [],
  omittedErrorSamples: 0,
};

export function useLibraryImport(
  onImportComplete?: () => void,
  extensionFilter: LibraryImportFileFilter = isSgfFile,
): LibraryImport {
  const phase = ref<ImportPhase>('idle');
  const progress = reactive<ImportProgressState>({
    ...INITIAL_PROGRESS,
    counts: { ...INITIAL_PROGRESS.counts },
    errorSamples: [...INITIAL_PROGRESS.errorSamples],
  });
  const lastSummary = ref<LibraryImportSummary | null>(null);
  const errorMessage = ref<string | null>(null);
  const busyNotice = ref<string | null>(null);
  // Operational lock is independent of the UI phase projection. reset() must
  // not be able to clear the visible phase and admit a second import while the
  // first operation is still awaiting a reader or transport.
  let importInFlight = false;

  function refuseConcurrentSubmission(): boolean {
    if (!importInFlight) return false;
    busyNotice.value = 'An import is already in progress. This additional selection was not started.';
    return true;
  }

  function reset(): void {
    if (importInFlight) {
      busyNotice.value = 'The active import cannot be reset until its operation settles.';
      return;
    }
    phase.value = 'idle';
    progress.filesRead = 0;
    progress.filesTotal = 0;
    progress.filesCompleted = 0;
    progress.requestsStarted = 0;
    progress.counts.created = 0;
    progress.counts.deduplicated = 0;
    progress.counts.errored = 0;
    progress.errorSamples.splice(0);
    progress.omittedErrorSamples = 0;
    lastSummary.value = null;
    errorMessage.value = null;
    busyNotice.value = null;
  }

  async function importAcceptedSources(sources: readonly LibraryImportSource[]): Promise<void> {
    if (refuseConcurrentSubmission()) return;
    reset();
    if (sources.length === 0) return;
    importInFlight = true;
    let refreshAttempted = false;
    try {
      phase.value = 'reading';
      progress.filesTotal = sources.length;
      const summary = await libraryService.importGames(sources, (event: LibraryImportProgress) => {
        phase.value = event.stage;
        progress.filesRead = event.filesRead;
        progress.filesTotal = event.totalFiles;
        progress.filesCompleted = event.filesCompleted;
        progress.requestsStarted = event.requestCount;
        progress.counts.created = event.counts.created;
        progress.counts.deduplicated = event.counts.deduplicated;
        progress.counts.errored = event.counts.errored;
        progress.errorSamples.splice(0, progress.errorSamples.length, ...event.errorSamples);
        progress.omittedErrorSamples = event.omittedErrorSamples;
      });
      lastSummary.value = summary;
      phase.value = 'done';
      refreshAttempted = true;
      onImportComplete?.();
    } catch (err) {
      phase.value = 'errored';
      errorMessage.value = errorToMessage(err);
      // A later batch may fail after earlier batches have committed. Refresh
      // the Library once when any earlier creation is confirmed; never retry
      // the ambiguous failed request or discard the visible partial counts.
      if (!refreshAttempted && progress.counts.created > 0) {
        refreshAttempted = true;
        try {
          onImportComplete?.();
        } catch (refreshError) {
          errorMessage.value += ' Library refresh also failed: ' + errorToMessage(refreshError);
        }
      }
    } finally {
      importInFlight = false;
      busyNotice.value = null;
    }
  }

  async function importFiles(rawFiles: readonly File[]): Promise<void> {
    if (refuseConcurrentSubmission()) return;
    const acceptedFiles = rawFiles.filter(file => extensionFilter(file.name));
    await importAcceptedSources(filesToSources(acceptedFiles));
  }

  function pickFiles(): void {
    if (refuseConcurrentSubmission()) return;
    openNativeFilePicker(
      { directory: false, accept: extensionFilter === isSgfFile ? '.sgf' : false },
      files => { void importFiles(files); },
    );
  }

  function pickDirectory(): void {
    if (refuseConcurrentSubmission()) return;
    openNativeFilePicker({ directory: true }, files => { void importFiles(files); });
  }

  async function dropItems(items: DataTransferItemList): Promise<void> {
    if (refuseConcurrentSubmission()) return;
    const acceptedFiles = await collectDroppedFiles(items, extensionFilter);
    await importAcceptedSources(filesToSources(acceptedFiles));
  }

  return {
    phase: shallowReadonly(phase),
    progress,
    lastSummary: shallowReadonly(lastSummary),
    errorMessage: shallowReadonly(errorMessage),
    busyNotice: shallowReadonly(busyNotice),
    pickFiles,
    pickDirectory,
    dropItems,
    importFiles,
    reset,
  };
}
