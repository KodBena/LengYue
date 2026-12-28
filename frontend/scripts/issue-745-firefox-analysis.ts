/**
 * Typed analysis for one Issue #745 Firefox allocation/retention capture.
 *
 * The raw Gecko profile stays local. This module decodes JS-allocation marker
 * byte weights, aligns them to the scenario User Timing envelope, and scopes
 * measured samples independently. about:memory is reduced to the explicit
 * app-origin subtree; raw report text (which contains other page URLs) is never
 * copied into the generated evidence.
 *
 * License: Public Domain (The Unlicense)
 */
import {
  analyzeGeckoProfile,
  type GeckoProfileAnalysis,
  type GeckoThreadAnalysis,
  type GeckoWorkloadWindow,
} from '../tools/issue-734-attribution/analysis.ts';

type JsonRecord = Record<string, unknown>;

interface ProfileContainer {
  readonly path: string;
  readonly profile: JsonRecord;
  readonly offsetMs: number | null;
}

interface AllocationEvent {
  readonly timestampMs: number;
  readonly sizeBytes: number;
  readonly className: string;
  readonly typeName: string;
  readonly coarseType: string;
  readonly inNursery: boolean;
  readonly processName: string;
  readonly threadName: string;
  readonly pid: number | null;
  readonly tid: number | null;
  readonly stack: readonly string[] | null;
}

interface Aggregate {
  readonly key: string;
  sampleCount: number;
  estimatedSampledBytes: number;
}

export interface AllocationBreakdown {
  readonly name: string;
  readonly sampleCount: number;
  readonly estimatedSampledBytes: number;
}

export interface AllocationStackBreakdown {
  readonly framesLeafToRoot: readonly string[] | null;
  readonly sampleCount: number;
  readonly estimatedSampledBytes: number;
}

export interface Issue745FirefoxScenarioEnvelope {
  readonly startMs: number;
  readonly endMs: number;
  readonly durationMs: number;
  readonly sourceProcess: string;
  readonly sourceThread: string;
  readonly sourcePid: number | null;
  readonly sourceTid: number | null;
}

/** The allocation totals are meaningful only within one admitted scope. */
export type Issue745FirefoxAllocationScope =
  | {
      readonly kind: 'full-scenario';
      readonly envelope: Issue745FirefoxScenarioEnvelope;
    }
  | {
      readonly kind: 'measured-windows-only';
      readonly expectedRepetitionCount: number;
      readonly reason: string;
    };

export interface Issue745FirefoxAllocationAnalysis {
  readonly status: 'admitted' | 'rejected';
  readonly problems: readonly string[];
  readonly scope: Issue745FirefoxAllocationScope;
  readonly measuredWindowStatus: 'admitted' | 'rejected';
  readonly measuredWindowProblems: readonly string[];
  readonly measuredWindows: readonly {
    readonly sampleName: string;
    readonly startMs: number;
    readonly endMs: number;
    readonly durationMs: number;
    readonly allocationCount: number;
    readonly estimatedSampledBytes: number;
  }[];
  readonly allocationRecordsInProfile: number;
  /** Null unless both full-scenario boundary marks are uniquely admitted. */
  readonly allocationRecordsInScenario: number | null;
  readonly allocationRecordsInSelectedScope: number;
  readonly allocationRecordsInMeasuredWindows: number | null;
  readonly allocationRecordsInScenarioOutsideMeasuredWindows: number | null;
  readonly allocationRecordsBeforeScenario: number | null;
  readonly allocationRecordsAfterScenario: number | null;
  readonly estimatedSampledBytesInProfile: number;
  /** Null unless both full-scenario boundary marks are uniquely admitted. */
  readonly estimatedSampledBytesInScenario: number | null;
  readonly estimatedSampledBytesInSelectedScope: number;
  readonly estimatedSampledBytesInMeasuredWindows: number | null;
  readonly estimatedSampledBytesInScenarioOutsideMeasuredWindows: number | null;
  /** Classification and stack rankings are scoped to the selected allocation scope. */
  readonly nursery: {
    readonly allocationRecords: number;
    readonly estimatedSampledBytes: number;
  };
  readonly nonNursery: {
    readonly allocationRecords: number;
    readonly estimatedSampledBytes: number;
  };
  readonly byClass: readonly AllocationBreakdown[];
  readonly byType: readonly AllocationBreakdown[];
  readonly byCoarseType: readonly AllocationBreakdown[];
  readonly byThread: readonly {
    readonly process: string;
    readonly thread: string;
    readonly pid: number | null;
    readonly tid: number | null;
    readonly allocationRecords: number;
    readonly estimatedSampledBytes: number;
  }[];
  readonly topStacks: readonly AllocationStackBreakdown[];
  readonly topScenarioOtherStacks: readonly AllocationStackBreakdown[];
  readonly limitations: readonly string[];
}

export interface AboutMemorySnapshotAnalysis {
  readonly phase: 'baseline' | 'post-scenario';
  readonly measuredAt: string;
  readonly appOrigin: string;
  readonly explicitTreeCount: number;
  readonly windowObjectsTreeCount: number;
  /** Sum of each process' explicit root; process trees are independent report roots. */
  readonly explicitBytes: number;
  /** Sum of each process' window-objects subtree. */
  readonly windowObjectsBytes: number;
  /** Sum of top(app origin) roots across process trees, without adding descendants. */
  readonly appTopBytes: number;
  readonly appTopNodeCount: number;
  readonly appTopNodes: readonly {
    readonly processTreeIndex: number;
    readonly label: string;
    readonly bytes: number;
    readonly percent: string;
    readonly largestDescendants: readonly {
      readonly label: string;
      readonly bytes: number;
      readonly depth: number;
    }[];
  }[];
}

export interface Issue745FirefoxMemoryAnalysis {
  readonly baseline: AboutMemorySnapshotAnalysis;
  readonly postScenario: AboutMemorySnapshotAnalysis;
  readonly deltaBytes: {
    readonly explicit: number;
    readonly windowObjects: number;
    readonly appTop: number;
  };
  readonly limitations: readonly string[];
}

export interface Issue745FirefoxCaptureAttestation {
  readonly browser: 'firefox';
  readonly browserVersion: string;
  readonly scenario: 'tree-expand-collapse';
  readonly expectedRepetitionCount: number;
  readonly generatedAt: string;
  readonly appOrigin: string;
  readonly apiRequestCount: number;
  readonly externalReadRefusalCount: number;
  readonly webSocketCount: number;
  readonly profileBytes: number;
  readonly memorySidecarBytes: number;
  readonly remoteAgent: {
    readonly protocol: 'webdriver-bidi-remote-agent';
    readonly bindAddress: '127.0.0.1';
    readonly connected: true;
    readonly privilegedSystemAccess: true;
  };
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asArray(value: unknown, description: string): readonly unknown[] {
  if (!Array.isArray(value)) {
    throw new TypeError(description + ' must be an array.');
  }
  return value;
}

function safeInteger(value: unknown, description: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new TypeError(description + ' must be a safe integer.');
  }
  return value;
}

function finiteNumber(value: unknown, description: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(description + ' must be finite.');
  }
  return value;
}

function requiredString(value: unknown, description: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new TypeError(description + ' must be a non-empty string.');
  }
  return value;
}

function checkedAdd(left: number, right: number, description: string): number {
  const result = left + right;
  if (!Number.isSafeInteger(result)) {
    throw new RangeError(description + ' exceeds the safe integer range.');
  }
  return result;
}

