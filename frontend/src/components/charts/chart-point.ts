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
  ChartPointItemStyle,
  ChartSeriesInput,
  StabilityChartPointMetadata,
  StabilityAnchorUnavailableReason,
} from '../../types';

const ABSENCE_REASONS: readonly ChartPointAbsenceReason[] = [
  'source-value-absent',
  'no-analysis-packets',
  'window-not-open',
  'no-anchor-value-at-v-term',
  'no-value-at-v-max',
  'no-known-values-in-window',
];

const ANCHOR_ABSENCE_REASONS: readonly StabilityAnchorUnavailableReason[] = [
  'no-analysis-packets',
  'window-not-open',
  'no-anchor-value-at-v-term',
  'no-value-at-v-max',
];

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

function isAbsenceReason(value: unknown): value is ChartPointAbsenceReason {
  return typeof value === 'string' && ABSENCE_REASONS.some(reason => reason === value);
}

function isAnchorAbsenceReason(value: unknown): value is StabilityAnchorUnavailableReason {
  return typeof value === 'string' && ANCHOR_ABSENCE_REASONS.some(reason => reason === value);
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
  if (!isAbsenceReason(value)) return fail(location, 'absenceReason must be a recognized absence reason');
  return value;
}

function decodeAnchor(value: unknown, location: string): StabilityChartPointMetadata['anchor'] {
  if (!isRecord(value)) return fail(location, 'stability.anchor must be an object');
  if (value.kind === 'at') {
    assertOnlyKeys(value, ['kind', 'visits'], location);
    const visits = nonNegativeInteger(value.visits, 'stability.anchor.visits', location);
    if (visits <= 0) fail(location, 'stability.anchor.visits must be positive');
    return { kind: 'at', visits };
  }
  if (value.kind === 'not-applicable') {
    assertOnlyKeys(value, ['kind'], location);
    return { kind: 'not-applicable' };
  }
  if (value.kind === 'unavailable') {
    assertOnlyKeys(value, ['kind', 'reason'], location);
    if (!isAnchorAbsenceReason(value.reason)) fail(location, 'stability.anchor.reason is not recognized');
    return { kind: 'unavailable', reason: value.reason };
  }
  return fail(location, 'stability.anchor.kind is not recognized');
}

function decodeStabilityMetadata(value: unknown, location: string): StabilityChartPointMetadata {
  if (!isRecord(value)) return fail(location, 'stability metadata must be an object');
  assertOnlyKeys(value, ['nPackets', 'vMin', 'vMax', 'anchor', 'nChanges'], location);
  const nPackets = nonNegativeInteger(value.nPackets, 'stability.nPackets', location);
  const vMin = nonNegativeInteger(value.vMin, 'stability.vMin', location);
  const vMax = nonNegativeInteger(value.vMax, 'stability.vMax', location);
  const nChanges = nonNegativeInteger(value.nChanges, 'stability.nChanges', location);
  if (vMax < vMin) fail(location, 'stability visit range is inconsistent');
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

function decodeChartPoint(input: unknown, seriesName: string, index: number): CanonicalChartPoint {
  const location = `series "${seriesName}", point ${index}`;
  if (Array.isArray(input)) {
    const [x, y] = decodePair(input, location);
    if (y === null) {
      return fail(location, 'tuple points cannot encode an absent Y value; use an object point with absenceReason');
    }
    return { x, y, metadata: {} };
  }
  if (!isRecord(input)) return fail(location, 'point must be a tuple or object');
  assertOnlyKeys(input, ['value', 'absenceReason', 'itemStyle', 'symbolSize', 'stability'], location);
  if (!Object.prototype.hasOwnProperty.call(input, 'value')) fail(location, 'object point is missing value');
  const [x, y] = decodePair(input.value, location);

  let absenceReason: ChartPointAbsenceReason | undefined;
  if (y === null) {
    absenceReason = decodeAbsenceReason(input.absenceReason, location);
  } else if (Object.prototype.hasOwnProperty.call(input, 'absenceReason')) {
    fail(location, 'absenceReason is only valid when Y is null');
  }

  const metadata: {
    itemStyle?: ChartPointItemStyle;
    symbolSize?: number;
    stability?: StabilityChartPointMetadata;
  } = {};
  if (Object.prototype.hasOwnProperty.call(input, 'itemStyle')) {
    metadata.itemStyle = decodeItemStyle(input.itemStyle, location);
  }
  if (Object.prototype.hasOwnProperty.call(input, 'symbolSize')) {
    const symbolSize = finiteNumber(input.symbolSize, 'symbolSize', location);
    if (symbolSize <= 0) fail(location, 'symbolSize must be positive');
    metadata.symbolSize = symbolSize;
  }
  if (Object.prototype.hasOwnProperty.call(input, 'stability')) {
    metadata.stability = decodeStabilityMetadata(input.stability, location);
  }
  if (y === null) {
    // The branch carries the mandatory typed absence reason into the
    // canonical discriminated union.
    if (absenceReason === undefined) return fail(location, 'null Y requires an absence reason');
    return { x, y, metadata, absenceReason };
  }
  return { x, y, metadata };
}

function decodeSeries(input: unknown, index: number): CanonicalChartSeries {
  const location = `series ${index}`;
  if (!isRecord(input)) return fail(location, 'series must be an object');
  assertOnlyKeys(input, ['name', 'data', 'color', 'type', 'showPoints', 'z'], location);

  const name = input.name;
  if (typeof name !== 'string' || name.trim().length === 0) fail(location, 'name must be a non-empty string');
  const rawData = input.data;
  if (!Array.isArray(rawData)) fail(location, 'data must be an array');
  const data: readonly unknown[] = rawData;
  const points = data.map((point, pointIndex) => decodeChartPoint(point, name, pointIndex));

  let color: string | undefined;
  if (Object.prototype.hasOwnProperty.call(input, 'color')) {
    const rawColor = input.color;
    if (typeof rawColor !== 'string' || rawColor.length === 0) fail(location, 'color must be a non-empty string');
    color = rawColor;
  }
  let type: 'line' | 'scatter' | undefined;
  if (Object.prototype.hasOwnProperty.call(input, 'type')) {
    const rawType = input.type;
    if (rawType !== 'line' && rawType !== 'scatter') fail(location, 'type must be line or scatter');
    type = rawType;
  }
  let showPoints: boolean | undefined;
  if (Object.prototype.hasOwnProperty.call(input, 'showPoints')) {
    const rawShowPoints = input.showPoints;
    if (typeof rawShowPoints !== 'boolean') fail(location, 'showPoints must be boolean');
    showPoints = rawShowPoints;
  }
  let z: number | undefined;
  if (Object.prototype.hasOwnProperty.call(input, 'z')) {
    z = finiteNumber(input.z, 'z', location);
  }
  return {
    name,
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
export function chartTuple(x: number, y: number): readonly [number, number] {
  return [x, y];
}

/** An absent sample has a generic but explicit reason rather than a bare null tuple. */
export function chartGap(x: number): import('../../types').ChartPointObjectWithoutValue {
  return { value: [x, null], absenceReason: 'source-value-absent' };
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
