/**
 * tests/integration/library/useLibraryImport.test.ts
 *
 * Integration tests for `useLibraryImport`. Drives the composable
 * via the public `importFiles` verb (the file-feed point the
 * three OS-mediated pickers all converge into).
 *
 * License: Public Domain (The Unlicense)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../src/services/library-service', async () => {
  const actual = await vi.importActual<typeof import('../../../src/services/library-service')>(
    '../../../src/services/library-service',
  );
  return {
    ...actual,
    libraryService: {
      importGames: vi.fn(),
    },
  };
});

import { libraryService } from '../../../src/services/library-service';
import { collectDroppedFiles, useLibraryImport } from '../../../src/composables/library/useLibraryImport';
import type { LibraryImportProgress } from '../../../src/types';
import { nextTick } from 'vue';

const mockImport = vi.mocked(libraryService.importGames);

function summary(
  totalFiles: number,
  counts = { created: 0, deduplicated: 0, errored: 0 },
) {
  return {
    totalFiles,
    filesRead: totalFiles,
    filesCompleted: totalFiles,
    counts,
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




interface DroppedEntry {
  readonly isFile: boolean;
  readonly isDirectory: boolean;
  readonly fullPath: string;
  file?: (success: (file: File) => void, failure?: (error: unknown) => void) => void;
  createReader?: () => {
    readEntries: (success: (entries: DroppedEntry[]) => void, failure?: (error: unknown) => void) => void;
  };
}

function droppedFileEntry(fullPath: string, file: File): DroppedEntry {
  return {
    isFile: true,
    isDirectory: false,
    fullPath,
    file: success => success(file),
  };
}

function droppedDirectoryEntry(fullPath: string, batches: DroppedEntry[][]): DroppedEntry {
  let batchIndex = 0;
  return {
    isFile: false,
    isDirectory: true,
    fullPath,
    createReader: () => ({
      readEntries: success => success(batches[batchIndex++] ?? []),
    }),
  };
}

function makeFile(name: string, content: string, relPath: string = ''): File {
  const f = new File([content], name, { type: 'text/plain' });
  if (relPath !== '') {
    Object.defineProperty(f, 'webkitRelativePath', {
      value: relPath,
      configurable: true,
    });
  }
  return f;
}

beforeEach(() => {
  mockImport.mockReset();
});

describe('useLibraryImport — phase state machine', () => {
  it('starts in idle phase with zeroed progress', () => {
    const imp = useLibraryImport();
    expect(imp.phase.value).toBe('idle');
    expect(imp.progress.filesTotal).toBe(0);
    expect(imp.progress.counts.created).toBe(0);
  });

  it('transitions idle → reading → uploading → done', async () => {
    mockImport.mockImplementationOnce(async (_inputs, onProgress) => {
      const rawContents = await Promise.all(_inputs.map(source => source.file.text()));
      onProgress?.({
        stage: 'reading',
        totalFiles: _inputs.length,
        filesRead: _inputs.length,
        filesCompleted: 0,
        requestCount: 0,
        counts: { created: 0, deduplicated: 0, errored: 0 },
        errorSamples: [],
        omittedErrorSamples: 0,
      });
      onProgress?.({
        stage: 'uploading',
        totalFiles: _inputs.length,
        filesRead: _inputs.length,
        filesCompleted: _inputs.length,
        requestCount: 1,
        counts: { created: rawContents.length, deduplicated: 0, errored: 0 },
        errorSamples: [],
        omittedErrorSamples: 0,
      });
      return summary(rawContents.length, { created: rawContents.length, deduplicated: 0, errored: 0 });
    });
    const imp = useLibraryImport();
    await imp.importFiles([makeFile('a.sgf', '(;FF[4])')]);
    expect(imp.phase.value).toBe('done');
  });

  it('phase=errored when libraryService.importGames throws', async () => {
    mockImport.mockRejectedValueOnce(new Error('network down'));
    const imp = useLibraryImport();
    await imp.importFiles([makeFile('a.sgf', '(;FF[4])')]);
    expect(imp.phase.value).toBe('errored');
    expect(imp.errorMessage.value).toContain('network down');
  });

  it('reset() clears state back to idle', async () => {
    mockImport.mockResolvedValueOnce(summary(1, { created: 1, deduplicated: 0, errored: 0 }));
    const imp = useLibraryImport();
    await imp.importFiles([makeFile('a.sgf', '(;FF[4])')]);
    expect(imp.phase.value).toBe('done');
    imp.reset();
    expect(imp.phase.value).toBe('idle');
    expect(imp.progress.filesTotal).toBe(0);
    expect(imp.lastSummary.value).toBeNull();
  });
});

describe('useLibraryImport — file filtering', () => {
  it('filters out non-.sgf files', async () => {
    mockImport.mockImplementationOnce(async sources => summary(sources.length));
    const imp = useLibraryImport();
    await imp.importFiles([
      makeFile('README.md', 'hi'),
      makeFile('game.sgf', '(;FF[4])'),
      makeFile('.DS_Store', 'junk'),
      makeFile('GAME2.SGF', '(;FF[4])'),  // case-insensitive
    ]);
    expect(imp.progress.filesTotal).toBe(2);
  });

  it('uses the injected file-admission policy instead of the SGF default', async () => {
    mockImport.mockImplementationOnce(async sources => summary(sources.length));
    const imp = useLibraryImport(undefined, name => name.toLowerCase().endsWith('.pgn'));
    await imp.importFiles([
      makeFile('game.sgf', '(;FF[4])'),
      makeFile('game.pgn', 'PGN sample'),
    ]);
    expect(imp.progress.filesTotal).toBe(1);
    expect(mockImport).toHaveBeenCalledTimes(1);
    const sources = mockImport.mock.calls[0][0];
    expect(await Promise.all(sources.map(source => source.file.text()))).toEqual(['PGN sample']);
  });

  it('applies the same filename policy recursively to dropped directory entries', async () => {
    mockImport.mockImplementationOnce(async sources => summary(sources.length));
    const filter = vi.fn((name: string) => name.toLowerCase().endsWith('.pgn'));
    const acceptedFile = makeFile('accepted.pgn', 'PGN sample');
    const ignoredFile = makeFile('ignored.sgf', '(;FF[4])');
    const nested = droppedDirectoryEntry('/root/nested', [
      [droppedFileEntry('/root/nested/accepted.pgn', acceptedFile)],
      [],
    ]);
    const root = droppedDirectoryEntry('/root', [
      [
        droppedFileEntry('/root/ignored.sgf', ignoredFile),
        nested,
      ],
      [],
    ]);
    const items = [{ webkitGetAsEntry: () => root }] as unknown as DataTransferItemList;
    const imp = useLibraryImport(undefined, filter);

    await imp.dropItems(items);

    expect(filter.mock.calls.map(([name]) => name)).toEqual(['ignored.sgf', 'accepted.pgn']);
    expect(imp.progress.filesTotal).toBe(1);
    expect(mockImport).toHaveBeenCalledTimes(1);
    const sources = mockImport.mock.calls[0][0];
    expect(await Promise.all(sources.map(source => source.file.text()))).toEqual(['PGN sample']);
    expect(sources[0].file.webkitRelativePath ?? null).toBe('root/nested/accepted.pgn');
  });

  it('no-ops on empty/all-filtered input — no service call', async () => {
    const imp = useLibraryImport();
    await imp.importFiles([makeFile('readme.txt', 'hi')]);
    expect(mockImport).not.toHaveBeenCalled();
    expect(imp.phase.value).toBe('idle');
  });
});

describe('useLibraryImport — sourcePath capture', () => {
  it('forwards webkitRelativePath as sourcePath', async () => {
    mockImport.mockImplementationOnce(async sources => summary(sources.length));
    const imp = useLibraryImport();
    await imp.importFiles([
      makeFile('x.sgf', '(;FF[4])', 'sgf_db/1996/x.sgf'),
      makeFile('y.sgf', '(;FF[4])'),  // no relPath
    ]);
    const sources = mockImport.mock.calls[0][0];
    expect(sources[0].file.webkitRelativePath ?? null).toBe('sgf_db/1996/x.sgf');
    expect(sources[1].file.webkitRelativePath ?? null).toBeNull();
    expect(await Promise.all(sources.map(source => source.file.text()))).toEqual([
      '(;FF[4])',
      '(;FF[4])',
    ]);
  });
});

describe('useLibraryImport — progress + counts aggregation', () => {
  it('projects created / deduplicated / errored counts from bounded progress', async () => {
    mockImport.mockImplementationOnce(async (sources, onProgress) => {
      await Promise.all(sources.map(source => source.file.text()));
      onProgress?.({
        stage: 'reading',
        totalFiles: sources.length,
        filesRead: sources.length,
        filesCompleted: 0,
        requestCount: 0,
        counts: { created: 0, deduplicated: 0, errored: 0 },
        errorSamples: [],
        omittedErrorSamples: 0,
      });
      onProgress?.({
        stage: 'uploading',
        totalFiles: sources.length,
        filesRead: sources.length,
        filesCompleted: sources.length,
        requestCount: 1,
        counts: { created: 2, deduplicated: 1, errored: 1 },
        errorSamples: [],
        omittedErrorSamples: 0,
      });
      return summary(sources.length, { created: 2, deduplicated: 1, errored: 1 });
    });
    const imp = useLibraryImport();
    await imp.importFiles([
      makeFile('1.sgf', '(;FF[4])'),
      makeFile('2.sgf', '(;FF[4])'),
      makeFile('3.sgf', '(;FF[4])'),
      makeFile('4.sgf', '(;FF[4])'),
    ]);
    expect(imp.progress.counts.created).toBe(2);
    expect(imp.progress.counts.deduplicated).toBe(1);
    expect(imp.progress.counts.errored).toBe(1);
    expect(imp.lastSummary.value?.filesCompleted).toBe(4);
  });

  it('projects bounded pipeline file-completion progress', async () => {
    mockImport.mockImplementationOnce(async (sources, onProgress) => {
      const rawContents = await Promise.all(sources.map(source => source.file.text()));
      onProgress?.({
        stage: 'reading',
        totalFiles: sources.length,
        filesRead: sources.length,
        filesCompleted: 0,
        requestCount: 0,
        counts: { created: 0, deduplicated: 0, errored: 0 },
        errorSamples: [],
        omittedErrorSamples: 0,
      });
      onProgress?.({
        stage: 'uploading',
        totalFiles: sources.length,
        filesRead: sources.length,
        filesCompleted: sources.length,
        requestCount: 1,
        counts: { created: sources.length, deduplicated: 0, errored: 0 },
        errorSamples: [],
        omittedErrorSamples: 0,
      });
      return summary(rawContents.length, { created: rawContents.length, deduplicated: 0, errored: 0 });
    });
    const imp = useLibraryImport();
    await imp.importFiles([
      makeFile('a.sgf', '(;FF[4])'),
      makeFile('b.sgf', '(;FF[4])'),
    ]);
    expect(imp.progress.filesCompleted).toBe(2);
    expect(imp.progress.requestsStarted).toBe(1);
  });
});

describe('useLibraryImport — serialized submissions and partial completion', () => {
  it('refuses a second feed while an import is active without starting another request', async () => {
    let finish!: (value: ReturnType<typeof summary>) => void;
    let reportProgress: ((event: LibraryImportProgress) => void) | undefined;
    mockImport.mockImplementationOnce((_sources, onProgress) => new Promise(resolve => {
      finish = resolve;
      reportProgress = onProgress;
    }));
    const imp = useLibraryImport();
    const first = imp.importFiles([makeFile('first.sgf', '(;FF[4])')]);
    await imp.importFiles([makeFile('second.sgf', '(;FF[4])')]);

    expect(mockImport).toHaveBeenCalledTimes(1);
    expect(imp.phase.value).toBe('reading');
    expect(imp.busyNotice.value).toContain('additional selection was not started');

    imp.reset();
    expect(imp.busyNotice.value).toContain('cannot be reset');
    await imp.importFiles([makeFile('third.sgf', '(;FF[4])')]);
    expect(mockImport).toHaveBeenCalledTimes(1);
    expect(imp.phase.value).toBe('reading');
    expect(imp.busyNotice.value).toContain('additional selection was not started');

    reportProgress?.({
      stage: 'uploading',
      totalFiles: 1,
      filesRead: 1,
      filesCompleted: 1,
      requestCount: 1,
      counts: { created: 1, deduplicated: 0, errored: 0 },
      errorSamples: [],
      omittedErrorSamples: 0,
    });
    finish(summary(1, { created: 1, deduplicated: 0, errored: 0 }));
    await first;
    expect(imp.progress.counts.created).toBe(1);
  });

  it('refreshes the Library after a later batch fails when an earlier creation was confirmed', async () => {
    const onImportComplete = vi.fn();
    mockImport.mockImplementationOnce(async (_sources, onProgress) => {
      onProgress?.({
        stage: 'uploading',
        totalFiles: 2,
        filesRead: 2,
        filesCompleted: 1,
        requestCount: 1,
        counts: { created: 1, deduplicated: 0, errored: 0 },
        errorSamples: [],
        omittedErrorSamples: 0,
      });
      throw new Error('later batch network failure');
    });
    const imp = useLibraryImport(onImportComplete);
    await imp.importFiles([
      makeFile('first.sgf', '(;FF[4])'),
      makeFile('second.sgf', '(;FF[4])'),
    ]);

    expect(imp.phase.value).toBe('errored');
    expect(imp.progress.counts.created).toBe(1);
    expect(onImportComplete).toHaveBeenCalledTimes(1);
    expect(imp.errorMessage.value).toContain('later batch network failure');
  });
});

describe('useLibraryImport — onImportComplete callback', () => {
  it('fires after a successful import', async () => {
    mockImport.mockResolvedValueOnce(summary(1));
    const cb = vi.fn();
    const imp = useLibraryImport(cb);
    await imp.importFiles([makeFile('a.sgf', '(;FF[4])')]);
    await nextTick();
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('does NOT fire on failure', async () => {
    mockImport.mockRejectedValueOnce(new Error('oops'));
    const cb = vi.fn();
    const imp = useLibraryImport(cb);
    await imp.importFiles([makeFile('a.sgf', '(;FF[4])')]);
    expect(cb).not.toHaveBeenCalled();
  });
});