function addAggregate(
  target: Map<string, Aggregate>,
  key: string,
  bytes: number,
): void {
  const existing = target.get(key);
  if (existing === undefined) {
    target.set(key, { key, sampleCount: 1, estimatedSampledBytes: bytes });
    return;
  }
  existing.sampleCount += 1;
  existing.estimatedSampledBytes = checkedAdd(
    existing.estimatedSampledBytes,
    bytes,
    'Allocation aggregate',
  );
}

function sortedBreakdowns(
  aggregates: Map<string, Aggregate>,
  topN: number,
): AllocationBreakdown[] {
  return [...aggregates.values()]
    .sort((left, right) =>
      right.estimatedSampledBytes - left.estimatedSampledBytes ||
      right.sampleCount - left.sampleCount ||
      left.key.localeCompare(right.key),
    )
    .slice(0, topN)
    .map(item => ({
      name: item.key,
      sampleCount: item.sampleCount,
      estimatedSampledBytes: item.estimatedSampledBytes,
    }));
}

function sortedStackBreakdowns(
  aggregates: Map<string, {
    readonly framesLeafToRoot: readonly string[] | null;
    sampleCount: number;
    estimatedSampledBytes: number;
  }>,
  topN: number,
): AllocationStackBreakdown[] {
  return [...aggregates.values()]
    .sort((left, right) =>
      right.estimatedSampledBytes - left.estimatedSampledBytes ||
      right.sampleCount - left.sampleCount ||
      JSON.stringify(left.framesLeafToRoot).localeCompare(JSON.stringify(right.framesLeafToRoot)),
    )
    .slice(0, topN)
    .map(item => ({
      framesLeafToRoot: item.framesLeafToRoot,
      sampleCount: item.sampleCount,
      estimatedSampledBytes: item.estimatedSampledBytes,
    }));
}

function collectContainers(
  root: JsonRecord,
  rootStartTimeMs: number,
): readonly ProfileContainer[] {
  const result: ProfileContainer[] = [];
  const visit = (profile: JsonRecord, path: string): void => {
    const meta = isRecord(profile.meta) ? profile.meta : {};
    const startTime = typeof meta.startTime === 'number' && Number.isFinite(meta.startTime)
      ? meta.startTime
      : null;
    result.push({
      path,
      profile,
      offsetMs: startTime === null ? null : startTime - rootStartTimeMs,
    });
    const children = profile.processes;
    if (children === undefined || children === null) return;
    const childProfiles = asArray(children, 'Gecko profile ' + path + '.processes');
    childProfiles.forEach((child, index) => {
      if (!isRecord(child)) {
        throw new TypeError('Gecko child profile ' + path + '.processes[' + index + '] must be an object.');
      }
      visit(child, path + '.processes[' + index + ']');
    });
  };
  visit(root, 'root');
  return result;
}

function columnIndex(schema: JsonRecord, field: string, tableName: string): number {
  const value = schema[field];
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new TypeError('Gecko ' + tableName + ' schema has no valid "' + field + '" column.');
  }
  return value;
}

function rowCell(rowValue: unknown, column: number, tableName: string, rowIndex: number): unknown {
  const row = Array.isArray(rowValue) ? rowValue : null;
  if (row === null) {
    throw new TypeError('Gecko ' + tableName + ' row ' + rowIndex + ' is not an array.');
  }
  // Match the shared Gecko decoder's normalized-table contract: omitted cells
  // are null. Consumers enforce requiredness after decoding the cell, while
  // optional marker payloads may legitimately be absent on non-allocation rows.
  return column in row ? row[column] : null;
}

function decodeAllocationStack(
  payload: JsonRecord,
  thread: JsonRecord,
  context: string,
): readonly string[] | null {
  const stackValue = payload.stack;
  if (stackValue === undefined || stackValue === null) return null;
  if (!isRecord(stackValue) || !isRecord(stackValue.samples)) {
    throw new TypeError(context + ' has a malformed JS allocation stack payload.');
  }
  const samples = stackValue.samples;
  if (!isRecord(samples.schema)) {
    throw new TypeError(context + ' allocation stack samples lack a schema.');
  }
  const sampleStackColumn = columnIndex(samples.schema, 'stack', 'allocation stack samples');
  const sampleRows = asArray(samples.data, context + ' allocation stack samples.data');
  const firstSample = sampleRows[0];
  if (firstSample === undefined) return null;
  const stackValueAtSample = rowCell(firstSample, sampleStackColumn, 'allocation stack samples', 0);
  if (stackValueAtSample === null) return null;
  const initialStackIndex = safeInteger(stackValueAtSample, context + ' allocation stack index');
  if (initialStackIndex < 0) {
    throw new TypeError(context + ' allocation stack index must not be negative.');
  }

  const stackTableValue = thread.stackTable;
  const frameTableValue = thread.frameTable;
  if (!isRecord(stackTableValue) || !isRecord(stackTableValue.schema)) {
    throw new TypeError(context + ' references a missing Gecko stack table.');
  }
  if (!isRecord(frameTableValue) || !isRecord(frameTableValue.schema)) {
    throw new TypeError(context + ' references a missing Gecko frame table.');
  }
  const stackRows = asArray(stackTableValue.data, context + ' stackTable.data');
  const frameRows = asArray(frameTableValue.data, context + ' frameTable.data');
  const stringTable = asArray(thread.stringTable, context + ' stringTable');
  const prefixColumn = columnIndex(stackTableValue.schema, 'prefix', 'stackTable');
  const frameColumn = columnIndex(stackTableValue.schema, 'frame', 'stackTable');
  const locationColumn = columnIndex(frameTableValue.schema, 'location', 'frameTable');

  const locations: string[] = [];
  const visited = new Set<number>();
  let stackIndex: number | null = initialStackIndex;
  while (stackIndex !== null) {
    if (visited.has(stackIndex)) {
      throw new TypeError(context + ' allocation stack contains a prefix cycle.');
    }
    visited.add(stackIndex);
    const stackRow = stackRows[stackIndex];
    if (stackRow === undefined) {
      throw new RangeError(context + ' allocation stack references missing stack row ' + stackIndex + '.');
    }
    const frameIndex = safeInteger(
      rowCell(stackRow, frameColumn, 'stackTable', stackIndex),
      context + ' frame index',
    );
    if (frameIndex < 0) {
      throw new TypeError(context + ' allocation stack contains a negative frame index.');
    }
    const frameRow = frameRows[frameIndex];
    if (frameRow === undefined) {
      throw new RangeError(context + ' allocation stack references missing frame row ' + frameIndex + '.');
    }
    const locationIndex = safeInteger(
      rowCell(frameRow, locationColumn, 'frameTable', frameIndex),
      context + ' location string index',
    );
    if (locationIndex < 0) {
      throw new TypeError(context + ' allocation stack contains a negative location string index.');
    }
    const location = stringTable[locationIndex];
    if (typeof location !== 'string') {
      throw new RangeError(context + ' allocation stack references missing string ' + locationIndex + '.');
    }
    locations.push(location);

    const prefix = rowCell(stackRow, prefixColumn, 'stackTable', stackIndex);
    if (prefix === null) {
      stackIndex = null;
    } else {
      const parentIndex = safeInteger(prefix, context + ' stack prefix');
      if (parentIndex < 0 || parentIndex >= stackIndex) {
        throw new TypeError(context + ' allocation stack prefix must refer to an earlier stack row.');
      }
      stackIndex = parentIndex;
    }
  }
  return locations;
}

