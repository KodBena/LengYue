/**
 * tools/issue-734-attribution/analysis.ts
 *
 * Pure, version-tolerant analysis primitives for issue #734 Chrome traces,
 * raw Gecko profiles, and workload witness comparisons. This module reports
 * observations; it does not infer a browser winner or convert missing evidence
 * into zero-valued measurements.
 *
 * License: Public Domain (The Unlicense)
 */

import { errorToMessage } from '../../src/lib/error-message.ts';

type JsonRecord = Record<string, unknown>;

interface GeckoTable {
  readonly name: string;
  readonly schema: JsonRecord;
  readonly rows: readonly unknown[];
}

type GeckoTableColumn =
  | { readonly kind: 'required'; readonly table: string; readonly field: string; readonly index: number }
  | { readonly kind: 'optional'; readonly table: string; readonly field: string; readonly index: number };

type GeckoMarkerTiming =
  | { readonly kind: 'legacy'; readonly timestampMs: number }
  | { readonly kind: 'instant'; readonly timestampMs: number }
  | { readonly kind: 'interval'; readonly startTimeMs: number; readonly endTimeMs: number }
  | { readonly kind: 'interval-start'; readonly startTimeMs: number }
  | { readonly kind: 'interval-end'; readonly endTimeMs: number };

type GeckoMarkerTableSchema =
  | {
      readonly kind: 'legacy-time';
      readonly name: GeckoTableColumn;
      readonly time: GeckoTableColumn;
      readonly category: GeckoTableColumn | null;
      readonly data: GeckoTableColumn | null;
    }
  | {
      readonly kind: 'phased';
      readonly name: GeckoTableColumn;
      readonly startTime: GeckoTableColumn;
      readonly endTime: GeckoTableColumn;
      readonly phase: GeckoTableColumn;
      readonly category: GeckoTableColumn;
      readonly data: GeckoTableColumn;
    };

interface CompactDistribution {
  readonly sampleCount: number;
  readonly median: number;
  readonly p90: number;
}

/** Physical X11 output identity, independent of browser and page emulation. */
interface HostDisplayOutputWitness {
  readonly name: string;
  readonly geometry: string;
}

interface HostDisplayWitness {
  readonly kind: 'x11-host-display';
  readonly display: string;
  readonly framebuffer: {
    readonly width: number;
    readonly height: number;
  };
  readonly connectedOutputs: readonly HostDisplayOutputWitness[];
}

/** Browser Screen API observation; retained for diagnosis, not workload identity. */
interface BrowserScreenObservation {
  readonly width: number;
  readonly height: number;
}

/** Playwright page viewport, which is an explicit workload input. */
interface PageViewportWitness {
  readonly width: number;
  readonly height: number;
}

/** Window and Screen API observations from one browser page. */
interface PagePresentationObservation {
  readonly visibilityState: 'visible';
  readonly outerWindow: {
    readonly width: number;
    readonly height: number;
  };
  readonly browserScreen: BrowserScreenObservation;
}

interface WorkloadEnvironmentSignature extends JsonRecord {
  readonly browserMode: 'headed' | 'headless';
  readonly hostDisplay: HostDisplayWitness | null;
  readonly platform: string;
  readonly hardwareConcurrency: number;
  readonly viewport: PageViewportWitness;
  readonly deviceScaleFactor: number;
}

export interface TimedAutorepeatSampleEvidence {
  readonly sampleIndex: number;
  readonly deliveredKeydownCount: number;
  readonly claimedKeydownCount: number;
  readonly navigationHandlerInvocationCount: number;
  readonly actualNavigationSteps: number;
  readonly coalescedKeydownCount: number;
  readonly coalescingRatio: number;
  readonly interArrivalMs: CompactDistribution;
  readonly dispatchDurationMs: CompactDistribution;
  readonly scheduleLatenessMs: CompactDistribution | null;
}

export interface SyntheticTimedAutorepeatEvidence {
  readonly kind: 'synthetic-timed-autorepeat';
  readonly graphStructuralChecksum: string;
  readonly platform: string;
  readonly hardwareConcurrency: number;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly deviceScaleFactor: number;
  readonly initialDelayMs: number;
  readonly requestedRepeatHz: number;
  readonly requestedIntervalMs: number;
  readonly requestedKeydownsPerSample: number;
  readonly mainlineNodeCount: number;
  readonly withinBrowserSamplesEquivalent: boolean;
  readonly samples: readonly TimedAutorepeatSampleEvidence[];
  readonly actualNavigationSteps: Distribution;
  readonly navigationHandlerInvocations: Distribution;
  readonly coalescingRatio: Distribution;
  readonly interArrivalMedianMs: Distribution;
  readonly dispatchDurationMedianMs: Distribution;
  readonly scheduleLatenessMedianMs: Distribution | null;
}

export type TimedAutorepeatEvidenceResult =
  | { readonly kind: 'admitted'; readonly evidence: SyntheticTimedAutorepeatEvidence }
  | { readonly kind: 'rejected'; readonly reasons: readonly string[] };

export interface TreePresentationScreenRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface TreePresentationLayoutWitness {
  readonly visibleNodeCount: number;
  readonly visibleEdgeCount: number;
  readonly layoutChecksum: string;
}

export interface TreePresentationViewportWitness {
  readonly orientation: 'vertical' | 'horizontal';
  readonly cellSizePx: number;
  readonly pathNodeCount: number;
  readonly treeLayoutWitness: TreePresentationLayoutWitness;
  readonly cursorPathIndex: number;
  readonly targetPathIndex: number;
  readonly visibleMainlinePathIndices: readonly number[];
  readonly visibleMainlineLineCount: number;
  readonly targetCursorCenterVisible: boolean;
  readonly intersectingMainlinePathIndices: readonly number[];
  readonly partiallyVisibleMainlinePathIndices: readonly number[];
  readonly fullyVisibleMainlinePathIndices: readonly number[];
  readonly viewport: {
    readonly scrollport: TreePresentationScreenRect;
    readonly visibleClip: TreePresentationScreenRect;
    readonly clientWidthPx: number;
    readonly clientHeightPx: number;
    readonly scrollWidthPx: number;
    readonly scrollHeightPx: number;
    readonly scrollLeftPx: number;
    readonly scrollTopPx: number;
  };
}

export interface TreePresentationMilestoneEvidence {
  readonly kind: 'fixed-mainline-cursor';
  readonly command: 'nav.goTo';
  readonly targetPathIndex: number;
  readonly pathNodeCount: number;
  readonly commandDispatchMs: number;
  readonly vueFlushMs: number;
  readonly twoFrameSettleMs: number;
  readonly elapsedMs: number;
  readonly viewportWitness: TreePresentationViewportWitness;
}

export type TreePresentationMilestoneEvidenceResult =
  | { readonly kind: 'admitted'; readonly evidence: TreePresentationMilestoneEvidence }
  | { readonly kind: 'rejected'; readonly reasons: readonly string[] };

export interface Distribution {
  readonly sampleCount: number;
  readonly min: number | null;
  readonly median: number | null;
  readonly p90: number | null;
  readonly max: number | null;
}

/** A duration distribution with the sum of its individual samples (not an interval union). */
export interface DurationDistribution extends Distribution {
  readonly totalMs: number;
}

export interface GeckoFrameCount {
  readonly location: string;
  readonly samples: number;
  readonly estimatedSampledMs: number | null;
}

/** One observed Gecko stack, ordered from the sampled leaf frame to the root. */
export interface GeckoCallStackCount {
  readonly framesLeafToRoot: readonly string[];
  readonly samples: number;
  readonly estimatedSampledMs: number | null;
}

export interface GeckoMarkerCount {
  readonly name: string;
  readonly count: number;
}

export interface GeckoCategorySamples {
  readonly category: string;
  readonly subcategory: string | null;
  readonly samples: number;
  readonly estimatedSampledMs: number | null;
}

export interface GeckoGcMarkerInterval {
  readonly name: string;
  readonly category: string | null;
  readonly matchedIntervals: number;
  readonly durationMs: Distribution;
  readonly unmatchedStartCount: number;
  readonly unmatchedEndCount: number;
}

export interface GeckoUserTimingEntry {
  readonly name: string;
  readonly entryType: 'mark' | 'measure';
  readonly startTimeMs: number;
  readonly durationMs: number | null;
}

export interface GeckoWorkloadWindow {
  readonly scenario: 'keyboard-autorepeat' | 'tree-expand-collapse';
  readonly sampleName: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly clockDomain: 'gecko-root-relative-ms';
  readonly sourceProcessName: string;
  readonly sourceThreadName: string;
  readonly sourcePid: number | null;
  readonly sourceTid: number | null;
}

export interface GeckoScopedGcMarkerCount {
  readonly name: string;
  readonly category: string | null;
  readonly phase: 'legacy-instant' | 'legacy-start' | 'legacy-end' | 'instant' | 'interval-contained' | 'interval-overlap' | 'interval-start' | 'interval-end';
  readonly count: number;
}

export interface GeckoScopedGcMarkerInterval {
  readonly name: string;
  readonly category: string | null;
  /** Completed marker intervals intersecting this workload window. */
  readonly matchedIntervalCount: number;
  /** Intervals wholly contained in the workload window. */
  readonly containedIntervalCount: number;
  /** Intervals clipped at one or both workload-window boundaries. */
  readonly boundaryClippedIntervalCount: number;
  /** Per-interval duration after clipping; totalMs sums intervals and is not their wall-time union. */
  readonly clippedDurationMs: DurationDistribution;
}

export interface GeckoThreadWorkloadWindowAnalysis {
  readonly window: GeckoWorkloadWindow;
  readonly sampleCount: number;
  /** Nominal Gecko sample-interval estimate, not exact function execution time. */
  readonly estimatedSampledMs: number | null;
  readonly topSelfFrames: readonly GeckoFrameCount[];
  readonly topInclusiveFrames: readonly GeckoFrameCount[];
  readonly topCallStacks: readonly GeckoCallStackCount[];
  readonly categorySamples: readonly GeckoCategorySamples[];
  readonly gcMarkerCounts: readonly GeckoScopedGcMarkerCount[];
  readonly gcMarkerIntervals: readonly GeckoScopedGcMarkerInterval[];
}

export interface GeckoThreadAnalysis {
  readonly profilePath: string;
  /** Child-process profile start relative to the root process profile, in milliseconds. */
  readonly profileOffsetMs: number | null;
  readonly workloadWindows: readonly GeckoThreadWorkloadWindowAnalysis[];
  readonly processName: string | null;
  readonly processType: string | null;
  readonly threadName: string;
  readonly pid: number | null;
  readonly tid: number | null;
  readonly sampleCount: number;
  readonly sampledWindowMs: number | null;
  readonly sampleWeightsAvailable: boolean;
  readonly eventDelayAvailable: boolean;
  readonly eventDelayMs: Distribution;
  readonly categorySamplesAvailable: boolean;
  readonly categorySamples: readonly GeckoCategorySamples[];
  readonly topSelfFrames: readonly GeckoFrameCount[];
  readonly topInclusiveFrames: readonly GeckoFrameCount[];
  readonly markerCount: number;
  readonly markerNames: readonly GeckoMarkerCount[];
  readonly userTimingCount: number;
  readonly userTimingNames: readonly GeckoMarkerCount[];
  readonly userTimingEntries: readonly GeckoUserTimingEntry[];
  readonly gcMarkerCandidates: readonly GeckoMarkerCount[];
  readonly gcMarkerIntervals: readonly GeckoGcMarkerInterval[];
}

export interface GeckoProfileAnalysis {
  readonly schemaVersion: 1;
  readonly kind: 'gecko-profile-analysis';
  readonly workloadScopeStatus: 'admitted' | 'rejected' | 'not-applicable';
  readonly workloadScopeProblems: readonly string[];
  readonly workloadWindows: readonly GeckoWorkloadWindow[];
  readonly profileVersion: number | null;
  readonly product: string | null;
  readonly platform: string | null;
  readonly oscpu: string | null;
  readonly intervalMs: number | null;
  readonly profileContainerCount: number;
  readonly threadCount: number;
  readonly sampleCount: number;
  readonly markerCount: number;
  readonly userTimingCount: number;
  readonly measuredPhaseMs: Readonly<Record<string, Distribution>>;
  readonly gcMarkerCandidateCount: number;
  readonly gcCategorySamplesAvailable: boolean;
  readonly gcCategorySampleCount: number | null;
  readonly gcCategoryEstimatedSampledMs: number | null;
  readonly threads: readonly GeckoThreadAnalysis[];
  readonly limitations: readonly string[];
}

interface GeckoSampleObservation {
  readonly localTimestampMs: number;
  readonly callPath: readonly string[];
  readonly category: { readonly category: string; readonly subcategory: string | null } | null;
  readonly weightMs: number | null;
}

interface GeckoRawGcMarkerObservation {
  readonly name: string;
  readonly category: string | null;
  readonly timing: GeckoMarkerTiming;
  readonly legacyInterval: 'start' | 'end' | null;
}

interface GeckoRawGcMarkerIntervalObservation {
  readonly name: string;
  readonly category: string | null;
  readonly startTimeMs: number;
  readonly endTimeMs: number;
}

interface GeckoThreadAnalysisInternal extends GeckoThreadAnalysis {
  readonly sampleObservations: readonly GeckoSampleObservation[];
  readonly gcMarkerObservations: readonly GeckoRawGcMarkerObservation[];
  readonly gcMarkerIntervalObservations: readonly GeckoRawGcMarkerIntervalObservation[];
  readonly firstSampleTimestampMs: number | null;
  readonly lastSampleTimestampMs: number | null;
}

type GeckoWorkloadScenario = 'keyboard-autorepeat' | 'tree-expand-collapse';

type GeckoWorkloadWindowDecode =
  | { readonly kind: 'not-applicable'; readonly windows: readonly []; readonly reasons: readonly [] }
  | { readonly kind: 'admitted'; readonly windows: readonly GeckoWorkloadWindow[]; readonly reasons: readonly [] }
  | { readonly kind: 'rejected'; readonly windows: readonly []; readonly reasons: readonly string[] };
export interface ChromiumGcCollectorAnalysis {
  readonly pid: number | null;
  readonly name: 'MajorGC' | 'MinorGC' | 'GCEvent';
  readonly eventCount: number;
  readonly durationMs: DurationDistribution;
  readonly usedHeapSizeBeforeBytes: Distribution;
  readonly usedHeapSizeAfterBytes: Distribution;
}

export interface ChromiumGcPhaseAnalysis {
  readonly pid: number | null;
  readonly name: string;
  readonly eventCount: number;
  readonly durationMs: Distribution;
}

export interface ChromiumGcWorkloadWindowAnalysis {
  readonly window: ChromiumTraceWorkloadWindow;
  readonly collectorEvents: readonly ChromiumGcCollectorAnalysis[];
  readonly phaseEvents: readonly ChromiumGcPhaseAnalysis[];
}

export interface ChromiumMemoryProcessCounters {
  readonly pid: number | null;
  readonly sampleCount: number;
  readonly jsHeapUsedBytes: Distribution;
  readonly domNodes: Distribution;
  readonly jsEventListeners: Distribution;
  readonly documents: Distribution;
  readonly firstToLastHeapDeltaBytes: number | null;
  readonly peakHeapUsedBytes: number | null;
}

export interface ChromiumMemoryCounters {
  readonly sampleCount: number;
  readonly processes: readonly ChromiumMemoryProcessCounters[];
}

export interface ChromiumTraceAnalysis {
  readonly schemaVersion: 1;
  readonly kind: 'chromium-trace-analysis';
  readonly eventCount: number;
  readonly scenario: 'keyboard-autorepeat' | 'tree-expand-collapse';
  readonly summary: JsonRecord | null;
  readonly scenarioMarkNames: readonly string[];
  readonly scenarioWindowAvailable: boolean;
  readonly workloadWindows: readonly ChromiumTraceWorkloadWindow[];
  readonly workloadWindowStatus: 'admitted' | 'rejected';
  readonly workloadWindowProblems: readonly string[];
  readonly v8WorkloadScopeStatus: 'admitted' | 'rejected' | 'not-applicable';
  readonly measuredPhaseMs: Readonly<Record<string, Distribution>>;
  readonly frames: Distribution;
  readonly overBudgetFrames60Hz: number;
  readonly overBudgetFrames2x: number;
  readonly longTaskCount: number;
  readonly longTaskTotalMs: number;
  readonly vueRenderCount: number;
  readonly vuePatchCount: number;
  readonly memoryCountersAvailable: boolean;
  readonly memoryCounters: ChromiumMemoryCounters;
  readonly gcCollectorEventsObserved: boolean;
  readonly gcCollectorEvents: readonly ChromiumGcCollectorAnalysis[];
  readonly gcPhaseEventsObserved: boolean;
  readonly gcPhaseEvents: readonly ChromiumGcPhaseAnalysis[];
  readonly gcWorkloadWindows: readonly ChromiumGcWorkloadWindowAnalysis[];
  readonly v8CpuProfiles: readonly V8CpuProfileAnalysis[];
  readonly limitations: readonly string[];
}

export interface V8CpuFrameCount {
  readonly functionName: string;
  readonly url: string;
  readonly lineNumber: number | null;
  readonly columnNumber: number | null;
  readonly sampleCount: number;
  /** Statistical share of the measured workload window, not per-call execution time. */
  readonly estimatedSelfMs: number | null;
  /** Statistical inclusive share; parent and child values are intentionally non-additive. */
  readonly estimatedInclusiveMs: number | null;
}

/** Profile-provided frame identity; source coordinates are retained as emitted. */
export interface V8CpuCallStackFrame {
  readonly functionName: string;
  readonly url: string;
  readonly scriptId: string | null;
  /** V8 CPUProfile CallFrame coordinates are zero-based. */
  readonly lineNumberZeroBased: number | null;
  /** V8 CPUProfile CallFrame coordinates are zero-based. */
  readonly columnNumberZeroBased: number | null;
}

/** One observed V8 stack, ordered from the sampled leaf frame to the root. */
export interface V8CpuCallStackCount {
  readonly framesLeafToRoot: readonly V8CpuCallStackFrame[];
  readonly sampleCount: number;
  readonly estimatedSampledMs: number | null;
}

export interface ChromiumTraceWorkloadWindow {
  readonly sampleName: string;
  readonly startUs: number;
  readonly endUs: number;
  readonly clockDomain: 'chromium-trace-us';
}

export interface V8CpuProfileWindowAnalysis {
  readonly window: ChromiumTraceWorkloadWindow;
  readonly sampleCount: number;
  /** Independent User Timing duration for this workload interval. */
  readonly workloadWindowDurationMs: number;
  /** Equal-sample weight: workloadWindowDurationMs / sampleCount. */
  readonly sampleWeightMs: number | null;
  readonly samplingMethod: 'equal-sample-share';
  readonly topFunctions: readonly V8CpuFrameCount[];
  readonly topCallStacks: readonly V8CpuCallStackCount[];
}

export interface V8CpuProfileAnalysis {
  readonly pid: number | null;
  /** TID from the Profile anchor event; ProfileChunk events may be on another thread. */
  readonly tid: number | null;
  readonly profileId: string;
  readonly profileStartTraceTimeUs: number | null;
  readonly sampleCount: number;
  /** Signed deltas are retained; this count is diagnostic, not an admission failure. */
  readonly negativeTimeDeltaCount: number;
  /** Reconstructed sample timestamps that regress relative to the preceding sample. */
  readonly sampleTimestampRegressionCount: number;
  readonly topFunctions: readonly V8CpuFrameCount[];
  readonly topCallStacks: readonly V8CpuCallStackCount[];
  readonly workloadScopeStatus: 'admitted' | 'rejected';
  readonly workloadScopeProblems: readonly string[];
  readonly workloadWindows: readonly V8CpuProfileWindowAnalysis[];
}

export type WorkloadWitnessValue =
  | { readonly kind: 'missing' }
  | { readonly kind: 'present'; readonly value: unknown };

export interface WorkloadWitnessDifference {
  readonly browser: string;
  readonly capture: string;
  readonly referenceCapture: string;
  readonly path: string;
  readonly reference: WorkloadWitnessValue;
  readonly observed: WorkloadWitnessValue;
}

export interface WorkloadComparison {
  readonly scenario: 'keyboard-autorepeat' | 'tree-expand-collapse';
  readonly comparable: boolean;
  readonly reasons: readonly string[];
  readonly captureCount: number;
  readonly browserNames: readonly string[];
  readonly graphStructuralChecksum: string | null;
  readonly referenceWorkload: JsonRecord | null;
  readonly differences: readonly WorkloadWitnessDifference[];
}

const FRAME_BUDGET_60HZ_MS = 1000 / 60;
const FRAME_BUDGET_2X_MS = 2 * FRAME_BUDGET_60HZ_MS;
const GC_MARKER_PATTERN = /\bgc\b|\bgc(?=[A-Z])|garbage.?collect|cycle.?collector/iu;

