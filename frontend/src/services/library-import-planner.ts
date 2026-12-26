/**
 * src/services/library-import-planner.ts
 *
 * Pure source validation and ordered batch admission for the shared
 * Library import pipeline. It plans by File byte size and conservative
 * JSON expansion before any file body is read.
 *
 * License: Public Domain (The Unlicense)
 */

import { errorToMessage } from '../lib/error-message';
import { utf8ByteLength } from '../lib/utf8-byte-length';
import type { LibraryImportSource } from '../types';
import type { LibraryImportBudget } from './library-import-budget';

export interface PlannedBatch {
  readonly kind: 'batch';
  readonly sources: readonly LibraryImportSource[];
  readonly sourceBytes: number;
  /** Conservative UTF-8 upper bound used for admission. */
  readonly estimatedRequestBytes: number;
}

export interface RejectedSource {
  readonly kind: 'rejected';
  readonly source: LibraryImportSource;
  readonly message: string;
}

export type PlannedWork = PlannedBatch | RejectedSource;

const REQUEST_PREFIX = '{"games":[';
const REQUEST_SUFFIX = ']}';

function requestEnvelopeBytes(): number {
  return utf8ByteLength(REQUEST_PREFIX) + utf8ByteLength(REQUEST_SUFFIX);
}

export function sourcePathOf(source: LibraryImportSource): string | null {
  const relativePath: unknown = source.file.webkitRelativePath;
  if (relativePath === undefined || relativePath === '') return null;
  if (typeof relativePath !== 'string') {
    throw new TypeError('LibraryImportSource.file.webkitRelativePath must be a string when present.');
  }
  return relativePath;
}

function assertSourceContract(source: LibraryImportSource): number {
  if (!(source.file instanceof File)) {
    throw new TypeError('LibraryImportSource.file must be a native File handle.');
  }
  if (typeof source.file.name !== 'string') {
    throw new TypeError('LibraryImportSource.file.name must be a string.');
  }
  if (typeof source.file.text !== 'function') {
    throw new TypeError('LibraryImportSource.file.text must be callable.');
  }
  const sizeBytes = source.file.size;
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 0) {
    throw new RangeError('LibraryImportSource.file.size must be a non-negative safe integer.');
  }
  return sizeBytes;
}

function estimateItemRequestBytes(
  sourceSizeBytes: number,
  sourcePath: string | null,
): number {
  const metadata = JSON.stringify({
    raw_content: '',
    source_path: sourcePath,
  });
  // JSON.stringify of the empty raw_content value contributes two quote
  // bytes. Replace those with the conservative six-byte-per-source-byte
  // JSON escaping ceiling. The API adapter later checks the exact body.
  return utf8ByteLength(metadata) - 2 + sourceSizeBytes * 6;
}

export function* planLibraryImportBatches(
  sources: readonly LibraryImportSource[],
  budget: LibraryImportBudget,
): IterableIterator<PlannedWork> {
  let current: LibraryImportSource[] = [];
  let currentSourceBytes = 0;
  let currentRequestBytes = requestEnvelopeBytes();

  for (const source of sources) {
    // The source's File handle is the typed input contract. A violated
    // handle contract is refused here; optional path metadata is separately
    // translated into this file's RejectedSource below.
    const sourceSizeBytes = assertSourceContract(source);
    let itemBytes: number;
    try {
      itemBytes = estimateItemRequestBytes(sourceSizeBytes, sourcePathOf(source));
    } catch (error) {
      // A malformed relative path is one file's failure, not a failure of
      // the whole ordered import plan. Flush earlier accepted sources first.
      if (current.length > 0) {
        yield {
          kind: 'batch',
          sources: current,
          sourceBytes: currentSourceBytes,
          estimatedRequestBytes: currentRequestBytes,
        };
        current = [];
        currentSourceBytes = 0;
        currentRequestBytes = requestEnvelopeBytes();
      }
      yield {
        kind: 'rejected',
        source,
        message: errorToMessage(error),
      };
      continue;
    }

    if (sourceSizeBytes > budget.maxSourceBytesPerBatch) {
      if (current.length > 0) {
        yield {
          kind: 'batch',
          sources: current,
          sourceBytes: currentSourceBytes,
          estimatedRequestBytes: currentRequestBytes,
        };
        current = [];
        currentSourceBytes = 0;
        currentRequestBytes = requestEnvelopeBytes();
      }
      yield {
        kind: 'rejected',
        source,
        message: 'File exceeds the per-batch source byte budget of ' +
          budget.maxSourceBytesPerBatch + ' bytes.',
      };
      continue;
    }

    if (requestEnvelopeBytes() + itemBytes > budget.maxRequestBodyBytes) {
      if (current.length > 0) {
        yield {
          kind: 'batch',
          sources: current,
          sourceBytes: currentSourceBytes,
          estimatedRequestBytes: currentRequestBytes,
        };
        current = [];
        currentSourceBytes = 0;
        currentRequestBytes = requestEnvelopeBytes();
      }
      yield {
        kind: 'rejected',
        source,
        message: 'File cannot fit within the serialized import request byte budget of ' +
          budget.maxRequestBodyBytes + ' bytes.',
      };
      continue;
    }

    const nextSourceBytes = currentSourceBytes + sourceSizeBytes;
    const nextRequestBytes = currentRequestBytes +
      (current.length === 0 ? 0 : 1) + itemBytes;
    const batchWouldOverflow = current.length > 0 && (
      current.length >= budget.maxFilesPerBatch ||
      nextSourceBytes > budget.maxSourceBytesPerBatch ||
      nextRequestBytes > budget.maxRequestBodyBytes
    );

    if (batchWouldOverflow) {
      yield {
        kind: 'batch',
        sources: current,
        sourceBytes: currentSourceBytes,
        estimatedRequestBytes: currentRequestBytes,
      };
      current = [];
      currentSourceBytes = 0;
      currentRequestBytes = requestEnvelopeBytes();
    }

    current.push(source);
    currentSourceBytes += sourceSizeBytes;
    currentRequestBytes += (current.length === 1 ? 0 : 1) + itemBytes;
  }

  if (current.length > 0) {
    yield {
      kind: 'batch',
      sources: current,
      sourceBytes: currentSourceBytes,
      estimatedRequestBytes: currentRequestBytes,
    };
  }
}
