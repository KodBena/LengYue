#!/usr/bin/env node
/**
 * Analyze one or more raw Gecko profiler JSON exports from #734.
 *
 * The analysis is intentionally descriptive. timeDeltas reconstruct Gecko
 * sample timestamps; the profile interval supplies nominal sample weights.
 * These are not exact function wall-clock times. GC/CC category samples and
 * marker candidates are separate from explicit paired tracing-marker intervals,
 * and none is claimed to cover every collector pause.
 *
 * Usage:
 *   node scripts/perf-issue-734-gecko-parse.mjs <profile.json>...
 *     [--top N] [--json-out report.json]
 *
 * License: Public Domain (The Unlicense)
 */
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { errorToMessage } from '../src/lib/error-message.ts';
import {
  analyzeGeckoProfile,
  isGeckoProfile,
} from './perf-issue-734-analysis.ts';

const argv = process.argv.slice(2);
const files = [];
let topN = 20;
let jsonOut = null;

for (let index = 0; index < argv.length; index += 1) {
  const value = argv[index];
  if (value === '--top') {
    const next = argv[index + 1];
    if (next === undefined || !/^[1-9][0-9]*$/u.test(next)) {
      throw new Error('--top requires a positive integer.');
    }
    topN = Number(next);
    if (!Number.isSafeInteger(topN)) throw new RangeError('--top exceeds the safe integer range.');
    index += 1;
  } else if (value === '--json-out') {
    const next = argv[index + 1];
    if (next === undefined || next.startsWith('--')) {
      throw new Error('--json-out requires a file path.');
    }
    jsonOut = resolve(next);
    index += 1;
  } else if (value.startsWith('--')) {
    throw new Error(`Unknown option: ${value}`);
  } else {
    files.push(value);
  }
}

if (files.length === 0) {
  console.error(
    'Usage: node scripts/perf-issue-734-gecko-parse.mjs <profile.json>... [--top N] [--json-out report.json]',
  );
  process.exit(2);
}

const captures = [];
let failed = false;
for (const inputPath of files) {
  const profilePath = resolve(inputPath);
  try {
    const serialized = await readFile(profilePath, 'utf8');
    const profile = JSON.parse(serialized);
    if (!isGeckoProfile(profile)) {
      throw new TypeError('Input is not a raw Gecko profile (expected meta and threads).');
    }
    const analysis = analyzeGeckoProfile(profile, topN);
    captures.push({ profilePath, analysis });
    console.log(
      `[perf:#734:gecko] ${profilePath}: ${analysis.threadCount} threads, ` +
      `${analysis.sampleCount} samples, ${analysis.markerCount} markers, ` +
      `${analysis.userTimingCount} User Timing markers, ` +
      `${analysis.gcMarkerCandidateCount} GC-marker candidates`,
    );
    for (const thread of analysis.threads) {
      console.log(
        `  ${thread.processName ?? thread.processType ?? 'process'} / ${thread.threadName}: ` +
        `${thread.sampleCount} samples, ${thread.sampledWindowMs ?? 'n/a'} ms sample span`,
      );
      for (const frame of thread.topSelfFrames.slice(0, Math.min(topN, 8))) {
        console.log(
          `    self ${String(frame.samples).padStart(7)} ${frame.estimatedSampledMs === null
            ? 'sample-weight unavailable'
            : `${frame.estimatedSampledMs.toFixed(2)} ms estimated`}  ${frame.location}`,
        );
      }
    }
  } catch (error) {
    failed = true;
    console.error(
      `[perf:#734:gecko] FAILED ${profilePath}: ${errorToMessage(error)}`,
    );
  }
}

if (jsonOut !== null) {
  await mkdir(dirname(jsonOut), { recursive: true });
  await writeFile(jsonOut, JSON.stringify({
    schemaVersion: 1,
    benchmark: 'issue-734-gecko-profile-analysis',
    generatedAt: new Date().toISOString(),
    captures,
  }, null, 2) + '\n', 'utf8');
  console.log(`[perf:#734:gecko] wrote ${jsonOut}`);
}

if (failed) process.exitCode = 1;
