/**
 * frontend/src/components/charts/chart-data.ts
 *
 * Shared predicate over canonical chart series. Both BaseChart (legend gate)
 * and AnalysisChartPanel (chart vs empty-state branch) consume the exact same
 * normalized representation; point-shape decoding belongs only to
 * chart-point.ts (ADR-0012 P1).
 *
 * License: Public Domain (The Unlicense)
 */
import type { CanonicalChartSeries } from '../../types';

/**
 * True iff at least one canonical point has a non-null Y value.
 * Undefined/empty input and all-null series mean there is no data to plot.
 */
export function seriesHasData(
  series: readonly CanonicalChartSeries[] | undefined | null,
): boolean {
  return series?.some(item => item.points.some(point => point.y !== null)) ?? false;
}
