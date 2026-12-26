/**
 * src/services/library-import-pipeline.ts
 *
 * Pure orchestration core for both SGF library import surfaces.
 * It owns the bounded read window, batch admission, per-file outcome
 * reduction and working-set measurements. The injected transport is
 * the only backend effect. The wizard stages LibraryImportSource
 * handles and invokes this core only from its Finish path.
 *
 * License: Public Domain (The Unlicense)
 */

import { errorToMessage } from '../lib/error-message';
import type {
  LibraryImportCounts,
  LibraryImportErrorSample,
  LibraryImportInput,
  LibraryImportMetrics,
  LibraryImportOutcome,
  LibraryImportProgress,
  LibraryImportSource,
  LibraryImportSummary,
} from '../types';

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

export interface LibraryImportBatchTransport {
  sendBatch: (
    inputs: readonly LibraryImportInput[],
    onRequestBodyBytes: (byteLength: number) => void,
  ) => Promise<readonly LibraryImportOutcome[]>;
}

interface PlannedBatch {
  readonly kind: 'batch';
  readonly sources: readonly LibraryImportSource[];
  readonly sourceBytes: number;
  readonly estimatedRequestBytes: number;
}

interface RejectedSource {
  readonly kind: 'rejected';
  readonly source: LibraryImportSource;
  readonly message: string;
}

type PlannedWork = PlannedBatch | RejectedSource;

const REQUEST_PREFIX = '{"games":[';
const REQUEST_SUFFIX = ']}';

function utf8ByteLength(value: string): number {
  let bytes = 0;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x7f) {
      bytes += 1;
    } else if (code <= 0x7ff) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        index += 1;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

function requestEnvelopeBytes(): number {
  return utf8ByteLength(REQUEST_PREFIX) + utf8ByteLength(REQUEST_SUFFIX);
}

function sourcePathOf(source: LibraryImportSource): string | null {
  return source.file.webkitRelativePath || null;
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
  source: LibraryImportSource,
  sourceSizeBytes: number,
): number {
  const metadata = JSON.stringify({
    raw_content: '',
    source_path: sourcePathOf(source),
  });
  // JSON.stringify of the empty raw_content value contributes two quote
  // bytes. Replace those with the conservative six-byte-per-source-byte
  // JSON escaping ceiling. The API adapter later checks the exact body.
  return utf8ByteLength(metadata) - 2 + sourceSizeBytes * 6;
}

