/**
 * frontend/src/components/charts/heatmap-chart-options.ts
 *
 * Pure semantic-cell to ECharts-coordinate projection and option construction.
 * ECharts owns Cartesian grid-to-pixel mapping and canvas drawing; this module
 * owns the deterministic triangular layout and chart-specific option frames.
 *
 * License: Public Domain (The Unlicense)
 */
import type { EChartsOption } from 'echarts';
import type { HeatmapCell, HeatmapResult } from '../../types/charts';
import type { PlyIndex } from '../../types/game';

export interface HeatmapChartDatum {
  readonly value: [number, number, number];
  readonly cell: HeatmapCell;
}

export type HeatmapChartZoomRange = readonly [PlyIndex, PlyIndex] | null;

export interface HeatmapChartTheme {
  readonly text: string;
  readonly low: string;
  readonly mid: string;
  readonly high: string;
}

export interface HeatmapChartFullOptionInput {
  readonly result: HeatmapResult;
  readonly zoomRange: HeatmapChartZoomRange;
  readonly theme: HeatmapChartTheme;
}

export interface HeatmapChartDataOptionInput {
  readonly result: HeatmapResult;
}

export interface HeatmapChartAxesOptionInput {
  readonly moveCount: number;
  readonly zoomRange: HeatmapChartZoomRange;
}

/** Retain the component's established non-standard layout hints without weakening other keys. */
export type HeatmapChartFullOption = EChartsOption & {
  readonly square: true;
  readonly coordinateSystem: 'cartesian2d';
};

/**
 * Project a semantic colour-local cell into the ECharts category coordinate
 * system. The White lower-triangle transpose is presentation policy and has
 * exactly one owner here; the original semantic cell remains attached for
 * validated click/hover round-trips.
 */
export function projectHeatmapCells(
  cells: readonly HeatmapCell[],
): HeatmapChartDatum[] {
  return cells.map((cell) => ({
    value: cell.color === 'B'
      ? [cell.s, cell.t, cell.value]
      : [cell.t, cell.s, cell.value],
    cell,
  }));
}

/** Convert the absolute-ply selection envelope to the chart's colour-local axis window. */
export function heatmapChartAxisBounds(
  zoomRange: HeatmapChartZoomRange,
  moveCount: number,
): { readonly min: number; readonly max: number } {
  return zoomRange
    ? {
      min: Math.floor(zoomRange[0] / 2),
      max: Math.ceil(zoomRange[1] / 2),
    }
    : { min: 0, max: moveCount };
}

export function buildHeatmapChartFullOption(
  input: HeatmapChartFullOptionInput,
): HeatmapChartFullOption {
  const { result, theme } = input;
  const categories = Array.from(
    { length: result.moveCount + 1 },
    (_unused, index) => index.toString(),
  );
  const bounds = heatmapChartAxisBounds(input.zoomRange, result.moveCount);

  const option = {
    animation: false,
    grid: { top: '2%', left: '8%', right: '12%', bottom: '12%', containLabel: false },
    coordinateSystem: 'cartesian2d',
    square: true,
    backgroundColor: 'transparent',
    // No ECharts tooltip: the cell info + start/end boards render in the host.
    tooltip: { show: false },
    xAxis: {
      type: 'category',
      data: categories,
      show: true,
      axisLabel: { fontSize: 9, color: theme.text },
      min: bounds.min,
      max: bounds.max,
    },
    yAxis: {
      type: 'category',
      data: categories,
      show: true,
      axisLabel: { fontSize: 9, color: theme.text },
      min: bounds.min,
      max: bounds.max,
    },
    visualMap: {
      min: result.min,
      max: result.max,
      calculable: true,
      orient: 'vertical',
      right: 0,
      top: 'center',
      itemWidth: 10,
      inRange: { color: [theme.low, theme.mid, theme.high] },
      textStyle: { color: theme.text, fontSize: 9 },
    },
    series: [{
      type: 'heatmap',
      animation: false,
      data: projectHeatmapCells(result.cells),
      progressive: 1000,
      progressiveThreshold: 3000,
      itemStyle: { borderWidth: 0 },
    }],
  };
  return option as HeatmapChartFullOption; // Structural boundary: the preserved ECharts option includes its established custom layout hints.
}

/** Data-only patch: preserve the existing categories and zoom window. */
export function buildHeatmapChartDataOption(
  input: HeatmapChartDataOptionInput,
): EChartsOption {
  return {
    visualMap: {
      min: input.result.min,
      max: input.result.max,
    },
    series: [{
      type: 'heatmap',
      data: projectHeatmapCells(input.result.cells),
    }],
  };
}

/** Axes-only patch: no series traversal, theme lookup or cell projection. */
export function buildHeatmapChartAxesOption(
  input: HeatmapChartAxesOptionInput,
): EChartsOption {
  const bounds = heatmapChartAxisBounds(input.zoomRange, input.moveCount);
  return {
    xAxis: { min: bounds.min, max: bounds.max },
    yAxis: { min: bounds.min, max: bounds.max },
  };
}