function readAllocationEvents(
  container: ProfileContainer,
): { readonly events: readonly AllocationEvent[]; readonly recordCount: number } {
  const profileMeta = isRecord(container.profile.meta) ? container.profile.meta : {};
  const rawVersion = profileMeta.version;
  const version = typeof rawVersion === 'number' && Number.isSafeInteger(rawVersion)
    ? rawVersion
    : null;
  const threads = asArray(container.profile.threads, 'Gecko profile ' + container.path + '.threads');
  const events: AllocationEvent[] = [];
  let recordCount = 0;
  threads.forEach((threadValue, threadIndex) => {
    if (!isRecord(threadValue)) {
      throw new TypeError('Gecko thread ' + container.path + '.threads[' + threadIndex + '] must be an object.');
    }
    const context = container.path + '.threads[' + threadIndex + ']';
    const markersValue = threadValue.markers;
    if (!isRecord(markersValue) || !isRecord(markersValue.schema)) {
      throw new TypeError(context + ' markers table or schema is missing.');
    }
    const markerRows = asArray(markersValue.data, context + ' markers.data');
    const schema = markersValue.schema;
    const isPhased = Object.hasOwn(schema, 'phase') || (version !== null && version >= 20);
    const nameColumn = columnIndex(schema, 'name', 'markers');
    const dataColumn = columnIndex(schema, 'data', 'markers');
    const timeColumn = columnIndex(schema, isPhased ? 'startTime' : 'time', 'markers');
    const phaseColumn = isPhased ? columnIndex(schema, 'phase', 'markers') : null;
    const stringTable = asArray(threadValue.stringTable, context + ' stringTable');
    const processName = typeof threadValue.processName === 'string'
      ? threadValue.processName
      : typeof profileMeta.processName === 'string' ? profileMeta.processName : '(unknown process)';
    const threadName = typeof threadValue.name === 'string' ? threadValue.name : '(unnamed thread)';
    const pid = typeof threadValue.pid === 'number' && Number.isSafeInteger(threadValue.pid)
      ? threadValue.pid
      : null;
    const tid = typeof threadValue.tid === 'number' && Number.isSafeInteger(threadValue.tid)
      ? threadValue.tid
      : null;

    markerRows.forEach((rowValue, rowIndex) => {
      const payloadValue = rowCell(rowValue, dataColumn, 'markers', rowIndex);
      if (!isRecord(payloadValue) || payloadValue.type !== 'JS allocation') return;
      recordCount += 1;
      if (container.offsetMs === null) {
        throw new TypeError(context + ' has JS allocation records but its process start time cannot be aligned to the root profile.');
      }
      if (phaseColumn !== null) {
        const phase = safeInteger(
          rowCell(rowValue, phaseColumn, 'markers', rowIndex),
          context + ' allocation marker phase',
        );
        if (phase !== 0) {
          throw new TypeError(context + ' JS allocation marker ' + rowIndex + ' has phase ' + phase + '; expected instant phase 0.');
        }
      }
      const localTime = finiteNumber(
        rowCell(rowValue, timeColumn, 'markers', rowIndex),
        context + ' JS allocation timestamp',
      );
      if (localTime < 0) {
        throw new TypeError(context + ' JS allocation timestamp must not be negative.');
      }
      const className = payloadValue.className === undefined || payloadValue.className === ''
        ? '(class name not recorded)'
        : requiredString(payloadValue.className, context + ' JS allocation className');
      const typeName = payloadValue.typeName === undefined || payloadValue.typeName === ''
        ? '(type name not recorded)'
        : requiredString(payloadValue.typeName, context + ' JS allocation typeName');
      const coarseType = payloadValue.coarseType === undefined || payloadValue.coarseType === ''
        ? '(coarse type not recorded)'
        : requiredString(payloadValue.coarseType, context + ' JS allocation coarseType');
      const sizeBytes = safeInteger(payloadValue.size, context + ' JS allocation size');
      if (sizeBytes < 0) {
        throw new TypeError(context + ' JS allocation size must not be negative.');
      }
      if (typeof payloadValue.inNursery !== 'boolean') {
        throw new TypeError(context + ' JS allocation inNursery must be boolean.');
      }
      // A raw marker's name index is part of the Gecko table contract. Validate
      // it even though the payload discriminator, not the display name, admits
      // the allocation record.
      const nameIndex = safeInteger(
        rowCell(rowValue, nameColumn, 'markers', rowIndex),
        context + ' marker name index',
      );
      if (nameIndex < 0 || typeof stringTable[nameIndex] !== 'string') {
        throw new RangeError(context + ' marker ' + rowIndex + ' references an absent marker name.');
      }
      const stack = decodeAllocationStack(payloadValue, threadValue, context + ' marker ' + rowIndex);
      events.push({
        timestampMs: localTime + container.offsetMs,
        sizeBytes,
        className,
        typeName,
        coarseType,
        inNursery: payloadValue.inNursery,
        processName,
        threadName,
        pid,
        tid,
        stack,
      });
    });
  });
  return { events, recordCount };
}

type ScenarioEnvelopeDecode =
  | { readonly kind: 'admitted'; readonly envelope: Issue745FirefoxScenarioEnvelope }
  | { readonly kind: 'rejected'; readonly reason: string };

type MeasuredWindowDecode =
  | { readonly kind: 'admitted'; readonly windows: readonly GeckoWorkloadWindow[] }
  | { readonly kind: 'rejected'; readonly reasons: readonly string[] };

function findScenarioEnvelope(
  profile: GeckoProfileAnalysis,
  scenario: 'tree-expand-collapse',
): ScenarioEnvelopeDecode {
  const startName = 'scenario:' + scenario + ':start';
  const endName = 'scenario:' + scenario + ':end';
  const candidates: Array<{
    readonly thread: GeckoThreadAnalysis;
    readonly starts: number[];
    readonly ends: number[];
  }> = [];
  for (const thread of profile.threads) {
    const starts = thread.userTimingEntries
      .filter(entry => entry.entryType === 'mark' && entry.name === startName)
      .map(entry => entry.startTimeMs);
    const ends = thread.userTimingEntries
      .filter(entry => entry.entryType === 'mark' && entry.name === endName)
      .map(entry => entry.startTimeMs);
    if (starts.length > 0 || ends.length > 0) candidates.push({ thread, starts, ends });
  }
  if (candidates.length !== 1) {
    return {
      kind: 'rejected',
      reason:
        'Expected exactly one source thread for the scenario envelope ' +
        startName + '/' + endName + '; found ' + candidates.length + '.',
    };
  }
  const candidate = candidates[0];
  if (candidate === undefined) {
    return { kind: 'rejected', reason: 'Scenario envelope source-thread selection was empty.' };
  }
  if (candidate.starts.length !== 1 || candidate.ends.length !== 1) {
    return {
      kind: 'rejected',
      reason:
        'Scenario envelope requires exactly one start and one end mark; found ' +
        candidate.starts.length + ' start(s) and ' + candidate.ends.length + ' end(s).',
    };
  }
  if (candidate.thread.profileOffsetMs === null) {
    return {
      kind: 'rejected',
      reason: 'The scenario User Timing source thread has no root-profile clock alignment.',
    };
  }
  const startMs = candidate.starts[0];
  const endMs = candidate.ends[0];
  if (
    startMs === undefined || endMs === undefined ||
    !Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs
  ) {
    return { kind: 'rejected', reason: 'The scenario envelope is not a positive finite interval.' };
  }
  return {
    kind: 'admitted',
    envelope: {
      startMs: startMs + candidate.thread.profileOffsetMs,
      endMs: endMs + candidate.thread.profileOffsetMs,
      durationMs: endMs - startMs,
      sourceProcess: candidate.thread.processName ?? '(unknown process)',
      sourceThread: candidate.thread.threadName,
      sourcePid: candidate.thread.pid,
      sourceTid: candidate.thread.tid,
    },
  };
}

