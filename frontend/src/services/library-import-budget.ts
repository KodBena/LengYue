/**
 * src/services/library-import-budget.ts
 *
 * Single source of truth for the Library import's count, source-byte,
 * request-byte, read-concurrency and diagnostic-retention ceilings.
 *
 * License: Public Domain (The Unlicense)
 */

export interface LibraryImportBudget {
  readonly maxFilesPerBatch: number;
  readonly maxSourceBytesPerBatch: number;
  readonly maxRequestBodyBytes: number;
  readonly maxConcurrentReads: number;
  readonly maxErrorSamples: number;
  readonly maxErrorMessageChars: number;
}

export const LIBRARY_IMPORT_BUDGET: LibraryImportBudget = {
  // Mirrors backend SGF_LIBRARY_IMPORT_BATCH_MAX. This is a count ceiling,
  // not a memory ceiling; the independent byte limits below are load-bearing.
  maxFilesPerBatch: 1000,
  // Multi-file batches materialize at most 8 MiB of source bytes. A larger
  // individual file may occupy a batch by itself, but only when its
  // conservative JSON-escaped request estimate fits maxRequestBodyBytes.
  // Request admission separately bounds worst-case JSON escaping to six
  // bytes per source byte.
  maxSourceBytesPerBatch: 8 * 1024 * 1024,
  maxRequestBodyBytes: 64 * 1024 * 1024,
  // At most four File.text() operations are in flight, independent of corpus size.
  maxConcurrentReads: 4,
  maxErrorSamples: 20,
  maxErrorMessageChars: 512,
};
