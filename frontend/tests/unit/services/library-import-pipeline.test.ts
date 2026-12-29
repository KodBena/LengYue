/**
 * tests/unit/services/library-import-pipeline.test.ts
 *
 * Pure contract tests for the shared bounded Library import producer /
 * consumer. The injected transport is a deterministic effect boundary.
 *
 * License: Public Domain (The Unlicense)
 */

import { describe, expect, it, vi } from 'vitest';
import type {
  LibraryImportInput,
  LibraryImportOutcome,
  LibraryImportSource,
} from '../../../src/types';
import {
  importLibrarySources,
  type LibraryImportBudget,
} from '../../../src/services/library-import-pipeline';

function source(
  name: string,
  sizeBytes: number,
  readContent: () => Promise<string> = async () => 'x'.repeat(sizeBytes),
): LibraryImportSource {
  const file = new File(['x'.repeat(sizeBytes)], name);
  Object.defineProperty(file, 'text', { value: readContent, configurable: true });
  return { file };
}

function created(index: number): LibraryImportOutcome {
  return {
    status: 'created',
    gameId: index as never,
    clientGameId: ('board-' + index) as never,
    displayOrdinal: index as never,
  };
}

function budget(overrides: Partial<LibraryImportBudget> = {}): LibraryImportBudget {
  return {
    maxFilesPerBatch: 2,
    maxSourceBytesPerBatch: 8,
    maxRequestBodyBytes: 2048,
    maxConcurrentReads: 2,
    maxErrorSamples: 2,
    maxErrorMessageChars: 64,
    ...overrides,
  };
}