function validateMeasuredWindows(
  profile: GeckoProfileAnalysis,
  expectedRepetitionCount: number,
  envelope: Issue745FirefoxScenarioEnvelope | null,
): MeasuredWindowDecode {
  if (profile.workloadScopeStatus !== 'admitted') {
    return {
      kind: 'rejected',
      reasons: profile.workloadScopeProblems.length > 0
        ? profile.workloadScopeProblems
        : ['The Gecko decoder did not admit measured repetition windows.'],
    };
  }
  const windows = profile.workloadWindows
    .filter(window => window.scenario === 'tree-expand-collapse')
    .slice()
    .sort((left, right) => left.startMs - right.startMs);
  const reasons: string[] = [];
  if (windows.length !== expectedRepetitionCount) {
    reasons.push(
      'Expected ' + expectedRepetitionCount + ' measured repetition windows from the attested scenario summary; found ' +
      windows.length + '.',
    );
  }
  const sourceIdentities = new Set(windows.map(window => JSON.stringify([
    window.sourceProcessName,
    window.sourceThreadName,
    window.sourcePid,
    window.sourceTid,
  ])));
  if (sourceIdentities.size > 1) {
    reasons.push('Measured repetition windows do not share one source process/thread identity.');
  }
  let previousEnd = Number.NEGATIVE_INFINITY;
  for (let index = 0; index < windows.length; index += 1) {
    const window = windows[index];
    if (window === undefined) continue;
    const expectedName = 'sample-' + (index + 1);
    if (window.sampleName !== expectedName) {
      reasons.push(
        'Measured repetition window ' + index + ' must be ' + expectedName +
        '; found ' + window.sampleName + '.',
      );
    }
    if (
      !Number.isFinite(window.startMs) ||
      !Number.isFinite(window.endMs) ||
      window.endMs <= window.startMs
    ) {
      reasons.push(window.sampleName + ' has a non-positive or malformed root-relative interval.');
    }
    if (window.startMs < previousEnd) {
      reasons.push(window.sampleName + ' overlaps the preceding measured window.');
    }
    previousEnd = Math.max(previousEnd, window.endMs);
    if (envelope !== null && (
      window.startMs < envelope.startMs ||
      window.endMs > envelope.endMs
    )) {
      reasons.push(window.sampleName + ' lies outside the full scenario envelope.');
    }
  }
  return reasons.length > 0
    ? { kind: 'rejected', reasons: [...new Set(reasons)] }
    : { kind: 'admitted', windows };
}

function newThreadAggregate(event: AllocationEvent) {
  return {
    process: event.processName,
    thread: event.threadName,
    pid: event.pid,
    tid: event.tid,
    allocationRecords: 0,
    estimatedSampledBytes: 0,
  };
}

