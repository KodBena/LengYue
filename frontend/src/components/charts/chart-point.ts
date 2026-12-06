/**
 * frontend/src/components/charts/chart-point.ts
 *
 * The one boundary between producer-owned chart point values and ECharts
 * rendering. Point shape is decoded here once; consumers receive only
 * canonical x/y coordinates and typed metadata.
 *
 * License: Public Domain (The Unlicense).
 */
import type {
  CanonicalChartPoint,
  CanonicalChartSeries,
  ChartPointAbsenceReason,
  ChartPointInput,
  ChartPointItemStyle,
  ChartSeriesInput,
  StabilityChartPointMetadata,
} from '../../types';

const ABSENCE_REASONS: readonly ChartPointAbsenceReason[] = [
  'no-analysis-packets',
  'window-not-open',
  'no-anchor-value-at-v-term',
  'no-value-at-v-max',
  'no-known-values-in-window',
];

const ANCHOR_ABSENCE_REASONS = [
  'no-analysis-packets',
  'window-not-open',
  'no-anchor-value-at-v-term',
  'no-value-at-v-max',
] as const;

export class ChartPointDecodeError extends Error {
  constructor(location: string, detail: string) {
    super(`Chart point at ${location}: ${detail}`);
    this.name = 'ChartPointDecodeError';
  }
}

function fail(location: string, detail: string): never {
  throw new ChartPointDecodeError(location, detail);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertOnlyKeys(
  record: Record<string, unknown>,
  allowed: readonly string[],
  location: string,
): void {
  const unexpected = Object.keys(record).filter(key => !allowed.includes(key));
  if (unexpected.length > 0) fail(location, `unsupported field(s): ${unexpected.join(', ')}`);
}

function finiteNumber(value: unknown, field: string, location: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fail(location, `${field} must be a finite number`);
  }
  return value;
}

function nonNegativeInteger(value: unknown, field: string, location: string): number {
  const number = finiteNumber(value, field, location);
  if (!Number.isInteger(number) || number < 0) {
    return fail(location, `${field} must be a non-negative integer`);
  }
  return number;
}

function decodePair(value: unknown, location: string): readonly [number, number | null] {
  if (!Array.isArray(value)) fail(location, 'value must be a two-element coordinate array');
  const pair: readonly unknown[] = value;
  if (pair.length !== 2) fail(location, 'value must contain exactly two coordinates');
  const x = finiteNumber(pair[0], 'x', location);
  const rawY = pair[1];
  const y = rawY === null ? null : finiteNumber(rawY, 'y', location);
  return [x, y];
}

function decodeAbsenceReason(value: unknown, location: string): ChartPointAbsenceReason {
  if (typeof value !== 'string' || !ABSENCE_REASONS.includes(value as ChartPointAbsenceReason)) {
    return fail(location, 'absenceReason must be a recognized absence reason');
  }
  return value as ChartPointAbsenceReason;
}

function decodeAnchor(value: unknown, location: string): StabilityChartPointMetadata['anchor'] {
  if (!isRecord(value)) return fail(location, 'stability.anchor must be an object');
  if (value.kind === 'at') {
    assertOnlyKeys(value, ['kind', 'visits'], location);
    const visits = finiteNumber(value.visits, 'stability.anchor.visits', location);
    if (visits <= 0) fail(location, 'stability.anchor.visits must be positive');
    return { kind: 'at', visits };
  }
  if (value.kind === 'not-applicable') {
    assertOnlyKeys(value, ['kind'], location);
    return { kind: 'not-applicable' };
  }
  if (value.kind === 'unavailable') {
    assertOnlyKeys(value, ['kind', 'reason'], location);
    const reason = value.reason;
    if (typeof reason !== 'string' || !ANCHOR_ABSENCE_REASONS.includes(reason as typeof ANCHOR_ABSENCE_REASONS[number])) {
      fail(location, 'stability.anchor.reason is not recognized');
    }
    return { kind: 'unavailable', reason: reason as typeof ANCHOR_ABSENCE_REASONS[number] };
  }
  return fail(location, 'stability.anchor.kind is not recognized');
}

function decodeStabilityMetadata(value: unknown, location: string): StabilityChartPointMetadata {
  if (!isRecord(value)) return fail(location, 'stability metadata must be an object');
  assertOnlyKeys(value, ['nPackets', 'vMin', 'vMax', 'anchor', 'nChanges'], location);
  const nPackets = nonNegativeInteger(value.nPackets, 'stability.nPackets', location);
  const vMin = finiteNumber(value.vMin, 'stability.vMin', location);
  const vMax = finiteNumber(value.vMax, 'stability.vMax', location);
  const nChanges = nonNegativeInteger(value.nChanges, 'stability.nChanges', location);
  if (vMin < 0 || vMax < vMin) fail(location, 'stability visit range is inconsistent');
  return {
    nPackets,
    vMin,
    vMax,
    anchor: decodeAnchor(value.anchor, location),
    nChanges,
  };
}

function decodeItemStyle(value: unknown, location: string): ChartPointItemStyle {
  if (!isRecord(value)) return fail(location, 'itemStyle must be an object');
  assertOnlyKeys(value, ['color', 'borderColor', 'borderWidth'], location);
  const style: { color?: string; borderColor?: string; borderWidth?: number } = {};
  if (Object.prototype.hasOwnProperty.call(value, 'color')) {
    if (typeof value.color !== 'string' || value.color.length === 0) fail(location, 'itemStyle.color must be a non-empty string');
    style.color = value.color;
  }
  if (Object.prototype.hasOwnProperty.call(value, 'borderColor')) {
    if (typeof value.borderColor !== 'string' || value.borderColor.length === 0) fail(location, 'itemStyle.borderColor must be a non-empty string');
    style.borderColor = value.borderColor;
  }
  if (Object.prototype.hasOwnProperty.call(value, 'borderWidth')) {
    const borderWidth = finiteNumber(value.borderWidth, 'itemStyle.borderWidth', location);
    if (borderWidth < 0) fail(location, 'itemStyle.borderWidth cannot be negative');
    style.borderWidth = borderWidth;
  }
  return style;
}

