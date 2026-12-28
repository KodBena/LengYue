/**
 * Diagnose Chromium V8 Profile/ProfileChunk clock alignment for Issue #734.
 * The Profile event ts anchors the translated trace clock; its args.data.startTime
 * is monotonic. ProfileChunk timeDeltas are monotonic deltas accumulated across
 * chunks and are signed: a negative delta is a backwards sample timestamp,
 * not an invalid duration. The final args.data.endTime is monotonic; its event
 * ts is the translated trace-clock endpoint. A missing endTime means the profile
 * terminator was not observed, not that accumulated sample timestamps vanish.
 *
 * Usage:
 *   node scripts/perf-issue-734-v8-clock-diagnostic.ts \
 *     --input "$HOME/w/capture_output/c3" \
 *     --output "$HOME/w/capture_output/c3/v8-clock-diagnostic.json"
 */
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { errorToMessage } from '../src/lib/error-message.js';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';

type WorkloadWindow = {
  sampleName: string;
  startUs: number;
  endUs: number;
  clockDomain: 'chromium-trace-us';
};
type WorkloadWindowDecode = {
  status: 'admitted' | 'rejected';
  problems: string[];
  windows: WorkloadWindow[];
};
type ProfileAnchor = {
  traceTimestampUs: number | null;
  tid: number | null;
  monotonicStartUs: number | null;
};
type ProfileChunk = {
  traceTimestampUs: number | null;
  sourceOrder: number;
  tid: number | null;
  sampleCount: number;
  timeDeltas: unknown[] | null;
  dataKeys: string[];
  endTimeFieldPresent: boolean;
  endTimeValueKind: string;
  monotonicEndUs: number | null;
};
type InvalidDeltaExample = {
  chunkTraceTimestampUs: number | null;
  sampleIndexInChunk: number;
  sampleIndexInProfile: number;
  valueKind: string;
  value: string;
};
type ChunkClockResidualSummary = {
  count: number;
  negativeCount: number;
  minUs: number | null;
  p50Us: number | null;
  p90Us: number | null;
  maxUs: number | null;
};
type ProfileGroup = {
  pid: number;
  profileId: string;
  anchors: ProfileAnchor[];
  chunks: ProfileChunk[];
};
type SignedTimeDeltaUs = number & { readonly __brand: 'SignedTimeDeltaUs' };
type SampleObservation = { timestampUs: number; deltaUs: SignedTimeDeltaUs };
type WindowSampleDiagnostic = {
  sampleName: string;
  startUs: number;
  endUs: number;
  sampleCount: number;
  selectedSignedDeltaUs: number;
  firstSampleTimestampUs: number | null;
  lastSampleTimestampUs: number | null;
};
type V8ProfileDiagnostic = {
  pid: number;
  profileId: string;
  profileAnchorCount: number;
  profileStartTraceTimestampUs: number | null;
  profileStartMonotonicUs: number | null;
  profileTerminationStatus: 'terminated' | 'not-observed' | 'ambiguous';
  sampledThreadId: number | null;
  chunkThreadIds: number[];
  chunkCount: number;
  chunkDataKeys: string[];
  firstChunkTraceTimestampUs: number | null;
  lastChunkTraceTimestampUs: number | null;
  endTimeFieldPresentCount: number;
  endTimeValueKinds: Record<string, number>;
  finalBoundaryCount: number;
  finalBoundaryTraceTimestampUs: number | null;
  finalBoundaryMonotonicUs: number | null;
  finalChunkSampleResidualUs: number | null;
  sampleCount: number;
  timeDeltaCount: number;
  mappedSampleCount: number;
  validPrefixTimeDeltaUs: number;
  cumulativeTimeDeltaUs: number | null;
  positiveDeltaCount: number;
  zeroDeltaCount: number;
  negativeDeltaCount: number;
  sampleTimestampRegressionCount: number;
  totalBackwardStepUs: number;
  minimumSampleTimestampUs: number | null;
  maximumSampleTimestampUs: number | null;
  nonFiniteDeltaCount: number;
  nonNumericDeltaCount: number;
  nonIntegerDeltaCount: number;
  missingDeltaArrayCount: number;
  sampleDeltaLengthMismatchCount: number;
  invalidDeltaExamples: InvalidDeltaExample[];
  firstSampleTimestampUs: number | null;
  lastSampleTimestampUs: number | null;
  chunkClockResiduals: ChunkClockResidualSummary;
  startClockOffsetUs: number | null;
  endClockOffsetUs: number | null;
  clockOffsetDriftUs: number | null;
  traceDurationUs: number | null;
  monotonicDurationUs: number | null;
  traceMinusDeltaUs: number | null;
  monotonicMinusDeltaUs: number | null;
  samplesByWorkloadWindow: WindowSampleDiagnostic[];
  reconciliationStatus: 'measured-complete' | 'incomplete';
  problems: string[];
};
type CaptureSuccess = {
  capture: string;
  browserVersion: string | null;
  tracePath: string;
  traceEventCount: number;
  workloadWindowStatus: 'admitted' | 'rejected';
  workloadWindowProblems: string[];
  workloadWindows: WorkloadWindow[];
  profiles: V8ProfileDiagnostic[];
};
type CaptureFailure = { capture: string; error: string };
type CaptureDiagnostic = CaptureSuccess | CaptureFailure;
type ClockDiagnostic = {
  schemaVersion: 1;
  generatedAt: string;
  inputRoot: string;
  treeSidecarCount: number;
  chromiumCaptureCount: number;
  captures: CaptureDiagnostic[];
  outputPath?: string;
};