export function analyzeIssue745GeckoAllocations(
  value: unknown,
  expectedRepetitionCount: number,
  topN = 20,
  profileSource = '<local Issue #745 Gecko profile>',
): {
  readonly gecko: GeckoProfileAnalysis;
  readonly allocations: Issue745FirefoxAllocationAnalysis;
} {
  if (!Number.isSafeInteger(topN) || topN < 1) {
    throw new RangeError('topN must be a positive safe integer.');
  }
  if (!Number.isSafeInteger(expectedRepetitionCount) || expectedRepetitionCount < 1) {
    throw new RangeError('expectedRepetitionCount must be a positive safe integer.');
  }
  if (!isRecord(value)) {
    throw new TypeError('Issue #745 Gecko profile must be a top-level object.');
  }
  const meta = isRecord(value.meta) ? value.meta : null;
  if (meta === null) throw new TypeError('Issue #745 Gecko profile is missing meta.');
  const rootStartTimeMs = finiteNumber(meta.startTime, 'Gecko profile meta.startTime');
  const gecko = analyzeGeckoProfile(value, topN, profileSource, 'tree-expand-collapse');
  const envelopeDecode = findScenarioEnvelope(gecko, 'tree-expand-collapse');
  const envelope = envelopeDecode.kind === 'admitted' ? envelopeDecode.envelope : null;
  const measuredDecode = validateMeasuredWindows(gecko, expectedRepetitionCount, envelope);
  const measuredWindowStatus = measuredDecode.kind === 'admitted' ? 'admitted' : 'rejected';
  const measuredWindowProblems = measuredDecode.kind === 'rejected' ? measuredDecode.reasons : [];
  const measuredWindows = measuredDecode.kind === 'admitted' ? measuredDecode.windows : [];
  let scope: Issue745FirefoxAllocationScope;
  if (envelope !== null) {
    scope = { kind: 'full-scenario', envelope };
  } else if (measuredDecode.kind === 'admitted') {
    scope = {
      kind: 'measured-windows-only',
      expectedRepetitionCount,
      reason: envelopeDecode.kind === 'rejected'
        ? envelopeDecode.reason
        : 'The full scenario envelope was not uniquely admitted.',
    };
  } else {
    throw new TypeError(
      'No valid allocation scope: ' +
      (envelopeDecode.kind === 'rejected' ? envelopeDecode.reason : 'full scenario envelope unavailable') +
      '; measured-window admission failed: ' + measuredWindowProblems.join('; '),
    );
  }

  const containers = collectContainers(value, rootStartTimeMs);
  const allEvents: AllocationEvent[] = [];
  let declaredRecords = 0;
  for (const container of containers) {
    const decoded = readAllocationEvents(container);
    allEvents.push(...decoded.events);
    declaredRecords = checkedAdd(declaredRecords, decoded.recordCount, 'JS allocation marker count');
  }
  if (declaredRecords !== allEvents.length) {
    throw new TypeError('One or more JS allocation marker records were not decoded.');
  }
  if (allEvents.length === 0) {
    throw new TypeError('No JS allocation markers were found although jsallocations was enabled for this capture.');
  }

  const byClass = new Map<string, Aggregate>();
  const byType = new Map<string, Aggregate>();
  const byCoarseType = new Map<string, Aggregate>();
  const byStack = new Map<string, {
    readonly framesLeafToRoot: readonly string[] | null;
    sampleCount: number;
    estimatedSampledBytes: number;
  }>();
  const byScenarioOtherStack = new Map<string, {
    readonly framesLeafToRoot: readonly string[] | null;
    sampleCount: number;
    estimatedSampledBytes: number;
  }>();
  const byThread = new Map<string, ReturnType<typeof newThreadAggregate>>();
  const bySample = new Map<string, { allocationCount: number; estimatedSampledBytes: number }>();
  let allocationRecordsInScenario = 0;
  let estimatedSampledBytesInScenario = 0;
  let allocationRecordsInSelectedScope = 0;
  let estimatedSampledBytesInSelectedScope = 0;
  let allocationRecordsInMeasuredWindows = 0;
  let estimatedSampledBytesInMeasuredWindows = 0;
  let nurseryRecords = 0;
  let nurseryBytes = 0;
  let nonNurseryRecords = 0;
  let nonNurseryBytes = 0;
  let beforeScenario = 0;
  let afterScenario = 0;
  let bytesInProfile = 0;

  for (const event of allEvents) {
    bytesInProfile = checkedAdd(bytesInProfile, event.sizeBytes, 'Profile JS allocation byte weight');
    if (envelope !== null) {
      if (event.timestampMs < envelope.startMs) {
        beforeScenario += 1;
        continue;
      }
      if (event.timestampMs >= envelope.endMs) {
        afterScenario += 1;
        continue;
      }
      allocationRecordsInScenario += 1;
      estimatedSampledBytesInScenario = checkedAdd(
        estimatedSampledBytesInScenario,
        event.sizeBytes,
        'Scenario JS allocation byte weight',
      );
    }

    const matchingWindows = measuredWindowStatus === 'admitted'
      ? measuredWindows.filter(window =>
          event.timestampMs >= window.startMs && event.timestampMs < window.endMs,
        )
      : [];
    if (matchingWindows.length > 1) {
      throw new TypeError('A JS allocation record falls inside overlapping measured windows.');
    }
    const matchedWindow = matchingWindows[0];
    const inMeasuredWindow = matchedWindow !== undefined;
    if (matchedWindow !== undefined) {
      allocationRecordsInMeasuredWindows += 1;
      estimatedSampledBytesInMeasuredWindows = checkedAdd(
        estimatedSampledBytesInMeasuredWindows,
        event.sizeBytes,
        'Measured JS allocation byte weight',
      );
      const sampleAggregate = bySample.get(matchedWindow.sampleName) ?? {
        allocationCount: 0,
        estimatedSampledBytes: 0,
      };
      sampleAggregate.allocationCount += 1;
      sampleAggregate.estimatedSampledBytes = checkedAdd(
        sampleAggregate.estimatedSampledBytes,
        event.sizeBytes,
        'Measured sample allocation byte weight',
      );
      bySample.set(matchedWindow.sampleName, sampleAggregate);
    }

    const inSelectedScope = scope.kind === 'full-scenario'
      ? envelope !== null &&
        event.timestampMs >= envelope.startMs &&
        event.timestampMs < envelope.endMs
      : inMeasuredWindow;
    if (!inSelectedScope) continue;

    allocationRecordsInSelectedScope += 1;
    estimatedSampledBytesInSelectedScope = checkedAdd(
      estimatedSampledBytesInSelectedScope,
      event.sizeBytes,
      'Selected-scope JS allocation byte weight',
    );
    if (event.inNursery) {
      nurseryRecords += 1;
      nurseryBytes = checkedAdd(nurseryBytes, event.sizeBytes, 'Nursery allocation byte weight');
    } else {
      nonNurseryRecords += 1;
      nonNurseryBytes = checkedAdd(nonNurseryBytes, event.sizeBytes, 'Non-nursery allocation byte weight');
    }
    addAggregate(byClass, event.className, event.sizeBytes);
    addAggregate(byType, event.typeName, event.sizeBytes);
    addAggregate(byCoarseType, event.coarseType, event.sizeBytes);
    const stackKey = JSON.stringify(event.stack);
    const stackAggregate = byStack.get(stackKey) ?? {
      framesLeafToRoot: event.stack,
      sampleCount: 0,
      estimatedSampledBytes: 0,
    };
    stackAggregate.sampleCount += 1;
    stackAggregate.estimatedSampledBytes = checkedAdd(
      stackAggregate.estimatedSampledBytes,
      event.sizeBytes,
      'Allocation stack byte weight',
    );
    byStack.set(stackKey, stackAggregate);

    const threadKey = JSON.stringify([event.processName, event.threadName, event.pid, event.tid]);
    const threadAggregate = byThread.get(threadKey) ?? newThreadAggregate(event);
    threadAggregate.allocationRecords += 1;
    threadAggregate.estimatedSampledBytes = checkedAdd(
      threadAggregate.estimatedSampledBytes,
      event.sizeBytes,
      'Allocation thread byte weight',
    );
    byThread.set(threadKey, threadAggregate);

    if (
      scope.kind === 'full-scenario' &&
      measuredWindowStatus === 'admitted' &&
      !inMeasuredWindow
    ) {
      const scenarioOtherStack = byScenarioOtherStack.get(stackKey) ?? {
        framesLeafToRoot: event.stack,
        sampleCount: 0,
        estimatedSampledBytes: 0,
      };
      scenarioOtherStack.sampleCount += 1;
      scenarioOtherStack.estimatedSampledBytes = checkedAdd(
        scenarioOtherStack.estimatedSampledBytes,
        event.sizeBytes,
        'Scenario non-measured allocation byte weight',
      );
      byScenarioOtherStack.set(stackKey, scenarioOtherStack);
    }
  }

  const measuredAvailable = measuredWindowStatus === 'admitted';
  const perSample = measuredAvailable
    ? measuredWindows.map(window => {
        const aggregate = bySample.get(window.sampleName);
        return {
          sampleName: window.sampleName,
          startMs: window.startMs,
          endMs: window.endMs,
          durationMs: window.endMs - window.startMs,
          allocationCount: aggregate?.allocationCount ?? 0,
          estimatedSampledBytes: aggregate?.estimatedSampledBytes ?? 0,
        };
      })
    : [];

  const problems: string[] = [];
  if (declaredRecords === 0) problems.push('No JS allocation records were present.');
  if (problems.length > 0) {
    throw new TypeError(problems.join(' '));
  }
  const limitations = [
    'The JS allocation feature emits statistical byte weights. Summed values are estimated sampled allocation bytes, not exact totals of all JavaScript allocations.',
    'These records describe allocations and captured stacks; they do not record frees or object lifetimes and cannot identify which allocated objects remain alive.',
    'inNursery is the nursery classification at allocation time. It does not establish whether an object survived a nursery collection.',
    scope.kind === 'full-scenario'
      ? 'Allocation classes, types, stacks, and nursery classification cover the full scenario envelope, including fixture setup, warmups, measured repetitions, and scenario teardown.'
      : 'The full scenario envelope is unavailable. Allocation classes, types, stacks, and nursery classification include only the attested, independently admitted measured repetition windows; setup, warmups, and teardown are not inferred or included.',
    measuredAvailable
      ? 'Per-repetition allocation totals are derived from all expected, independently admitted Gecko User Timing sample windows.'
      : 'Per-repetition allocation totals are unavailable because the expected sample-window contract was not admitted.',
    'Allocation records from every profiled process are included when their process clock can be aligned to the root profile clock. Process and thread totals must remain distinct.',
    'about:memory retained-heap snapshots are reported separately; they are not derived from allocation sample weights.',
  ];

  return {
    gecko,
    allocations: {
      status: 'admitted',
      problems,
      scope,
      measuredWindowStatus,
      measuredWindowProblems,
      measuredWindows: perSample,
      allocationRecordsInProfile: allEvents.length,
      allocationRecordsInScenario: envelope === null ? null : allocationRecordsInScenario,
      allocationRecordsInSelectedScope,
      allocationRecordsInMeasuredWindows: measuredAvailable ? allocationRecordsInMeasuredWindows : null,
      allocationRecordsInScenarioOutsideMeasuredWindows:
        envelope !== null && measuredAvailable
          ? allocationRecordsInScenario - allocationRecordsInMeasuredWindows
          : null,
      allocationRecordsBeforeScenario: envelope === null ? null : beforeScenario,
      allocationRecordsAfterScenario: envelope === null ? null : afterScenario,
      estimatedSampledBytesInProfile: bytesInProfile,
      estimatedSampledBytesInScenario: envelope === null ? null : estimatedSampledBytesInScenario,
      estimatedSampledBytesInSelectedScope,
      estimatedSampledBytesInMeasuredWindows: measuredAvailable ? estimatedSampledBytesInMeasuredWindows : null,
      estimatedSampledBytesInScenarioOutsideMeasuredWindows:
        envelope !== null && measuredAvailable
          ? estimatedSampledBytesInScenario - estimatedSampledBytesInMeasuredWindows
          : null,
      nursery: {
        allocationRecords: nurseryRecords,
        estimatedSampledBytes: nurseryBytes,
      },
      nonNursery: {
        allocationRecords: nonNurseryRecords,
        estimatedSampledBytes: nonNurseryBytes,
      },
      byClass: sortedBreakdowns(byClass, topN),
      byType: sortedBreakdowns(byType, topN),
      byCoarseType: sortedBreakdowns(byCoarseType, topN),
      byThread: [...byThread.values()]
        .sort((left, right) =>
          right.estimatedSampledBytes - left.estimatedSampledBytes ||
          right.allocationRecords - left.allocationRecords ||
          left.process.localeCompare(right.process) ||
          left.thread.localeCompare(right.thread),
        )
        .slice(0, topN),
      topStacks: sortedStackBreakdowns(byStack, topN),
      topScenarioOtherStacks: scope.kind === 'full-scenario' && measuredAvailable
        ? sortedStackBreakdowns(byScenarioOtherStack, topN)
        : [],
      limitations,
    },
  };
}

