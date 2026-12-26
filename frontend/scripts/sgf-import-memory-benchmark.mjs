#!/usr/bin/env node
/**
 * Bounded SGF import memory witness for issue #732.
 *
 * Default workload: 20,000 deferred source handles × 10 KiB each
 * (approximately 200 MiB logical source payload). The content strings
 * are generated inside File.text(), never while constructing the
 * source list. Run with:
 *
 *   npm run perf:sgf-import
 *   npm run perf:sgf-import -- --files 20000 --file-bytes 10240
 *
 * The package runner caps V8 old space at 192 MiB and each semi-space at
 * 16 MiB; the aggregate heap limit must remain <=256 MiB. The report keeps
 * total V8 heap and process RSS as separate observations; neither is
 * substituted for the import pipeline's explicit working-set metrics.
 *
 * License: Public Domain (The Unlicense)
 */
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getHeapStatistics } from 'node:v8';
import { readFlagValue } from './sgf-load-cli.mjs';
import { assertSgfImportV8MemoryBudget } from './sgf-import-memory-contract.ts';

const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);

function option(name, fallback) {
  return readFlagValue(args, name, fallback);
}

function integerOption(name, fallback, minimum) {
  const raw = option(name, String(fallback));
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw new RangeError('--' + name + ' must be a safe integer >= ' + minimum + '; received ' + raw + '.');
  }
  return value;
}

const fileCount = integerOption('files', 20_000, 1);
const fileBytes = integerOption('file-bytes', 10 * 1024, 64);
const outputPath = resolve(process.cwd(), option(
  'json-out',
  '.benchmarks/sgf-import/node-memory-witness.json',
));
const totalHeapLimitBytes = getHeapStatistics().heap_size_limit;
const heapConfiguration = assertSgfImportV8MemoryBudget(
  process.execArgv,
  totalHeapLimitBytes,
);