function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
function eventId(value: unknown): string | null {
  if (typeof value === 'string' && value.length > 0) return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value);
  return null;
}
function parseArguments(args: string[]): { inputRoot: string; outputPath: string } {
  let inputRoot = resolve(homedir(), 'w/capture_output/c3');
  let outputPath: string | null = null;
  for (let index = 0; index < args.length; index += 1) {
    const option = args[index];
    const value = args[index + 1];
    if (option !== '--input' && option !== '--output') throw new Error('Unknown option: ' + option);
    if (value === undefined || value.startsWith('--')) throw new Error(option + ' requires a path.');
    if (option === '--input') inputRoot = resolve(value);
    else outputPath = resolve(value);
    index += 1;
  }
  return { inputRoot, outputPath: outputPath ?? join(inputRoot, 'v8-clock-diagnostic.json') };
}
async function walkFiles(directory: string): Promise<string[]> {
  const output: string[] = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) output.push(...await walkFiles(path));
    else if (entry.isFile()) output.push(path);
  }
  return output;
}

function decodeTraceWindows(events: unknown[]): WorkloadWindowDecode {
  const endpoints = new Map<string, { sampleIndex: number; starts: number[]; ends: number[] }>();
  const problems: string[] = [];
  const pattern = /^scenario:tree-expand-collapse:(sample-([1-9][0-9]*)):(start|end)$/u;
  for (const event of events) {
    if (!isRecord(event)) continue;
    const name = typeof event.name === 'string' ? event.name : '';
    const match = pattern.exec(name);
    if (match === null) continue;
    const timestampUs = finiteNumber(event.ts);
    if (event.ph !== 'I' || typeof event.cat !== 'string' || !event.cat.includes('blink.user_timing')) {
      problems.push(name + ' is not an instant Blink User Timing event.');
      continue;
    }
    if (timestampUs === null) { problems.push(name + ' has no finite trace timestamp.'); continue; }
    const sampleName = match[1];
    const sampleIndex = Number(match[2]);
    const endpoint = match[3];
    if (!Number.isSafeInteger(sampleIndex) || sampleName === undefined || endpoint === undefined) {
      problems.push(name + ' has an invalid sample identity.');
      continue;
    }
    const group = endpoints.get(sampleName) ?? { sampleIndex, starts: [], ends: [] };
    group[endpoint === 'start' ? 'starts' : 'ends'].push(timestampUs);
    endpoints.set(sampleName, group);
  }
  const groups = [...endpoints.entries()].sort((a, b) => a[1].sampleIndex - b[1].sampleIndex);
  if (groups.length === 0) return { status: 'rejected', problems: ['No per-sample tree User Timing marks found.'], windows: [] };
  const windows: WorkloadWindow[] = [];
  groups.forEach(([sampleName, group], index) => {
    if (group.sampleIndex !== index + 1) problems.push('Sample indices are not contiguous from sample-1.');
    if (group.starts.length !== 1 || group.ends.length !== 1) {
      problems.push(sampleName + ' must have exactly one start and one end mark.');
      return;
    }
    const startUs = group.starts[0];
    const endUs = group.ends[0];
    if (startUs === undefined || endUs === undefined || endUs <= startUs) {
      problems.push(sampleName + ' has a non-positive workload interval.');
      return;
    }
    windows.push({ sampleName, startUs, endUs, clockDomain: 'chromium-trace-us' });
  });
  for (let index = 1; index < windows.length; index += 1) {
    const previous = windows[index - 1];
    const current = windows[index];
    if (previous !== undefined && current !== undefined && current.startUs < previous.endUs) {
      problems.push(current.sampleName + ' overlaps the previous sample interval.');
    }
  }
  return problems.length === 0 && windows.length === groups.length
    ? { status: 'admitted', problems: [], windows }
    : { status: 'rejected', problems: [...new Set(problems)], windows: [] };
}