function decodeChartPoint(
  input: ChartPointInput,
  seriesName: string,
  index: number,
): CanonicalChartPoint {
  const location = `series "${seriesName}", point ${index}`;
  // The cast to unknown is intentional: this is a runtime validation boundary
  // for values that may originate outside TypeScript's compile-time guarantees.
  const raw: unknown = input;
  if (Array.isArray(raw)) {
    const [x, y] = decodePair(raw, location);
    return { x, y, metadata: {} };
  }
  if (!isRecord(raw)) return fail(location, 'point must be a tuple or object');
  assertOnlyKeys(raw, ['value', 'absenceReason', 'itemStyle', 'symbolSize', 'stability'], location);
  if (!Object.prototype.hasOwnProperty.call(raw, 'value')) fail(location, 'object point is missing value');
  const [x, y] = decodePair(raw.value, location);

  let absenceReason: ChartPointAbsenceReason | undefined;
  if (y === null) {
    absenceReason = decodeAbsenceReason(raw.absenceReason, location);
  } else if (Object.prototype.hasOwnProperty.call(raw, 'absenceReason')) {
    fail(location, 'absenceReason is only valid when Y is null');
  }

  const metadata: {
    itemStyle?: ChartPointItemStyle;
    symbolSize?: number;
    stability?: StabilityChartPointMetadata;
  } = {};
  if (Object.prototype.hasOwnProperty.call(raw, 'itemStyle')) {
    metadata.itemStyle = decodeItemStyle(raw.itemStyle, location);
  }
  if (Object.prototype.hasOwnProperty.call(raw, 'symbolSize')) {
    const symbolSize = finiteNumber(raw.symbolSize, 'symbolSize', location);
    if (symbolSize <= 0) fail(location, 'symbolSize must be positive');
    metadata.symbolSize = symbolSize;
  }
  if (Object.prototype.hasOwnProperty.call(raw, 'stability')) {
    metadata.stability = decodeStabilityMetadata(raw.stability, location);
  }
  return { x, y, metadata, ...(absenceReason ? { absenceReason } : {}) };
}

function decodeSeries(input: unknown, index: number): CanonicalChartSeries {
  const location = `series ${index}`;
  if (!isRecord(input)) return fail(location, 'series must be an object');
  assertOnlyKeys(input, ['name', 'data', 'color', 'type', 'showPoints', 'z'], location);
  if (typeof input.name !== 'string' || input.name.trim().length === 0) {
    fail(location, 'name must be a non-empty string');
  }
  if (!Array.isArray(input.data)) fail(location, 'data must be an array');
  const data: readonly unknown[] = input.data;
  const points = data.map((point, pointIndex) =>
    decodeChartPoint(point as ChartPointInput, input.name as string, pointIndex),
  );

  let color: string | undefined;
  if (Object.prototype.hasOwnProperty.call(input, 'color')) {
    if (typeof input.color !== 'string' || input.color.length === 0) fail(location, 'color must be a non-empty string');
    color = input.color;
  }
  let type: 'line' | 'scatter' | undefined;
  if (Object.prototype.hasOwnProperty.call(input, 'type')) {
    if (input.type !== 'line' && input.type !== 'scatter') fail(location, 'type must be line or scatter');
    type = input.type;
  }
  let showPoints: boolean | undefined;
  if (Object.prototype.hasOwnProperty.call(input, 'showPoints')) {
    if (typeof input.showPoints !== 'boolean') fail(location, 'showPoints must be boolean');
    showPoints = input.showPoints;
  }
  let z: number | undefined;
  if (Object.prototype.hasOwnProperty.call(input, 'z')) {
    z = finiteNumber(input.z, 'z', location);
  }
  return {
    name: input.name,
    points,
    ...(color !== undefined ? { color } : {}),
    ...(type !== undefined ? { type } : {}),
    ...(showPoints !== undefined ? { showPoints } : {}),
    ...(z !== undefined ? { z } : {}),
  };
}

/**
 * Decode producer-shaped series into the canonical representation consumed
 * by BaseChart. The closed input signature makes unsupported shapes
 * unrepresentable to TypeScript callers; runtime checks still reject
 * malformed values arriving across JavaScript / persisted-state boundaries.
 */
export function normalizeChartSeries(
  series: readonly ChartSeriesInput[],
): readonly CanonicalChartSeries[] {
  const raw: unknown = series;
  if (!Array.isArray(raw)) throw new ChartPointDecodeError('series', 'expected an array');
  const values: readonly unknown[] = raw;
  return values.map((value, index) => decodeSeries(value, index));
}

/** Tuple constructor retaining the exact closed point type without casts. */
export function chartTuple(x: number, y: number | null): readonly [number, number | null] {
  return [x, y];
}

/** ECharts receives one canonical object datum shape regardless of producer input. */
export interface EChartsChartDatum {
  readonly value: [number, number | null];
  readonly itemStyle?: ChartPointItemStyle;
  readonly symbolSize?: number;
}

export function toEChartsDatum(point: CanonicalChartPoint, y: number | null = point.y): EChartsChartDatum {
  return {
    value: [point.x, y],
    ...(point.metadata.itemStyle ? { itemStyle: { ...point.metadata.itemStyle } } : {}),
    ...(point.metadata.symbolSize !== undefined ? { symbolSize: point.metadata.symbolSize } : {}),
  };
}
