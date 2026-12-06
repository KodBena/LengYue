/**
 * frontend/src/components/charts/base-chart-options.ts
 *
 * Pure ECharts option construction for BaseChart. Theme colors, selection,
 * projected points, and the tooltip callback are inputs; this module owns
 * the chart's option shape and zoom-axis patch shape.
 *
 * License: Public Domain (The Unlicense)
 */
import type { EChartsOption } from 'echarts';
import type { BaseChartProps } from './base-chart-contract';
import type { BaseChartDisplaySeries, BaseChartYBounds } from './base-chart-projection';

export interface BaseChartOptionTheme {
  readonly text: string;
  readonly surface0: string;
  readonly border2: string;
  readonly surface3: string;
  readonly axisPointer: string;
}

export interface BaseChartOptionInput {
  readonly displaySeries: readonly BaseChartDisplaySeries[];
  readonly yBounds: BaseChartYBounds;
  readonly zoomRange: BaseChartProps['zoomRange'];
  readonly reservedWidth?: number;
  readonly reservedHeight?: number;
  readonly normalize?: BaseChartProps['normalize'];
  readonly formatXAxis?: BaseChartProps['formatXAxis'];
  readonly selection: Readonly<Record<string, boolean>>;
  readonly hasData: boolean;
  readonly tooltipFormatter: (params: unknown) => string;
  readonly theme: BaseChartOptionTheme;
}

/** Complete option frame for initialization or a data/name-set change. */
export function buildBaseChartOption(input: BaseChartOptionInput): EChartsOption {
  return {
    animation: false,
    backgroundColor: 'transparent',
    legend: {
      show: input.hasData,
      selected: { ...input.selection },
      textStyle: { color: input.theme.text, fontSize: 10 },
      top: '0%',
      left: 'center',
    },
    tooltip: {
      trigger: 'axis',
      showContent: true,
      // surface-0 + text-0 matches the SPA's canonical popover styling.
      backgroundColor: input.theme.surface0,
      borderColor: input.theme.border2,
      textStyle: { color: input.theme.text, fontSize: 8 },
      confine: true,
      padding: 0,
      formatter: input.tooltipFormatter,
      // magic-literal: axisPointer opacity 0.5 — chart-visualization role,
      // distinct from --alpha-disabled. It is cursor chrome, not data-series.
      axisPointer: {
        type: 'line',
        lineStyle: { color: input.theme.axisPointer, opacity: 0.5 },
      },
    },
    grid: {
      // magic-literal: 30px y-axis-grid left margin — enough for the "0.50"
      // axis label at fontSize 9 and stable at narrow chart widths.
      left: 30,
      right: input.reservedWidth ? `${input.reservedWidth + 20}px` : '5%',
      bottom: input.reservedHeight ? `${input.reservedHeight + 10}px` : '15%',
      top: '15%',
      containLabel: false,
    },
    yAxis: {
      type: 'value',
      min: input.yBounds.min,
      max: input.yBounds.max,
      axisLabel: {
        fontSize: 9,
        color: input.theme.text,
        show: input.normalize !== 'per-series',
        formatter: (value: number) => value.toFixed(2),
      },
      splitLine: { lineStyle: { color: input.theme.surface3 } },
    },
    xAxis: {
      type: 'value',
      show: true,
      min: input.zoomRange ? input.zoomRange[0] : 'dataMin',
      max: input.zoomRange ? input.zoomRange[1] : 'dataMax',
      // Omitting axisLabel preserves ECharts' default ticks. Supplying
      // undefined here would overwrite that default on notMerge updates.
      ...(input.formatXAxis && {
        axisLabel: { formatter: input.formatXAxis },
      }),
    },
    series: input.displaySeries.map(({ source, data }) => ({
      name: source.name,
      data,
      type: source.type ?? 'line',
      smooth: false,
      animation: false,
      symbol: source.showPoints ? 'circle' : 'none',
      symbolSize: source.showPoints ? 4 : 0,
      lineStyle: { width: 2 },
      itemStyle: source.color ? { color: source.color } : undefined,
      z: source.z,
      markPoint: { data: [] },
    })),
  };
}

/** Minimal axis-only update used for X zoom and legend-visibility changes. */
export function buildBaseChartAxisOption(
  zoomRange: BaseChartProps['zoomRange'],
  yBounds: BaseChartYBounds,
): EChartsOption {
  return {
    xAxis: {
      min: zoomRange ? zoomRange[0] : 'dataMin',
      max: zoomRange ? zoomRange[1] : 'dataMax',
    },
    yAxis: {
      min: yBounds.min,
      max: yBounds.max,
    },
  };
}