interface AboutMemoryNode {
  readonly lineIndex: number;
  readonly depth: number;
  readonly bytes: number;
  readonly percent: string;
  readonly label: string;
}

const MEMORY_SIZE_PATTERN = /([0-9]+(?:\.[0-9]+)?)\s*(bytes?|B|KiB|MiB|GiB|KB|MB|GB)\s+\(([^)]*)\)\s+(?:--|──)\s+(.+)\s*$/iu;

function sizeToBytes(value: number, unitValue: string): number {
  const unit = unitValue.toLowerCase();
  const multiplier = unit === 'b' || unit === 'byte' || unit === 'bytes'
    ? 1
    : unit === 'kib' || unit === 'kb'
      ? 1024
      : unit === 'mib' || unit === 'mb'
        ? 1024 ** 2
        : unit === 'gib' || unit === 'gb'
          ? 1024 ** 3
          : null;
  if (multiplier === null) {
    throw new TypeError('Unsupported about:memory size unit: ' + unitValue);
  }
  const bytes = Math.round(value * multiplier);
  if (!Number.isSafeInteger(bytes) || bytes < 0) {
    throw new RangeError('about:memory byte value is outside the safe integer range.');
  }
  return bytes;
}

function parseAboutMemoryNodes(reportText: string): readonly AboutMemoryNode[] {
  const nodes: AboutMemoryNode[] = [];
  reportText.split(/\r?\n/u).forEach((line, lineIndex) => {
    const match = MEMORY_SIZE_PATTERN.exec(line);
    if (match === null) return;
    const value = Number(match[1]);
    const unit = match[2];
    const percent = match[3];
    const label = match[4];
    if (
      !Number.isFinite(value) || unit === undefined ||
      percent === undefined || label === undefined
    ) return;
    const prefix = line.slice(0, match.index);
    const depth = (prefix.match(/[│├└]/gu) ?? []).length;
    nodes.push({
      lineIndex,
      depth,
      bytes: sizeToBytes(value, unit),
      percent,
      label: label.trim(),
    });
  });
  return nodes;
}

function safeMemoryLabel(label: string, appOrigin: string): string {
  return label
    .replaceAll('top(' + appOrigin, 'top(app origin)')
    .replace(/https?:\/\/\S+/gu, '[URL]')
    .replace(/\s+/gu, ' ')
    .trim();
}

function analyzeAboutMemorySnapshot(
  value: unknown,
  expectedPhase: 'baseline' | 'post-scenario',
  expectedOrigin: string,
  topN: number,
): AboutMemorySnapshotAnalysis {
  if (!isRecord(value)) throw new TypeError('about:memory ' + expectedPhase + ' report must be an object.');
  if (value.phase !== expectedPhase) {
    throw new TypeError('about:memory snapshot phase mismatch: expected ' + expectedPhase + '.');
  }
  const measuredAt = requiredString(value.measuredAt, 'about:memory measuredAt');
  if (!Number.isFinite(Date.parse(measuredAt))) {
    throw new TypeError('about:memory measuredAt must be a valid timestamp.');
  }
  const appOrigin = requiredString(value.appOrigin, 'about:memory appOrigin');
  let normalizedOrigin: string;
  try {
    normalizedOrigin = new URL(appOrigin).origin;
  } catch {
    throw new TypeError('about:memory appOrigin must be a valid absolute URL origin.');
  }
  if (normalizedOrigin !== expectedOrigin || appOrigin !== expectedOrigin) {
    throw new TypeError('about:memory appOrigin does not match the capture isolation audit origin.');
  }
  const reportText = requiredString(value.reportText, 'about:memory reportText');
  if (
    !reportText.includes('explicit') ||
    !reportText.includes('window-objects') ||
    !reportText.includes(appOrigin)
  ) {
    throw new TypeError('about:memory report lacks explicit, window-objects, or the app origin witness.');
  }
  const nodes = parseAboutMemoryNodes(reportText);
  const explicitRootIndexes = nodes
    .map((node, index) => ({ node, index }))
    .filter(({ node }) => node.depth === 0 && node.label === 'explicit')
    .map(({ index }) => index);
  if (explicitRootIndexes.length === 0) {
    throw new TypeError('about:memory report has no parseable explicit process root.');
  }

  const appTopNodes: AboutMemorySnapshotAnalysis['appTopNodes'][number][] = [];
  let explicitBytes = 0;
  let windowObjectsBytes = 0;
  let windowObjectsTreeCount = 0;
  for (const [treeOffset, rootIndex] of explicitRootIndexes.entries()) {
    const root = nodes[rootIndex];
    if (root === undefined) {
      throw new RangeError('about:memory explicit root index is inconsistent.');
    }
    const rootEnd = explicitRootIndexes[treeOffset + 1] ?? nodes.length;
    const windowObjects = nodes
      .map((node, index) => ({ node, index }))
      .filter(({ node, index }) =>
        index > rootIndex &&
        index < rootEnd &&
        node.depth > root.depth &&
        node.label.startsWith('window-objects'),
      );
    explicitBytes = checkedAdd(explicitBytes, root.bytes, 'about:memory explicit bytes');
    for (const { node: windowNode, index: windowIndex } of windowObjects) {
      windowObjectsTreeCount += 1;
      windowObjectsBytes = checkedAdd(
        windowObjectsBytes,
        windowNode.bytes,
        'about:memory window-objects bytes',
      );
      const windowEnd = nodes.findIndex((candidate, index) =>
        index > windowIndex && index < rootEnd && candidate.depth <= windowNode.depth,
      );
      const subtreeEnd = windowEnd === -1 ? rootEnd : windowEnd;
      for (let index = windowIndex + 1; index < subtreeEnd; index += 1) {
        const node = nodes[index];
        if (node === undefined || !node.label.includes('top(' + appOrigin)) continue;
        const descendants: AboutMemoryNode[] = [];
        for (let cursor = index + 1; cursor < subtreeEnd; cursor += 1) {
          const child = nodes[cursor];
          if (child === undefined || child.depth <= node.depth) break;
          descendants.push(child);
        }
        appTopNodes.push({
          processTreeIndex: treeOffset + 1,
          label: safeMemoryLabel(node.label, appOrigin),
          bytes: node.bytes,
          percent: node.percent,
          largestDescendants: descendants
            .slice()
            .sort((left, right) => right.bytes - left.bytes || left.label.localeCompare(right.label))
            .slice(0, topN)
            .map(child => ({
              label: safeMemoryLabel(child.label, appOrigin),
              bytes: child.bytes,
              depth: child.depth - node.depth,
            })),
        });
      }
    }
  }
  if (windowObjectsTreeCount === 0) {
    throw new TypeError('about:memory report has no window-objects subtree under an explicit process root.');
  }
  if (appTopNodes.length === 0) {
    throw new TypeError('about:memory report has no top(app origin) descendant under any explicit/window-objects process tree.');
  }
  const appTopBytes = appTopNodes.reduce(
    (sum, node) => checkedAdd(sum, node.bytes, 'about:memory app-origin subtree size'),
    0,
  );
  return {
    phase: expectedPhase,
    measuredAt,
    appOrigin,
    explicitTreeCount: explicitRootIndexes.length,
    windowObjectsTreeCount,
    explicitBytes,
    windowObjectsBytes,
    appTopBytes,
    appTopNodeCount: appTopNodes.length,
    appTopNodes,
  };
}

