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
  // At most 8 MiB of source bytes are materialized in a batch. File.text()
  // yields UTF-16 strings; the conservative code-unit estimate is at most
  // twice this value. JSON escaping can expand a source byte to at most six
  // ASCII bytes, leaving the 64 MiB request ceiling room for metadata.
  maxSourceBytesPerBatch: 8 * 1024 * 1024,
  maxRequestBodyBytes: 64 * 1024 * 1024,
  // At most four File.text() operations are in flight, independent of corpus size.
  maxConcurrentReads: 4,
  maxErrorSamples: 20,
  maxErrorMessageChars: 512,
};
