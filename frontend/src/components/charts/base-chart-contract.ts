/**
 * frontend/src/components/charts/base-chart-contract.ts
 *
 * Public component props and emitted-event signatures for BaseChart. Kept
 * independent of its Vue runtime so the renderer and its tests share one
 * contract.
 *
 * License: Public Domain (The Unlicense)
 */
import type { CanonicalChartSeries, ChartTooltipParam } from '../../types';

export interface BaseChartProps {
  readonly series: readonly CanonicalChartSeries[];
  readonly title?: string;
  readonly reservedWidth?: number;
  readonly reservedHeight?: number;
  /**
   * Opt-in host visibility gate. Omitted means active; false suppresses
   * ECharts option work while a host panel is collapsed.
   */
  readonly active?: boolean;
  /**
   * Accessor, not a cursor value. Invoked only by the marker update watch so
   * navigation does not couple BaseChart's Vue render to the cursor.
   */
  readonly activeIndexAccessor?: () => number | null;
  readonly zoomRange?: [number, number] | null;
  /**
   * Shared scale keeps comparable units; per-series maps each non-constant
   * series to [0, 1] over the X zoom while preserving absolute tooltip values.
   */
  readonly normalize?: 'shared' | 'per-series';
  readonly formatXAxis?: (value: number) => string;
  readonly formatXTooltip?: (value: number) => string;
  /** Full tooltip override receives canonical points, never ECharts datum shapes. */
  readonly tooltipFormatter?: (params: readonly ChartTooltipParam[]) => string;
}

export interface BaseChartEmit {
  (event: 'index-click', index: number, value: number): void;
  (event: 'index-hover', index: number, value: number): void;
}