function valueKind(value: unknown, present: boolean): string {
  if (!present) return 'missing';
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value === 'object' ? 'object' : typeof value;
}

function percentile(values: number[], fraction: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((left, right) => left - right);
  const position = (sorted.length - 1) * fraction;
  const lowerIndex = Math.floor(position);
  const upperIndex = Math.ceil(position);
  const lower = sorted[lowerIndex];
  const upper = sorted[upperIndex];
  if (lower === undefined || upper === undefined) return null;
  return lower + (upper - lower) * (position - lowerIndex);
}

function signedTimeDeltaUs(value: unknown): SignedTimeDeltaUs | null {
  return typeof value === 'number' && Number.isSafeInteger(value)
    ? value as SignedTimeDeltaUs
    : null;
}

function analyzeV8Profiles(events: unknown[], windows: WorkloadWindow[]): V8ProfileDiagnostic[] {
  const profiles = new Map<string, ProfileGroup>();
  for (const [sourceOrder, event] of events.entries()) {
    if (!isRecord(event) || (event.name !== 'Profile' && event.name !== 'ProfileChunk')) continue;
    const id = eventId(event.id);
    const pid = typeof event.pid === 'number' && Number.isSafeInteger(event.pid) ? event.pid : null;
    if (id === null || pid === null) continue;
    const key = String(pid) + ':' + id;
    const profile: ProfileGroup = profiles.get(key) ?? { pid, profileId: id, anchors: [], chunks: [] };
    const data = isRecord(event.args) && isRecord(event.args.data) ? event.args.data : {};
    const traceTimestampUs = finiteNumber(event.ts);
    if (event.name === 'Profile') {
      profile.anchors.push({
        traceTimestampUs,
        tid: typeof event.tid === 'number' && Number.isSafeInteger(event.tid) ? event.tid : null,
        monotonicStartUs: finiteNumber(data.startTime),
      });
    } else {
      const cpuProfile = isRecord(data.cpuProfile) ? data.cpuProfile : {};
      const samples = Array.isArray(cpuProfile.samples) ? cpuProfile.samples : [];
      const endTimeFieldPresent = Object.prototype.hasOwnProperty.call(data, 'endTime');
      const endTimeValue = data.endTime;
      profile.chunks.push({
        traceTimestampUs,
        sourceOrder,
        tid: typeof event.tid === 'number' && Number.isSafeInteger(event.tid) ? event.tid : null,
        sampleCount: samples.length,
        timeDeltas: Array.isArray(data.timeDeltas) ? data.timeDeltas : null,
        dataKeys: Object.keys(data).sort(),
        endTimeFieldPresent,
        endTimeValueKind: valueKind(endTimeValue, endTimeFieldPresent),
        monotonicEndUs: finiteNumber(endTimeValue),
      });
    }
    profiles.set(key, profile);
  }

  return [...profiles.values()].map((profile): V8ProfileDiagnostic => {
    const problems: string[] = [];
    const anchor = profile.anchors.length === 1 ? profile.anchors[0] : null;
    if (profile.anchors.length !== 1) {
      problems.push('Exactly one Profile anchor event is required; found ' + profile.anchors.length + '.');
    }
    if (anchor !== null && (anchor.traceTimestampUs === null || anchor.monotonicStartUs === null || anchor.tid === null)) {
      problems.push('Profile anchor is missing trace timestamp, monotonic startTime, or sampled TID.');
    }

    const chunks = [...profile.chunks].sort((a, b) =>
      (a.traceTimestampUs ?? Number.POSITIVE_INFINITY) - (b.traceTimestampUs ?? Number.POSITIVE_INFINITY) ||
      a.sourceOrder - b.sourceOrder);
    const endTimeChunks = chunks.filter(chunk => chunk.endTimeFieldPresent);
    const finiteEndBoundaries = chunks.filter(chunk => chunk.monotonicEndUs !== null);
    const ending = endTimeChunks.length === 1 && finiteEndBoundaries.length === 1
      ? (finiteEndBoundaries[0] ?? null)
      : null;
    if (endTimeChunks.length > 1) {
      problems.push('Multiple ProfileChunk args.data.endTime fields make the final boundary ambiguous.');
    } else if (endTimeChunks.length === 1 && finiteEndBoundaries.length !== 1) {
      problems.push('The final ProfileChunk endTime field is not a finite numeric CLOCK_MONOTONIC value.');
    }

    let sampleCount = 0;
    let deltaCount = 0;
    let mappedSampleCount = 0;
    let cumulativeDeltaUs = 0;
    let positiveDeltaCount = 0;
    let zeroDeltaCount = 0;
    let negativeDeltaCount = 0;
    let sampleTimestampRegressionCount = 0;
    let totalBackwardStepUs = 0;
    let nonFiniteDeltaCount = 0;
    let nonNumericDeltaCount = 0;
    let nonIntegerDeltaCount = 0;
    let missingDeltaArrayCount = 0;
    let sampleDeltaLengthMismatchCount = 0;
    let profileSampleIndex = 0;
    let sequenceValid = anchor?.traceTimestampUs !== null && anchor?.traceTimestampUs !== undefined;
    const observations: SampleObservation[] = [];
    const invalidDeltaExamples: InvalidDeltaExample[] = [];
    const chunkResidualValues: number[] = [];
    let minimumSampleTimestampUs: number | null = null;
    let maximumSampleTimestampUs: number | null = null;
    let previousSampleTimestampUs: number | null = null;

    for (const chunk of chunks) {
      sampleCount += chunk.sampleCount;
      if (chunk.timeDeltas === null) {
        if (chunk.sampleCount > 0) {
          missingDeltaArrayCount += 1;
          sequenceValid = false;
          problems.push('ProfileChunk at trace timestamp ' + String(chunk.traceTimestampUs) + ' has samples but no args.data.timeDeltas.');
        }
        profileSampleIndex += chunk.sampleCount;
        continue;
      }

      deltaCount += chunk.timeDeltas.length;
      if (chunk.timeDeltas.length !== chunk.sampleCount) {
        sampleDeltaLengthMismatchCount += 1;
        sequenceValid = false;
        problems.push('ProfileChunk sample/timeDeltas length mismatch: ' + chunk.sampleCount + ' samples, ' + chunk.timeDeltas.length + ' deltas.');
        profileSampleIndex += chunk.sampleCount;
        continue;
      }

      let chunkMappedCount = 0;
      let chunkLastSampleTimestampUs: number | null = null;
      for (const [sampleIndexInChunk, rawDelta] of chunk.timeDeltas.entries()) {
        const sampleIndexInProfile = profileSampleIndex + sampleIndexInChunk + 1;
        if (typeof rawDelta !== 'number') {
          nonNumericDeltaCount += 1;
          if (invalidDeltaExamples.length < 10) {
            invalidDeltaExamples.push({
              chunkTraceTimestampUs: chunk.traceTimestampUs,
              sampleIndexInChunk: sampleIndexInChunk + 1,
              sampleIndexInProfile,
              valueKind: valueKind(rawDelta, true),
              value: String(rawDelta),
            });
          }
          sequenceValid = false;
          continue;
        }
        if (!Number.isFinite(rawDelta)) {
          nonFiniteDeltaCount += 1;
          if (invalidDeltaExamples.length < 10) {
            invalidDeltaExamples.push({
              chunkTraceTimestampUs: chunk.traceTimestampUs,
              sampleIndexInChunk: sampleIndexInChunk + 1,
              sampleIndexInProfile,
              valueKind: 'non-finite-number',
              value: String(rawDelta),
            });
          }
          sequenceValid = false;
          continue;
        }
        if (!Number.isSafeInteger(rawDelta)) {
          nonIntegerDeltaCount += 1;
          if (invalidDeltaExamples.length < 10) {
            invalidDeltaExamples.push({
              chunkTraceTimestampUs: chunk.traceTimestampUs,
              sampleIndexInChunk: sampleIndexInChunk + 1,
              sampleIndexInProfile,
              valueKind: 'non-integer-number',
              value: String(rawDelta),
            });
          }
          sequenceValid = false;
          continue;
        }

        const deltaUs = signedTimeDeltaUs(rawDelta);
        if (deltaUs === null) {
          sequenceValid = false;
          continue;
        }
        if (deltaUs < 0) {
          negativeDeltaCount += 1;
          totalBackwardStepUs += -deltaUs;
        } else if (deltaUs === 0) {
          zeroDeltaCount += 1;
        } else {
          positiveDeltaCount += 1;
        }

        if (sequenceValid && anchor?.traceTimestampUs !== null && anchor?.traceTimestampUs !== undefined) {
          cumulativeDeltaUs += deltaUs;
          const timestampUs = anchor.traceTimestampUs + cumulativeDeltaUs;
          observations.push({ timestampUs, deltaUs });
          mappedSampleCount += 1;
          chunkMappedCount += 1;
          chunkLastSampleTimestampUs = timestampUs;
          minimumSampleTimestampUs = minimumSampleTimestampUs === null
            ? timestampUs : Math.min(minimumSampleTimestampUs, timestampUs);
          maximumSampleTimestampUs = maximumSampleTimestampUs === null
            ? timestampUs : Math.max(maximumSampleTimestampUs, timestampUs);
          if (previousSampleTimestampUs !== null && timestampUs < previousSampleTimestampUs) {
            sampleTimestampRegressionCount += 1;
          }
          previousSampleTimestampUs = timestampUs;
        }
      }
      profileSampleIndex += chunk.sampleCount;

      if (chunk.sampleCount > 0 && chunkMappedCount === chunk.sampleCount &&
          chunk.traceTimestampUs !== null && chunkLastSampleTimestampUs !== null) {
        chunkResidualValues.push(chunk.traceTimestampUs - chunkLastSampleTimestampUs);
      }
    }

    if (deltaCount !== sampleCount) {
      problems.push('Total sample/timeDeltas count mismatch: ' + sampleCount + ' samples, ' + deltaCount + ' deltas.');
    }
    if (nonFiniteDeltaCount > 0 || nonNumericDeltaCount > 0 || nonIntegerDeltaCount > 0) {
      problems.push(
        'V8 sample-time sequence contains invalid deltas: ' +
        nonFiniteDeltaCount + ' non-finite, ' +
        nonNumericDeltaCount + ' non-numeric, ' +
        nonIntegerDeltaCount + ' non-integer.',
      );
    }
    const sequenceComplete = sequenceValid && mappedSampleCount === sampleCount &&
      deltaCount === sampleCount && missingDeltaArrayCount === 0 &&
      sampleDeltaLengthMismatchCount === 0;
    if (mappedSampleCount !== sampleCount) {
      problems.push(
        'Only ' + mappedSampleCount + ' of ' + sampleCount +
        ' samples have a reconstructable timestamp before the first invalid sequence element.',
      );
    }

    const startClockOffsetUs = anchor !== null && anchor.traceTimestampUs !== null && anchor.monotonicStartUs !== null
      ? anchor.traceTimestampUs - anchor.monotonicStartUs : null;
    const endClockOffsetUs = ending !== null && ending.traceTimestampUs !== null && ending.monotonicEndUs !== null
      ? ending.traceTimestampUs - ending.monotonicEndUs : null;
    const clockOffsetDriftUs = startClockOffsetUs !== null && endClockOffsetUs !== null
      ? endClockOffsetUs - startClockOffsetUs : null;
    const lastChunk = [...chunks].reverse().find(chunk => chunk.traceTimestampUs !== null) ?? null;
    const lastSampleChunk = [...chunks].reverse().find(
      chunk => chunk.sampleCount > 0 && chunk.traceTimestampUs !== null,
    ) ?? null;
    const traceDurationUs = anchor !== null && anchor.traceTimestampUs !== null &&
      lastSampleChunk !== null && lastSampleChunk.traceTimestampUs !== null
      ? lastSampleChunk.traceTimestampUs - anchor.traceTimestampUs : null;
    const monotonicDurationUs = anchor !== null && anchor.monotonicStartUs !== null && ending !== null && ending.monotonicEndUs !== null
      ? ending.monotonicEndUs - anchor.monotonicStartUs : null;
    const samplesByWorkloadWindow = windows.map(window => {
      let selectedSamples = 0;
      let selectedSignedDeltaUs = 0;
      let firstSampleTimestampUs: number | null = null;
      let lastSampleTimestampUs: number | null = null;
      for (const observation of observations) {
        if (observation.timestampUs < window.startUs || observation.timestampUs >= window.endUs) continue;
        selectedSamples += 1;
        selectedSignedDeltaUs += observation.deltaUs;
        firstSampleTimestampUs ??= observation.timestampUs;
        lastSampleTimestampUs = observation.timestampUs;
      }
      return { sampleName: window.sampleName, startUs: window.startUs, endUs: window.endUs,
        sampleCount: selectedSamples, selectedSignedDeltaUs, firstSampleTimestampUs, lastSampleTimestampUs };
    });
    const sortedResiduals = [...chunkResidualValues].sort((left, right) => left - right);
    const residualSummary: ChunkClockResidualSummary = {
      count: sortedResiduals.length,
      negativeCount: sortedResiduals.filter(value => value < 0).length,
      minUs: sortedResiduals[0] ?? null,
      p50Us: percentile(sortedResiduals, 0.5),
      p90Us: percentile(sortedResiduals, 0.9),
      maxUs: sortedResiduals[sortedResiduals.length - 1] ?? null,
    };
    const endTimeValueKinds: Record<string, number> = {};
    for (const chunk of chunks) {
      endTimeValueKinds[chunk.endTimeValueKind] = (endTimeValueKinds[chunk.endTimeValueKind] ?? 0) + 1;
    }
    const firstChunk = chunks.find(chunk => chunk.traceTimestampUs !== null) ?? null;
    const finalChunkSampleResidualUs = sequenceComplete && lastSampleChunk !== null &&
      lastSampleChunk.traceTimestampUs !== null && observations.length > 0
      ? lastSampleChunk.traceTimestampUs - (observations[observations.length - 1]?.timestampUs ?? lastSampleChunk.traceTimestampUs)
      : null;
    const profileTerminationStatus = endTimeChunks.length === 1 && ending !== null
      ? 'terminated'
      : endTimeChunks.length === 0
        ? 'not-observed'
        : 'ambiguous';
    const sampleChunksWithSamples = chunks.filter(chunk => chunk.sampleCount > 0).length;
    const reconciliationComplete = problems.length === 0 && sequenceComplete &&
      startClockOffsetUs !== null &&
      residualSummary.count === sampleChunksWithSamples &&
      residualSummary.negativeCount === 0;

    return {
      pid: profile.pid,
      profileId: profile.profileId,
      profileAnchorCount: profile.anchors.length,
      profileStartTraceTimestampUs: anchor?.traceTimestampUs ?? null,
      profileStartMonotonicUs: anchor?.monotonicStartUs ?? null,
      profileTerminationStatus,
      sampledThreadId: anchor?.tid ?? null,
      chunkThreadIds: [...new Set(chunks.map(chunk => chunk.tid).filter(value => value !== null))],
      chunkCount: chunks.length,
      chunkDataKeys: [...new Set(chunks.flatMap(chunk => chunk.dataKeys))].sort(),
      firstChunkTraceTimestampUs: firstChunk?.traceTimestampUs ?? null,
      lastChunkTraceTimestampUs: lastChunk?.traceTimestampUs ?? null,
      endTimeFieldPresentCount: endTimeChunks.length,
      endTimeValueKinds,
      finalBoundaryCount: finiteEndBoundaries.length,
      finalBoundaryTraceTimestampUs: ending?.traceTimestampUs ?? null,
      finalBoundaryMonotonicUs: ending?.monotonicEndUs ?? null,
      finalChunkSampleResidualUs,
      sampleCount,
      timeDeltaCount: deltaCount,
      mappedSampleCount,
      validPrefixTimeDeltaUs: cumulativeDeltaUs,
      cumulativeTimeDeltaUs: sequenceComplete ? cumulativeDeltaUs : null,
      positiveDeltaCount,
      zeroDeltaCount,
      negativeDeltaCount,
      sampleTimestampRegressionCount,
      totalBackwardStepUs,
      minimumSampleTimestampUs,
      maximumSampleTimestampUs,
      nonFiniteDeltaCount,
      nonNumericDeltaCount,
      nonIntegerDeltaCount,
      missingDeltaArrayCount,
      sampleDeltaLengthMismatchCount,
      invalidDeltaExamples,
      firstSampleTimestampUs: observations[0]?.timestampUs ?? null,
      lastSampleTimestampUs: observations[observations.length - 1]?.timestampUs ?? null,
      chunkClockResiduals: residualSummary,
      startClockOffsetUs,
      endClockOffsetUs,
      clockOffsetDriftUs,
      traceDurationUs,
      monotonicDurationUs,
      traceMinusDeltaUs: sequenceComplete && traceDurationUs !== null ? traceDurationUs - cumulativeDeltaUs : null,
      monotonicMinusDeltaUs: sequenceComplete && monotonicDurationUs !== null ? monotonicDurationUs - cumulativeDeltaUs : null,
      samplesByWorkloadWindow,
      reconciliationStatus: reconciliationComplete ? 'measured-complete' : 'incomplete',
      problems: [...new Set(problems)],
    };
  });
}
async function analyzeCapture(sidecarPath: string): Promise<CaptureSuccess | null> {
  const sidecar = JSON.parse(await readFile(sidecarPath, 'utf8'));
  if (!isRecord(sidecar)) throw new TypeError('Isolation sidecar is not a JSON object.');
  if (sidecar.browser !== 'chromium') return null;
  const storedPath = isRecord(sidecar.trace) && typeof sidecar.trace.path === 'string' ? sidecar.trace.path : null;
  const fallbackPath = sidecarPath.replace(/\.isolation\.json$/u, '.json');
  const tracePath = storedPath === null ? fallbackPath
    : isAbsolute(storedPath) ? resolve(storedPath) : resolve(dirname(sidecarPath), storedPath);
  const trace = JSON.parse(await readFile(tracePath, 'utf8'));
  if (!isRecord(trace) || !Array.isArray(trace.traceEvents)) throw new TypeError('Raw Chromium trace has no traceEvents array.');
  const traceEvents = trace.traceEvents;
  const windowDecode = decodeTraceWindows(traceEvents);
  return { capture: basename(sidecarPath),
    browserVersion: typeof sidecar.browserVersion === 'string' ? sidecar.browserVersion : null,
    tracePath, traceEventCount: traceEvents.length,
    workloadWindowStatus: windowDecode.status, workloadWindowProblems: windowDecode.problems,
    workloadWindows: windowDecode.windows, profiles: analyzeV8Profiles(traceEvents, windowDecode.windows) };
}