let vite;
try {
  vite = await createServer({
    root: frontendRoot,
    configFile: resolve(frontendRoot, 'vite.config.ts'),
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'error',
  });

  const { importLibrarySources, LIBRARY_IMPORT_BUDGET } =
    await vite.ssrLoadModule('/src/services/library-import-pipeline.ts');
  const { planLibraryImportBatches } =
    await vite.ssrLoadModule('/src/services/library-import-planner.ts');

  const prefix = '(;FF[4]C[';
  const suffix = '])';
  if (fileBytes <= prefix.length + suffix.length) {
    throw new RangeError('Each synthetic SGF must be large enough for its SGF wrapper.');
  }

  const memory = process.memoryUsage();
  const memoryPeak = {
    heapUsedBytes: memory.heapUsed,
    rssBytes: memory.rss,
    externalBytes: memory.external,
    arrayBuffersBytes: memory.arrayBuffers,
  };
  const sampleMemory = () => {
    const current = process.memoryUsage();
    memoryPeak.heapUsedBytes = Math.max(memoryPeak.heapUsedBytes, current.heapUsed);
    memoryPeak.rssBytes = Math.max(memoryPeak.rssBytes, current.rss);
    memoryPeak.externalBytes = Math.max(memoryPeak.externalBytes, current.external);
    memoryPeak.arrayBuffersBytes = Math.max(memoryPeak.arrayBuffersBytes, current.arrayBuffers);
  };

  let activeReads = 0;
  let peakActiveReads = 0;
  let materializedPayloadBytes = 0;
  let maxSinglePayloadBytes = 0;
  let maxBatchWireItems = 0;
  let maxSerializedBodyBytes = 0;
  let serializedRequestBytesTotal = 0;
  let transportCalls = 0;
  let outcomeRecordsProduced = 0;
  let nextExpectedSourceIndex = 0;
  let peakOutcomeRecordsInOneResponse = 0;
  const perFileErrorInterval = 997;
  const expectedPerFileErrors = Math.floor((fileCount - 1) / perFileErrorInterval) + 1;
  const syntheticErrorMessage = 'Synthetic per-file rejection: ' + 'x'.repeat(2048);

  // This is the only corpus-sized collection: it retains handles and small
  // metadata, never raw content. Each source manufactures its string lazily.
  const sources = Array.from({ length: fileCount }, (_, index) => {
    const file = new File([], 'synthetic-' + index + '.sgf');
    Object.defineProperty(file, 'size', { value: fileBytes, configurable: true });
    Object.defineProperty(file, 'text', {
      configurable: true,
      value: async () => {
        activeReads += 1;
        peakActiveReads = Math.max(peakActiveReads, activeReads);
        try {
          const sourceIdentity = String(index) + ':';
          const content = prefix + sourceIdentity +
            'x'.repeat(fileBytes - prefix.length - sourceIdentity.length - suffix.length) + suffix;
          const payloadBytes = Buffer.byteLength(content, 'utf8');
          materializedPayloadBytes += payloadBytes;
          maxSinglePayloadBytes = Math.max(maxSinglePayloadBytes, payloadBytes);
          sampleMemory();
          // Yield so the worker pool has real overlapping reads.
          await Promise.resolve();
          return content;
        } finally {
          activeReads -= 1;
        }
      },
    });
    if (index % 1000 === 0) {
      Object.defineProperty(file, 'webkitRelativePath', {
        value: 'synthetic/' + index + '.sgf',
        configurable: true,
      });
    }
    return { file };
  });

  const firstSource = sources[0];
  if (!firstSource) throw new Error('SGF import memory witness produced no source handle.');
  const firstPlannedWork = [...planLibraryImportBatches([firstSource], LIBRARY_IMPORT_BUDGET)][0];
  if (firstPlannedWork?.kind !== 'batch') {
    throw new RangeError(
      '--file-bytes cannot fit a conservative single-file import request: ' +
        (firstPlannedWork?.message ?? 'planner produced no source admission result'),
    );
  }

  sampleMemory();
  const memoryBefore = process.memoryUsage();
  let progressEvents = 0;

  const summary = await importLibrarySources(
    sources,
    {
      async sendBatch(inputs, onRequestBodyBytes) {
        transportCalls += 1;
        maxBatchWireItems = Math.max(maxBatchWireItems, inputs.length);
        const body = JSON.stringify({
          games: inputs.map(input => ({
            raw_content: input.rawContent,
            source_path: input.sourcePath,
          })),
        });
        const bodyBytes = Buffer.byteLength(body, 'utf8');
        maxSerializedBodyBytes = Math.max(maxSerializedBodyBytes, bodyBytes);
        serializedRequestBytesTotal += bodyBytes;
        onRequestBodyBytes(bodyBytes);
        sampleMemory();

        const outcomes = inputs.map(input => {
          const identityPrefix = '(;FF[4]C[';
          if (!input.rawContent.startsWith(identityPrefix)) {
            throw new Error('Synthetic SGF is missing its source-order witness.');
          }
          const identityEnd = input.rawContent.indexOf(':', identityPrefix.length);
          const sourceIndex = Number(input.rawContent.slice(identityPrefix.length, identityEnd));
          if (
            identityEnd < 0 ||
            !Number.isSafeInteger(sourceIndex) ||
            sourceIndex !== nextExpectedSourceIndex
          ) {
            throw new Error(
              'Source order changed: expected ' + nextExpectedSourceIndex +
              ', received ' + sourceIndex + '.',
            );
          }
          nextExpectedSourceIndex += 1;
          const gameId = sourceIndex + 1;
          if (sourceIndex % perFileErrorInterval === 0) {
            return { status: 'errored', error: syntheticErrorMessage };
          }
          return {
            status: 'created',
            gameId,
            clientGameId: '11111111-2222-3333-4444-555555555555',
            displayOrdinal: gameId,
          };
        });
        outcomeRecordsProduced += outcomes.length;
        peakOutcomeRecordsInOneResponse = Math.max(
          peakOutcomeRecordsInOneResponse,
          outcomes.length,
        );
        sampleMemory();
        return outcomes;
      },
    },
    () => {
      progressEvents += 1;
      sampleMemory();
    },
  );

  sampleMemory();
  const memoryAfter = process.memoryUsage();

  const checks = {
    allFilesCompleted: summary.filesCompleted === fileCount,
    allFilesRead: summary.filesRead === fileCount,
    createdOutcomeCountMatches:
      summary.counts.created === fileCount - expectedPerFileErrors,
    perFileErrorCountMatches:
      summary.counts.errored === expectedPerFileErrors,
    outcomeCardinalityPreserved:
      outcomeRecordsProduced === fileCount &&
      summary.filesCompleted === fileCount &&
      nextExpectedSourceIndex === fileCount,
    sourceBatchBytesBounded:
      summary.metrics.peakBatchSourceBytes <= Math.max(
        LIBRARY_IMPORT_BUDGET.maxSourceBytesPerBatch,
        fileBytes,
      ),
    rawStringBytesBounded:
      summary.metrics.peakRawStringBytes <= Math.max(
        LIBRARY_IMPORT_BUDGET.maxSourceBytesPerBatch,
        fileBytes,
      ) * 2,
    batchCountBounded:
      summary.metrics.peakBatchFiles <= LIBRARY_IMPORT_BUDGET.maxFilesPerBatch,
    serializedRequestBytesBounded:
      maxSerializedBodyBytes <= LIBRARY_IMPORT_BUDGET.maxRequestBodyBytes,
    concurrentReadsBounded:
      peakActiveReads <= LIBRARY_IMPORT_BUDGET.maxConcurrentReads &&
      summary.metrics.peakConcurrentReads <= LIBRARY_IMPORT_BUDGET.maxConcurrentReads,
    errorSamplesBounded:
      summary.errorSamples.length ===
        Math.min(expectedPerFileErrors, LIBRARY_IMPORT_BUDGET.maxErrorSamples) &&
      summary.errorSamples.every(error =>
        error.message.length <= LIBRARY_IMPORT_BUDGET.maxErrorMessageChars + 1,
      ),
    omittedErrorSamplesMatchExpected:
      summary.omittedErrorSamples ===
        Math.max(0, expectedPerFileErrors - LIBRARY_IMPORT_BUDGET.maxErrorSamples),
    onlyBatchOutcomesRetained:
      peakOutcomeRecordsInOneResponse <= LIBRARY_IMPORT_BUDGET.maxFilesPerBatch,
    boundedBatchCountMatchesTransport:
      summary.metrics.requestCount === transportCalls,
  };

  const failedChecks = Object.entries(checks)
    .filter(([, passed]) => !passed)
    .map(([name]) => name);
  if (failedChecks.length > 0) {
    throw new Error('Bounded import witness failed: ' + failedChecks.join(', '));
  }

  const report = {
    schemaVersion: 1,
    benchmark: 'issue-732-bounded-sgf-import-node',
    generatedAt: new Date().toISOString(),
    workload: {
      fileCount,
      fileBytes,
      logicalSourceBytes: fileCount * fileBytes,
      logicalSourceMiB: (fileCount * fileBytes) / (1024 * 1024),
      contentGeneratedDuringRead: true,
      corpusContentPreloaded: false,
      sourceHandleCount: sources.length,
    },
    runtime: {
      node: process.versions.node,
      v8: process.versions.v8,
      platform: process.platform,
      architecture: process.arch,
      oldSpaceLimitMiB: heapConfiguration.oldSpaceLimitMiB,
      semiSpaceLimitMiB: heapConfiguration.semiSpaceLimitMiB,
      totalHeapLimitBytes,
      totalHeapLimitMiB: heapConfiguration.totalHeapLimitMiB,
    },
    memory: {
      before: {
        heapUsedBytes: memoryBefore.heapUsed,
        rssBytes: memoryBefore.rss,
        externalBytes: memoryBefore.external,
        arrayBuffersBytes: memoryBefore.arrayBuffers,
      },
      peakObserved: memoryPeak,
      after: {
        heapUsedBytes: memoryAfter.heapUsed,
        rssBytes: memoryAfter.rss,
        externalBytes: memoryAfter.external,
        arrayBuffersBytes: memoryAfter.arrayBuffers,
      },
    },
    pipeline: summary,
    observations: {
      sourcePayloadBytesRead: materializedPayloadBytes,
      maxSinglePayloadBytes,
      peakActiveReads: peakActiveReads,
      maxBatchWireItems,
      maxSerializedBodyBytes,
      serializedRequestBytesTotal,
      transportCalls,
      progressEvents,
      peakOutcomeRecordsInOneResponse,
      expectedPerFileErrors,
      observedPerFileErrors: summary.counts.errored,
      nextExpectedSourceIndex,
      outcomeRecordsProduced,
      peakRawStringBytes: summary.metrics.peakRawStringBytes,
      peakBatchSourceBytes: summary.metrics.peakBatchSourceBytes,
      peakConcurrentReads: summary.metrics.peakConcurrentReads,
    },
    budget: LIBRARY_IMPORT_BUDGET,
    checks,
  };

  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, JSON.stringify(report, null, 2) + '\n', 'utf8');

  console.log(
    '[sgf-import-node] files=' + fileCount +
    ' logicalMiB=' + report.workload.logicalSourceMiB.toFixed(1) +
    ' oldSpaceLimitMiB=' + heapConfiguration.oldSpaceLimitMiB +
    ' semiSpaceLimitMiB=' + heapConfiguration.semiSpaceLimitMiB +
    ' totalHeapLimitMiB=' + heapConfiguration.totalHeapLimitMiB.toFixed(1) +
    ' peakHeapMiB=' + (memoryPeak.heapUsedBytes / (1024 * 1024)).toFixed(1) +
    ' peakRssMiB=' + (memoryPeak.rssBytes / (1024 * 1024)).toFixed(1),
  );
  console.log(
    '[sgf-import-node] created=' + summary.counts.created +
    ' errored=' + summary.counts.errored +
    ' retainedErrorSamples=' + summary.errorSamples.length +
    ' omittedErrorSamples=' + summary.omittedErrorSamples,
  );
  console.log(
    '[sgf-import-node] batchFiles=' + summary.metrics.peakBatchFiles +
    ' batchSourceMiB=' + (summary.metrics.peakBatchSourceBytes / (1024 * 1024)).toFixed(2) +
    ' rawStringMiB=' + (summary.metrics.peakRawStringBytes / (1024 * 1024)).toFixed(2) +
    ' requestMiB=' + (maxSerializedBodyBytes / (1024 * 1024)).toFixed(2) +
    ' concurrentReads=' + summary.metrics.peakConcurrentReads +
    ' requests=' + transportCalls,
  );
  console.log('[sgf-import-node] report=' + outputPath);
} finally {
  if (vite) await vite.close();
}