export function isJsonRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * A browser capture whose isolation boundary and structured SPA workload
 * evidence have both been admitted. Native profiler parsing is intentionally
 * independent and is not part of this type.
 */
export interface AdmittedSpaCapture extends JsonRecord {
  readonly sidecarStatus: 'admitted';
  readonly scenarioEvidenceStatus: 'admitted';
  readonly scenarioSummary: JsonRecord;
}

/** Translate the untrusted analyzer record into an admitted SPA evidence boundary. */
export function isAdmittedSpaCapture(value: unknown): value is AdmittedSpaCapture {
  return isJsonRecord(value) &&
    value.sidecarStatus === 'admitted' &&
    value.scenarioEvidenceStatus === 'admitted' &&
    isJsonRecord(value.scenarioSummary);
}

/**
 * Bind profiler/capture context to a raw SPA User Timing summary before
 * workload validation. browserMode and X11/window witnesses are authored by
 * the capture driver in the sidecar, not by the in-page scenario itself.
 */
export function bindScenarioSummaryToCapture(
  summaryValue: unknown,
  sidecarValue: unknown,
): JsonRecord | null {
  if (!isJsonRecord(summaryValue)) return null;
  if (!isJsonRecord(sidecarValue)) return { ...summaryValue };

  const bound: JsonRecord = { ...summaryValue };
  const browserMode = stringValue(sidecarValue.browserMode);
  if (browserMode !== null) bound.browserMode = browserMode;

  if (isJsonRecord(sidecarValue.x11Display)) {
    bound.x11Display = sidecarValue.x11Display;
  }
  if (isJsonRecord(sidecarValue.pagePresentation)) {
    bound.pagePresentation = sidecarValue.pagePresentation;
  }
  return bound;
}

export function describeIssue734Failure(value: unknown): string {
  if (typeof value === 'string') return value;
  if (isJsonRecord(value)) {
    const kind = stringValue(value.kind);
    const message = stringValue(value.message);
    const errorName = stringValue(value.errorName);
    const detail = [kind, message, errorName].filter(part => part !== null).join(': ');
    return detail.length > 0
      ? detail
      : JSON.stringify(value) ?? 'unserializable failure payload';
  }
  if (value === null || value === undefined) return 'no failure detail';
  return String(value);
}

function asArray(value: unknown): readonly unknown[] | null {
  return Array.isArray(value) ? value : null;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function integer(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : null;
}

function stringValue(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function schemaColumn(table: GeckoTable, field: string): GeckoTableColumn {
  const index = integer(table.schema[field]);
  if (index === null || index < 0) {
    throw new TypeError(
      `Gecko profile ${table.name} table schema has no valid required "${field}" column.`,
    );
  }
  return { kind: 'required', table: table.name, field, index };
}

function tableData(value: unknown, name: string): GeckoTable {
  if (!isJsonRecord(value) || !isJsonRecord(value.schema)) {
    throw new TypeError(`Gecko profile ${name} table is missing its schema.`);
  }
  const rows = asArray(value.data);
  if (rows === null) {
    throw new TypeError(`Gecko profile ${name} table is missing its data array.`);
  }
  return { name, schema: value.schema, rows };
}

function optionalSchemaColumn(table: GeckoTable, field: string): GeckoTableColumn | null {
  const value = table.schema[field];
  if (value === undefined || value === null) return null;
  const index = integer(value);
  if (index === null || index < 0) {
    throw new TypeError(
      `Gecko profile ${table.name} table schema has an invalid optional "${field}" column.`,
    );
  }
  return { kind: 'optional', table: table.name, field, index };
}

/**
 * Gecko marker table version 20 introduced phase-discriminated start/end
 * timestamps. Older profiles use a single time column. The profile version
 * selects the contract; the schema indices select the physical cells.
 */
function geckoMarkerTableSchema(
  table: GeckoTable,
  profileVersion: number | null,
): GeckoMarkerTableSchema {
  const hasPhase = Object.hasOwn(table.schema, 'phase');
  let selected: GeckoMarkerTableSchema;
  if (profileVersion !== null && profileVersion >= 20) {
    selected = {
      kind: 'phased',
      name: schemaColumn(table, 'name'),
      startTime: schemaColumn(table, 'startTime'),
      endTime: schemaColumn(table, 'endTime'),
      phase: schemaColumn(table, 'phase'),
      category: schemaColumn(table, 'category'),
      data: schemaColumn(table, 'data'),
    };
  } else if (profileVersion !== null && profileVersion < 20) {
    if (hasPhase) {
      throw new TypeError(
        `Gecko profile v${profileVersion} markers table exposes a phase column, which is not valid for the legacy time-column contract.`,
      );
    }
    selected = {
      kind: 'legacy-time',
      name: schemaColumn(table, 'name'),
      time: schemaColumn(table, 'time'),
      category: optionalSchemaColumn(table, 'category'),
      data: optionalSchemaColumn(table, 'data'),
    };
  } else if (hasPhase) {
    selected = {
      kind: 'phased',
      name: schemaColumn(table, 'name'),
      startTime: schemaColumn(table, 'startTime'),
      endTime: schemaColumn(table, 'endTime'),
      phase: schemaColumn(table, 'phase'),
      category: schemaColumn(table, 'category'),
      data: schemaColumn(table, 'data'),
    };
  } else {
    selected = {
      kind: 'legacy-time',
      name: schemaColumn(table, 'name'),
      time: schemaColumn(table, 'time'),
      category: optionalSchemaColumn(table, 'category'),
      data: optionalSchemaColumn(table, 'data'),
    };
  }

  const columns: GeckoTableColumn[] = selected.kind === 'phased'
    ? [selected.name, selected.startTime, selected.endTime, selected.phase, selected.category, selected.data]
    : [selected.name, selected.time, ...(selected.category === null ? [] : [selected.category]), ...(selected.data === null ? [] : [selected.data])];
  const fieldByIndex = new Map<number, string>();
  for (const column of columns) {
    const previousField = fieldByIndex.get(column.index);
    if (previousField !== undefined) {
      throw new TypeError(
        `Gecko profile ${table.name} table schema maps "${previousField}" and "${column.field}" to the same column ${column.index}.`,
      );
    }
    fieldByIndex.set(column.index, column.field);
  }
  return selected;
}

function tableCell(
  rowValue: unknown,
  column: GeckoTableColumn,
  rowIndex: number | null,
): unknown {
  const row = asArray(rowValue);
  const rowLabel = rowIndex === null ? 'row with unknown index' : `row ${rowIndex}`;
  if (row === null) {
    throw new TypeError(
      `Gecko profile ${column.table} ${rowLabel} is not an array for schema field "${column.field}" (column ${column.index}).`,
    );
  }
  // Match Firefox Profiler's raw-table normalization: absent row cells map
  // to null. Requiredness is enforced by the consumer of the field value,
  // while optional per-sample values remain absent rather than becoming zero.
  return column.index in row ? row[column.index] : null;
}

function percentile(sorted: readonly number[], fraction: number): number | null {
  if (sorted.length === 0) return null;
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)] ?? null;
}

export function summarizeNumbers(values: readonly number[]): Distribution {
  const finite = values.filter(Number.isFinite).sort((left, right) => left - right);
  return {
    sampleCount: finite.length,
    min: finite[0] ?? null,
    median: percentile(finite, 0.5),
    p90: percentile(finite, 0.9),
    max: finite[finite.length - 1] ?? null,
  };
}

export function summarizeDurationMs(values: readonly number[]): DurationDistribution {
  const finite = values.filter(Number.isFinite);
  const totalMs = finite.reduce((total, duration) => total + duration, 0);
  if (!Number.isFinite(totalMs)) {
    throw new RangeError('Duration sample total exceeds the finite numeric range.');
  }
  return { ...summarizeNumbers(finite), totalMs };
}

function mapCounts(counts: Map<string, number>, limit: number): GeckoMarkerCount[] {
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name))
    .slice(0, limit);
}

function collectProfileContainers(root: JsonRecord): readonly {
  readonly path: string;
  readonly profile: JsonRecord;
}[] {
  const containers: Array<{ path: string; profile: JsonRecord }> = [];
  const visit = (profile: JsonRecord, path: string): void => {
    containers.push({ path, profile });
    const children = asArray(profile.processes);
    if (children === null) return;
    children.forEach((child, index) => {
      if (isJsonRecord(child)) visit(child, `${path}.processes[${index}]`);
    });
  };
  visit(root, 'root');
  return containers;
}