function* planBatches(
  sources: readonly LibraryImportSource[],
  budget: LibraryImportBudget,
): IterableIterator<PlannedWork> {
  let current: LibraryImportSource[] = [];
  let currentSourceBytes = 0;
  let currentRequestBytes = requestEnvelopeBytes();

  for (const source of sources) {
    const sourceSizeBytes = assertSourceContract(source);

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

    const itemBytes = estimateItemRequestBytes(source, sourceSizeBytes);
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

interface MutableCounts {
  created: number;
  deduplicated: number;
  errored: number;
}

interface MutableMetrics {
  requestCount: number;
  peakBatchFiles: number;
  peakBatchSourceBytes: number;
  peakRawStringBytes: number;
  peakRequestBodyBytes: number;
  peakConcurrentReads: number;
}

function boundedMessage(message: string, maximum: number): string {
  return message.length <= maximum ? message : message.slice(0, maximum) + '…';
}

export async function importLibrarySources(
  sources: readonly LibraryImportSource[],
  transport: LibraryImportBatchTransport,
  onProgress?: (progress: LibraryImportProgress) => void,
  budget: LibraryImportBudget = LIBRARY_IMPORT_BUDGET,
): Promise<LibraryImportSummary> {
  for (const [name, value] of Object.entries(budget)) {
    if (!Number.isSafeInteger(value) || value <= 0) {
      throw new RangeError('Invalid Library import budget ' + name + ': ' + value);
    }
  }

  const counts: MutableCounts = { created: 0, deduplicated: 0, errored: 0 };
  const metrics: MutableMetrics = {
    requestCount: 0,
    peakBatchFiles: 0,
    peakBatchSourceBytes: 0,
    peakRawStringBytes: 0,
    peakRequestBodyBytes: 0,
    peakConcurrentReads: 0,
  };
  const errorSamples: LibraryImportErrorSample[] = [];
  let omittedErrorSamples = 0;
  let filesRead = 0;
  let filesCompleted = 0;

  const addOutcome = (source: LibraryImportSource, outcome: LibraryImportOutcome): void => {
    switch (outcome.status) {
      case 'created':
        counts.created += 1;
        break;
      case 'deduplicated':
        counts.deduplicated += 1;
        break;
      case 'errored':
        counts.errored += 1;
        if (errorSamples.length < budget.maxErrorSamples) {
          errorSamples.push({
            fileName: source.file.name,
            message: boundedMessage(outcome.error, budget.maxErrorMessageChars),
          });
        } else {
          omittedErrorSamples += 1;
        }
        break;
      default: {
        const exhaustive: never = outcome;
        throw new Error('Unknown Library import outcome: ' + String(exhaustive));
      }
    }
    filesCompleted += 1;
  };

  const publish = (stage: LibraryImportProgress['stage']): void => {
    onProgress?.({
      stage,
      totalFiles: sources.length,
      filesRead,
      filesCompleted,
      requestCount: metrics.requestCount,
      counts: { ...counts },
    });
  };

  for (const work of planBatches(sources, budget)) {
    if (work.kind === 'rejected') {
      addOutcome(work.source, {
        status: 'errored',
        error: work.message,
      });
      publish('reading');
      continue;
    }

    const batch = work.sources;
    metrics.peakBatchFiles = Math.max(metrics.peakBatchFiles, batch.length);
    metrics.peakBatchSourceBytes = Math.max(
      metrics.peakBatchSourceBytes,
      work.sourceBytes,
    );

    const inputs: Array<LibraryImportInput | undefined> = new Array(batch.length);
    const readFailures: Array<LibraryImportOutcome | undefined> = new Array(batch.length);
    let cursor = 0;
    let activeReads = 0;
    let batchRawStringBytes = 0;

    const readWorker = async (): Promise<void> => {
      for (;;) {
        const index = cursor;
        cursor += 1;
        if (index >= batch.length) return;

        const source = batch[index];
        activeReads += 1;
        metrics.peakConcurrentReads = Math.max(metrics.peakConcurrentReads, activeReads);
        try {
          const content = await source.file.text();
          if (typeof content !== 'string') {
            throw new TypeError('File reader did not return text.');
          }
          // UTF-8 byte length cannot be smaller than the number of UTF-16
          // code units for a valid File.text() result. This check also
          // refuses a forged source descriptor whose read payload exceeds
          // the size that was admitted by the planner.
          if (content.length > source.file.size) {
            throw new RangeError(
              'File content length exceeds its declared source byte length.',
            );
          }
          filesRead += 1;
          batchRawStringBytes += content.length * 2;
          inputs[index] = {
            rawContent: content,
            sourcePath: sourcePathOf(source),
          };
        } catch (error) {
          readFailures[index] = {
            status: 'errored',
            error: errorToMessage(error),
          };
        } finally {
          activeReads -= 1;
        }
      }
    };

    const workerCount = Math.min(budget.maxConcurrentReads, batch.length);
    await Promise.all(Array.from({ length: workerCount }, () => readWorker()));
    metrics.peakRawStringBytes = Math.max(
      metrics.peakRawStringBytes,
      batchRawStringBytes,
    );

    const successfulInputs: LibraryImportInput[] = [];
    for (let index = 0; index < batch.length; index += 1) {
      const input = inputs[index];
      if (input !== undefined) successfulInputs.push(input);
    }

    if (successfulInputs.length === 0) {
      for (let index = 0; index < batch.length; index += 1) {
        const failure = readFailures[index];
        if (failure === undefined) {
          throw new Error('Library import read worker produced no result for a source.');
        }
        addOutcome(batch[index], failure);
      }
      publish('reading');
      continue;
    }

    publish('reading');
    metrics.requestCount += 1;
    // Publish before entering the transport so the UI distinguishes an
    // in-flight network request from ongoing source reads.
    publish('uploading');
    let outcomes: readonly LibraryImportOutcome[];
    try {
      outcomes = await transport.sendBatch(successfulInputs, byteLength => {
        if (!Number.isSafeInteger(byteLength) || byteLength < 0) {
          throw new RangeError('Transport reported an invalid serialized request byte length.');
        }
        metrics.peakRequestBodyBytes = Math.max(
          metrics.peakRequestBodyBytes,
          byteLength,
        );
        if (byteLength > budget.maxRequestBodyBytes) {
          throw new RangeError(
            'Serialized import request exceeds the byte budget: ' +
              byteLength + ' > ' + budget.maxRequestBodyBytes + '.',
          );
        }
      });
    } catch (error) {
      // Read failures are complete per-file outcomes even when this batch's
      // request fails. Do not count the successfully-read but unconfirmed
      // files, and do not retry an ambiguous request automatically.
      for (let index = 0; index < batch.length; index += 1) {
        const failure = readFailures[index];
        if (failure !== undefined) addOutcome(batch[index], failure);
      }
      publish('uploading');
      throw error;
    }

    if (outcomes.length !== successfulInputs.length) {
      throw new Error(
        'Library import response cardinality mismatch: sent ' +
          successfulInputs.length + ' files but received ' + outcomes.length + ' outcomes.',
      );
    }

    let outcomeIndex = 0;
    for (let index = 0; index < batch.length; index += 1) {
      const failure = readFailures[index];
      if (failure !== undefined) {
        addOutcome(batch[index], failure);
        continue;
      }
      const outcome = outcomes[outcomeIndex];
      if (outcome === undefined) {
        throw new Error('Library import outcome alignment was lost.');
      }
      outcomeIndex += 1;
      addOutcome(batch[index], outcome);
    }
    publish('uploading');
  }

  return {
    totalFiles: sources.length,
    filesRead,
    filesCompleted,
    counts: { ...counts },
    errorSamples,
    omittedErrorSamples,
    metrics: { ...metrics },
  };
}