export function analyzeIssue745FirefoxMemory(
  memoryEvidence: unknown,
  expectedOrigin: string,
  topN = 20,
): Issue745FirefoxMemoryAnalysis {
  if (!isRecord(memoryEvidence) || !isRecord(memoryEvidence.retainedHeap)) {
    throw new TypeError('Issue #745 Firefox memory sidecar is missing retainedHeap.');
  }
  const retained = memoryEvidence.retainedHeap;
  if (retained.kind !== 'firefox-about-memory-report-after-global-heap-minimization') {
    throw new TypeError('Issue #745 retainedHeap evidence has an unexpected kind.');
  }
  const baseline = analyzeAboutMemorySnapshot(retained.baseline, 'baseline', expectedOrigin, topN);
  const postScenario = analyzeAboutMemorySnapshot(retained.postScenario, 'post-scenario', expectedOrigin, topN);
  return {
    baseline,
    postScenario,
    deltaBytes: {
      explicit: postScenario.explicitBytes - baseline.explicitBytes,
      windowObjects: postScenario.windowObjectsBytes - baseline.windowObjectsBytes,
      appTop: postScenario.appTopBytes - baseline.appTopBytes,
    },
    limitations: [
      'Both snapshots were taken after the capture driver completed global heap minimization. Their difference is a retained-memory observation under that operation, not proof of a leak.',
      'The about:memory text values are formatted MB values (binary MiB scale) and rounded for display; their converted byte figures and deltas inherit that display quantization.',
      'The app-origin value is the sum of matching top(app origin) subtrees in the explicit memory tree. Descendant rows are explanatory children and must not be added to their inclusive parents.',
      'The report contains more process memory and page URLs than are exported here. This summary excludes the raw report text and unrelated URL-labelled tree branches.',
      'about:memory reports are a different evidence surface from Gecko JS allocation samples; do not subtract sampled allocation weights from retained bytes.',
    ],
  };
}

export function validateIssue745FirefoxCaptureAttestation(
  memoryValue: unknown,
  auditValue: unknown,
  profilePath: string,
  memoryPath: string,
  profileBytes: number,
  memoryBytes: number,
): Issue745FirefoxCaptureAttestation {
  if (!isRecord(memoryValue) || !isRecord(auditValue)) {
    throw new TypeError('Issue #745 memory and isolation sidecars must be JSON objects.');
  }
  if (
    memoryValue.schemaVersion !== 1 ||
    memoryValue.benchmark !== 'issue-745-allocation-retention' ||
    memoryValue.browser !== 'firefox' ||
    memoryValue.scenario !== 'tree-expand-collapse'
  ) {
    throw new TypeError('Memory sidecar does not satisfy the Issue #745 Firefox capture identity.');
  }
  if (
    auditValue.schemaVersion !== 6 ||
    auditValue.benchmark !== 'issue-734-browser-isolation' ||
    auditValue.browser !== 'firefox' ||
    auditValue.scenario !== 'tree-expand-collapse'
  ) {
    throw new TypeError('Isolation audit does not satisfy the admitted Firefox capture schema.');
  }
  if (
    auditValue.valid !== true ||
    auditValue.scenarioCompleted !== true ||
    auditValue.scenarioSummaryAvailable !== true ||
    auditValue.auditInstalled !== true ||
    auditValue.persistentStorageClearedBeforeBootstrap !== true ||
    auditValue.syntheticIdentity !== 'local_user (in-memory API stub only)' ||
    auditValue.realBackendRequests !== 0 ||
    auditValue.failure !== null ||
    auditValue.isolationFailure !== null ||
    auditValue.scenarioFailure !== null
  ) {
    throw new TypeError('Firefox isolation audit does not attest a complete isolated SPA workload.');
  }
  if (
    !Array.isArray(auditValue.requests) ||
    auditValue.requests.some(request => !isRecord(request) || request.disposition !== 'stubbed')
  ) {
    throw new TypeError('Firefox isolation audit contains a missing or non-stubbed API request.');
  }
  if (
    !Array.isArray(auditValue.externalReadsRefused) ||
    auditValue.externalReadsRefused.length !== 0
  ) {
    throw new TypeError('Firefox isolation audit contains refused external HTTP reads.');
  }
  if (
    !Array.isArray(auditValue.webSockets) ||
    auditValue.webSockets.some(socket => !isRecord(socket) || socket.disposition !== 'forwarded-app-hmr')
  ) {
    throw new TypeError('Firefox isolation audit contains a malformed or unexpected WebSocket.');
  }
  const auditProfile = isRecord(auditValue.profile) ? auditValue.profile : null;
  const auditMemory = isRecord(auditValue.memoryProfile) ? auditValue.memoryProfile : null;
  const privileged = isRecord(memoryValue.privilegedPageAccess)
    ? memoryValue.privilegedPageAccess
    : null;
  const allocation = isRecord(memoryValue.allocation) ? memoryValue.allocation : null;
  const scope = isRecord(memoryValue.scope) ? memoryValue.scope : null;
  if (
    auditProfile === null ||
    auditProfile.exists !== true ||
    auditProfile.jsonObjectParsed !== true ||
    auditProfile.writtenAtBrowserShutdown !== true ||
    auditProfile.path !== profilePath ||
    auditProfile.bytes !== profileBytes
  ) {
    throw new TypeError('Firefox isolation audit does not attest the supplied raw profile file.');
  }
  if (
    auditMemory === null ||
    auditMemory.enabled !== true ||
    auditMemory.written !== true ||
    auditMemory.remoteAgentConnected !== true ||
    auditMemory.path !== memoryPath ||
    auditMemory.bytes !== memoryBytes
  ) {
    throw new TypeError('Firefox isolation audit does not attest the supplied memory sidecar.');
  }
  if (
    privileged === null ||
    privileged.enabled !== true ||
    privileged.protocol !== 'webdriver-bidi-remote-agent' ||
    privileged.bindAddress !== '127.0.0.1' ||
    privileged.sessionConnected !== true ||
    privileged.environmentVariable !== 'MOZ_REMOTE_ALLOW_SYSTEM_ACCESS'
  ) {
    throw new TypeError('Memory sidecar does not attest the same-process loopback Remote Agent session.');
  }
  if (
    allocation === null ||
    allocation.kind !== 'gecko-js-allocation-samples' ||
    allocation.feature !== 'default,jsallocations' ||
    allocation.profilePath !== profilePath ||
    allocation.samplingWeightUnit !== 'bytes'
  ) {
    throw new TypeError('Memory sidecar does not declare the expected Gecko JS allocation source.');
  }
  const allocationWindow = Array.isArray(scope?.allocationProfileWindow)
    ? scope.allocationProfileWindow
    : [];
  if (
    scope?.kind !== 'scenario-run' ||
    allocationWindow.length !== 2 ||
    allocationWindow[0] !== 'scenario:tree-expand-collapse:start' ||
    allocationWindow[1] !== 'scenario:tree-expand-collapse:end'
  ) {
    throw new TypeError('Memory sidecar does not declare the scenario User Timing allocation window.');
  }
  const scenarioSummary = isRecord(auditValue.scenarioSummary) ? auditValue.scenarioSummary : null;
  if (scenarioSummary === null || scenarioSummary.scenario !== 'tree-expand-collapse') {
    throw new TypeError('Firefox isolation audit does not contain the tree-expand-collapse scenario summary.');
  }
  const expectedRepetitionCount = safeInteger(
    scenarioSummary.repetitionCount,
    'Firefox isolation scenarioSummary.repetitionCount',
  );
  if (expectedRepetitionCount < 1) {
    throw new TypeError('Firefox isolation scenarioSummary.repetitionCount must be positive.');
  }
  const browserVersion = requiredString(auditValue.browserVersion, 'Firefox browserVersion');
  const appOrigin = requiredString(auditValue.appOrigin, 'Firefox isolation appOrigin');
  const normalizedOrigin = new URL(appOrigin).origin;
  if (normalizedOrigin !== appOrigin) {
    throw new TypeError('Firefox isolation appOrigin must be a canonical origin.');
  }
  return {
    browser: 'firefox',
    browserVersion,
    scenario: 'tree-expand-collapse',
    expectedRepetitionCount,
    generatedAt: requiredString(auditValue.generatedAt, 'Firefox isolation generatedAt'),
    appOrigin,
    apiRequestCount: (auditValue.requests as readonly unknown[]).length,
    externalReadRefusalCount: (auditValue.externalReadsRefused as readonly unknown[]).length,
    webSocketCount: (auditValue.webSockets as readonly unknown[]).length,
    profileBytes,
    memorySidecarBytes: memoryBytes,
    remoteAgent: {
      protocol: 'webdriver-bidi-remote-agent',
      bindAddress: '127.0.0.1',
      connected: true,
      privilegedSystemAccess: true,
    },
  };
}