function analyzeGeckoThread(
  threadValue: unknown,
  profile: JsonRecord,
  profilePath: string,
  profileOffsetMs: number | null,
  topN: number,
): GeckoThreadAnalysisInternal {
  if (!isJsonRecord(threadValue)) {
    throw new TypeError(`Gecko profile thread at ${profilePath} is not an object.`);
  }
  const samples = tableData(threadValue.samples, 'samples');
  const frames = tableData(threadValue.frameTable, 'frameTable');
  const stacks = tableData(threadValue.stackTable, 'stackTable');
  const markers = tableData(threadValue.markers, 'markers');
  const stringTable = asArray(threadValue.stringTable);
  if (stringTable === null) {
    throw new TypeError(`Gecko profile thread at ${profilePath} has no stringTable.`);
  }

  const sampleStackColumn = schemaColumn(samples, 'stack');
  const sampleTimeColumn = optionalSchemaColumn(samples, 'time');
  const rawSampleTimeDeltasColumn = optionalSchemaColumn(samples, 'timeDeltas');
  const sampleTimeDeltasColumn = sampleTimeColumn === null
    ? rawSampleTimeDeltasColumn
    : null;
  if (sampleTimeColumn === null && sampleTimeDeltasColumn === null) {
    throw new TypeError('Gecko samples table must provide either time or timeDeltas.');
  }
  const sampleDelayColumn = optionalSchemaColumn(samples, 'eventDelay');
  const frameLocationColumn = schemaColumn(frames, 'location');
  const profileMeta = isJsonRecord(profile.meta) ? profile.meta : {};
  const intervalMs = finiteNumber(profileMeta.interval);
  const frameCategoryColumn = optionalSchemaColumn(frames, 'category');
  const frameSubcategoryColumn = optionalSchemaColumn(frames, 'subcategory');
  const categories = asArray(profileMeta.categories);
  const stackFrameColumn = schemaColumn(stacks, 'frame');
  const stackPrefixColumn = schemaColumn(stacks, 'prefix');
  const sampleTimes: number[] = [];
  const eventDelays: number[] = [];
  const sampleObservations: GeckoSampleObservation[] = [];
  const gcMarkerObservations: GeckoRawGcMarkerObservation[] = [];
  const gcMarkerIntervalObservations: GeckoRawGcMarkerIntervalObservation[] = [];
  const selfCounts = new Map<string, number>();
  const inclusiveCounts = new Map<string, number>();
  const selfSampledMs = new Map<string, number>();
  const inclusiveSampledMs = new Map<string, number>();
  const categorySampleCounts = new Map<string, {
    readonly category: string;
    readonly subcategory: string | null;
    samples: number;
    sampledMs: number;
  }>();
  let completeSampleWeights = true;
  let stackedSampleCount = 0;
  let accumulatedSampleTime = 0;
  let lastSampleTime: number | null = null;
  const frameCache = new Map<number, string>();
  const stackCache = new Map<number, readonly string[]>();

  const readFrameLocation = (frameIndex: number): string => {
    const cached = frameCache.get(frameIndex);
    if (cached !== undefined) return cached;
    const frameRow = frames.rows[frameIndex];
    if (frameRow === undefined) {
      throw new RangeError(`Gecko stack references absent frame index ${frameIndex}.`);
    }
    const locationIndex = integer(tableCell(frameRow, frameLocationColumn, frameIndex));
    if (locationIndex === null || locationIndex < 0) {
      throw new TypeError(`Gecko frame ${frameIndex} has an invalid location string index.`);
    }
    const location = stringValue(stringTable[locationIndex]);
    if (location === null) {
      throw new RangeError(`Gecko frame ${frameIndex} references absent string index ${locationIndex}.`);
    }
    frameCache.set(frameIndex, location);
    return location;
  };

  const readStack = (stackIndex: number): readonly string[] => {
    const cached = stackCache.get(stackIndex);
    if (cached !== undefined) return cached;
    const path: string[] = [];
    const visited = new Set<number>();
    let cursor: number | null = stackIndex;
    while (cursor !== null) {
      if (visited.has(cursor)) {
        throw new TypeError(`Gecko stack table contains a prefix cycle at index ${cursor}.`);
      }
      visited.add(cursor);
      const row = stacks.rows[cursor];
      if (row === undefined) {
        throw new RangeError(`Gecko sample references absent stack index ${cursor}.`);
      }
      const frameIndex = integer(tableCell(row, stackFrameColumn, cursor));
      if (frameIndex === null || frameIndex < 0) {
        throw new TypeError(`Gecko stack ${cursor} has an invalid frame index.`);
      }
      path.push(readFrameLocation(frameIndex));
      const prefix = tableCell(row, stackPrefixColumn, cursor);
      if (prefix === null) cursor = null;
      else {
        const parsedPrefix = integer(prefix);
        if (parsedPrefix === null || parsedPrefix < 0) {
          throw new TypeError(`Gecko stack ${cursor} has an invalid prefix index.`);
        }
        cursor = parsedPrefix;
      }
    }
    stackCache.set(stackIndex, path);
    return path;
  };

  for (const [sampleIndex, sampleRow] of samples.rows.entries()) {
    if (sampleTimeColumn !== null) {
      const sampleTime = finiteNumber(tableCell(sampleRow, sampleTimeColumn, sampleIndex));
      if (sampleTime === null) {
        throw new TypeError(`Gecko sample ${sampleIndex} has an invalid timestamp.`);
      }
      if (lastSampleTime !== null && sampleTime < lastSampleTime) {
        throw new TypeError(`Gecko sample ${sampleIndex} timestamp moved backwards.`);
      }
      lastSampleTime = sampleTime;
      sampleTimes.push(sampleTime);
    } else if (sampleTimeDeltasColumn !== null) {
      const sampleDelta = finiteNumber(tableCell(sampleRow, sampleTimeDeltasColumn, sampleIndex));
      if (sampleDelta === null || sampleDelta < 0) {
        throw new TypeError(`Gecko sample ${sampleIndex} has an invalid timestamp delta.`);
      }
      accumulatedSampleTime += sampleDelta;
      if (lastSampleTime !== null && accumulatedSampleTime < lastSampleTime) {
        throw new TypeError(`Gecko sample ${sampleIndex} timestamp delta moved backwards.`);
      }
      lastSampleTime = accumulatedSampleTime;
      sampleTimes.push(accumulatedSampleTime);
    }
    if (sampleDelayColumn !== null) {
      const delay = finiteNumber(tableCell(sampleRow, sampleDelayColumn, sampleIndex));
      if (delay !== null && delay >= 0) eventDelays.push(delay);
    }
    const stackValue = tableCell(sampleRow, sampleStackColumn, sampleIndex);
    if (stackValue === null) continue;
    const stackIndex = integer(stackValue);
    if (stackIndex === null || stackIndex < 0) {
      throw new TypeError(`Gecko sample ${sampleIndex} has an invalid stack index.`);
    }
    const callPath = readStack(stackIndex);
    const sampleTimestampMs = sampleTimes[sampleIndex];
    if (sampleTimestampMs === undefined) {
      throw new TypeError('Gecko sample ' + sampleIndex + ' has no reconstructed timestamp.');
    }
    let sampleCategory: GeckoSampleObservation['category'] = null;
    stackedSampleCount += 1;
    const sampleWeightMs = intervalMs;
    if (sampleWeightMs === null) completeSampleWeights = false;

    if (
      frameCategoryColumn !== null &&
      categories !== null
    ) {
      const stackRow = stacks.rows[stackIndex];
      if (stackRow === undefined) {
        throw new RangeError(`Gecko sample references absent stack index ${stackIndex}.`);
      }
      const leafFrameIndex = integer(tableCell(stackRow, stackFrameColumn, stackIndex));
      if (leafFrameIndex === null || leafFrameIndex < 0) {
        throw new TypeError(`Gecko stack ${stackIndex} has an invalid leaf frame index.`);
      }
      const leafFrame = frames.rows[leafFrameIndex];
      if (leafFrame === undefined) {
        throw new RangeError(`Gecko stack references absent leaf frame index ${leafFrameIndex}.`);
      }
      const rawCategoryIndex = tableCell(leafFrame, frameCategoryColumn, leafFrameIndex);
      const categoryIndex = rawCategoryIndex === null
        ? null
        : integer(rawCategoryIndex);
      if (rawCategoryIndex !== null && (categoryIndex === null || categoryIndex < 0)) {
        throw new TypeError(`Gecko frame ${leafFrameIndex} has an invalid category index.`);
      }
      if (categoryIndex !== null) {
        const categoryRecord = categories[categoryIndex];
        if (!isJsonRecord(categoryRecord) || typeof categoryRecord.name !== 'string') {
          throw new RangeError(`Gecko frame ${leafFrameIndex} references absent category index ${categoryIndex}.`);
        }
        let subcategoryName: string | null = null;
        if (frameSubcategoryColumn !== null) {
          const rawSubcategoryIndex = tableCell(leafFrame, frameSubcategoryColumn, leafFrameIndex);
          const subcategoryIndex = rawSubcategoryIndex === null
            ? null
            : integer(rawSubcategoryIndex);
          if (
            rawSubcategoryIndex !== null &&
            (subcategoryIndex === null || subcategoryIndex < 0)
          ) {
            throw new TypeError(`Gecko frame ${leafFrameIndex} has an invalid subcategory index.`);
          }
          if (subcategoryIndex !== null) {
            const subcategories = asArray(categoryRecord.subcategories);
            const parsedSubcategory = subcategories === null
              ? null
              : stringValue(subcategories[subcategoryIndex]);
            if (parsedSubcategory === null) {
              throw new RangeError(
                `Gecko frame ${leafFrameIndex} references absent subcategory index ${subcategoryIndex}.`,
              );
            }
            subcategoryName = parsedSubcategory;
          }
        }
        const categoryName = stringValue(categoryRecord.name);
        if (categoryName === null) {
          throw new TypeError('Gecko category ' + categoryIndex + ' has no name.');
        }
        sampleCategory = { category: categoryName, subcategory: subcategoryName };
        const key = JSON.stringify([categoryName, subcategoryName]);
        const summary = categorySampleCounts.get(key) ?? {
          category: categoryName,
          subcategory: subcategoryName,
          samples: 0,
          sampledMs: 0,
        };
        summary.samples += 1;
        if (sampleWeightMs !== null) summary.sampledMs += sampleWeightMs;
        categorySampleCounts.set(key, summary);
      }
    }

    sampleObservations.push({
      localTimestampMs: sampleTimestampMs,
      callPath,
      category: sampleCategory,
      weightMs: sampleWeightMs,
    });
    const self = callPath[0];
    if (self !== undefined) {
      selfCounts.set(self, (selfCounts.get(self) ?? 0) + 1);
      if (sampleWeightMs !== null) {
        selfSampledMs.set(self, (selfSampledMs.get(self) ?? 0) + sampleWeightMs);
      }
    }
    // Count each stack frame, including recursive occurrences of the same
    // location; a Set would collapse recursion and undercount inclusive cost.
    for (const location of callPath) {
      inclusiveCounts.set(location, (inclusiveCounts.get(location) ?? 0) + 1);
      if (sampleWeightMs !== null) {
        inclusiveSampledMs.set(location, (inclusiveSampledMs.get(location) ?? 0) + sampleWeightMs);
      }
    }
  }

  const markerContext = `${profilePath} process "${
    stringValue(threadValue.processName) ?? stringValue(profileMeta.processName) ?? '(unknown process)'
  }" thread "${stringValue(threadValue.name) ?? '(unnamed thread)'}" (pid ${
    integer(threadValue.pid) ?? 'unknown'
  }, tid ${integer(threadValue.tid) ?? 'unknown'})`;
  let markerSchema: GeckoMarkerTableSchema;
  try {
    markerSchema = geckoMarkerTableSchema(markers, integer(profileMeta.version));
  } catch (error) {
    const detail = errorToMessage(error);
    throw new TypeError(`Gecko profile ${markerContext}: ${detail}`);
  }
  const markerNameColumn = markerSchema.name;
  const markerDataColumn = markerSchema.data;
  const markerCounts = new Map<string, number>();
  const userTimingCounts = new Map<string, number>();
  const userTimingEntries: GeckoUserTimingEntry[] = [];
  const gcCounts = new Map<string, number>();
  const gcIntervalGroups = new Map<string, {
    readonly name: string;
    readonly category: string | null;
    readonly starts: number[];
    readonly durations: number[];
    unmatchedEndCount: number;
  }>();
  // Firefox pairs phase-2/phase-3 markers by marker name (LIFO), not by
  // category. Keep the start category only to account for unmatched starts.
  const gcOpenStartsByName = new Map<string, Array<{
    readonly startTimeMs: number;
    readonly startGroupKey: string;
  }>>();
  const getGcIntervalGroup = (name: string, category: string | null) => {
    const key = JSON.stringify([name, category]);
    const existing = gcIntervalGroups.get(key);
    if (existing !== undefined) return { key, group: existing };
    const group = {
      name,
      category,
      starts: [],
      durations: [],
      unmatchedEndCount: 0,
    };
    gcIntervalGroups.set(key, group);
    return { key, group };
  };

  const markerFieldFailure = (
    rowIndex: number,
    field: string,
    column: GeckoTableColumn | null,
    reason: string,
  ): never => {
    const columnDescription = column === null ? 'no schema column' : `column ${column.index}`;
    throw new TypeError(
      `Gecko profile ${markerContext} markers row ${rowIndex} field "${field}" (${columnDescription}) ${reason}.`,
    );
  };
  const readMarkerCell = (
    row: unknown,
    column: GeckoTableColumn,
    rowIndex: number,
  ): unknown => {
    try {
      return tableCell(row, column, rowIndex);
    } catch (error) {
      const detail = errorToMessage(error);
      throw new TypeError(`Gecko profile ${markerContext}: ${detail}`);
    }
  };
  const readMarkerTimestamp = (
    row: unknown,
    rowIndex: number,
    field: string,
    column: GeckoTableColumn,
  ): number => {
    const value = finiteNumber(readMarkerCell(row, column, rowIndex));
    if (value === null || value < 0) {
      return markerFieldFailure(rowIndex, field, column, 'must contain a finite non-negative timestamp');
    }
    return value;
  };
  const readMarkerCategory = (
    row: unknown,
    rowIndex: number,
    column: GeckoTableColumn,
    categoryTable: readonly unknown[] | null,
  ): string => {
    const categoryIndex = integer(readMarkerCell(row, column, rowIndex));
    if (categoryIndex === null || categoryIndex < 0) {
      return markerFieldFailure(rowIndex, 'category', column, 'must contain a non-negative category index');
    }
    const categoryValue = categoryTable?.[categoryIndex];
    if (!isJsonRecord(categoryValue)) {
      return markerFieldFailure(rowIndex, 'category', column, `references absent category index ${categoryIndex}`);
    }
    const categoryName = stringValue(categoryValue.name);
    if (categoryName === null) {
      return markerFieldFailure(rowIndex, 'category', column, `category index ${categoryIndex} has no string name`);
    }
    return categoryName;
  };

  const readPhasedMarkerTiming = (
    row: unknown,
    rowIndex: number,
    schema: Extract<GeckoMarkerTableSchema, { readonly kind: 'phased' }>,
  ): GeckoMarkerTiming => {
    const rawPhase = integer(readMarkerCell(row, schema.phase, rowIndex));
    const phase = rawPhase ?? markerFieldFailure(
      rowIndex,
      'phase',
      schema.phase,
      'must contain an integer phase',
    );
    switch (phase) {
      case 0:
        return {
          kind: 'instant',
          timestampMs: readMarkerTimestamp(row, rowIndex, 'startTime', schema.startTime),
        };
      case 1: {
        const startTimeMs = readMarkerTimestamp(row, rowIndex, 'startTime', schema.startTime);
        const endTimeMs = readMarkerTimestamp(row, rowIndex, 'endTime', schema.endTime);
        if (endTimeMs < startTimeMs) {
          return markerFieldFailure(
            rowIndex,
            'endTime',
            schema.endTime,
            `precedes startTime ${startTimeMs}`,
          );
        }
        return { kind: 'interval', startTimeMs, endTimeMs };
      }
      case 2:
        return {
          kind: 'interval-start',
          startTimeMs: readMarkerTimestamp(row, rowIndex, 'startTime', schema.startTime),
        };
      case 3:
        return {
          kind: 'interval-end',
          endTimeMs: readMarkerTimestamp(row, rowIndex, 'endTime', schema.endTime),
        };
      default:
        return markerFieldFailure(
          rowIndex,
          'phase',
          schema.phase,
          `has unsupported phase value ${phase}; expected 0, 1, 2, or 3`,
        );
    }
  };

  const profileCategories = asArray(profileMeta.categories);
  const readMarkerTiming = (
    row: unknown,
    rowIndex: number,
    schema: GeckoMarkerTableSchema,
    payloadCategory: string | null,
  ): { readonly category: string | null; readonly timing: GeckoMarkerTiming } => {
    if (schema.kind === 'legacy-time') {
      let category: string | null = null;
      if (schema.category !== null) {
        const rawCategory = readMarkerCell(row, schema.category, rowIndex);
        if (rawCategory !== null) {
          category = readMarkerCategory(row, rowIndex, schema.category, profileCategories);
        }
      }
      return {
        category: category ?? payloadCategory,
        timing: {
          kind: 'legacy',
          timestampMs: readMarkerTimestamp(row, rowIndex, 'time', schema.time),
        },
      };
    }

    return {
      category: readMarkerCategory(row, rowIndex, schema.category, profileCategories),
      timing: readPhasedMarkerTiming(row, rowIndex, schema),
    };
  };

  for (const [markerIndex, markerRow] of markers.rows.entries()) {
    const nameValue = readMarkerCell(markerRow, markerNameColumn, markerIndex);
    const nameIndexValue = integer(nameValue);
    const nameIndex = nameIndexValue !== null && nameIndexValue >= 0
      ? nameIndexValue
      : markerFieldFailure(markerIndex, 'name', markerNameColumn, 'must contain a non-negative string-table index');
    const markerName = stringValue(stringTable[nameIndex]) ??
      markerFieldFailure(markerIndex, 'name', markerNameColumn, `references absent string index ${nameIndex}`);
    markerCounts.set(markerName, (markerCounts.get(markerName) ?? 0) + 1);

    const payloadValue = markerDataColumn === null
      ? null
      : readMarkerCell(markerRow, markerDataColumn, markerIndex);
    const payload = isJsonRecord(payloadValue) ? payloadValue : null;
    const payloadType = stringValue(payload?.type);
    const payloadName = stringValue(payload?.name);

    const { category, timing: markerTiming } = readMarkerTiming(
      markerRow,
      markerIndex,
      markerSchema,
      stringValue(payload?.category),
    );

    if (payloadType === 'UserTiming' || markerName === 'UserTiming') {
      const userTimingName = payloadType === 'UserTiming' && payloadName !== null
        ? payloadName
        : markerFieldFailure(
            markerIndex,
            'data',
            markerDataColumn,
            'must contain a UserTiming payload with a string name',
          );
      const rawEntryType = stringValue(payload?.entryType);
      const entryType = rawEntryType === 'mark' || rawEntryType === 'measure'
        ? rawEntryType
        : markerFieldFailure(
            markerIndex,
            'data.entryType',
            markerDataColumn,
            'must be "mark" or "measure" for a UserTiming payload',
          );
      const timingObservation: { readonly startTimeMs: number; readonly durationMs: number | null } =
        (() => {
          switch (markerTiming.kind) {
            case 'legacy':
              return { startTimeMs: markerTiming.timestampMs, durationMs: null };
            case 'instant':
              return entryType === 'mark'
                ? { startTimeMs: markerTiming.timestampMs, durationMs: null }
                : markerFieldFailure(
                    markerIndex,
                    'phase',
                    markerSchema.kind === 'phased' ? markerSchema.phase : null,
                    'is incompatible with UserTiming entryType "measure"',
                  );
            case 'interval':
              return entryType === 'measure'
                ? {
                    startTimeMs: markerTiming.startTimeMs,
                    durationMs: markerTiming.endTimeMs - markerTiming.startTimeMs,
                  }
                : markerFieldFailure(
                    markerIndex,
                    'phase',
                    markerSchema.kind === 'phased' ? markerSchema.phase : null,
                    'is incompatible with UserTiming entryType "mark"',
                  );
            case 'interval-start':
            case 'interval-end':
              return markerFieldFailure(
                markerIndex,
                'phase',
                markerSchema.kind === 'phased' ? markerSchema.phase : null,
                `is incompatible with UserTiming entryType "${entryType}"`,
              );
          }
        })();
      userTimingCounts.set(userTimingName, (userTimingCounts.get(userTimingName) ?? 0) + 1);
      userTimingEntries.push({
        name: userTimingName,
        entryType,
        startTimeMs: timingObservation.startTimeMs,
        durationMs: timingObservation.durationMs,
      });
    }

    const gcText = `${markerName} ${payloadType ?? ''} ${category ?? ''} ${payloadName ?? ''}`;
    const isGcMarker = GC_MARKER_PATTERN.test(gcText) || gcOpenStartsByName.has(markerName);
    if (isGcMarker) {
      gcMarkerObservations.push({
        name: markerName,
        category,
        timing: markerTiming,
        legacyInterval: markerTiming.kind === 'legacy' &&
            (payload?.interval === 'start' || payload?.interval === 'end')
          ? payload.interval
          : null,
      });
      gcCounts.set(markerName, (gcCounts.get(markerName) ?? 0) + 1);
      const { key, group } = getGcIntervalGroup(markerName, category);
      if (markerTiming.kind === 'interval') {
        group.durations.push(markerTiming.endTimeMs - markerTiming.startTimeMs);
        gcMarkerIntervalObservations.push({
          name: markerName,
          category,
          startTimeMs: markerTiming.startTimeMs,
          endTimeMs: markerTiming.endTimeMs,
        });
      } else if (markerTiming.kind === 'interval-start') {
        group.starts.push(markerTiming.startTimeMs);
        const pending = gcOpenStartsByName.get(markerName) ?? [];
        pending.push({ startTimeMs: markerTiming.startTimeMs, startGroupKey: key });
        gcOpenStartsByName.set(markerName, pending);
      } else if (markerTiming.kind === 'interval-end') {
        const pending = gcOpenStartsByName.get(markerName);
        const matchingStart = pending?.pop();
        if (matchingStart === undefined || markerTiming.endTimeMs < matchingStart.startTimeMs) {
          group.unmatchedEndCount += 1;
        } else {
          const startGroup = gcIntervalGroups.get(matchingStart.startGroupKey);
          if (startGroup !== undefined) {
            const startIndex = startGroup.starts.lastIndexOf(matchingStart.startTimeMs);
            if (startIndex >= 0) startGroup.starts.splice(startIndex, 1);
          }
          group.durations.push(markerTiming.endTimeMs - matchingStart.startTimeMs);
          gcMarkerIntervalObservations.push({
            name: markerName,
            category,
            startTimeMs: matchingStart.startTimeMs,
            endTimeMs: markerTiming.endTimeMs,
          });
        }
        if (pending !== undefined && pending.length === 0) {
          gcOpenStartsByName.delete(markerName);
        }
      } else if (markerTiming.kind === 'legacy') {
        const interval = stringValue(payload?.interval);
        if (interval === 'start') {
          group.starts.push(markerTiming.timestampMs);
        } else if (interval === 'end') {
          const startTime = group.starts.pop();
          if (startTime === undefined || markerTiming.timestampMs < startTime) {
            group.unmatchedEndCount += 1;
          } else {
            group.durations.push(markerTiming.timestampMs - startTime);
            gcMarkerIntervalObservations.push({
              name: markerName,
              category,
              startTimeMs: startTime,
              endTimeMs: markerTiming.timestampMs,
            });
          }
        }
      }
    }
  }

  const meta = profileMeta;
  const firstSampleTimestamp = sampleTimes[0];
  const finalSampleTimestamp = sampleTimes[sampleTimes.length - 1];
  const sampledWindowMs =
    firstSampleTimestamp !== undefined &&
    finalSampleTimestamp !== undefined &&
    sampleTimes.length > 1
      ? finalSampleTimestamp - firstSampleTimestamp
      : null;

  return {
    profilePath,
    profileOffsetMs,
    workloadWindows: [],
    sampleObservations,
    gcMarkerObservations,
    gcMarkerIntervalObservations,
    firstSampleTimestampMs: firstSampleTimestamp ?? null,
    lastSampleTimestampMs: finalSampleTimestamp ?? null,
    processName: stringValue(threadValue.processName) ?? stringValue(meta.processName),
    processType: stringValue(threadValue.processType) ??
      (typeof meta.processType === 'number' && Number.isFinite(meta.processType)
        ? String(meta.processType)
        : stringValue(meta.processType)),
    threadName: stringValue(threadValue.name) ?? '(unnamed thread)',
    pid: integer(threadValue.pid),
    tid: integer(threadValue.tid),
    sampleCount: samples.rows.length,
    sampledWindowMs,
    sampleWeightsAvailable: stackedSampleCount > 0 && completeSampleWeights,
    eventDelayAvailable: sampleDelayColumn !== null,
    eventDelayMs: summarizeNumbers(eventDelays),
    categorySamplesAvailable: frameCategoryColumn !== null && categories !== null,
    categorySamples: [...categorySampleCounts.values()]
      .map(category => ({
        category: category.category,
        subcategory: category.subcategory,
        samples: category.samples,
        estimatedSampledMs: completeSampleWeights ? category.sampledMs : null,
      }))
      .sort((left, right) =>
        right.samples - left.samples ||
        left.category.localeCompare(right.category) ||
        (left.subcategory ?? '').localeCompare(right.subcategory ?? ''),
      )
      .slice(0, topN),
    topSelfFrames: [...selfCounts.entries()]
      .map(([location, samplesCount]) => ({
        location,
        samples: samplesCount,
        estimatedSampledMs: completeSampleWeights
          ? selfSampledMs.get(location) ?? 0
          : null,
      }))
      .sort((left, right) => right.samples - left.samples || left.location.localeCompare(right.location))
      .slice(0, topN),
    topInclusiveFrames: [...inclusiveCounts.entries()]
      .map(([location, samplesCount]) => ({
        location,
        samples: samplesCount,
        estimatedSampledMs: completeSampleWeights
          ? inclusiveSampledMs.get(location) ?? 0
          : null,
      }))
      .sort((left, right) => right.samples - left.samples || left.location.localeCompare(right.location))
      .slice(0, topN),
    markerCount: markers.rows.length,
    markerNames: mapCounts(markerCounts, topN),
    userTimingCount: [...userTimingCounts.values()].reduce((sum, count) => sum + count, 0),
    userTimingNames: mapCounts(userTimingCounts, topN),
    userTimingEntries,
    gcMarkerCandidates: mapCounts(gcCounts, topN),
    gcMarkerIntervals: [...gcIntervalGroups.values()]
      .map(group => ({
        name: group.name,
        category: group.category,
        matchedIntervals: group.durations.length,
        durationMs: summarizeNumbers(group.durations),
        unmatchedStartCount: group.starts.length,
        unmatchedEndCount: group.unmatchedEndCount,
      }))
      .sort((left, right) =>
        right.matchedIntervals - left.matchedIntervals ||
        left.name.localeCompare(right.name) ||
        (left.category ?? '').localeCompare(right.category ?? ''),
      )
      .slice(0, topN),
  };
}

function decodeGeckoWorkloadWindows(
  threads: readonly GeckoThreadAnalysisInternal[],
  rootStartTimeEpochMs: number | null,
  requestedScenario: GeckoWorkloadScenario | undefined,
): GeckoWorkloadWindowDecode {
  const pattern = /^scenario:(keyboard-autorepeat|tree-expand-collapse):(sample-([1-9][0-9]*)):(start|end)$/u;
  const discoveredScenarios = new Set<GeckoWorkloadScenario>();
  const endpointGroups = new Map<string, {
    readonly scenario: GeckoWorkloadScenario;
    readonly sampleName: string;
    readonly index: number;
    readonly source: GeckoThreadAnalysisInternal;
    readonly starts: number[];
    readonly ends: number[];
  }>();
  for (const thread of threads) {
    for (const entry of thread.userTimingEntries) {
      const match = pattern.exec(entry.name);
      if (match === null || entry.entryType !== 'mark') continue;
      const scenario = match[1] as GeckoWorkloadScenario;
      const sampleName = match[2];
      const index = Number(match[3]);
      const endpoint = match[4];
      if (requestedScenario !== undefined && scenario !== requestedScenario) continue;
      discoveredScenarios.add(scenario);
      if (sampleName === undefined || !Number.isSafeInteger(index)) continue;
      const key = scenario + ':' + sampleName;
      let group = endpointGroups.get(key);
      if (group === undefined) {
        group = { scenario, sampleName, index, source: thread, starts: [], ends: [] };
        endpointGroups.set(key, group);
      } else if (group.source.profilePath !== thread.profilePath) {
        return { kind: 'rejected', windows: [], reasons: [
          key + ' User Timing endpoints were decoded from more than one process/thread profile.',
        ] };
      }
      if (endpoint === 'start') group.starts.push(entry.startTimeMs);
      else group.ends.push(entry.startTimeMs);
    }
  }

  if (endpointGroups.size === 0) {
    return requestedScenario === undefined
      ? { kind: 'not-applicable', windows: [], reasons: [] }
      : { kind: 'rejected', windows: [], reasons: [
          'No Gecko User Timing sample start/end marks were found for ' + requestedScenario + '.',
        ] };
  }
  if (requestedScenario === undefined && discoveredScenarios.size !== 1) {
    return { kind: 'rejected', windows: [], reasons: [
      'Gecko profile contains ambiguous workload scenario identities.',
    ] };
  }
  const scenario = requestedScenario ?? [...discoveredScenarios][0];
  if (scenario === undefined || discoveredScenarios.size > 1) {
    return { kind: 'rejected', windows: [], reasons: [
      'Gecko profile contains more than one workload scenario identity.',
    ] };
  }
  if (rootStartTimeEpochMs === null) {
    return { kind: 'rejected', windows: [], reasons: [
      'Root Gecko profile meta.startTime is unavailable; process-local timestamps cannot be aligned.',
    ] };
  }

  const groups = [...endpointGroups.values()]
    .filter(group => group.scenario === scenario)
    .sort((left, right) => left.index - right.index);
  if (groups.length === 0) {
    return { kind: 'rejected', windows: [], reasons: [
      'No Gecko per-sample timing windows were found for ' + scenario + '.',
    ] };
  }
  const reasons: string[] = [];
  const sourceProfilePaths = new Set(groups.map(group => group.source.profilePath));
  if (sourceProfilePaths.size !== 1) {
    reasons.push('All Gecko workload sample windows must originate from one process/thread profile.');
  }
  const expectedIndices = Array.from({ length: groups.length }, (_, index) => index + 1);
  if (groups.some((group, index) => group.index !== expectedIndices[index])) {
    reasons.push('Gecko User Timing sample indices are not contiguous from sample-1.');
  }

  const windows: GeckoWorkloadWindow[] = [];
  for (const group of groups) {
    if (group.starts.length !== 1 || group.ends.length !== 1) {
      reasons.push(
        group.sampleName + ' must have exactly one start and one end mark; found ' +
        group.starts.length + ' start(s) and ' + group.ends.length + ' end(s).',
      );
      continue;
    }
    const localStartMs = group.starts[0];
    const localEndMs = group.ends[0];
    if (
      localStartMs === undefined || localEndMs === undefined ||
      !Number.isFinite(localStartMs) || !Number.isFinite(localEndMs) ||
      localEndMs <= localStartMs
    ) {
      reasons.push(group.sampleName + ' has a non-positive or malformed Gecko process-local interval.');
      continue;
    }
    if (group.source.profileOffsetMs === null) {
      reasons.push(group.sampleName + ' source process has no validated meta.startTime offset from the root profile.');
      continue;
    }
    if (
      group.source.firstSampleTimestampMs === null ||
      group.source.lastSampleTimestampMs === null ||
      localStartMs < group.source.firstSampleTimestampMs ||
      localEndMs > group.source.lastSampleTimestampMs
    ) {
      reasons.push(group.sampleName + ' does not fall wholly inside its source thread sample timeline.');
      continue;
    }
    windows.push({
      scenario,
      sampleName: group.sampleName,
      startMs: localStartMs + group.source.profileOffsetMs,
      endMs: localEndMs + group.source.profileOffsetMs,
      clockDomain: 'gecko-root-relative-ms',
      sourceProcessName: group.source.processName ?? '(unknown process)',
      sourceThreadName: group.source.threadName,
      sourcePid: group.source.pid,
      sourceTid: group.source.tid,
    });
  }

  if (reasons.length > 0 || windows.length !== groups.length) {
    return { kind: 'rejected', windows: [], reasons: [...new Set(reasons)] };
  }
  return { kind: 'admitted', windows, reasons: [] };
}

