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
import {
  isWithinLibraryImportSourceByteBudget,
  type LibraryImportBudget,
} from './library-import-budget';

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

export type LibraryImportSourceAdmission =
  | {
      readonly kind: 'admitted';
      readonly sourceSizeBytes: number;
      readonly sourcePath: string | null;
      readonly itemRequestBytes: number;
      readonly estimatedRequestBytes: number;
    }
  | {
      readonly kind: 'rejected';
      readonly reason: 'invalid-source-path';
      readonly sourceSizeBytes: number;
      readonly message: string;
    }
  | {
      readonly kind: 'rejected';
      readonly reason: 'request-byte-budget';
      readonly sourceSizeBytes: number;
      readonly message: string;
      readonly estimatedRequestBytes: number;
      readonly maxRequestBodyBytes: number;
    };

/**
 * Classify one source using the exact singleton request envelope and escaping
 * estimate used by batch planning. The 8 MiB source budget is intentionally
 * absent here: it constrains aggregate multi-file batches, not singleton
 * admission.
 */
export function classifyLibraryImportSourceAdmission(
  source: LibraryImportSource,
  budget: LibraryImportBudget,
): LibraryImportSourceAdmission {
  // Derive byte size from the same File handle whose metadata is classified;
  // callers cannot supply a size that disagrees with that handle.
  const sourceSizeBytes = assertSourceContract(source);

  let sourcePath: string | null;
  try {
    sourcePath = sourcePathOf(source);
  } catch (error) {
    return {
      kind: 'rejected',
      reason: 'invalid-source-path',
      sourceSizeBytes,
      message: errorToMessage(error),
    };
  }

  const itemRequestBytes = estimateItemRequestBytes(sourceSizeBytes, sourcePath);
  const estimatedRequestBytes = requestEnvelopeBytes() + itemRequestBytes;
  if (estimatedRequestBytes > budget.maxRequestBodyBytes) {
    return {
      kind: 'rejected',
      reason: 'request-byte-budget',
      sourceSizeBytes,
      message: 'File cannot fit within the serialized import request byte budget of ' +
        budget.maxRequestBodyBytes + ' bytes.',
      estimatedRequestBytes,
      maxRequestBodyBytes: budget.maxRequestBodyBytes,
    };
  }

  return {
    kind: 'admitted',
    sourceSizeBytes,
    sourcePath,
    itemRequestBytes,
    estimatedRequestBytes,
  };
}

export function* planLibraryImportBatches(
  sources: readonly LibraryImportSource[],
  budget: LibraryImportBudget,
): IterableIterator<PlannedWork> {
  let current: LibraryImportSource[] = [];
  let currentSourceBytes = 0;
  let currentRequestBytes = requestEnvelopeBytes();

  for (const source of sources) {
    // The source's File handle is the typed input contract. The classifier
    // validates it and derives size from that same handle; optional path
    // metadata is translated into this file's RejectedSource below.
    const admission = classifyLibraryImportSourceAdmission(source, budget);
    if (admission.kind === 'rejected') {
      // Invalid source metadata and an unfit singleton are file-local
      // admission failures. Flush earlier accepted sources first so order is
      // preserved and the failure cannot poison the rest of the plan.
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
        message: admission.message,
      };
      continue;
    }
    const sourceSizeBytes = admission.sourceSizeBytes;
    const itemBytes = admission.itemRequestBytes;

    const nextSourceBytes = currentSourceBytes + sourceSizeBytes;
    const nextRequestBytes = currentRequestBytes +
      (current.length === 0 ? 0 : 1) + itemBytes;
    const batchWouldOverflow = current.length > 0 && (
      current.length >= budget.maxFilesPerBatch ||
      !isWithinLibraryImportSourceByteBudget(current.length + 1, nextSourceBytes, budget) ||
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