async function buildDiagnostic(inputRoot: string): Promise<ClockDiagnostic> {
  const allFiles = await walkFiles(inputRoot);
  const sidecars = allFiles.filter(path => basename(path).startsWith('tree-expand-collapse-') && path.endsWith('.isolation.json')).sort();
  const captures: CaptureDiagnostic[] = [];
  for (const sidecarPath of sidecars) {
    try {
      const result = await analyzeCapture(sidecarPath);
      if (result !== null) captures.push(result);
    } catch (error) {
      captures.push({ capture: basename(sidecarPath), error: error instanceof Error ? error.message : String(error) });
    }
  }
  return { schemaVersion: 1, generatedAt: new Date().toISOString(), inputRoot,
    treeSidecarCount: sidecars.length, chromiumCaptureCount: captures.length, captures };
}
async function writeAtomically(outputPath: string, value: ClockDiagnostic): Promise<void> {
  await mkdir(dirname(outputPath), { recursive: true });
  const temporaryPath = outputPath + '.' + process.pid + '.tmp';
  try {
    await writeFile(temporaryPath, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
    await rename(temporaryPath, outputPath);
  } catch (error) {
    await rm(temporaryPath, { force: true });
    throw error;
  }
}
async function main() {
  const options = parseArguments(process.argv.slice(2));
  const diagnostic = await buildDiagnostic(options.inputRoot);
  diagnostic.outputPath = options.outputPath;
  await writeAtomically(options.outputPath, diagnostic);
  const failedCaptures = diagnostic.captures.filter(capture => 'error' in capture).length;
  const incompleteProfiles = diagnostic.captures.reduce((sum, capture) =>
    sum + ('profiles' in capture
      ? capture.profiles.filter(profile => profile.reconciliationStatus !== 'measured-complete').length
      : 0), 0);
  process.stdout.write('Wrote ' + options.outputPath + '\n' +
    'Tree sidecars: ' + diagnostic.treeSidecarCount + '; Chromium captures: ' +
    diagnostic.chromiumCaptureCount + '; capture errors: ' + failedCaptures +
    '; incomplete V8 profiles: ' + incompleteProfiles + '\n');
}
main().catch(error => {
  process.stderr.write(errorToMessage(error) + '\n');
  process.exitCode = 1;
});