function summarizeGeckoThreadWorkloadWindow(
  thread: GeckoThreadAnalysisInternal,
  window: GeckoWorkloadWindow,
  topN: number,
): GeckoThreadWorkloadWindowAnalysis {
  const offsetMs = thread.profileOffsetMs;
  if (offsetMs === null) {
    throw new TypeError('Cannot construct a Gecko workload-scoped thread summary without a process-to-root clock offset.');
  }
  const selectedSamples = thread.sampleObservations.filter(sample => {
    const rootTimestampMs = sample.localTimestampMs + offsetMs;
    return rootTimestampMs >= window.startMs && rootTimestampMs < window.endMs;
  });
  const self = new Map<string, { samples: number; sampledMs: number }>();
  const inclusive = new Map<string, { samples: number; sampledMs: number }>();
  const callStacks = new Map<string, {
    readonly framesLeafToRoot: readonly string[];
    samples: number;
    sampledMs: number;
  }>();
  const categories = new Map<string, {
    readonly category: string;
    readonly subcategory: string | null;
    samples: number;
    sampledMs: number;
    weightsAvailable: boolean;
  }>();
  let completeWeights = selectedSamples.length > 0;
  let estimatedSampledMs = 0;

  for (const sample of selectedSamples) {
    if (sample.weightMs === null) completeWeights = false;
    else estimatedSampledMs += sample.weightMs;
    const leaf = sample.callPath[0];
    if (leaf !== undefined) {
      const aggregate = self.get(leaf) ?? { samples: 0, sampledMs: 0 };
      aggregate.samples += 1;
      if (sample.weightMs !== null) aggregate.sampledMs += sample.weightMs;
      self.set(leaf, aggregate);
    }
    for (const location of sample.callPath) {
      const aggregate = inclusive.get(location) ?? { samples: 0, sampledMs: 0 };
      aggregate.samples += 1;
      if (sample.weightMs !== null) aggregate.sampledMs += sample.weightMs;
      inclusive.set(location, aggregate);
    }
    const stackKey = JSON.stringify(sample.callPath);
    const stackAggregate = callStacks.get(stackKey) ?? {
      framesLeafToRoot: sample.callPath,
      samples: 0,
      sampledMs: 0,
    };
    stackAggregate.samples += 1;
    if (sample.weightMs !== null) stackAggregate.sampledMs += sample.weightMs;
    callStacks.set(stackKey, stackAggregate);
    if (sample.category !== null) {
      const key = JSON.stringify([sample.category.category, sample.category.subcategory]);
      const aggregate = categories.get(key) ?? {
        category: sample.category.category,
        subcategory: sample.category.subcategory,
        samples: 0,
        sampledMs: 0,
        weightsAvailable: true,
      };
      aggregate.samples += 1;
      if (sample.weightMs === null) aggregate.weightsAvailable = false;
      else aggregate.sampledMs += sample.weightMs;
      categories.set(key, aggregate);
    }
  }

  const toFrameCounts = (source: ReadonlyMap<string, { samples: number; sampledMs: number }>): GeckoFrameCount[] =>
    [...source.entries()]
      .map(([location, value]) => ({
        location,
        samples: value.samples,
        estimatedSampledMs: completeWeights ? value.sampledMs : null,
      }))
      .sort((left, right) => right.samples - left.samples || left.location.localeCompare(right.location))
      .slice(0, topN);

  const topCallStacks: GeckoCallStackCount[] = [...callStacks.values()]
    .map(stack => ({
      framesLeafToRoot: stack.framesLeafToRoot,
      samples: stack.samples,
      estimatedSampledMs: completeWeights ? stack.sampledMs : null,
    }))
    .sort((left, right) =>
      right.samples - left.samples ||
      JSON.stringify(left.framesLeafToRoot).localeCompare(JSON.stringify(right.framesLeafToRoot)),
    )
    .slice(0, topN);

  const markerCounts = new Map<string, number>();
  for (const marker of thread.gcMarkerObservations) {
    let phase: GeckoScopedGcMarkerCount['phase'] | null = null;
    switch (marker.timing.kind) {
      case 'legacy':
      case 'instant': {
        const timestamp = marker.timing.timestampMs + offsetMs;
        if (timestamp >= window.startMs && timestamp < window.endMs) {
          phase = marker.timing.kind === 'instant'
            ? 'instant'
            : marker.legacyInterval === 'start'
              ? 'legacy-start'
              : marker.legacyInterval === 'end'
                ? 'legacy-end'
                : 'legacy-instant';
        }
        break;
      }
      case 'interval-start': {
        const timestamp = marker.timing.startTimeMs + offsetMs;
        if (timestamp >= window.startMs && timestamp < window.endMs) phase = 'interval-start';
        break;
      }
      case 'interval-end': {
        const timestamp = marker.timing.endTimeMs + offsetMs;
        if (timestamp >= window.startMs && timestamp < window.endMs) phase = 'interval-end';
        break;
      }
      case 'interval': {
        const start = marker.timing.startTimeMs + offsetMs;
        const end = marker.timing.endTimeMs + offsetMs;
        if (start < window.endMs && end > window.startMs) {
          phase = start >= window.startMs && end <= window.endMs
            ? 'interval-contained'
            : 'interval-overlap';
        }
        break;
      }
    }
    if (phase === null) continue;
    const key = JSON.stringify([marker.name, marker.category, phase]);
    markerCounts.set(key, (markerCounts.get(key) ?? 0) + 1);
  }

  const gcMarkerCounts: GeckoScopedGcMarkerCount[] = [...markerCounts.entries()]
    .map(([key, count]) => {
      const parsed = JSON.parse(key) as [string, string | null, GeckoScopedGcMarkerCount['phase']];
      return { name: parsed[0], category: parsed[1], phase: parsed[2], count };
    })
    .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name) ||
      String(left.category).localeCompare(String(right.category)) || left.phase.localeCompare(right.phase))
    .slice(0, topN);

  const clippedGcIntervals = new Map<string, {
    readonly name: string;
    readonly category: string | null;
    readonly clippedDurationsMs: number[];
    containedIntervalCount: number;
    boundaryClippedIntervalCount: number;
  }>();
  for (const interval of thread.gcMarkerIntervalObservations) {
    const startMs = interval.startTimeMs + offsetMs;
    const endMs = interval.endTimeMs + offsetMs;
    if (startMs >= window.endMs || endMs <= window.startMs) continue;

    const clippedStartMs = Math.max(startMs, window.startMs);
    const clippedEndMs = Math.min(endMs, window.endMs);
    const clippedDurationMs = clippedEndMs - clippedStartMs;
    if (!(clippedDurationMs > 0) || !Number.isFinite(clippedDurationMs)) continue;

    const key = JSON.stringify([interval.name, interval.category]);
    const group = clippedGcIntervals.get(key) ?? {
      name: interval.name,
      category: interval.category,
      clippedDurationsMs: [],
      containedIntervalCount: 0,
      boundaryClippedIntervalCount: 0,
    };
    group.clippedDurationsMs.push(clippedDurationMs);
    if (startMs >= window.startMs && endMs <= window.endMs) {
      group.containedIntervalCount += 1;
    } else {
      group.boundaryClippedIntervalCount += 1;
    }
    clippedGcIntervals.set(key, group);
  }
  const gcMarkerIntervals: GeckoScopedGcMarkerInterval[] = [...clippedGcIntervals.values()]
    .map(group => ({
      name: group.name,
      category: group.category,
      matchedIntervalCount: group.clippedDurationsMs.length,
      containedIntervalCount: group.containedIntervalCount,
      boundaryClippedIntervalCount: group.boundaryClippedIntervalCount,
      clippedDurationMs: summarizeDurationMs(group.clippedDurationsMs),
    }))
    .sort((left, right) =>
      right.matchedIntervalCount - left.matchedIntervalCount ||
      left.name.localeCompare(right.name) ||
      String(left.category).localeCompare(String(right.category)),
    )
    .slice(0, topN);

  return {
    window,
    sampleCount: selectedSamples.length,
    estimatedSampledMs: completeWeights ? estimatedSampledMs : null,
    topSelfFrames: toFrameCounts(self),
    topInclusiveFrames: toFrameCounts(inclusive),
    topCallStacks,
    categorySamples: [...categories.values()]
      .map(category => ({
        category: category.category,
        subcategory: category.subcategory,
        samples: category.samples,
        estimatedSampledMs: category.weightsAvailable ? category.sampledMs : null,
      }))
      .sort((left, right) => right.samples - left.samples || left.category.localeCompare(right.category) ||
        String(left.subcategory).localeCompare(String(right.subcategory)))
      .slice(0, topN),
    gcMarkerCounts,
    gcMarkerIntervals,
  };
}
/**
 * Analyze a raw Gecko profile. timeDeltas reconstruct sample timestamps; the
 * profile's configured interval supplies the nominal time weight for each
 * sample. These are statistical estimates, not exact function execution durations.
 * GC/CC leaf
 * frame categories and marker-name candidates are separate observations; neither
 * is silently promoted to an exact pause-duration measurement.
 */
export function analyzeGeckoProfile(
  value: unknown,
  topN = 20,
  profileSource = '<in-memory Gecko profile>',
  requestedScenario?: GeckoWorkloadScenario,
): GeckoProfileAnalysis {
  if (!isJsonRecord(value)) {
    throw new TypeError('Gecko profile must be a top-level JSON object.');
  }
  if (!Number.isSafeInteger(topN) || topN < 1) {
    throw new RangeError('topN must be a positive safe integer.');
  }
  if (typeof profileSource !== 'string' || profileSource.trim().length === 0) {
    throw new TypeError('profileSource must be a non-empty profile artifact path or source label.');
  }
  const meta = isJsonRecord(value.meta) ? value.meta : null;
  if (meta === null) throw new TypeError('Gecko profile is missing its meta object.');
  const rootThreads = asArray(value.threads);
  if (rootThreads === null) throw new TypeError('Gecko profile is missing its threads array.');
  const profileContainers = collectProfileContainers(value);
  const rootStartTimeEpochMs = finiteNumber(meta.startTime);
  const internalThreads: GeckoThreadAnalysisInternal[] = [];
  for (const container of profileContainers) {
    const containerMeta = isJsonRecord(container.profile.meta) ? container.profile.meta : {};
    const containerStartTimeEpochMs = finiteNumber(containerMeta.startTime);
    const profileOffsetMs = rootStartTimeEpochMs !== null && containerStartTimeEpochMs !== null
      ? containerStartTimeEpochMs - rootStartTimeEpochMs
      : null;
    const containerThreads = asArray(container.profile.threads);
    if (containerThreads === null) continue;
    containerThreads.forEach((thread, index) => {
      internalThreads.push(analyzeGeckoThread(
        thread,
        container.profile,
        profileSource + '#' + container.path + '.threads[' + index + ']',
        profileOffsetMs,
        topN,
      ));
    });
  }

  const workloadWindowDecode = decodeGeckoWorkloadWindows(
    internalThreads,
    rootStartTimeEpochMs,
    requestedScenario,
  );
  const unalignedSampledThreads = internalThreads.filter(thread =>
    thread.sampleCount > 0 && thread.profileOffsetMs === null,
  );
  const workloadScopeProblems = workloadWindowDecode.kind === 'rejected'
    ? [...workloadWindowDecode.reasons]
    : [];
  if (workloadWindowDecode.kind === 'admitted' && unalignedSampledThreads.length > 0) {
    workloadScopeProblems.push(
      'One or more sampled Gecko process profiles lack meta.startTime and cannot be aligned to the root profile clock: ' +
      unalignedSampledThreads.map(thread =>
        (thread.processName ?? thread.processType ?? 'process') + ' / ' + thread.threadName,
      ).join(', '),
    );
  }
  const workloadScopeStatus = workloadWindowDecode.kind === 'admitted' &&
      unalignedSampledThreads.length === 0
    ? 'admitted'
    : workloadWindowDecode.kind === 'not-applicable'
      ? 'not-applicable'
      : 'rejected';
  const workloadWindows = workloadScopeStatus === 'admitted'
    ? workloadWindowDecode.windows
    : [];
  const threads: GeckoThreadAnalysis[] = internalThreads.map(thread => {
    const {
      sampleObservations: _sampleObservations,
      gcMarkerObservations: _gcMarkerObservations,
      gcMarkerIntervalObservations: _gcMarkerIntervalObservations,
      firstSampleTimestampMs: _firstSampleTimestampMs,
      lastSampleTimestampMs: _lastSampleTimestampMs,
      ...publicThread
    } = thread;
    return {
      ...publicThread,
      workloadWindows: workloadScopeStatus === 'admitted' && thread.profileOffsetMs !== null
        ? workloadWindows.map(window => summarizeGeckoThreadWorkloadWindow(thread, window, topN))
        : [],
    };
  });

  const measuredStarts = new Map<string, number>();
  const measuredEnds = new Map<string, number>();
  const measuredValues = new Map<string, number[]>();
  for (const thread of threads) {
    for (const entry of thread.userTimingEntries) {
      const measureName = /^scenario:(keyboard-autorepeat|tree-expand-collapse):(sample-[1-9][0-9]*)$/u.exec(entry.name);
      if (measureName?.[0] && entry.entryType === 'measure' && entry.durationMs !== null) {
        const values = measuredValues.get(measureName[0]) ?? [];
        values.push(entry.durationMs);
        measuredValues.set(measureName[0], values);
      }
      const markName = /^(scenario:(?:keyboard-autorepeat|tree-expand-collapse):sample-[1-9][0-9]*):(start|end)$/u.exec(entry.name);
      if (markName?.[1] && markName[2] && entry.entryType === 'mark') {
        const target = markName[2] === 'start' ? measuredStarts : measuredEnds;
        target.set(markName[1], entry.startTimeMs);
      }
    }
  }
  for (const [phase, startTime] of measuredStarts) {
    if (measuredValues.has(phase)) continue;
    const endTime = measuredEnds.get(phase);
    if (endTime !== undefined && endTime >= startTime) {
      measuredValues.set(phase, [endTime - startTime]);
    }
  }
  const measuredPhaseMs = Object.fromEntries(
    [...measuredValues.entries()].map(([phase, values]) => [phase, summarizeNumbers(values)]),
  );

  const total = (select: (thread: GeckoThreadAnalysis) => number): number =>
    threads.reduce((sum, thread) => sum + select(thread), 0);
  const sampledThreads = threads.filter(thread => thread.sampleCount > 0);
  const gcCategorySamplesAvailable = sampledThreads.length > 0 &&
    sampledThreads.every(thread => thread.categorySamplesAvailable);
  const gcCategoryThreads = sampledThreads.flatMap(thread =>
    thread.categorySamples.filter(category => GC_MARKER_PATTERN.test(category.category)),
  );
  const gcCategorySampleCount = gcCategorySamplesAvailable
    ? gcCategoryThreads.reduce((sum, category) => sum + category.samples, 0)
    : null;
  const gcCategoryEstimatedSampledMs = gcCategorySamplesAvailable &&
    sampledThreads.every(thread => thread.sampleWeightsAvailable)
    ? gcCategoryThreads.reduce((sum, category) => sum + (category.estimatedSampledMs ?? 0), 0)
    : null;
  const limitations = [
    'Gecko timeDeltas are used only to reconstruct timestamps. Estimated sample time uses the configured sampling interval and is a statistical estimate, not exact function wall time.',
    'Frame categories are attributed from the sampled leaf frame. GC/CC category sample counts are evidence of sampled execution in those categories, not complete pause durations.',
    'Raw profile markers are counted by their recorded name/type. GC marker-name matches are candidates, not measured GC pause durations.',
    'Workload scoping aligns each process-local sample/marker timestamp by its profile meta.startTime offset from the root profile; missing or ambiguous origins/windows reject workload attribution.',
    'Per-window GC interval durations are derived only from matched marker endpoints and clipped to the workload-window intersection. They are marker spans, not necessarily exclusive main-thread pause time; overlapping marker families must not be summed as unique wall time.',
    'Multiple processes are included separately. Do not combine parent/content thread sample totals as if they were one execution thread.',
  ];
  return {
    schemaVersion: 1,
    kind: 'gecko-profile-analysis',
    workloadScopeStatus,
    workloadScopeProblems: [...new Set(workloadScopeProblems)],
    workloadWindows,
    profileVersion: integer(meta.version),
    product: stringValue(meta.product),
    platform: stringValue(meta.platform),
    oscpu: stringValue(meta.oscpu),
    intervalMs: finiteNumber(meta.interval),
    profileContainerCount: profileContainers.length,
    threadCount: threads.length,
    sampleCount: total(thread => thread.sampleCount),
    markerCount: total(thread => thread.markerCount),
    userTimingCount: total(thread => thread.userTimingCount),
    measuredPhaseMs,
    gcMarkerCandidateCount: total(thread => thread.gcMarkerCandidates.reduce((sum, item) => sum + item.count, 0)),
    gcCategorySamplesAvailable,
    gcCategorySampleCount,
    gcCategoryEstimatedSampledMs,
    threads,
    limitations,
  };
}
function readTraceEvents(value: unknown): readonly unknown[] {
  if (Array.isArray(value)) return value;
  if (isJsonRecord(value)) {
    const events = asArray(value.traceEvents);
    if (events !== null) return events;
  }
  throw new TypeError('Chromium trace must be an event array or an object containing traceEvents.');
}

function eventArgs(event: JsonRecord): JsonRecord {
  return isJsonRecord(event.args) ? event.args : {};
}

function eventUserTimingDetail(event: JsonRecord): unknown {
  const args = eventArgs(event);
  const data = isJsonRecord(args.data) ? args.data : {};
  if ('detail' in data) return data.detail;
  if ('detail' in args) return args.detail;
  if ('value' in data) return data.value;
  return null;
}

function summaryMarkName(scenario: ChromiumTraceAnalysis['scenario']): string {
  return scenario === 'keyboard-autorepeat' ? 'keyboard-summary' : 'tree-expansion-summary';
}

interface TraceTimeWindow {
  readonly start: number;
  readonly end: number;
}

function isWithinTraceWindow(timestamp: number, window: TraceTimeWindow | null): boolean {
  return window === null || (timestamp >= window.start && timestamp <= window.end);
}

function scenarioTraceWindow(
  events: readonly unknown[],
  scenario: ChromiumTraceAnalysis['scenario'],
): TraceTimeWindow | null {
  let start: number | null = null;
  let end: number | null = null;
  for (const value of events) {
    if (!isJsonRecord(value)) continue;
    const name = stringValue(value.name);
    const timestamp = finiteNumber(value.ts);
    if (timestamp === null) continue;
    if (name === `scenario:${scenario}:start`) {
      start = start === null ? timestamp : Math.min(start, timestamp);
    } else if (name === `scenario:${scenario}:end`) {
      end = end === null ? timestamp : Math.max(end, timestamp);
    }
  }
  return start !== null && end !== null && end >= start ? { start, end } : null;
}

function pairDurations(
  events: readonly unknown[],
  predicate: (event: JsonRecord) => boolean,
  window: TraceTimeWindow | null = null,
  keyForEvent?: (event: JsonRecord) => string,
  windowPolicy: 'both-endpoints' | 'begin-timestamp' = 'both-endpoints',
): number[] {
  const completed: number[] = [];
  const starts = new Map<string, number[]>();
  for (const value of events) {
    if (!isJsonRecord(value) || !predicate(value)) continue;
    const name = stringValue(value.name) ?? '';
    const phase = stringValue(value.ph) ?? '';
    const timestamp = finiteNumber(value.ts);
    if (timestamp === null) continue;
    if (phase === 'X') {
      const duration = finiteNumber(value.dur);
      const contained = duration !== null && duration >= 0 && (
        window === null || (
          timestamp >= window.start &&
          (windowPolicy === 'begin-timestamp' || timestamp + duration <= window.end)
        )
      );
      if (contained && duration !== null) completed.push(duration / 1000);
      continue;
    }
    const key = keyForEvent?.(value) ??
      `${integer(value.pid) ?? 0}:${integer(value.tid) ?? 0}:${name}`;
    if (phase === 'b') {
      if (!isWithinTraceWindow(timestamp, window)) continue;
      const previous = starts.get(key) ?? [];
      previous.push(timestamp);
      starts.set(key, previous);
    } else if (phase === 'e') {
      const previous = starts.get(key);
      const start = previous?.pop();
      if (
        start !== undefined &&
        timestamp >= start &&
        isWithinTraceWindow(start, window) &&
        (windowPolicy === 'begin-timestamp' || isWithinTraceWindow(timestamp, window))
      ) {
        completed.push((timestamp - start) / 1000);
      }
    }
  }
  return completed;
}

type NonEmptyReadonlyArray<T> = readonly [T, ...T[]];

function isNonEmptyArray<T>(
  values: readonly T[],
): values is NonEmptyReadonlyArray<T> {
  return values.length > 0;
}

interface V8ProfileChunkBase {
  readonly traceTimestampUs: number | null;
  readonly sourceOrder: number;
}