export function summarizeIssue745FirefoxCapture(
  profileValue: unknown,
  memoryValue: unknown,
  auditValue: unknown,
  topN = 20,
): {
  readonly attestation: Issue745FirefoxCaptureAttestation;
  readonly profile: {
    readonly version: number | null;
    readonly product: string | null;
    readonly platform: string | null;
    readonly intervalMs: number | null;
    readonly profileContainerCount: number;
    readonly threadCount: number;
    readonly sampleCount: number;
    readonly markerCount: number;
    readonly userTimingCount: number;
    readonly measuredWindowStatus: GeckoProfileAnalysis['workloadScopeStatus'];
    readonly measuredWindowProblems: readonly string[];
    readonly measuredWindows: readonly GeckoWorkloadWindow[];
    readonly gcByThread: readonly {
      readonly process: string | null;
      readonly thread: string;
      readonly pid: number | null;
      readonly tid: number | null;
      readonly sampleCount: number;
      readonly gcCategories: GeckoThreadAnalysis['categorySamples'];
      readonly gcMarkerCandidates: GeckoThreadAnalysis['gcMarkerCandidates'];
      readonly measuredWindows: readonly {
        readonly sampleName: string;
        readonly gcMarkerCounts: GeckoThreadAnalysis['workloadWindows'][number]['gcMarkerCounts'];
        readonly gcMarkerIntervals: GeckoThreadAnalysis['workloadWindows'][number]['gcMarkerIntervals'];
      }[];
    }[];
  };
  readonly allocations: Issue745FirefoxAllocationAnalysis;
  readonly retainedMemory: Issue745FirefoxMemoryAnalysis;
  readonly limitations: readonly string[];
} {
  if (!isRecord(memoryValue) || !isRecord(auditValue)) {
    throw new TypeError('Issue #745 sidecars must be JSON objects.');
  }
  const memoryAllocation = isRecord(memoryValue.allocation) ? memoryValue.allocation : {};
  const auditProfile = isRecord(auditValue.profile) ? auditValue.profile : {};
  const auditMemory = isRecord(auditValue.memoryProfile) ? auditValue.memoryProfile : {};
  const attestation = validateIssue745FirefoxCaptureAttestation(
    memoryValue,
    auditValue,
    requiredString(memoryAllocation.profilePath, 'Memory sidecar allocation.profilePath'),
    requiredString(auditMemory.path, 'Isolation audit memoryProfile.path'),
    safeInteger(auditProfile.bytes, 'Isolation audit profile.bytes'),
    safeInteger(auditMemory.bytes, 'Isolation audit memoryProfile.bytes'),
  );
  const allocationResult = analyzeIssue745GeckoAllocations(
    profileValue,
    attestation.expectedRepetitionCount,
    topN,
  );
  const retainedMemory = analyzeIssue745FirefoxMemory(memoryValue, attestation.appOrigin, topN);
  const gecko = allocationResult.gecko;
  return {
    attestation,
    profile: {
      version: gecko.profileVersion,
      product: gecko.product,
      platform: gecko.platform,
      intervalMs: gecko.intervalMs,
      profileContainerCount: gecko.profileContainerCount,
      threadCount: gecko.threadCount,
      sampleCount: gecko.sampleCount,
      markerCount: gecko.markerCount,
      userTimingCount: gecko.userTimingCount,
      measuredWindowStatus: gecko.workloadScopeStatus,
      measuredWindowProblems: gecko.workloadScopeProblems,
      measuredWindows: gecko.workloadWindows,
      gcByThread: gecko.threads
        .filter(thread =>
          thread.categorySamples.some(category => /gc|cycle.?collector/iu.test(category.category)) ||
          thread.gcMarkerCandidates.length > 0 ||
          thread.workloadWindows.some(window =>
            window.gcMarkerCounts.length > 0 || window.gcMarkerIntervals.length > 0,
          ),
        )
        .map(thread => ({
          process: thread.processName,
          thread: thread.threadName,
          pid: thread.pid,
          tid: thread.tid,
          sampleCount: thread.sampleCount,
          gcCategories: thread.categorySamples.filter(category =>
            /gc|cycle.?collector/iu.test(category.category),
          ),
          gcMarkerCandidates: thread.gcMarkerCandidates,
          measuredWindows: thread.workloadWindows.map(window => ({
            sampleName: window.window.sampleName,
            gcMarkerCounts: window.gcMarkerCounts,
            gcMarkerIntervals: window.gcMarkerIntervals,
          })),
        })),
    },
    allocations: allocationResult.allocations,
    retainedMemory,
    limitations: [
      'The Gecko parser uses the local Firefox profile data as emitted at browser shutdown. This generated report intentionally excludes the raw profile and raw about:memory report text.',
      'Allocation byte weights, sampled CPU stacks, GC marker spans, and about:memory explicit-tree snapshots are distinct measurements with different semantics. They are not arithmetically interchangeable.',
      ...allocationResult.allocations.limitations,
      ...retainedMemory.limitations,
      'GC marker duration totals sum individual matched marker intervals. Nested or overlapping marker families are not a unique blocked-time union and must not be added together.',
    ],
  };
}