describe('importLibrarySources', () => {
  it('batches by both file count and source bytes, then reduces outcomes', async () => {
    const batches: LibraryImportInput[][] = [];
    const transport = {
      async sendBatch(
        inputs: readonly LibraryImportInput[],
        onRequestBodyBytes: (bytes: number) => void,
      ): Promise<readonly LibraryImportOutcome[]> {
        const batch = [...inputs];
        batches.push(batch);
        const bodyBytes = new TextEncoder().encode(JSON.stringify({
          games: batch.map(input => ({
            raw_content: input.rawContent,
            source_path: input.sourcePath,
          })),
        })).byteLength;
        onRequestBodyBytes(bodyBytes);
        return batch.map((_, index) => created(batches.length * 10 + index));
      },
    };
    const result = await importLibrarySources(
      [
        source('a.sgf', 3),
        source('b.sgf', 3),
        source('c.sgf', 3),
        source('d.sgf', 1),
      ],
      transport,
      undefined,
      budget({ maxFilesPerBatch: 3, maxSourceBytesPerBatch: 4 }),
    );

    expect(batches.map(batch => batch.length)).toEqual([1, 1, 2]);
    expect(result.totalFiles).toBe(4);
    expect(result.filesRead).toBe(4);
    expect(result.filesCompleted).toBe(4);
    expect(result.counts).toEqual({ created: 4, deduplicated: 0, errored: 0 });
    expect(result.metrics.peakBatchSourceBytes).toBe(4);
    expect(result.metrics.peakBatchFiles).toBe(2);
    expect(result.metrics.peakRequestBodyBytes).toBeGreaterThan(0);
  });

  it('limits concurrent reads independently of batch size', async () => {
    let active = 0;
    let peak = 0;
    const sources = Array.from({ length: 10 }, (_, index) =>
      source('f-' + index + '.sgf', 1, async () => {
        active += 1;
        peak = Math.max(peak, active);
        await Promise.resolve();
        active -= 1;
        return 'x';
      }),
    );
    const transport = {
      async sendBatch(inputs: readonly LibraryImportInput[]): Promise<readonly LibraryImportOutcome[]> {
        return inputs.map((_, index) => created(index));
      },
    };

    const result = await importLibrarySources(
      sources,
      transport,
      undefined,
      budget({
        maxFilesPerBatch: 10,
        maxSourceBytesPerBatch: 10,
        maxConcurrentReads: 3,
      }),
    );

    expect(peak).toBe(3);
    expect(result.metrics.peakConcurrentReads).toBe(3);
    expect(result.metrics.peakBatchFiles).toBe(10);
  });

  it('rejects a source whose conservative serialized body cannot fit without reading it and caps retained error samples', async () => {
    const tooLargeRead = vi.fn(async () => 'never');
    const failingRead = vi.fn(async () => {
      throw new Error('disk read failed: ' + 'x'.repeat(2048));
    });
    const successfulRead = vi.fn(async () => 'ok');
    const sent: string[][] = [];
    const transport = {
      async sendBatch(inputs: readonly LibraryImportInput[]): Promise<readonly LibraryImportOutcome[]> {
        sent.push(inputs.map(input => input.rawContent));
        return [{ status: 'errored', error: 'invalid SGF' }];
      },
    };

    const result = await importLibrarySources(
      [
        source('oversized.sgf', 100, tooLargeRead),
        source('read-failure.sgf', 1, failingRead),
        source('server-failure.sgf', 2, successfulRead),
      ],
      transport,
      undefined,
      budget({
        maxSourceBytesPerBatch: 8,
        maxRequestBodyBytes: 600,
        maxErrorSamples: 1,
      }),
    );

    expect(tooLargeRead).not.toHaveBeenCalled();
    expect(failingRead).toHaveBeenCalledTimes(1);
    expect(successfulRead).toHaveBeenCalledTimes(1);
    expect(sent).toEqual([['ok']]);
    expect(result.counts).toEqual({ created: 0, deduplicated: 0, errored: 3 });
    expect(result.errorSamples).toHaveLength(1);
    expect(result.errorSamples[0].message.length).toBeLessThanOrEqual(65);
    expect(result.omittedErrorSamples).toBe(2);
    expect(result.filesCompleted).toBe(3);
  });

  it('preserves successful input order while omitting read failures from transport', async () => {
    const seen: string[] = [];
    const transport = {
      async sendBatch(inputs: readonly LibraryImportInput[]): Promise<readonly LibraryImportOutcome[]> {
        seen.push(...inputs.map(input => input.rawContent));
        return [
          { status: 'created', gameId: 1 as never, clientGameId: 'one' as never, displayOrdinal: 1 as never },
          { status: 'deduplicated', gameId: 2 as never, clientGameId: 'two' as never, displayOrdinal: 2 as never },
        ];
      },
    };

    const result = await importLibrarySources(
      [
        source('first.sgf', 5, async () => 'first'),
        source('broken.sgf', 1, async () => { throw new Error('read'); }),
        source('third.sgf', 5, async () => 'third'),
      ],
      transport,
      undefined,
      budget({ maxFilesPerBatch: 3, maxSourceBytesPerBatch: 16 }),
    );

    expect(seen).toEqual(['first', 'third']);
    expect(result.counts).toEqual({ created: 1, deduplicated: 1, errored: 1 });
    expect(result.errorSamples[0].fileName).toBe('broken.sgf');
  });

  it('rejects a request-byte estimate before reading any oversized source', async () => {
    const read = vi.fn(async () => 'x'.repeat(40));
    const transport = {
      async sendBatch(inputs: readonly LibraryImportInput[]): Promise<readonly LibraryImportOutcome[]> {
        return inputs.map((_, index) => created(index));
      },
    };

    const result = await importLibrarySources(
      [source('metadata-heavy.sgf', 40, read)],
      transport,
      undefined,
      budget({
        maxSourceBytesPerBatch: 100,
        maxRequestBodyBytes: 128,
      }),
    );

    expect(read).not.toHaveBeenCalled();
    expect(result.counts).toEqual({ created: 0, deduplicated: 0, errored: 1 });
    expect(result.errorSamples[0].fileName).toBe('metadata-heavy.sgf');
    expect(result.metrics.requestCount).toBe(0);
  });

  it('flushes earlier work and sends a larger source in its own bounded batch', async () => {
    const sent: string[] = [];
    const transport = {
      async sendBatch(inputs: readonly LibraryImportInput[]): Promise<readonly LibraryImportOutcome[]> {
        sent.push(...inputs.map(input => input.rawContent));
        return inputs.map((_, index) => created(index));
      },
    };

    const result = await importLibrarySources(
      [
        source('first.sgf', 1, async () => 'a'),
        source('oversized.sgf', 9, async () => 'not read'),
        source('last.sgf', 1, async () => 'z'),
      ],
      transport,
      undefined,
      budget({ maxSourceBytesPerBatch: 8 }),
    );

    expect(sent).toEqual(['a', 'not read', 'z']);
    expect(result.errorSamples).toEqual([]);
    expect(result.counts).toEqual({ created: 3, deduplicated: 0, errored: 0 });
  });

  it('stops at the first request-level failure and does not retry or read later batches', async () => {
    const laterRead = vi.fn(async () => 'later');
    const sendBatch = vi.fn(async () => { throw new Error('network down'); });
    const transport = { sendBatch };
    const sources = [
      source('first.sgf', 5, async () => 'first'),
      source('later.sgf', 5, laterRead),
    ];

    await expect(importLibrarySources(
      sources,
      transport,
      undefined,
      budget({ maxFilesPerBatch: 1 }),
    )).rejects.toThrow('network down');

    expect(sendBatch).toHaveBeenCalledTimes(1);
    expect(laterRead).not.toHaveBeenCalled();
  });

  it('returns an empty summary without transport calls', async () => {
    const sendBatch = vi.fn();
    const result = await importLibrarySources([], { sendBatch });

    expect(sendBatch).not.toHaveBeenCalled();
    expect(result.totalFiles).toBe(0);
    expect(result.counts).toEqual({ created: 0, deduplicated: 0, errored: 0 });
    expect(result.errorSamples).toEqual([]);
  });

  it('converts malformed per-file metadata into an ordered rejection and continues', async () => {
    const malformed = source('bad-path.sgf', 1);
    Object.defineProperty(malformed.file, 'webkitRelativePath', {
      value: 42,
      configurable: true,
    });
    const batches: string[][] = [];
    const result = await importLibrarySources(
      [
        source('before.sgf', 6, async () => 'before'),
        malformed,
        source('after.sgf', 5, async () => 'after'),
      ],
      {
        async sendBatch(inputs: readonly LibraryImportInput[]): Promise<readonly LibraryImportOutcome[]> {
          batches.push(inputs.map(input => input.rawContent));
          return inputs.map((_, index) => created(index));
        },
      },
      undefined,
      budget(),
    );

    expect(batches).toEqual([['before'], ['after']]);
    expect(result.counts).toEqual({ created: 2, deduplicated: 0, errored: 1 });
    expect(result.filesCompleted).toBe(3);
    expect(result.errorSamples[0].fileName).toBe('bad-path.sgf');
    expect(result.errorSamples[0].message).toContain('webkitRelativePath');
  });

  it('publishes progress when each read finishes, not only after the batch settles', async () => {
    let finishSecondRead!: (value: string) => void;
    let finishFirstReadPublished!: () => void;
    const secondRead = new Promise<string>(resolve => { finishSecondRead = resolve; });
    const firstReadPublished = new Promise<void>(resolve => { finishFirstReadPublished = resolve; });
    const events: Array<{ stage: string; filesRead: number }> = [];
    const run = importLibrarySources(
      [
        source('first.sgf', 1, async () => 'a'),
        source('second.sgf', 1, () => secondRead),
      ],
      {
        async sendBatch(inputs: readonly LibraryImportInput[]): Promise<readonly LibraryImportOutcome[]> {
          return inputs.map((_, index) => created(index));
        },
      },
      event => {
        events.push({ stage: event.stage, filesRead: event.filesRead });
        if (event.stage === 'reading' && event.filesRead === 1) finishFirstReadPublished();
      },
      budget({ maxFilesPerBatch: 2, maxSourceBytesPerBatch: 8, maxConcurrentReads: 2 }),
    );

    await firstReadPublished;
    expect(events).toContainEqual({ stage: 'reading', filesRead: 1 });
    expect(events).not.toContainEqual({ stage: 'reading', filesRead: 2 });
    finishSecondRead('b');
    await run;
  });

  it('propagates progress-subscriber failures and stops admitting later reads', async () => {
    const subscriberFailure = new Error('progress subscriber failed');
    let notifyFirstRead!: () => void;
    let finishInFlightRead!: (content: string) => void;
    const firstReadPublished = new Promise<void>(resolve => { notifyFirstRead = resolve; });
    const inFlightContent = new Promise<string>(resolve => { finishInFlightRead = resolve; });
    const inFlightRead = vi.fn(() => inFlightContent);
    const laterRead = vi.fn(async () => 'never');
    const sendBatch = vi.fn(async (inputs: readonly LibraryImportInput[]) =>
      inputs.map((_, index) => created(index)),
    );
    const run = importLibrarySources(
      [
        source('first.sgf', 1),
        source('in-flight.sgf', 5, inFlightRead),
        source('later.sgf', 4, laterRead),
      ],
      { sendBatch },
      event => {
        if (event.stage === 'reading' && event.filesRead === 1) {
          notifyFirstRead();
          throw subscriberFailure;
        }
      },
      budget({ maxFilesPerBatch: 3, maxSourceBytesPerBatch: 10, maxConcurrentReads: 2 }),
    );

    await firstReadPublished;
    finishInFlightRead('later');
    await expect(run).rejects.toBe(subscriberFailure);

    expect(inFlightRead).toHaveBeenCalledTimes(1);
    expect(laterRead).not.toHaveBeenCalled();
    expect(sendBatch).not.toHaveBeenCalled();
  });

  it('refuses a transport that reports a request beyond the declared byte budget', async () => {
    const transport = {
      async sendBatch(
        inputs: readonly LibraryImportInput[],
        onRequestBodyBytes: (bytes: number) => void,
      ): Promise<readonly LibraryImportOutcome[]> {
        onRequestBodyBytes(2049);
        return inputs.map((_, index) => created(index));
      },
    };

    await expect(importLibrarySources(
      [source('a.sgf', 1)],
      transport,
      undefined,
      budget(),
    )).rejects.toThrow(/exceeds the byte budget/);
  });
});