type V8ProfileChunk =
  | (V8ProfileChunkBase & {
      readonly kind: 'node-update';
      readonly nodes: NonEmptyReadonlyArray<unknown>;
    })
  | (V8ProfileChunkBase & {
      readonly kind: 'sample-batch';
      readonly nodes: readonly unknown[];
      readonly samples: NonEmptyReadonlyArray<unknown>;
      readonly timeDeltas: NonEmptyReadonlyArray<unknown>;
    })
  | (V8ProfileChunkBase & {
      readonly kind: 'invalid-node-update';
      readonly nodes: NonEmptyReadonlyArray<unknown>;
      readonly timeDeltas: NonEmptyReadonlyArray<unknown>;
    })
  | (V8ProfileChunkBase & {
      readonly kind: 'invalid-sample-batch';
      readonly nodes: readonly unknown[];
      readonly samples: NonEmptyReadonlyArray<unknown>;
      readonly timeDeltas: readonly unknown[] | null;
    });

interface V8ProfileNodeCallFrame {
  readonly functionName: string | null;
  readonly url: string | null;
  readonly scriptId: string | null;
  readonly lineNumber: number | null;
  readonly columnNumber: number | null;
}

/** Chromium trace PartialNode contract: each node points to its parent ID. */
interface V8ProfileNode {
  readonly id: number;
  readonly parent: number | null;
  readonly callFrame: V8ProfileNodeCallFrame;
}

type V8ProfileNodeDecode =
  | { readonly kind: 'admitted'; readonly node: V8ProfileNode }
  | { readonly kind: 'rejected'; readonly reason: string };

interface V8ProfileAccumulator {
  readonly id: string;
  readonly pid: number | null;
  tid: number | null;
  profileStartTraceTimeUs: number | null;
  profileAnchorCount: number;
  readonly nodes: Map<number, V8ProfileNode>;
  readonly chunks: V8ProfileChunk[];
  readonly problems: string[];
}

function decodeV8ProfileNode(value: unknown): V8ProfileNodeDecode {
  if (!isJsonRecord(value)) {
    return { kind: 'rejected', reason: 'ProfileChunk contains a non-object V8 profile node.' };
  }
  const id = integer(value.id);
  if (id === null || id < 0) {
    return { kind: 'rejected', reason: 'ProfileChunk contains a V8 profile node with an invalid ID.' };
  }
  if (!isJsonRecord(value.callFrame)) {
    return {
      kind: 'rejected',
      reason: 'V8 profile node ' + id + ' has no callFrame object.',
    };
  }
  const rawParent = value.parent;
  const parent = rawParent === undefined || rawParent === null
    ? null
    : integer(rawParent);
  if (rawParent !== undefined && rawParent !== null && (parent === null || parent < 0)) {
    return {
      kind: 'rejected',
      reason: 'V8 profile node ' + id + ' has an invalid parent node ID.',
    };
  }
  return {
    kind: 'admitted',
    node: {
      id,
      parent,
      callFrame: {
        functionName: stringValue(value.callFrame.functionName),
        url: stringValue(value.callFrame.url),
        scriptId: stringValue(value.callFrame.scriptId),
        lineNumber: integer(value.callFrame.lineNumber),
        columnNumber: integer(value.callFrame.columnNumber),
      },
    },
  };
}

function sameV8ProfileNode(left: V8ProfileNode, right: V8ProfileNode): boolean {
  return left.parent === right.parent &&
    left.callFrame.functionName === right.callFrame.functionName &&
    left.callFrame.url === right.callFrame.url &&
    left.callFrame.scriptId === right.callFrame.scriptId &&
    left.callFrame.lineNumber === right.callFrame.lineNumber &&
    left.callFrame.columnNumber === right.callFrame.columnNumber;
}

/** Validate the streamed parent graph after all node-update chunks are accumulated. */
function validateV8ProfileNodeGraph(nodes: ReadonlyMap<number, V8ProfileNode>): string[] {
  const problems: string[] = [];
  for (const node of nodes.values()) {
    if (node.parent !== null && !nodes.has(node.parent)) {
      problems.push(
        'V8 profile node ' + node.id + ' references absent parent node ' + node.parent + '.',
      );
    }
  }

  const completed = new Set<number>();
  for (const nodeId of nodes.keys()) {
    const visiting = new Set<number>();
    let cursor: number | null = nodeId;
    while (cursor !== null) {
      if (visiting.has(cursor)) {
        problems.push('V8 profile parent links contain a cycle at node ' + cursor + '.');
        break;
      }
      if (completed.has(cursor)) break;
      visiting.add(cursor);
      const node = nodes.get(cursor);
      if (node === undefined) break;
      cursor = node.parent;
    }
    for (const visited of visiting) completed.add(visited);
  }
  return [...new Set(problems)];
}

type SignedSampleTimeDeltaUs = number & {
  readonly __brand: 'SignedSampleTimeDeltaUs';
};

interface V8CpuSampleObservation {
  readonly nodeId: number;
  readonly timestampUs: number;
  readonly deltaUs: SignedSampleTimeDeltaUs;
}

type ChromiumTraceWorkloadWindowResult =
  | { readonly kind: 'admitted'; readonly windows: readonly ChromiumTraceWorkloadWindow[] }
  | { readonly kind: 'rejected'; readonly reasons: readonly string[]; readonly windows: readonly [] };

function decodeChromiumTraceWorkloadWindows(
  events: readonly unknown[],
  scenario: ChromiumTraceAnalysis['scenario'],
): ChromiumTraceWorkloadWindowResult {
  const endpoints = new Map<number, { readonly starts: number[]; readonly ends: number[] }>();
  const problems: string[] = [];
  const pattern = new RegExp(
    '^scenario:' + scenario + ':sample-([1-9][0-9]*):(start|end)$',
  );

  for (const value of events) {
    if (!isJsonRecord(value)) continue;
    const name = stringValue(value.name);
    if (name === null) continue;
    const match = pattern.exec(name);
    if (match === null) continue;

    const index = Number(match[1]);
    const endpoint = match[2];
    const timestamp = finiteNumber(value.ts);
    if (value.ph !== 'I' || !stringValue(value.cat)?.includes('blink.user_timing')) {
      problems.push(name + ' is not an instant Blink User Timing trace event.');
      continue;
    }
    if (!Number.isSafeInteger(index) || timestamp === null) {
      problems.push(name + ' has an invalid sample index or trace timestamp.');
      continue;
    }
    const current = endpoints.get(index) ?? { starts: [], ends: [] };
    if (endpoint === 'start') current.starts.push(timestamp);
    else current.ends.push(timestamp);
    endpoints.set(index, current);
  }

  if (endpoints.size === 0) {
    return {
      kind: 'rejected',
      reasons: ['No per-sample User Timing start/end marks were found in the Chromium trace.'],
      windows: [],
    };
  }

  const indices = [...endpoints.keys()].sort((left, right) => left - right);
  const expectedIndices = Array.from({ length: indices.length }, (_, index) => index + 1);
  if (indices.some((index, position) => index !== expectedIndices[position])) {
    problems.push('Per-sample User Timing windows are not a contiguous sequence starting at sample-1.');
  }

  const windows: ChromiumTraceWorkloadWindow[] = [];
  for (const index of indices) {
    const endpointsForSample = endpoints.get(index);
    if (endpointsForSample === undefined) continue;
    const sampleName = 'sample-' + index;
    if (endpointsForSample.starts.length !== 1 || endpointsForSample.ends.length !== 1) {
      problems.push(
        sampleName + ' must have exactly one start and one end mark; found ' +
        endpointsForSample.starts.length + ' start(s) and ' +
        endpointsForSample.ends.length + ' end(s).',
      );
      continue;
    }
    const startUs = endpointsForSample.starts[0];
    const endUs = endpointsForSample.ends[0];
    if (startUs === undefined || endUs === undefined || endUs <= startUs) {
      problems.push(sampleName + ' has a non-positive or malformed trace interval.');
      continue;
    }
    windows.push({
      sampleName,
      startUs,
      endUs,
      clockDomain: 'chromium-trace-us',
    });
  }

  for (let index = 1; index < windows.length; index += 1) {
    const previous = windows[index - 1];
    const current = windows[index];
    if (previous !== undefined && current !== undefined && current.startUs < previous.endUs) {
      problems.push(current.sampleName + ' starts before the previous sample window ends.');
    }
  }
  if (problems.length > 0 || windows.length !== indices.length) {
    return { kind: 'rejected', reasons: [...new Set(problems)], windows: [] };
  }
  return { kind: 'admitted', windows };
}

function cpuProfileEventId(event: JsonRecord): string | null {
  const value = stringValue(event.id);
  if (value !== null && value.length > 0) return value;
  const numeric = integer(event.id);
  return numeric === null ? null : String(numeric);
}

function cpuProfileData(event: JsonRecord): JsonRecord {
  const args = eventArgs(event);
  return isJsonRecord(args.data) ? args.data : args;
}

function cpuProfilePayload(event: JsonRecord): JsonRecord | null {
  const data = cpuProfileData(event);
  const profile = isJsonRecord(data.cpuProfile) ? data.cpuProfile : null;
  return profile !== null &&
    ((Array.isArray(profile.nodes) && profile.nodes.length > 0) ||
      (Array.isArray(profile.samples) && profile.samples.length > 0))
    ? profile
    : null;
}

/** Decode a V8 sample-to-sample timestamp difference without imposing duration semantics. */
function decodeSignedSampleTimeDeltaUs(value: unknown): SignedSampleTimeDeltaUs | null {
  return typeof value === 'number' && Number.isSafeInteger(value)
    ? value as SignedSampleTimeDeltaUs
    : null;
}

type V8SampleSummary = {
  readonly sampleCount: number;
  readonly workloadWindowDurationMs: number | null;
  readonly sampleWeightMs: number | null;
  readonly topFunctions: readonly V8CpuFrameCount[];
  readonly topCallStacks: readonly V8CpuCallStackCount[];
};

type V8WindowSampleSummary = Omit<V8SampleSummary, 'workloadWindowDurationMs'> & {
  readonly workloadWindowDurationMs: number;
};

function summarizeV8Samples(
  observations: readonly V8CpuSampleObservation[],
  nodes: ReadonlyMap<number, V8ProfileNode>,
  topN: number,
  window: ChromiumTraceWorkloadWindow,
): V8WindowSampleSummary;
function summarizeV8Samples(
  observations: readonly V8CpuSampleObservation[],
  nodes: ReadonlyMap<number, V8ProfileNode>,
  topN: number,
  window: null,
): V8SampleSummary;
function summarizeV8Samples(
  observations: readonly V8CpuSampleObservation[],
  nodes: ReadonlyMap<number, V8ProfileNode>,
  topN: number,
  window: ChromiumTraceWorkloadWindow | null,
): V8SampleSummary {
  const selected = observations.filter(observation =>
    window === null ||
    (observation.timestampUs >= window.startUs && observation.timestampUs < window.endUs),
  );
  const workloadWindowDurationMs = window === null
    ? null
    : (window.endUs - window.startUs) / 1000;
  const sampleWeightMs = workloadWindowDurationMs !== null && selected.length > 0
    ? workloadWindowDurationMs / selected.length
    : null;

  const selfCounts = new Map<number, number>();
  const inclusiveCounts = new Map<number, number>();
  const callStackCounts = new Map<string, {
    readonly framesLeafToRoot: readonly V8CpuCallStackFrame[];
    sampleCount: number;
  }>();
  for (const sample of selected) {
    selfCounts.set(sample.nodeId, (selfCounts.get(sample.nodeId) ?? 0) + 1);
    let cursor: number | undefined = sample.nodeId;
    const visited = new Set<number>();
    const framesLeafToRoot: V8CpuCallStackFrame[] = [];
    while (cursor !== undefined) {
      if (visited.has(cursor)) break;
      visited.add(cursor);
      inclusiveCounts.set(cursor, (inclusiveCounts.get(cursor) ?? 0) + 1);
      const node = nodes.get(cursor);
      if (node === undefined) break;
      framesLeafToRoot.push({
        functionName: node.callFrame.functionName ?? '(anonymous)',
        url: node.callFrame.url ?? '',
        scriptId: node.callFrame.scriptId,
        lineNumberZeroBased: node.callFrame.lineNumber,
        columnNumberZeroBased: node.callFrame.columnNumber,
      });
      cursor = node.parent ?? undefined;
    }
    if (framesLeafToRoot.length > 0) {
      const key = JSON.stringify(framesLeafToRoot);
      const aggregate = callStackCounts.get(key) ?? { framesLeafToRoot, sampleCount: 0 };
      aggregate.sampleCount += 1;
      callStackCounts.set(key, aggregate);
    }
  }

  const topFunctions = [...nodes.keys()]
    .filter(nodeId => (selfCounts.get(nodeId) ?? 0) > 0)
    .map(nodeId => {
      const node = nodes.get(nodeId);
      const callFrame = node?.callFrame;
      const selfSampleCount = selfCounts.get(nodeId) ?? 0;
      const inclusiveSampleCount = inclusiveCounts.get(nodeId) ?? 0;
      return {
        functionName: callFrame?.functionName ?? '(anonymous)',
        url: callFrame?.url ?? '',
        lineNumber: callFrame?.lineNumber ?? null,
        columnNumber: callFrame?.columnNumber ?? null,
        sampleCount: selfSampleCount,
        estimatedSelfMs: sampleWeightMs === null
          ? null
          : selfSampleCount * sampleWeightMs,
        estimatedInclusiveMs: sampleWeightMs === null
          ? null
          : inclusiveSampleCount * sampleWeightMs,
        inclusiveSampleCount,
      };
    })
    .sort((left, right) =>
      (right.estimatedSelfMs ?? right.sampleCount) -
      (left.estimatedSelfMs ?? left.sampleCount),
    )
    .slice(0, topN)
    .map(({ inclusiveSampleCount: _inclusiveSampleCount, ...entry }) => entry);

  const topCallStacks: V8CpuCallStackCount[] = [...callStackCounts.values()]
    .map(stack => ({
      framesLeafToRoot: stack.framesLeafToRoot,
      sampleCount: stack.sampleCount,
      estimatedSampledMs: sampleWeightMs === null
        ? null
        : stack.sampleCount * sampleWeightMs,
    }))
    .sort((left, right) =>
      right.sampleCount - left.sampleCount ||
      JSON.stringify(left.framesLeafToRoot).localeCompare(JSON.stringify(right.framesLeafToRoot)),
    )
    .slice(0, topN);

  return {
    sampleCount: selected.length,
    workloadWindowDurationMs,
    sampleWeightMs,
    topFunctions,
    topCallStacks,
  };
}

/**
 * Join Profile and ProfileChunk by process/profile identity, not event thread:
 * V8 emits ProfileChunk events from a different thread than the sampled thread.
 * The Profile event's trace timestamp is the anchor translated into Chromium's
 * trace clock. Per-sample deltas live beside cpuProfile in args.data.
 */
function analyzeV8Profiles(
  events: readonly unknown[],
  topN: number,
  workloadWindowResult: ChromiumTraceWorkloadWindowResult,
): V8CpuProfileAnalysis[] {
  const profiles = new Map<string, V8ProfileAccumulator>();
  for (const [sourceOrder, value] of events.entries()) {
    if (!isJsonRecord(value)) continue;
    const name = stringValue(value.name);
    if (name !== 'Profile' && name !== 'ProfileChunk') continue;
    const eventId = cpuProfileEventId(value);
    if (eventId === null) continue;

    const pid = integer(value.pid);
    const key = (pid === null ? 'unknown-pid' : String(pid)) + ':' + eventId;
    let profile = profiles.get(key);
    if (profile === undefined) {
      profile = {
        id: eventId,
        pid,
        tid: null,
        profileStartTraceTimeUs: null,
        profileAnchorCount: 0,
        nodes: new Map(),
        chunks: [],
        problems: [],
      };
      profiles.set(key, profile);
    }
    if (pid === null) profile.problems.push('Profile identity is missing a process ID.');

    if (name === 'Profile') {
      profile.profileAnchorCount += 1;
      const anchorUs = finiteNumber(value.ts);
      const profileTid = integer(value.tid);
      if (anchorUs === null) {
        profile.problems.push('Profile anchor event has no finite trace timestamp.');
      } else if (profile.profileStartTraceTimeUs === null) {
        profile.profileStartTraceTimeUs = anchorUs;
      }
      if (profileTid === null) {
        profile.problems.push('Profile anchor event has no valid sampled-thread ID.');
      } else if (profile.tid === null) {
        profile.tid = profileTid;
      }
      continue;
    }

    const data = cpuProfileData(value);
    const payload = cpuProfilePayload(value);
    if (payload === null) {
      profile.problems.push('ProfileChunk has no args.data.cpuProfile payload.');
      continue;
    }
    const rawSamples = asArray(payload.samples) ?? [];
    const rawTimeDeltas = asArray(data.timeDeltas);
    const nodes = asArray(payload.nodes) ?? [];
    const traceTimestampUs = finiteNumber(value.ts);
    if (traceTimestampUs === null) {
      profile.problems.push('ProfileChunk has no finite trace timestamp.');
    }
    if (!isNonEmptyArray(rawSamples)) {
      // A node-only update is valid without sample timestamps. Unexpected
      // non-empty deltas cannot be attached to a zero-sample update.
      if (!isNonEmptyArray(nodes)) {
        profile.problems.push('ProfileChunk contains neither node updates nor samples.');
        continue;
      }
      if (isNonEmptyArray(rawTimeDeltas ?? [])) {
        profile.problems.push('Node-only ProfileChunk unexpectedly contains timeDeltas.');
        profile.chunks.push({
          kind: 'invalid-node-update',
          traceTimestampUs,
          sourceOrder,
          nodes,
          timeDeltas: rawTimeDeltas as NonEmptyReadonlyArray<unknown>,
        });
      } else {
        profile.chunks.push({
          kind: 'node-update',
          traceTimestampUs,
          sourceOrder,
          nodes,
        });
      }
    } else if (
      rawTimeDeltas === null ||
      !isNonEmptyArray(rawTimeDeltas) ||
      rawTimeDeltas.length !== rawSamples.length
    ) {
      if (rawTimeDeltas === null) {
        profile.problems.push('ProfileChunk is missing args.data.timeDeltas.');
      } else {
        profile.problems.push(
          'ProfileChunk sample/timeDeltas length mismatch (' +
          rawSamples.length + ' samples, ' + rawTimeDeltas.length + ' deltas).',
        );
      }
      profile.chunks.push({
        kind: 'invalid-sample-batch',
        traceTimestampUs,
        sourceOrder,
        nodes,
        samples: rawSamples,
        timeDeltas: rawTimeDeltas,
      });
    } else {
      profile.chunks.push({
        kind: 'sample-batch',
        traceTimestampUs,
        sourceOrder,
        nodes,
        samples: rawSamples,
        timeDeltas: rawTimeDeltas,
      });
    }
    for (const nodeValue of nodes) {
      const decodedNode = decodeV8ProfileNode(nodeValue);
      if (decodedNode.kind === 'rejected') {
        profile.problems.push(decodedNode.reason);
        continue;
      }
      const existing = profile.nodes.get(decodedNode.node.id);
      if (existing !== undefined && !sameV8ProfileNode(existing, decodedNode.node)) {
        profile.problems.push(
          'V8 profile node ' + decodedNode.node.id +
          ' has conflicting definitions across ProfileChunks.',
        );
        continue;
      }
      profile.nodes.set(decodedNode.node.id, decodedNode.node);
    }
  }

  return [...profiles.values()].map(profile => {
    const problems = [...profile.problems];
    if (profile.profileAnchorCount !== 1 || profile.profileStartTraceTimeUs === null) {
      problems.push(
        'A unique Profile event is required to anchor ProfileChunk sample deltas to the Chromium trace clock.',
      );
    }
    if (profile.tid === null) {
      problems.push('The sampled thread identity is unavailable from the Profile anchor event.');
    }
    if (profile.chunks.length === 0) problems.push('No ProfileChunk events were found.');
    const nodeGraphProblems = validateV8ProfileNodeGraph(profile.nodes);
    problems.push(...nodeGraphProblems);

    const orderedChunks = [...profile.chunks].sort((left, right) =>
      (left.traceTimestampUs ?? Number.POSITIVE_INFINITY) -
      (right.traceTimestampUs ?? Number.POSITIVE_INFINITY) ||
      left.sourceOrder - right.sourceOrder,
    );
    const observations: V8CpuSampleObservation[] = [];
    let cumulativeDeltaUs = 0;
    let sequenceValid = profile.profileStartTraceTimeUs !== null && nodeGraphProblems.length === 0;
    let rawSampleCount = 0;
    let negativeTimeDeltaCount = 0;
    let sampleTimestampRegressionCount = 0;
    let previousSampleTimestampUs: number | null = null;

    for (const chunk of orderedChunks) {
      if (chunk.kind === 'node-update') continue;
      if (chunk.kind === 'invalid-node-update') {
        sequenceValid = false;
        continue;
      }
      rawSampleCount += chunk.samples.length;
      if (chunk.kind === 'invalid-sample-batch') {
        sequenceValid = false;
        continue;
      }
      for (const [sampleIndex, sampleValue] of chunk.samples.entries()) {
        const nodeId = integer(sampleValue);
        const deltaUs = decodeSignedSampleTimeDeltaUs(chunk.timeDeltas[sampleIndex]);
        if (nodeId === null || nodeId < 0) {
          problems.push('A ProfileChunk sample has an invalid V8 node ID.');
          sequenceValid = false;
          continue;
        }
        if (!profile.nodes.has(nodeId)) {
          problems.push('A ProfileChunk sample references absent V8 node ID ' + nodeId + '.');
          sequenceValid = false;
          continue;
        }
        if (deltaUs === null) {
          problems.push('A ProfileChunk has a non-integer or non-finite V8 sample-time delta.');
          sequenceValid = false;
          continue;
        }
        if (deltaUs < 0) negativeTimeDeltaCount += 1;
        if (!sequenceValid || profile.profileStartTraceTimeUs === null) continue;

        cumulativeDeltaUs += deltaUs;
        const timestampUs = profile.profileStartTraceTimeUs + cumulativeDeltaUs;
        if (previousSampleTimestampUs !== null && timestampUs < previousSampleTimestampUs) {
          sampleTimestampRegressionCount += 1;
        }
        observations.push({ nodeId, timestampUs, deltaUs });
        previousSampleTimestampUs = timestampUs;
      }
    }

    if (observations.length !== rawSampleCount) {
      sequenceValid = false;
      problems.push(
        'Not every V8 sample has a validated timestamp in the anchored trace clock.',
      );
    }
    const uniqueProblems = [...new Set(problems)];
    const timingAdmitted = sequenceValid && uniqueProblems.length === 0;
    const fullSummary = summarizeV8Samples(observations, profile.nodes, topN, null);
    const workloadWindows = workloadWindowResult.kind === 'admitted' && timingAdmitted
      ? workloadWindowResult.windows.map(window => ({
          window,
          samplingMethod: 'equal-sample-share' as const,
          ...summarizeV8Samples(observations, profile.nodes, topN, window),
        }))
      : [];

    const workloadScopeProblems = [
      ...(workloadWindowResult.kind === 'rejected' ? workloadWindowResult.reasons : []),
      ...uniqueProblems,
    ];
    return {
      pid: profile.pid,
      tid: profile.tid,
      profileId: profile.id,
      profileStartTraceTimeUs: profile.profileStartTraceTimeUs,
      sampleCount: rawSampleCount,
      negativeTimeDeltaCount,
      sampleTimestampRegressionCount,
      topFunctions: timingAdmitted ? fullSummary.topFunctions : [],
      topCallStacks: timingAdmitted ? fullSummary.topCallStacks : [],
      workloadScopeStatus: workloadWindowResult.kind === 'admitted' && timingAdmitted
        ? 'admitted'
        : 'rejected',
      workloadScopeProblems: [...new Set(workloadScopeProblems)],
      workloadWindows,
    };
  });
}


