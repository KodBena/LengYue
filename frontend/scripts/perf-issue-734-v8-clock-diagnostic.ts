/**
 * Diagnose Chromium V8 Profile/ProfileChunk clock alignment for Issue #734.
 * The Profile event anchors the translated trace clock. ProfileChunk samples,
 * timeDeltas, and final endTime are decoded from args.data. This script reports
 * observed offsets and residuals; it does not invent an acceptance tolerance.
 *
 * Usage:
 *   node scripts/perf-issue-734-v8-clock-diagnostic.ts \
 *     --input "$HOME/w/capture_output/c3" \
 *     --output "$HOME/w/capture_output/c3/v8-clock-diagnostic.json"
 */
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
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
  monotonicEndUs: number | null;
};
type ProfileGroup = {
  pid: number;
  profileId: string;
  anchors: ProfileAnchor[];
  chunks: ProfileChunk[];
};
type SampleObservation = { timestampUs: number | null; deltaUs: number };
type WindowSampleDiagnostic = {
  sampleName: string;
  startUs: number;
  endUs: number;
  sampleCount: number;
  selectedDeltaUs: number;
  firstSampleTimestampUs: number | null;
  lastSampleTimestampUs: number | null;
};
type V8ProfileDiagnostic = {
  pid: number;
  profileId: string;
  profileAnchorCount: number;
  sampledThreadId: number | null;
  chunkThreadIds: number[];
  chunkCount: number;
  finalBoundaryCount: number;
  sampleCount: number;
  timeDeltaCount: number;
  cumulativeTimeDeltaUs: number;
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
      profile.anchors.push({ traceTimestampUs, tid: typeof event.tid === 'number' && Number.isSafeInteger(event.tid) ? event.tid : null,
        monotonicStartUs: finiteNumber(data.startTime) });
    } else {
      const cpuProfile = isRecord(data.cpuProfile) ? data.cpuProfile : {};
      const samples = Array.isArray(cpuProfile.samples) ? cpuProfile.samples : [];
      const timeDeltas = Array.isArray(data.timeDeltas) ? data.timeDeltas : null;
      profile.chunks.push({ traceTimestampUs, sourceOrder,
        tid: typeof event.tid === 'number' && Number.isSafeInteger(event.tid) ? event.tid : null,
        sampleCount: samples.length, timeDeltas, monotonicEndUs: finiteNumber(data.endTime) });
    }
    profiles.set(key, profile);
  }
  return [...profiles.values()].map(profile => {
    const problems: string[] = [];
    const anchor = profile.anchors.length === 1 ? profile.anchors[0] : null;
    if (profile.anchors.length !== 1) problems.push('Exactly one Profile anchor event is required; found ' + profile.anchors.length + '.');
    if (anchor !== null && (anchor.traceTimestampUs === null || anchor.monotonicStartUs === null || anchor.tid === null)) {
      problems.push('Profile anchor is missing trace timestamp, monotonic startTime, or sampled TID.');
    }
    const chunks = [...profile.chunks].sort((a, b) =>
      (a.traceTimestampUs ?? Number.POSITIVE_INFINITY) - (b.traceTimestampUs ?? Number.POSITIVE_INFINITY) ||
      a.sourceOrder - b.sourceOrder);
    const endBoundaries = chunks.filter(chunk => chunk.monotonicEndUs !== null);
    const ending = endBoundaries.length === 1 ? (endBoundaries[0] ?? null) : null;
    if (endBoundaries.length !== 1) problems.push('Exactly one final ProfileChunk endTime boundary is required; found ' + endBoundaries.length + '.');
    if (ending !== null && ending.traceTimestampUs === null) problems.push('Final ProfileChunk endTime has no translated trace timestamp.');
    let sampleCount = 0;
    let deltaCount = 0;
    let cumulativeDeltaUs = 0;
    const observations: SampleObservation[] = [];
    for (const chunk of chunks) {
      sampleCount += chunk.sampleCount;
      if (chunk.sampleCount === 0 && (chunk.timeDeltas === null || chunk.timeDeltas.length === 0)) continue;
      if (chunk.timeDeltas === null) {
        problems.push('ProfileChunk at trace timestamp ' + String(chunk.traceTimestampUs) + ' has samples but no args.data.timeDeltas.');
        continue;
      }
      deltaCount += chunk.timeDeltas.length;
      if (chunk.timeDeltas.length !== chunk.sampleCount) {
        problems.push('ProfileChunk sample/timeDeltas length mismatch: ' + chunk.sampleCount + ' samples, ' + chunk.timeDeltas.length + ' deltas.');
        continue;
      }
      const deltas = chunk.timeDeltas.map(finiteNumber);
      if (deltas.some(delta => delta === null || delta < 0)) {
        problems.push('ProfileChunk contains a non-finite or negative time delta.');
        continue;
      }
      for (const deltaUs of deltas) {
        if (deltaUs === null) continue;
        cumulativeDeltaUs += deltaUs;
        const timestampUs = anchor !== null && anchor.traceTimestampUs !== null
          ? anchor.traceTimestampUs + cumulativeDeltaUs : null;
        observations.push({ timestampUs, deltaUs });
      }
    }
    if (deltaCount !== sampleCount) problems.push('Total sample/timeDeltas count mismatch: ' + sampleCount + ' samples, ' + deltaCount + ' deltas.');
    const startClockOffsetUs = anchor !== null && anchor.traceTimestampUs !== null && anchor.monotonicStartUs !== null
      ? anchor.traceTimestampUs - anchor.monotonicStartUs : null;
    const endClockOffsetUs = ending !== null && ending.traceTimestampUs !== null && ending.monotonicEndUs !== null
      ? ending.traceTimestampUs - ending.monotonicEndUs : null;
    const clockOffsetDriftUs = startClockOffsetUs !== null && endClockOffsetUs !== null
      ? endClockOffsetUs - startClockOffsetUs : null;
    const traceDurationUs = anchor !== null && anchor.traceTimestampUs !== null && ending !== null && ending.traceTimestampUs !== null
      ? ending.traceTimestampUs - anchor.traceTimestampUs : null;
    const monotonicDurationUs = anchor !== null && anchor.monotonicStartUs !== null && ending !== null && ending.monotonicEndUs !== null
      ? ending.monotonicEndUs - anchor.monotonicStartUs : null;
    const samplesByWorkloadWindow = windows.map(window => {
      let selectedSamples = 0;
      let selectedDeltaUs = 0;
      let firstSampleTimestampUs: number | null = null;
      let lastSampleTimestampUs: number | null = null;
      for (const observation of observations) {
        if (observation.timestampUs === null || observation.timestampUs < window.startUs || observation.timestampUs >= window.endUs) continue;
        selectedSamples += 1;
        selectedDeltaUs += observation.deltaUs;
        firstSampleTimestampUs ??= observation.timestampUs;
        lastSampleTimestampUs = observation.timestampUs;
      }
      return { sampleName: window.sampleName, startUs: window.startUs, endUs: window.endUs,
        sampleCount: selectedSamples, selectedDeltaUs, firstSampleTimestampUs, lastSampleTimestampUs };
    });
    return {
      pid: profile.pid, profileId: profile.profileId, profileAnchorCount: profile.anchors.length,
      sampledThreadId: anchor?.tid ?? null,
      chunkThreadIds: [...new Set(chunks.map(chunk => chunk.tid).filter(value => value !== null))],
      chunkCount: chunks.length, finalBoundaryCount: endBoundaries.length,
      sampleCount, timeDeltaCount: deltaCount, cumulativeTimeDeltaUs: cumulativeDeltaUs,
      startClockOffsetUs, endClockOffsetUs, clockOffsetDriftUs,
      traceDurationUs, monotonicDurationUs,
      traceMinusDeltaUs: traceDurationUs !== null ? traceDurationUs - cumulativeDeltaUs : null,
      monotonicMinusDeltaUs: monotonicDurationUs !== null ? monotonicDurationUs - cumulativeDeltaUs : null,
      samplesByWorkloadWindow,
      reconciliationStatus: problems.length === 0 && startClockOffsetUs !== null &&
        endClockOffsetUs !== null && traceDurationUs !== null && monotonicDurationUs !== null
          ? 'measured-complete' : 'incomplete',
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
  process.stderr.write((error instanceof Error ? error.stack : String(error)) + '\n');
  process.exitCode = 1;
});