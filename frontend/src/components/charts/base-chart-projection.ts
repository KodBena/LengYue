/**
 * frontend/src/components/charts/base-chart-projection.ts
 *
 * Pure X-zoom, Y-bound, and canonical-point projection for BaseChart.
 * It knows no Vue state, ECharts instance, or rendering lifecycle.
 *
 * License: Public Domain (The Unlicense)
 */
import type { CanonicalChartPoint, CanonicalChartSeries } from '../../types';
import { toEChartsDatum } from './chart-point';

export type BaseChartYBound = number | 'dataMin' | 'dataMax';

export interface BaseChartYBounds {
  readonly min: BaseChartYBound;
  readonly max: BaseChartYBound;
}

export interface BaseChartDisplayPoint {
  readonly point: CanonicalChartPoint;
  readonly displayY: number | null;
}

export interface BaseChartDisplaySeries {
  readonly source: CanonicalChartSeries;
  readonly points: readonly BaseChartDisplayPoint[];
  readonly data: ReturnType<typeof toEChartsDatum>[];
}

/**
 * Visible shared-axis bounds respect legend selection, X zoom, and absent Y
 * values. The per-series axis remains a fixed padded [0, 1] frame.
 */
export function computeBaseChartYBounds(
  series: readonly CanonicalChartSeries[],
  normalize: 'shared' | 'per-series' | undefined,
  zoomRange: readonly [number, number] | null | undefined,
  selection: Readonly<Record<string, boolean>>,
): BaseChartYBounds {
  if (normalize === 'per-series') return { min: -0.1, max: 1.1 };

  let min = Infinity;
  let max = -Infinity;
  const startX = zoomRange?.[0] ?? 0;
  const endX = zoomRange?.[1] ?? Infinity;

  for (const item of series) {
    if (selection[item.name] === false) continue;
    for (const point of item.points) {
      if (point.x < startX || point.x > endX || point.y === null) continue;
      if (point.y < min) min = point.y;
      if (point.y > max) max = point.y;
    }
  }

  if (min === Infinity) return { min: 'dataMin', max: 'dataMax' };
  const range = max - min;
  // magic-literal: 10% Y-axis margin — chart-visualization padding above
  // and below the visible data range. A constant series receives 1 unit.
  const margin = range === 0 ? 1 : range * 0.1;
  return { min: min - margin, max: max + margin };
}

/**
 * Derive ECharts data and the marker's display coordinates from the same
 * canonical point stream. Per-series bounds are measured inside the X zoom,
 * while every point is projected against those bounds as before.
 */
export function projectBaseChartSeries(
  series: readonly CanonicalChartSeries[],
  normalizeMode: 'shared' | 'per-series' | undefined,
  zoomRange: readonly [number, number] | null | undefined,
): BaseChartDisplaySeries[] {
  const startX = zoomRange?.[0] ?? 0;
  const endX = zoomRange?.[1] ?? Infinity;

  return series.map(source => {
    let min = Infinity;
    let max = -Infinity;
    if (normalizeMode === 'per-series') {
      for (const point of source.points) {
        if (point.x < startX || point.x > endX || point.y === null) continue;
        if (point.y < min) min = point.y;
        if (point.y > max) max = point.y;
      }
    }

    const range = max - min;
    const shouldNormalize =
      normalizeMode === 'per-series' && min !== Infinity && range !== 0;
    const points = source.points.map(point => ({
      point,
      displayY: shouldNormalize && point.y !== null
        ? (point.y - min) / range
        : point.y,
    }));

    return {
      source,
      points,
      data: points.map(({ point, displayY }) => toEChartsDatum(point, displayY)),
    };
  });
}

/** Build the per-series visibility map consumed by the ECharts legend. */
export function getBaseChartSelection(
  series: readonly CanonicalChartSeries[],
  selection: Readonly<Record<string, boolean>>,
): Record<string, boolean> {
  const result: Record<string, boolean> = {};
  for (const item of series) result[item.name] = selection[item.name] !== false;
  return result;
}