/**
 * Extract Chrome trace measurements and V8 CPU sample aggregates.
 * PipelineReporter values are presentation latency, not CPU time. V8 sample
 * weights are estimates and are reported separately from browser task/frame
 * timing and Vue operation counts.
 */
export function analyzeChromiumTrace(
  value: unknown,
  scenario: ChromiumTraceAnalysis['scenario'],
  topN = 20,
): ChromiumTraceAnalysis {
  if (!Number.isSafeInteger(topN) || topN < 1) {
    throw new RangeError('topN must be a positive safe integer.');
  }
  const events = readTraceEvents(value);
  const summaryName = `scenario:${scenario}:${summaryMarkName(scenario)}`;
  let summary: JsonRecord | null = null;
  const marks = new Set<string>();
  for (const eventValue of events) {
    if (!isJsonRecord(eventValue)) continue;
    const name = stringValue(eventValue.name);
    if (name === null) continue;
    if (name.startsWith(`scenario:${scenario}:`)) marks.add(name);
    if (name === summaryName) {
      const detail = eventUserTimingDetail(eventValue);
      if (isJsonRecord(detail)) summary = detail;
    }
  }

  const traceWindow = scenarioTraceWindow(events, scenario);
  const workloadWindowResult = decodeChromiumTraceWorkloadWindows(events, scenario);
  const v8CpuProfiles = analyzeV8Profiles(events, topN, workloadWindowResult);
  const v8WorkloadScopeStatus = v8CpuProfiles.length === 0
    ? 'not-applicable'
    : v8CpuProfiles.every(profile => profile.workloadScopeStatus === 'admitted')
      ? 'admitted'
      : 'rejected';
  const measuredPhaseMs: Record<string, Distribution> = {};
  const phaseNames = new Set<string>();
  for (const eventValue of events) {
    if (!isJsonRecord(eventValue)) continue;
    const name = stringValue(eventValue.name);
    const match = name === null
      ? null
      : new RegExp(`^scenario:${scenario}:(sample-[1-9][0-9]*)$`).exec(name);
    if (match?.[1]) phaseNames.add(match[1]);
  }
  for (const phaseName of phaseNames) {
    const phaseNameFull = `scenario:${scenario}:${phaseName}`;
    const durations = pairDurations(
      events,
      event => event.name === phaseNameFull,
      traceWindow,
    );
    measuredPhaseMs[phaseName] = summarizeNumbers(durations);
  }

  const frameDurations = pairDurations(
    events,
    event => event.name === 'PipelineReporter' &&
      typeof event.cat === 'string' &&
      event.cat.includes('disabled-by-default-devtools.timeline.frame'),
    traceWindow,
    event => {
      const id2 = isJsonRecord(event.id2) ? event.id2 : null;
      const frameId = id2?.local ?? event.id;
      return `${integer(event.pid) ?? 0}:${String(frameId ?? `${integer(event.tid) ?? 0}:${String(event.name)}`)}`;
    },
    'begin-timestamp',
  );
  let longTaskCount = 0;
  let longTaskTotalMs = 0;
  let vueRenderCount = 0;
  let vuePatchCount = 0;
  const memorySamples: Array<{
    readonly pid: number | null;
    readonly timestamp: number;
    readonly heapUsedBytes: number;
    readonly domNodes: number | null;
    readonly jsEventListeners: number | null;
    readonly documents: number | null;
  }> = [];
  for (const eventValue of events) {
    if (!isJsonRecord(eventValue)) continue;
    const eventTimestamp = finiteNumber(eventValue.ts);
    if (eventTimestamp === null || !isWithinTraceWindow(eventTimestamp, traceWindow)) continue;
    const name = stringValue(eventValue.name) ?? '';
    const args = eventArgs(eventValue);
    const data = isJsonRecord(args.data) ? args.data : args;
    if (name === 'LongTask' && eventValue.cat === 'blink' && eventValue.ph === 'I') {
      const seconds = finiteNumber(data.duration);
      longTaskCount += 1;
      if (seconds !== null && seconds >= 0) longTaskTotalMs += seconds * 1000;
    }
    if (/^vue-render-[0-9]+$/u.test(name) && eventValue.ph === 'I' &&
      stringValue(eventValue.cat)?.includes('blink.user_timing')) vueRenderCount += 1;
    if (/^vue-patch-[0-9]+$/u.test(name) && eventValue.ph === 'I' &&
      stringValue(eventValue.cat)?.includes('blink.user_timing')) vuePatchCount += 1;
    if (name === 'UpdateCounters') {
      const heapUsedBytes = finiteNumber(data.jsHeapSizeUsed);
      if (heapUsedBytes !== null && heapUsedBytes >= 0) {
        memorySamples.push({
          pid: integer(eventValue.pid),
          timestamp: eventTimestamp,
          heapUsedBytes,
          domNodes: finiteNumber(data.nodes),
          jsEventListeners: finiteNumber(data.jsEventListeners),
          documents: finiteNumber(data.documents),
        });
      }
    }
  }

  const memoryGroups = new Map<string, { readonly pid: number | null; readonly samples: typeof memorySamples }>();
  for (const sample of memorySamples) {
    const key = sample.pid === null ? 'unknown' : String(sample.pid);
    const group: { readonly pid: number | null; readonly samples: typeof memorySamples } =
      memoryGroups.get(key) ?? { pid: sample.pid, samples: [] };
    group.samples.push(sample);
    memoryGroups.set(key, group);
  }
  const memoryProcesses: ChromiumMemoryProcessCounters[] = [...memoryGroups.values()]
    .map(group => {
      const samples = [...group.samples].sort((left, right) => left.timestamp - right.timestamp);
      const heapValues = samples.map(sample => sample.heapUsedBytes);
      const optionalDistribution = (select: (sample: typeof samples[number]) => number | null): Distribution =>
        summarizeNumbers(samples.flatMap(sample => {
          const value = select(sample);
          return value === null ? [] : [value];
        }));
      return {
        pid: group.pid,
        sampleCount: samples.length,
        jsHeapUsedBytes: summarizeNumbers(heapValues),
        domNodes: optionalDistribution(sample => sample.domNodes),
        jsEventListeners: optionalDistribution(sample => sample.jsEventListeners),
        documents: optionalDistribution(sample => sample.documents),
        firstToLastHeapDeltaBytes: heapValues.length > 1
          ? (heapValues[heapValues.length - 1] ?? 0) - (heapValues[0] ?? 0)
          : null,
        peakHeapUsedBytes: heapValues.length > 0 ? Math.max(...heapValues) : null,
      };
    })
    .sort((left, right) => (left.pid ?? -1) - (right.pid ?? -1));
  const memoryCounters: ChromiumMemoryCounters = {
    sampleCount: memorySamples.length,
    processes: memoryProcesses,
  };

  const collectorNames = ['MajorGC', 'MinorGC', 'GCEvent'] as const;
  const hasCollectorCategory = (event: JsonRecord, name: typeof collectorNames[number]): boolean =>
    typeof event.cat === 'string' &&
    (event.cat.includes('v8') || (name === 'GCEvent' && event.cat.includes('devtools.timeline')));
  const collectorPids = new Set<number | null>();
  for (const value of events) {
    if (
      isJsonRecord(value) &&
      collectorNames.some(name => value.name === name && hasCollectorCategory(value, name))
    ) {
      collectorPids.add(integer(value.pid));
    }
  }
  const gcCollectorEvents: ChromiumGcCollectorAnalysis[] = [...collectorPids]
    .flatMap(pid => collectorNames.map(name => {
      const matchingEvents = events.filter((value): value is JsonRecord =>
        isJsonRecord(value) &&
        value.name === name &&
        integer(value.pid) === pid &&
        hasCollectorCategory(value, name),
      );
      const durationMs = pairDurations(
        events,
        event => event.name === name &&
          integer(event.pid) === pid &&
          hasCollectorCategory(event, name),
        traceWindow,
      );
      const heapBefore = matchingEvents.flatMap(event => {
        const timestamp = finiteNumber(event.ts);
        const value = finiteNumber(eventArgs(event).usedHeapSizeBefore);
        return timestamp !== null && isWithinTraceWindow(timestamp, traceWindow) && value !== null
          ? [value]
          : [];
      });
      const heapAfter = matchingEvents.flatMap(event => {
        const timestamp = finiteNumber(event.ts);
        const value = finiteNumber(eventArgs(event).usedHeapSizeAfter);
        return timestamp !== null && isWithinTraceWindow(timestamp, traceWindow) && value !== null
          ? [value]
          : [];
      });
      const eventCount = matchingEvents.filter(event => {
        const timestamp = finiteNumber(event.ts);
        return timestamp !== null && isWithinTraceWindow(timestamp, traceWindow) &&
          (event.ph === 'X' || event.ph === 'b');
      }).length;
      return {
        pid,
        name,
        eventCount,
        durationMs: summarizeDurationMs(durationMs),
        usedHeapSizeBeforeBytes: summarizeNumbers(heapBefore),
        usedHeapSizeAfterBytes: summarizeNumbers(heapAfter),
      };
    }))
    .filter(item => item.eventCount > 0 || item.durationMs.sampleCount > 0);

  const gcPhaseKeys = new Set<string>();
  for (const value of events) {
    if (
      isJsonRecord(value) &&
      typeof value.name === 'string' &&
      /^V8\.GC/i.test(value.name) &&
      typeof value.cat === 'string' &&
      value.cat.includes('v8.gc')
    ) {
      gcPhaseKeys.add(`${integer(value.pid) ?? 'unknown'}:${value.name}`);
    }
  }
  const gcPhaseEvents: ChromiumGcPhaseAnalysis[] = [...gcPhaseKeys].sort().map(key => {
    const separator = key.indexOf(':');
    const pidToken = key.slice(0, separator);
    const name = key.slice(separator + 1);
    const pid = pidToken === 'unknown' ? null : Number(pidToken);
    const durations = pairDurations(
      events,
      event => event.name === name &&
        integer(event.pid) === pid &&
        typeof event.cat === 'string' &&
        event.cat.includes('v8.gc'),
      traceWindow,
    );
    return {
      pid,
      name,
      eventCount: durations.length,
      durationMs: summarizeNumbers(durations),
    };
  });

  const gcWorkloadWindows: ChromiumGcWorkloadWindowAnalysis[] =
    workloadWindowResult.kind === 'admitted'
      ? workloadWindowResult.windows.map(window => {
          const scopedWindow: TraceTimeWindow = { start: window.startUs, end: window.endUs };
          const collectorEvents: ChromiumGcCollectorAnalysis[] = [...collectorPids]
            .flatMap(pid => collectorNames.map(name => {
              const matchingEvents = events.filter((value): value is JsonRecord =>
                isJsonRecord(value) &&
                value.name === name &&
                integer(value.pid) === pid &&
                hasCollectorCategory(value, name),
              );
              const durationSamplesMs = pairDurations(
                events,
                event => event.name === name &&
                  integer(event.pid) === pid &&
                  hasCollectorCategory(event, name),
                scopedWindow,
              );
              const durationMs = summarizeDurationMs(durationSamplesMs);
              const heapBefore = matchingEvents.flatMap(event => {
                const timestamp = finiteNumber(event.ts);
                const value = finiteNumber(eventArgs(event).usedHeapSizeBefore);
                return timestamp !== null && isWithinTraceWindow(timestamp, scopedWindow) && value !== null
                  ? [value]
                  : [];
              });
              const heapAfter = matchingEvents.flatMap(event => {
                const timestamp = finiteNumber(event.ts);
                const value = finiteNumber(eventArgs(event).usedHeapSizeAfter);
                return timestamp !== null && isWithinTraceWindow(timestamp, scopedWindow) && value !== null
                  ? [value]
                  : [];
              });
              return {
                pid,
                name,
                eventCount: durationMs.sampleCount,
                durationMs,
                usedHeapSizeBeforeBytes: summarizeNumbers(heapBefore),
                usedHeapSizeAfterBytes: summarizeNumbers(heapAfter),
              };
            }))
            .filter(item => item.eventCount > 0);
          const phaseEvents: ChromiumGcPhaseAnalysis[] = [...gcPhaseKeys].sort().map(key => {
            const separator = key.indexOf(':');
            const pidToken = key.slice(0, separator);
            const name = key.slice(separator + 1);
            const pid = pidToken === 'unknown' ? null : Number(pidToken);
            const durations = pairDurations(
              events,
              event => event.name === name &&
                integer(event.pid) === pid &&
                typeof event.cat === 'string' &&
                event.cat.includes('v8.gc'),
              scopedWindow,
            );
            return { pid, name, eventCount: durations.length, durationMs: summarizeNumbers(durations) };
          }).filter(item => item.eventCount > 0);
          return { window, collectorEvents, phaseEvents };
        })
      : [];

  return {
    schemaVersion: 1,
    kind: 'chromium-trace-analysis',
    eventCount: events.length,
    scenario,
    summary,
    scenarioMarkNames: [...marks].sort(),
    scenarioWindowAvailable: traceWindow !== null,
    measuredPhaseMs,
    frames: summarizeNumbers(frameDurations),
    overBudgetFrames60Hz: frameDurations.filter(duration => duration > FRAME_BUDGET_60HZ_MS).length,
    overBudgetFrames2x: frameDurations.filter(duration => duration > FRAME_BUDGET_2X_MS).length,
    longTaskCount,
    longTaskTotalMs,
    vueRenderCount,
    vuePatchCount,
    memoryCountersAvailable: memorySamples.length > 0,
    memoryCounters,
    gcCollectorEventsObserved: gcCollectorEvents.length > 0,
    gcCollectorEvents,
    gcPhaseEventsObserved: gcPhaseEvents.length > 0,
    gcPhaseEvents,
    gcWorkloadWindows,
    workloadWindows: workloadWindowResult.windows,
    workloadWindowStatus: workloadWindowResult.kind,
    workloadWindowProblems: workloadWindowResult.kind === 'rejected' ? workloadWindowResult.reasons : [],
    v8WorkloadScopeStatus,
    v8CpuProfiles,
    limitations: [
      'PipelineReporter durations are browser pipeline latency-to-present, not isolated CPU or paint duration.',
      'Blink LongTask values are long-task observations; they are not GC pause measurements.',
      'MajorGC/MinorGC durations are reported from their explicit trace spans; their presence depends on trace categories and browser version.',
      'V8.GC phase scopes are separately reported; nested phases must not be summed as if they were disjoint pauses.',
      'UpdateCounters are sampled heap/DOM counters, not allocation-stack or retained-heap evidence.',
      'V8 workload attribution is a statistical sample-share estimate: each selected stack sample receives equal weight within its independently measured User Timing window; this is not exact per-call CPU or wall-clock time.',
      'V8 ProfileChunk timeDeltas are signed timestamp differences. Negative values are accumulated without clamping and timestamp regressions are counted, not treated as invalid duration observations.',
      'When scenario start/end marks are absent, frame, LongTask, and Vue counts cover the complete trace and cannot be attributed to the scenario.',
      'Scenario sample spans are extracted from their own User Timing phase markers, not inferred from whole-trace duration.',
      'Whole-profile stack counts are not workload attribution; only samples whose reconstructed timestamps fall inside an admitted User Timing window contribute to scoped estimates.',
      'Chrome trace event names, categories, and phase encodings are versioned browser output; missing tracks are reported as absent rather than as zero-cost work.',
    ],
  };
}

function compactDistribution(
  value: unknown,
  expectedSampleCount: number,
): CompactDistribution | null {
  if (!isJsonRecord(value)) return null;
  const sampleCount = integer(value.sampleCount);
  const median = finiteNumber(value.median);
  const p90 = finiteNumber(value.p90);
  if (
    sampleCount !== expectedSampleCount ||
    median === null || median < 0 ||
    p90 === null || p90 < median
  ) return null;
  return { sampleCount, median, p90 };
}

/**
 * Decode page-driven timed-autorepeat evidence independently of the
 * fixed-command workload comparator. Repetition-to-repetition variation in
 * processed work is retained as an input-path observation; it is not silently
 * treated as equivalent application work.
 *
 * Older schema-3 summaries lack an explicit stimulus discriminant. For this
 * named scenario, its repeat schedule and per-event evidence identify the
 * legacy synthetic timed-autorepeat protocol.
 */
