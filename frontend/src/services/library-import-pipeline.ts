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
  LibraryImportErrorSample,
  LibraryImportInput,
  LibraryImportOutcome,
  LibraryImportProgress,
  LibraryImportSource,
  LibraryImportSummary,
} from '../types';
import { LIBRARY_IMPORT_BUDGET, type LibraryImportBudget } from './library-import-budget';
import { planLibraryImportBatches, sourcePathOf } from './library-import-planner';

export { LIBRARY_IMPORT_BUDGET } from './library-import-budget';
export type { LibraryImportBudget } from './library-import-budget';

/** One home for the summary of an import with no accepted sources. */
export function emptyLibraryImportSummary(): LibraryImportSummary {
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

export interface LibraryImportBatchTransport {
  sendBatch: (
    inputs: readonly LibraryImportInput[],
    onRequestBodyBytes: (byteLength: number) => void,
  ) => Promise<readonly LibraryImportOutcome[]>;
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
  if (sources.length === 0) return emptyLibraryImportSummary();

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
      errorSamples: [...errorSamples],
      omittedErrorSamples,
    });
  };

  for (const work of planLibraryImportBatches(sources, budget)) {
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
    let progressSubscriberFailed = false;
    let progressSubscriberError: unknown;

    const readWorker = async (): Promise<void> => {
      for (;;) {
        if (progressSubscriberFailed) return;
        const index = cursor;
        cursor += 1;
        if (index >= batch.length) return;

        const source = batch[index];
        activeReads += 1;
        metrics.peakConcurrentReads = Math.max(metrics.peakConcurrentReads, activeReads);
        let readCompleted = false;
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
          readCompleted = true;
        } catch (error) {
          readFailures[index] = {
            status: 'errored',
            error: boundedMessage(errorToMessage(error), budget.maxErrorMessageChars),
          };
        } finally {
          activeReads -= 1;
        }
        // Progress-subscriber failures are not file-read failures. Keep the
        // notification outside the read boundary so they propagate loudly.
        if (readCompleted && !progressSubscriberFailed) {
          try {
            publish('reading');
          } catch (error) {
            progressSubscriberFailed = true;
            progressSubscriberError = error;
            return;
          }
        }
      }
    };

    const workerCount = Math.min(budget.maxConcurrentReads, batch.length);
    await Promise.all(Array.from({ length: workerCount }, () => readWorker()));
    if (progressSubscriberFailed) throw progressSubscriberError;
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
