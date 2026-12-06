/**
 * frontend/src/components/charts/base-chart-marker.ts
 *
 * Pure marker projection. It returns the complete marker-series patch but
 * never mutates an ECharts instance; the runtime owns the single effect.
 *
 * License: Public Domain (The Unlicense)
 */
import type { BaseChartDisplaySeries } from './base-chart-projection';

export interface BaseChartMarkerTheme {
  readonly color: string;
  readonly borderColor: string;
}

export type BaseChartMarkerSeriesUpdate =
  | { markPoint: { data: [] } }
  | {
      markPoint: {
        animation: false;
        silent: true;
        symbol: 'circle';
        symbolSize: 8;
        label: { show: false };
        itemStyle: {
          color: string;
          borderColor: string;
          borderWidth: 1;
          shadowBlur: 4;
          shadowColor: 'rgba(0,0,0,0.5)';
        };
        data: [{ coord: [number, number] }];
      };
    };

/** Clear all marker overlays, preserving the series list itself. */
export function buildEmptyBaseChartMarkers(seriesCount: number): BaseChartMarkerSeriesUpdate[] {
  return Array.from({ length: seriesCount }, () => ({ markPoint: { data: [] } }));
}

/**
 * Locate the active X point in each series and produce one marker patch.
 * The index fast path and X-search fallback preserve sparse parity-series
 * behavior; null Y points intentionally produce an empty marker for that row.
 */
export function buildBaseChartMarkerSeries(
  displaySeries: readonly BaseChartDisplaySeries[],
  activeIndex: number,
  theme: BaseChartMarkerTheme,
): BaseChartMarkerSeriesUpdate[] {
  return displaySeries.map(series => {
    const indexed = series.points[activeIndex];
    const point = indexed?.point.x === activeIndex
      ? indexed
      : series.points.find(candidate => candidate.point.x === activeIndex);
    if (!point || point.displayY === null) return { markPoint: { data: [] } };

    return {
      markPoint: {
        animation: false,
        silent: true,
        symbol: 'circle',
        symbolSize: 8,
        label: { show: false },
        itemStyle: {
          color: theme.color,
          borderColor: theme.borderColor,
          borderWidth: 1,
          shadowBlur: 4,
          shadowColor: 'rgba(0,0,0,0.5)',
        },
        data: [{ coord: [activeIndex, point.displayY] }],
      },
    };
  });
}