export function decodeTimedAutorepeatEvidence(
  value: unknown,
): TimedAutorepeatEvidenceResult {
  const reasons: string[] = [];
  if (!isJsonRecord(value)) {
    return { kind: 'rejected', reasons: ['keyboard summary is not an object.'] };
  }
  if (value.scenario !== 'keyboard-autorepeat') reasons.push('summary scenario is not keyboard-autorepeat.');
  const stimulus = isJsonRecord(value.stimulus) ? value.stimulus : null;
  if (stimulus !== null && stimulus.kind !== 'synthetic-timed-autorepeat') {
    reasons.push('keyboard summary declares an unsupported stimulus kind.');
  }
  const graphWitness = isJsonRecord(value.graphWitness) ? value.graphWitness : null;
  const graphStructuralChecksum = stringValue(graphWitness?.structuralChecksum);
  if (graphStructuralChecksum === null || graphStructuralChecksum.length === 0) {
    reasons.push('keyboard summary has no graph structural checksum.');
  }
  const environment = isJsonRecord(value.environment) ? value.environment : null;
  const viewportValue = isJsonRecord(environment?.viewport) ? environment.viewport : null;
  const platform = stringValue(environment?.platform);
  const hardwareConcurrency = integer(environment?.hardwareConcurrency);
  const viewportWidth = integer(viewportValue?.width);
  const viewportHeight = integer(viewportValue?.height);
  const deviceScaleFactor = finiteNumber(environment?.deviceScaleFactor);
  if (
    platform === null || platform.length === 0 ||
    hardwareConcurrency === null || hardwareConcurrency < 1 ||
    viewportWidth === null || viewportWidth < 1 ||
    viewportHeight === null || viewportHeight < 1 ||
    deviceScaleFactor === null || deviceScaleFactor <= 0
  ) reasons.push('keyboard summary environment witness is incomplete.');

  const initialDelayMs = finiteNumber(value.initialDelayMs);
  const requestedRepeatHz = finiteNumber(value.repeatHz);
  const repeatsPerSample = integer(value.repeatsPerSample);
  const requestedKeydownsPerSample =
    value.requestedKeydownsPerSample === undefined
      ? (repeatsPerSample === null ? null : repeatsPerSample + 1)
      : integer(value.requestedKeydownsPerSample);
  const mainlineNodeCount = integer(value.mainlineNodeCount);
  const warmupCount = integer(value.warmupCount);
  const repetitionCount = integer(value.repetitionCount);
  const measured = asArray(value.measured);
  if (
    initialDelayMs === null || initialDelayMs <= 0 ||
    requestedRepeatHz === null || requestedRepeatHz <= 0 ||
    requestedKeydownsPerSample === null || requestedKeydownsPerSample < 1 ||
    repeatsPerSample === null || repeatsPerSample < 0 ||
    requestedKeydownsPerSample !== repeatsPerSample + 1 ||
    mainlineNodeCount === null || mainlineNodeCount < 2 ||
    warmupCount === null || warmupCount < 0 ||
    repetitionCount === null || repetitionCount < 5 ||
    measured === null || measured.length !== repetitionCount
  ) reasons.push('keyboard summary has invalid requested schedule or repetition metadata.');

  const samples: TimedAutorepeatSampleEvidence[] = [];
  if (measured !== null) {
    for (const [sampleIndex, sampleValue] of measured.entries()) {
      if (!isJsonRecord(sampleValue)) {
        reasons.push(`keyboard measured sample ${sampleIndex + 1} is not an object.`);
        continue;
      }
      const delivered = integer(sampleValue.deliveredKeydownCount);
      const claimed = integer(sampleValue.claimedKeydownCount);
      const prevented = integer(sampleValue.browserDefaultPreventedCount);
      const invocations = integer(sampleValue.navigationHandlerInvocationCount);
      const transitions = integer(sampleValue.cursorTransitionCount);
      const steps = integer(sampleValue.actualNavigationSteps);
      const finalCursorIndex = integer(sampleValue.finalCursorIndex);
      const availableMainlineSteps = integer(sampleValue.availableMainlineSteps);
      const coalesced = integer(sampleValue.coalescedKeydownCount);
      const coalescingRatio = finiteNumber(sampleValue.coalescingRatio);
      const registryClaims = asArray(sampleValue.registryClaimedEventIndices);
      const navigationEvents = asArray(sampleValue.navigationEventIndices);
      const cursorPath = asArray(sampleValue.resultingCursorPathIndices);
      const processed = asArray(sampleValue.processedCursorIndices);
      const expectedDeliveryCount = requestedKeydownsPerSample ?? -1;

      const orderedIndices = (indices: readonly unknown[], maximum: number): boolean =>
        indices.every((entry, index) => {
          const parsed = integer(entry);
          const previous = index === 0 ? -1 : integer(indices[index - 1]);
          return parsed !== null && parsed >= 0 && parsed < maximum &&
            previous !== null && parsed > previous;
        });
      const exactSequence = (actual: readonly unknown[], expected: readonly number[]): boolean =>
        actual.length === expected.length &&
        actual.every((entry, index) => integer(entry) === expected[index]);

      const interArrival = compactDistribution(
        sampleValue.interArrivalMs,
        Math.max(0, expectedDeliveryCount - 1),
      );
      const dispatchDuration = compactDistribution(
        sampleValue.dispatchDurationMs,
        expectedDeliveryCount,
      );
      const scheduleLateness = sampleValue.scheduleLatenessMs === undefined ||
        sampleValue.scheduleLatenessMs === null
        ? null
        : compactDistribution(sampleValue.scheduleLatenessMs, expectedDeliveryCount);
      const sampleValid =
        delivered !== null && delivered === expectedDeliveryCount &&
        claimed !== null && claimed === delivered &&
        prevented !== null && prevented === claimed &&
        invocations !== null && transitions !== null && steps !== null &&
        finalCursorIndex !== null && finalCursorIndex === steps &&
        availableMainlineSteps !== null &&
        availableMainlineSteps === (mainlineNodeCount ?? -1) - 1 &&
        steps >= 0 && steps <= availableMainlineSteps &&
        invocations <= claimed && transitions === invocations && steps === transitions &&
        coalesced !== null && coalesced === claimed - invocations &&
        coalescingRatio !== null && coalescingRatio >= 0 && coalescingRatio <= 1 &&
        Math.abs(coalescingRatio - (claimed === 0 ? 0 : coalesced / claimed)) < 1e-9 &&
        registryClaims !== null && registryClaims.length === claimed &&
        orderedIndices(registryClaims, delivered) &&
        navigationEvents !== null && navigationEvents.length === invocations &&
        navigationEvents.every(entry => registryClaims.includes(entry)) &&
        orderedIndices(navigationEvents, delivered) &&
        cursorPath !== null && exactSequence(
          cursorPath,
          Array.from({ length: Math.max(0, steps + 1) }, (_unused, index) => index),
        ) &&
        processed !== null && exactSequence(
          processed,
          Array.from({ length: Math.max(0, transitions) }, (_unused, index) => index + 1),
        ) &&
        interArrival !== null && dispatchDuration !== null &&
        (sampleValue.scheduleLatenessMs === undefined ||
          sampleValue.scheduleLatenessMs === null || scheduleLateness !== null) &&
        finiteNumber(sampleValue.elapsedMs) !== null &&
        (sampleValue.initialDelayObservedMs === null ||
          (finiteNumber(sampleValue.initialDelayObservedMs) !== null &&
            (finiteNumber(sampleValue.initialDelayObservedMs) ?? -1) >= 0));

      if (!sampleValid) {
        reasons.push(
          `keyboard measured sample ${sampleIndex + 1} has inconsistent delivery, claim, handler, cursor, or timing evidence.`,
        );
        continue;
      }
      samples.push({
        sampleIndex,
        deliveredKeydownCount: delivered!,
        claimedKeydownCount: claimed!,
        navigationHandlerInvocationCount: invocations!,
        actualNavigationSteps: steps!,
        coalescedKeydownCount: coalesced!,
        coalescingRatio: coalescingRatio!,
        interArrivalMs: interArrival!,
        dispatchDurationMs: dispatchDuration!,
        scheduleLatenessMs: scheduleLateness,
      });
    }
  }

  if (typeof value.navigationWorkloadEquivalent !== 'boolean') {
    reasons.push('keyboard summary does not report its within-browser repetition-equivalence result.');
  }
  if (reasons.length > 0) return { kind: 'rejected', reasons: [...new Set(reasons)] };

  const scheduleLatenessMedians = samples
    .map(sample => sample.scheduleLatenessMs?.median)
    .filter((median): median is number => median !== undefined);
  return {
    kind: 'admitted',
    evidence: {
      kind: 'synthetic-timed-autorepeat',
      graphStructuralChecksum: graphStructuralChecksum!,
      platform: platform!,
      hardwareConcurrency: hardwareConcurrency!,
      viewport: { width: viewportWidth!, height: viewportHeight! },
      deviceScaleFactor: deviceScaleFactor!,
      initialDelayMs: initialDelayMs!,
      requestedRepeatHz: requestedRepeatHz!,
      requestedIntervalMs: 1000 / requestedRepeatHz!,
      requestedKeydownsPerSample: requestedKeydownsPerSample!,
      mainlineNodeCount: mainlineNodeCount!,
      withinBrowserSamplesEquivalent: value.navigationWorkloadEquivalent as boolean,
      samples,
      actualNavigationSteps: summarizeNumbers(samples.map(sample => sample.actualNavigationSteps)),
      navigationHandlerInvocations: summarizeNumbers(samples.map(sample => sample.navigationHandlerInvocationCount)),
      coalescingRatio: summarizeNumbers(samples.map(sample => sample.coalescingRatio)),
      interArrivalMedianMs: summarizeNumbers(samples.map(sample => sample.interArrivalMs.median)),
      dispatchDurationMedianMs: summarizeNumbers(samples.map(sample => sample.dispatchDurationMs.median)),
      scheduleLatenessMedianMs: scheduleLatenessMedians.length > 0
        ? summarizeNumbers(scheduleLatenessMedians)
        : null,
    },
  };
}



/**
 * Decode the fixed-cursor TreeWidget presentation witness independently from
 * timed-autorepeat workload admission. Missing or malformed DOM geometry must
 * never be silently interpreted as zero visible lines.
 */
export function decodeTreePresentationMilestoneEvidence(
  summaryValue: unknown,
): TreePresentationMilestoneEvidenceResult {
  const reasons: string[] = [];
  if (!isJsonRecord(summaryValue)) {
    return { kind: 'rejected', reasons: ['keyboard summary is not an object'] };
  }
  const value = isJsonRecord(summaryValue.presentationMilestone)
    ? summaryValue.presentationMilestone
    : null;
  if (value === null) {
    return { kind: 'rejected', reasons: ['fixed-cursor tree presentation milestone is missing'] };
  }
  if (value.kind !== 'fixed-mainline-cursor') {
    reasons.push('presentation milestone kind must be fixed-mainline-cursor');
  }
  if (value.command !== 'nav.goTo') {
    reasons.push('presentation milestone command must be nav.goTo');
  }

  const targetPathIndex = integer(value.targetPathIndex);
  const pathNodeCount = integer(value.pathNodeCount);
  const mainlineNodeCount = integer(summaryValue.mainlineNodeCount);
  const commandDispatchMs = finiteNumber(value.commandDispatchMs);
  const vueFlushMs = finiteNumber(value.vueFlushMs);
  const twoFrameSettleMs = finiteNumber(value.twoFrameSettleMs);
  const elapsedMs = finiteNumber(value.elapsedMs);
  if (
    targetPathIndex === null || pathNodeCount === null || pathNodeCount < 2 ||
    targetPathIndex < 0 ||
    targetPathIndex >= pathNodeCount ||
    targetPathIndex !== Math.floor((pathNodeCount - 1) / 2) ||
    mainlineNodeCount === null || mainlineNodeCount !== pathNodeCount
  ) {
    reasons.push('presentation milestone path length or midpoint target is invalid');
  }
  if (
    commandDispatchMs === null || commandDispatchMs < 0 ||
    vueFlushMs === null || vueFlushMs < 0 ||
    twoFrameSettleMs === null || twoFrameSettleMs < 0 ||
    elapsedMs === null || elapsedMs < 0 ||
    (elapsedMs !== null && twoFrameSettleMs !== null && elapsedMs < twoFrameSettleMs)
  ) {
    reasons.push('presentation milestone timing phases are invalid');
  }

  const witness = isJsonRecord(value.viewportWitness) ? value.viewportWitness : null;
  const environment = isJsonRecord(summaryValue.environment) ? summaryValue.environment : null;
  const pageViewportValue = isJsonRecord(environment?.viewport) ? environment.viewport : null;
  const pageViewportWidth = integer(pageViewportValue?.width);
  const pageViewportHeight = integer(pageViewportValue?.height);
  if (
    pageViewportWidth === null || pageViewportWidth < 1 ||
    pageViewportHeight === null || pageViewportHeight < 1
  ) {
    reasons.push('presentation milestone page viewport is missing or invalid');
  }
  if (witness === null) {
    reasons.push('presentation milestone viewport witness is missing');
    return { kind: 'rejected', reasons: [...new Set(reasons)] };
  }
  const orientation = stringValue(witness.orientation);
  const cellSizePx = finiteNumber(witness.cellSizePx);
  const witnessPathNodeCount = integer(witness.pathNodeCount);
  const cursorPathIndex = integer(witness.cursorPathIndex);
  const witnessTargetPathIndex = integer(witness.targetPathIndex);
  const visibleMainlineLineCount = integer(witness.visibleMainlineLineCount);
  const targetCursorCenterVisible = witness.targetCursorCenterVisible;
  const treeLayoutValue = isJsonRecord(witness.treeLayoutWitness)
    ? witness.treeLayoutWitness
    : null;
  const treeVisibleNodeCount = integer(treeLayoutValue?.visibleNodeCount);
  const treeVisibleEdgeCount = integer(treeLayoutValue?.visibleEdgeCount);
  const treeLayoutChecksum = stringValue(treeLayoutValue?.layoutChecksum);
  if (
    (orientation !== 'vertical' && orientation !== 'horizontal') ||
    cellSizePx === null || cellSizePx <= 0 ||
    pathNodeCount === null || witnessPathNodeCount !== pathNodeCount ||
    targetPathIndex === null || witnessTargetPathIndex !== targetPathIndex ||
    cursorPathIndex === null || cursorPathIndex !== targetPathIndex ||
    typeof targetCursorCenterVisible !== 'boolean' ||
    treeLayoutValue === null ||
    treeVisibleNodeCount === null || treeVisibleNodeCount < (pathNodeCount ?? 0) ||
    treeVisibleEdgeCount === null || treeVisibleEdgeCount < (pathNodeCount ?? 0) - 1 ||
    treeLayoutChecksum === null || treeLayoutChecksum.length === 0
  ) {
    reasons.push('presentation milestone tree layout or cursor witness is incomplete');
  }

  const decodePathIndices = (field: string): number[] | null => {
    const raw = asArray(witness[field]);
    if (raw === null) {
      reasons.push('presentation milestone ' + field + ' must be an array');
      return null;
    }
    const decoded: number[] = [];
    let previous = -1;
    for (const [index, rawValue] of raw.entries()) {
      const parsed = integer(rawValue);
      if (
        parsed === null || pathNodeCount === null ||
        parsed < 0 || parsed >= pathNodeCount || parsed <= previous
      ) {
        reasons.push('presentation milestone ' + field + ' contains an invalid or unordered path index at position ' + index);
        return null;
      }
      decoded.push(parsed);
      previous = parsed;
    }
    return decoded;
  };
  const visiblePathIndices = decodePathIndices('visibleMainlinePathIndices');
  const intersectingPathIndices = decodePathIndices('intersectingMainlinePathIndices');
  const partialPathIndices = decodePathIndices('partiallyVisibleMainlinePathIndices');
  const fullyVisiblePathIndices = decodePathIndices('fullyVisibleMainlinePathIndices');
  if (
    visiblePathIndices === null || intersectingPathIndices === null ||
    partialPathIndices === null || fullyVisiblePathIndices === null
  ) {
    reasons.push('presentation milestone visibility index sets are incomplete');
  } else {
    const intersecting = new Set(intersectingPathIndices);
    const partial = new Set(partialPathIndices);
    const fullyVisible = new Set(fullyVisiblePathIndices);
    if (visibleMainlineLineCount !== visiblePathIndices.length) {
      reasons.push('visible mainline line count disagrees with visible path indices');
    }
    if (!visiblePathIndices.every(index => intersecting.has(index))) {
      reasons.push('centre-visible mainline nodes are not a subset of intersecting nodes');
    }
    if (
      partialPathIndices.some(index => fullyVisible.has(index)) ||
      [...partialPathIndices, ...fullyVisiblePathIndices].length !== intersectingPathIndices.length ||
      !intersectingPathIndices.every(index => partial.has(index) || fullyVisible.has(index))
    ) {
      reasons.push('partial and fully-visible mainline nodes do not partition intersecting nodes');
    }
    if (
      typeof targetCursorCenterVisible === 'boolean' &&
      targetCursorCenterVisible !== visiblePathIndices.includes(targetPathIndex ?? -1)
    ) {
      reasons.push('target cursor visibility disagrees with the visible mainline path indices');
    }
  }

  const decodeRect = (record: unknown, label: string, allowEmpty: boolean): TreePresentationScreenRect | null => {
    if (!isJsonRecord(record)) {
      reasons.push('presentation milestone ' + label + ' rectangle is missing');
      return null;
    }
    const left = finiteNumber(record.left);
    const top = finiteNumber(record.top);
    const right = finiteNumber(record.right);
    const bottom = finiteNumber(record.bottom);
    if (
      left === null || top === null || right === null || bottom === null ||
      (allowEmpty ? right < left || bottom < top : right <= left || bottom <= top)
    ) {
      reasons.push('presentation milestone ' + label + ' rectangle is invalid');
      return null;
    }
    return { left, top, right, bottom };
  };
  const viewportValue = isJsonRecord(witness.viewport) ? witness.viewport : null;
  if (viewportValue === null) {
    reasons.push('presentation milestone scrollport geometry is missing');
    return { kind: 'rejected', reasons: [...new Set(reasons)] };
  }
  const scrollport = decodeRect(viewportValue.scrollport, 'scrollport', false);
  const visibleClip = decodeRect(viewportValue.visibleClip, 'visible clip', true);
  const clientWidthPx = integer(viewportValue.clientWidthPx);
  const clientHeightPx = integer(viewportValue.clientHeightPx);
  const scrollWidthPx = integer(viewportValue.scrollWidthPx);
  const scrollHeightPx = integer(viewportValue.scrollHeightPx);
  const scrollLeftPx = finiteNumber(viewportValue.scrollLeftPx);
  const scrollTopPx = finiteNumber(viewportValue.scrollTopPx);
  if (
    clientWidthPx === null || clientWidthPx < 1 ||
    clientHeightPx === null || clientHeightPx < 1 ||
    scrollWidthPx === null || scrollWidthPx < clientWidthPx ||
    scrollHeightPx === null || scrollHeightPx < clientHeightPx ||
    scrollLeftPx === null || scrollLeftPx < 0 ||
    scrollTopPx === null || scrollTopPx < 0 ||
    scrollport === null || visibleClip === null
  ) {
    reasons.push('presentation milestone scrollport dimensions or offsets are invalid');
  } else if (
    Math.abs((scrollport.right - scrollport.left) - clientWidthPx) > 0.01 ||
    Math.abs((scrollport.bottom - scrollport.top) - clientHeightPx) > 0.01 ||
    visibleClip.left < scrollport.left - 0.01 ||
    visibleClip.top < scrollport.top - 0.01 ||
    visibleClip.right > scrollport.right + 0.01 ||
    visibleClip.bottom > scrollport.bottom + 0.01 ||
    visibleClip.left < 0 || visibleClip.top < 0 ||
    (pageViewportWidth !== null && visibleClip.right > pageViewportWidth + 0.01) ||
    (pageViewportHeight !== null && visibleClip.bottom > pageViewportHeight + 0.01)
  ) {
    reasons.push('presentation milestone effective clip disagrees with the TreeWidget scrollport');
  }

  if (reasons.length > 0) {
    return { kind: 'rejected', reasons: [...new Set(reasons)] };
  }

  return {
    kind: 'admitted',
    evidence: {
      kind: 'fixed-mainline-cursor',
      command: 'nav.goTo',
      targetPathIndex: targetPathIndex!,
      pathNodeCount: pathNodeCount!,
      commandDispatchMs: commandDispatchMs!,
      vueFlushMs: vueFlushMs!,
      twoFrameSettleMs: twoFrameSettleMs!,
      elapsedMs: elapsedMs!,
      viewportWitness: {
        orientation: orientation as 'vertical' | 'horizontal',
        cellSizePx: cellSizePx!,
        pathNodeCount: witnessPathNodeCount!,
        treeLayoutWitness: {
          visibleNodeCount: treeVisibleNodeCount!,
          visibleEdgeCount: treeVisibleEdgeCount!,
          layoutChecksum: treeLayoutChecksum!,
        },
        cursorPathIndex: cursorPathIndex!,
        targetPathIndex: witnessTargetPathIndex!,
        visibleMainlinePathIndices: visiblePathIndices!,
        visibleMainlineLineCount: visibleMainlineLineCount!,
        targetCursorCenterVisible: targetCursorCenterVisible as boolean,
        intersectingMainlinePathIndices: intersectingPathIndices!,
        partiallyVisibleMainlinePathIndices: partialPathIndices!,
        fullyVisibleMainlinePathIndices: fullyVisiblePathIndices!,
        viewport: {
          scrollport: scrollport!,
          visibleClip: visibleClip!,
          clientWidthPx: clientWidthPx!,
          clientHeightPx: clientHeightPx!,
          scrollWidthPx: scrollWidthPx!,
          scrollHeightPx: scrollHeightPx!,
          scrollLeftPx: scrollLeftPx!,
          scrollTopPx: scrollTopPx!,
        },
      },
    },
  };
}

function jsonEqual(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function collectWorkloadWitnessDifferences(
  reference: JsonRecord,
  observed: JsonRecord,
  context: {
    readonly browser: string;
    readonly capture: string;
    readonly referenceCapture: string;
  },
): WorkloadWitnessDifference[] {
  const differences: WorkloadWitnessDifference[] = [];
  const visit = (
    path: string,
    referenceValue: unknown,
    observedValue: unknown,
    referencePresent: boolean,
    observedPresent: boolean,
  ): void => {
    if (
      referencePresent && observedPresent &&
      isJsonRecord(referenceValue) && isJsonRecord(observedValue)
    ) {
      const keys = [...new Set([
        ...Object.keys(referenceValue),
        ...Object.keys(observedValue),
      ])].sort();
      for (const key of keys) {
        visit(
          path.length === 0 ? key : path + '.' + key,
          referenceValue[key],
          observedValue[key],
          Object.hasOwn(referenceValue, key),
          Object.hasOwn(observedValue, key),
        );
      }
      return;
    }
    if (
      referencePresent === observedPresent &&
      (!referencePresent || jsonEqual(referenceValue, observedValue))
    ) return;

    differences.push({
      ...context,
      path: path.length === 0 ? '$' : path,
      reference: referencePresent
        ? { kind: 'present', value: referenceValue }
        : { kind: 'missing' },
      observed: observedPresent
        ? { kind: 'present', value: observedValue }
        : { kind: 'missing' },
    });
  };
  visit('', reference, observed, true, true);
  return differences;
}

function formatWorkloadWitnessValue(value: WorkloadWitnessValue): string {
  if (value.kind === 'missing') return '<missing>';
  return JSON.stringify(value.value) ?? String(value.value);
}

function decodeHostDisplayWitness(value: unknown): HostDisplayWitness | null {
  if (!isJsonRecord(value)) return null;
  const display = stringValue(value.display);
  const width = integer(value.screenWidth);
  const height = integer(value.screenHeight);
  const outputs = asArray(value.connectedOutputs);
  if (
    value.backend !== 'x11' ||
    value.probe !== 'xrandr --query' ||
    display === null || display.length === 0 ||
    width === null || width <= 0 ||
    height === null || height <= 0 ||
    outputs === null || outputs.length === 0
  ) return null;

  const connectedOutputs: HostDisplayOutputWitness[] = [];
  for (const output of outputs) {
    if (!isJsonRecord(output)) return null;
    const name = stringValue(output.name);
    const geometry = stringValue(output.geometry);
    if (name === null || name.length === 0 || geometry === null || geometry.length === 0) {
      return null;
    }
    connectedOutputs.push({ name, geometry });
  }
  connectedOutputs.sort((left, right) => left.name.localeCompare(right.name));
  return {
    kind: 'x11-host-display',
    display,
    framebuffer: { width, height },
    connectedOutputs,
  };
}

function decodePagePresentationObservation(value: unknown): PagePresentationObservation | null {
  if (!isJsonRecord(value) || value.visibilityState !== 'visible') return null;
  const outerWidth = finiteNumber(value.outerWidth);
  const outerHeight = finiteNumber(value.outerHeight);
  const screenWidth = integer(value.screenWidth);
  const screenHeight = integer(value.screenHeight);
  if (
    outerWidth === null || outerWidth <= 0 ||
    outerHeight === null || outerHeight <= 0 ||
    screenWidth === null || screenWidth <= 0 ||
    screenHeight === null || screenHeight <= 0
  ) return null;
  return {
    visibilityState: 'visible',
    outerWindow: { width: outerWidth, height: outerHeight },
    browserScreen: { width: screenWidth, height: screenHeight },
  };
}

function workloadSignature(summary: JsonRecord, scenario: WorkloadComparison['scenario']): JsonRecord | null {
  const browserMode = stringValue(summary.browserMode);
  if (browserMode !== 'headed' && browserMode !== 'headless') return null;

  const graphWitness = isJsonRecord(summary.graphWitness) ? summary.graphWitness : null;
  const graphChecksum = stringValue(graphWitness?.structuralChecksum);
  const environment = isJsonRecord(summary.environment) ? summary.environment : null;
  const viewport = isJsonRecord(environment?.viewport) ? environment.viewport : null;
  const viewportWidth = integer(viewport?.width);
  const viewportHeight = integer(viewport?.height);
  const deviceScaleFactor = finiteNumber(environment?.deviceScaleFactor);
  const hardwareConcurrency = integer(environment?.hardwareConcurrency);
  const platform = stringValue(environment?.platform);
  if (
    graphWitness === null || graphChecksum === null || graphChecksum.length === 0 ||
    environment === null || viewportWidth === null || viewportHeight === null ||
    deviceScaleFactor === null || hardwareConcurrency === null || platform === null
  ) return null;
  let hostDisplay: HostDisplayWitness | null = null;
  if (browserMode === 'headed') {
    hostDisplay = decodeHostDisplayWitness(summary.x11Display);
    // Browser Screen API and outer-window measurements are independently
    // validated and retained on each capture. They are not host-display
    // identity or inputs to this SPA workload: window.screen can be emulated
    // differently by browser contexts even when X11 and the page viewport
    // agree. Do not compare these observations as workload equality fields.
    if (
      hostDisplay === null ||
      decodePagePresentationObservation(summary.pagePresentation) === null
    ) return null;
  }
  const viewportWitness: PageViewportWitness = {
    width: viewportWidth,
    height: viewportHeight,
  };
  const environmentSignature: WorkloadEnvironmentSignature = {
    browserMode,
    hostDisplay,
    platform,
    hardwareConcurrency,
    viewport: viewportWitness,
    deviceScaleFactor,
  };
  if (scenario === 'keyboard-autorepeat') {
    const measured = asArray(summary.measured);
    const initialDelayMs = finiteNumber(summary.initialDelayMs);
    const repeatHz = finiteNumber(summary.repeatHz);
    const repeatsPerSample = integer(summary.repeatsPerSample);
    const mainlineNodeCount = integer(summary.mainlineNodeCount);
    const warmupCount = integer(summary.warmupCount);
    const repetitionCount = integer(summary.repetitionCount);
    if (
      measured === null || measured.length < 5 ||
      summary.navigationWorkloadEquivalent !== true ||
      initialDelayMs === null || initialDelayMs <= 0 ||
      repeatHz === null || repeatHz <= 0 ||
      repeatsPerSample === null || repeatsPerSample < 0 ||
      mainlineNodeCount === null || mainlineNodeCount < 2 ||
      warmupCount === null || warmupCount < 0 ||
      repetitionCount === null || repetitionCount < 5 ||
      measured.length !== repetitionCount
    ) {
      return null;
    }
    const signatures: JsonRecord[] = [];
    for (const sampleValue of measured) {
      if (!isJsonRecord(sampleValue)) return null;
      const delivered = integer(sampleValue.deliveredKeydownCount);
      const claimed = integer(sampleValue.claimedKeydownCount);
      const invocations = integer(sampleValue.navigationHandlerInvocationCount);
      const transitions = integer(sampleValue.cursorTransitionCount);
      const steps = integer(sampleValue.actualNavigationSteps);
      const defaultPrevented = integer(sampleValue.browserDefaultPreventedCount);
      if (
        delivered === null || claimed === null || invocations === null ||
        transitions === null || steps === null || defaultPrevented === null ||
        claimed !== delivered || defaultPrevented !== claimed ||
        delivered !== repeatsPerSample + 1 ||
        invocations > claimed || transitions !== invocations || steps !== transitions ||
        steps > mainlineNodeCount - 1
      ) return null;
      const registryClaims = asArray(sampleValue.registryClaimedEventIndices);
      const navigationEvents = asArray(sampleValue.navigationEventIndices);
      const cursorPath = asArray(sampleValue.resultingCursorPathIndices);
      const processed = asArray(sampleValue.processedCursorIndices);
      if (registryClaims === null || navigationEvents === null || cursorPath === null || processed === null) {
        return null;
      }
      const allIndicesAreIntegers = [...registryClaims, ...navigationEvents, ...cursorPath, ...processed]
        .every(value => integer(value) !== null);
      const claimsAreOrdered = registryClaims.every((value, index) =>
        (integer(value) ?? -1) >= 0 &&
        (integer(value) ?? Number.MAX_SAFE_INTEGER) < delivered &&
        (index === 0 || (integer(value) ?? -1) > (integer(registryClaims[index - 1]) ?? -1)),
      );
      const invocationsAreClaimedAndOrdered = navigationEvents.every((value, index) =>
        registryClaims.includes(value) &&
        (index === 0 || (integer(value) ?? -1) > (integer(navigationEvents[index - 1]) ?? -1)),
      );
      const expectedPath = Array.from({ length: steps + 1 }, (_unused, index) => index);
      const expectedProcessed = Array.from({ length: steps }, (_unused, index) => index + 1);
      if (
        !allIndicesAreIntegers ||
        registryClaims.length !== claimed ||
        !claimsAreOrdered ||
        !invocationsAreClaimedAndOrdered ||
        navigationEvents.length !== invocations ||
        processed.length !== transitions ||
        cursorPath.length !== steps + 1 ||
        !jsonEqual(cursorPath, expectedPath) ||
        !jsonEqual(processed, expectedProcessed)
      ) return null;
      signatures.push({
        deliveredKeydownCount: delivered,
        claimedKeydownCount: claimed,
        registryClaimedEventIndices: registryClaims,
        browserDefaultPreventedCount: defaultPrevented,
        navigationHandlerInvocationCount: invocations,
        navigationEventIndices: navigationEvents,
        cursorTransitionCount: transitions,
        actualNavigationSteps: steps,
        processedCursorIndices: processed,
        resultingCursorPathIndices: cursorPath,
      });
    }
    if (!signatures.every(signature => jsonEqual(signature, signatures[0]))) return null;
    return {
      graphStructuralChecksum: graphChecksum,
      environment: environmentSignature,
      initialDelayMs,
      repeatHz,
      repeatsPerSample,
      mainlineNodeCount,
      samples: signatures,
    };
  }
  const collapsed = isJsonRecord(summary.collapsedWitness) ? summary.collapsedWitness : null;
  const expanded = isJsonRecord(summary.expandedWitness) ? summary.expandedWitness : null;
  if (collapsed === null || expanded === null) return null;
  const forkChildCount = integer(summary.forkChildCount);
  const variationChildCount = integer(summary.variationChildCount);
  const cyclesPerRepetition = integer(summary.cyclesPerRepetition);
  const warmupCount = integer(summary.warmupCount);
  const repetitionCount = integer(summary.repetitionCount);
  const screen = isJsonRecord(summary.screen) ? summary.screen : null;
  const screenOrientation = stringValue(screen?.orientation);
  const screenCellSize = finiteNumber(screen?.cellSizePx);
  const witnessIsComplete = (witness: JsonRecord): boolean =>
    integer(witness.visibleNodeCount) !== null &&
    integer(witness.visibleEdgeCount) !== null &&
    typeof witness.layoutChecksum === 'string' &&
    witness.layoutChecksum.length > 0;
  if (
    forkChildCount === null || variationChildCount === null ||
    cyclesPerRepetition === null || cyclesPerRepetition < 1 ||
    warmupCount === null || repetitionCount === null || repetitionCount < 5 ||
    screen === null ||
    (screenOrientation !== 'horizontal' && screenOrientation !== 'vertical') ||
    screenCellSize === null || screenCellSize <= 0 ||
    forkChildCount < 3 || variationChildCount !== forkChildCount - 1 ||
    !witnessIsComplete(collapsed) || !witnessIsComplete(expanded) ||
    integer(expanded.visibleNodeCount) === null ||
    (integer(expanded.visibleNodeCount) ?? 0) <= (integer(collapsed.visibleNodeCount) ?? 0)
  ) return null;
  return {
    graphStructuralChecksum: graphChecksum,
    environment: environmentSignature,
    forkChildCount,
    variationChildCount,
    cyclesPerRepetition,
    warmupCount,
    repetitionCount,
    screen,
    collapsedWitness: collapsed,
    expandedWitness: expanded,
  };
}

/** Compare workload structure only. It never interprets timing differences. */
export function compareWorkloadSummaries(
  summaries: readonly {
    readonly browser: string;
    readonly scenario: WorkloadComparison['scenario'];
    readonly summary: unknown;
    readonly capture?: string;
  }[],
  scenario: WorkloadComparison['scenario'],
): WorkloadComparison {
  const reasons: string[] = [];
  const selected = summaries.filter(item => item.scenario === scenario);
  const signatures = selected.map((item, index) => ({
    browser: item.browser,
    capture: typeof item.capture === 'string' && item.capture.length > 0
      ? item.capture
      : `${item.browser} capture ${index + 1}`,
    signature: isJsonRecord(item.summary)
      ? workloadSignature(item.summary, scenario)
      : null,
  }));
  const browserNames = [...new Set(selected.map(item => item.browser))].sort();
  const browserModes = selected.map(item =>
    isJsonRecord(item.summary) ? stringValue(item.summary.browserMode) : null,
  );
  if (browserModes.some(mode => mode !== 'headed' && mode !== 'headless')) {
    reasons.push('One or more captures lack a verified headed/headless presentation mode.');
  }
  const comparableModes = [...new Set(browserModes.filter(
    (mode): mode is 'headed' | 'headless' => mode === 'headed' || mode === 'headless',
  ))];
  if (comparableModes.length > 1) {
    reasons.push('Browser presentation modes differ: ' + comparableModes.join(', ') + '.');
  }
  if (selected.length < 2) reasons.push('At least two evidence-bearing browser captures are required.');
  if (!browserNames.includes('chromium') || !browserNames.includes('firefox')) {
    reasons.push('Both Chromium and Firefox captures are required for a cross-browser comparison.');
  }
  if (signatures.some(item => item.signature === null)) {
    reasons.push('One or more captures lack a complete, internally equivalent workload summary.');
  }

  const referenceIndex = signatures.findIndex(item => item.signature !== null);
  const reference = referenceIndex < 0 ? null : signatures[referenceIndex]?.signature ?? null;
  const differences: WorkloadWitnessDifference[] = [];
  const referenceCapture = referenceIndex < 0
    ? 'no admitted reference capture'
    : signatures[referenceIndex]?.capture ?? 'unknown reference capture';
  if (reference !== null) {
    for (const [index, item] of signatures.entries()) {
      if (index === referenceIndex || item.signature === null) continue;
      const itemDifferences = collectWorkloadWitnessDifferences(reference, item.signature, {
        browser: item.browser,
        capture: item.capture,
        referenceCapture,
      });
      if (itemDifferences.length === 0) continue;
      differences.push(...itemDifferences);
      const preview = itemDifferences.slice(0, 6).map(difference =>
        `${difference.path} (reference ${formatWorkloadWitnessValue(difference.reference)}, observed ${formatWorkloadWitnessValue(difference.observed)})`,
      );
      const remaining = itemDifferences.length - preview.length;
      reasons.push(
        `Workload witness differs in browser capture ${item.browser} (${item.capture}): ` +
        preview.join('; ') +
        (remaining > 0 ? `; ${remaining} additional field difference(s) are in the JSON report` : '') +
        '.',
      );
    }
  }
  const checksum = reference === null
    ? null
    : stringValue(reference.graphStructuralChecksum);
  return {
    scenario,
    comparable: reasons.length === 0 && reference !== null,
    reasons: [...new Set(reasons)],
    captureCount: selected.length,
    browserNames,
    graphStructuralChecksum: checksum,
    referenceWorkload: reference,
    differences,
  };
}

export type TreeExpansionEvidenceResult =
  | { readonly kind: 'admitted'; readonly signature: JsonRecord }
  | { readonly kind: 'rejected'; readonly reasons: readonly string[] };

function treeExpansionSummaryProblems(summary: JsonRecord): string[] {
  const problems: string[] = [];
  const browserMode = stringValue(summary.browserMode);
  if (browserMode !== 'headed' && browserMode !== 'headless') {
    problems.push('summary.browserMode must be headed or headless');
  }

  const graphWitness = isJsonRecord(summary.graphWitness) ? summary.graphWitness : null;
  if (graphWitness === null || (stringValue(graphWitness.structuralChecksum) ?? '').length === 0) {
    problems.push('summary.graphWitness.structuralChecksum is missing or empty');
  }

  const environment = isJsonRecord(summary.environment) ? summary.environment : null;
  const viewport = isJsonRecord(environment?.viewport) ? environment.viewport : null;
  if (environment === null) problems.push('summary.environment must be an object');
  if (stringValue(environment?.platform) === null) {
    problems.push('summary.environment.platform must be a string');
  }
  if (integer(environment?.hardwareConcurrency) === null) {
    problems.push('summary.environment.hardwareConcurrency must be a safe integer');
  }
  if (integer(viewport?.width) === null || (integer(viewport?.width) ?? 0) <= 0) {
    problems.push('summary.environment.viewport.width must be a positive safe integer');
  }
  if (integer(viewport?.height) === null || (integer(viewport?.height) ?? 0) <= 0) {
    problems.push('summary.environment.viewport.height must be a positive safe integer');
  }
  if (finiteNumber(environment?.deviceScaleFactor) === null ||
      (finiteNumber(environment?.deviceScaleFactor) ?? 0) <= 0) {
    problems.push('summary.environment.deviceScaleFactor must be finite and positive');
  }

  const collapsed = isJsonRecord(summary.collapsedWitness) ? summary.collapsedWitness : null;
  const expanded = isJsonRecord(summary.expandedWitness) ? summary.expandedWitness : null;
  for (const [label, witness] of [['collapsedWitness', collapsed], ['expandedWitness', expanded]] as const) {
    if (witness === null) {
      problems.push(`summary.${label} must be an object`);
      continue;
    }
    if (integer(witness.visibleNodeCount) === null || (integer(witness.visibleNodeCount) ?? -1) < 1) {
      problems.push(`summary.${label}.visibleNodeCount must be a positive safe integer`);
    }
    if (integer(witness.visibleEdgeCount) === null || (integer(witness.visibleEdgeCount) ?? -1) < 0) {
      problems.push(`summary.${label}.visibleEdgeCount must be a non-negative safe integer`);
    }
    if ((stringValue(witness.layoutChecksum) ?? '').length === 0) {
      problems.push(`summary.${label}.layoutChecksum must be a non-empty string`);
    }
  }

  const forkChildCount = integer(summary.forkChildCount);
  const variationChildCount = integer(summary.variationChildCount);
  const cyclesPerRepetition = integer(summary.cyclesPerRepetition);
  const warmupCount = integer(summary.warmupCount);
  const repetitionCount = integer(summary.repetitionCount);
  if (forkChildCount === null || forkChildCount < 3) {
    problems.push('summary.forkChildCount must be a safe integer >= 3');
  }
  if (variationChildCount === null || variationChildCount < 2) {
    problems.push('summary.variationChildCount must be a safe integer >= 2');
  }
  if (
    forkChildCount !== null && variationChildCount !== null &&
    variationChildCount !== forkChildCount - 1
  ) {
    problems.push('summary.variationChildCount must equal summary.forkChildCount - 1');
  }
  if (cyclesPerRepetition === null || cyclesPerRepetition < 1) {
    problems.push('summary.cyclesPerRepetition must be a safe integer >= 1');
  }
  if (warmupCount === null || warmupCount < 0) {
    problems.push('summary.warmupCount must be a non-negative safe integer');
  }
  if (repetitionCount === null || repetitionCount < 5) {
    problems.push('summary.repetitionCount must be a safe integer >= 5');
  }

  const screen = isJsonRecord(summary.screen) ? summary.screen : null;
  if (screen === null) {
    problems.push('summary.screen must be an object');
  } else {
    const orientation = stringValue(screen.orientation);
    if (orientation !== 'horizontal' && orientation !== 'vertical') {
      problems.push('summary.screen.orientation must be horizontal or vertical');
    }
    const cellSizePx = finiteNumber(screen.cellSizePx);
    if (cellSizePx === null || cellSizePx <= 0) {
      problems.push('summary.screen.cellSizePx must be finite and positive');
    }
  }

  if (collapsed !== null && expanded !== null) {
    const collapsedNodes = integer(collapsed.visibleNodeCount);
    const expandedNodes = integer(expanded.visibleNodeCount);
    if (collapsedNodes !== null && expandedNodes !== null && expandedNodes <= collapsedNodes) {
      problems.push('summary.expandedWitness.visibleNodeCount must exceed summary.collapsedWitness.visibleNodeCount');
    }
  }
  return problems;
}

/** Decode one tree summary without borrowing the cross-browser comparator. */
export function decodeTreeExpansionEvidence(value: unknown): TreeExpansionEvidenceResult {
  if (!isJsonRecord(value)) {
    return { kind: 'rejected', reasons: ['tree summary is not an object.'] };
  }
  const problems = treeExpansionSummaryProblems(value);
  if (problems.length > 0) return { kind: 'rejected', reasons: problems };
  const signature = workloadSignature(value, 'tree-expand-collapse');
  return signature === null
    ? { kind: 'rejected', reasons: ['tree workload signature failed after its required fields were validated; inspect the shared workload-signature contract.'] }
    : { kind: 'admitted', signature };
}


export function isGeckoProfile(value: unknown): boolean {
  return isJsonRecord(value) &&
    isJsonRecord(value.meta) &&
    Array.isArray(value.threads);
}

export function isChromiumTrace(value: unknown): boolean {
  return (Array.isArray(value)) ||
    (isJsonRecord(value) && Array.isArray(value.traceEvents));
}
