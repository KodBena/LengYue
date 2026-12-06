/**
 * frontend/src/components/charts/distribution-chart-options.ts
 *
 * Pure, typed projection and ECharts option construction for DistributionChart.
 * Histogram/KDE visual semantics live here; Vue state, theme lookup, scheduling,
 * and ECharts instance ownership remain with the component.
 *
 * License: Public Domain (The Unlicense)
 */
import type { EChartsOption } from 'echarts';
import {
  histogram,
  kde,
  type HistogramBin,
  type HistogramOptions,
  type KdeOptions,
  type KdePoint,
} from '../../lib/distributions';
import type { DistributionSeries } from '../../types/charts';

export interface DistributionChartProjectionInput {
  readonly variant: 'histogram' | 'kde';
  readonly series: readonly DistributionSeries[];
  readonly histogramOptions?: HistogramOptions;
  readonly kdeOptions?: KdeOptions;
  readonly showUncertainty?: boolean;
}

export interface HistogramDistributionProjection {
  readonly variant: 'histogram';
  readonly series: readonly {
    readonly meta: DistributionSeries;
    readonly bins: HistogramBin[];
  }[];
}

export interface KdeDistributionProjection {
  readonly variant: 'kde';
  readonly series: readonly {
    readonly meta: DistributionSeries;
    readonly points: KdePoint[];
  }[];
}

/** The variant discriminator is retained all the way to option construction. */
export type DistributionChartProjection =
  | HistogramDistributionProjection
  | KdeDistributionProjection;

export interface DistributionChartTheme {
  readonly text: string;
  readonly surface: string;
  readonly border: string;
  readonly grid: string;
}

export interface DistributionChartOptionInput {
  readonly projection: DistributionChartProjection;
  readonly xAxisLabel?: string;
  readonly yAxisLabel?: string;
  readonly theme: DistributionChartTheme;
}

/**
 * Project source samples once. The result cannot contain histogram bins in a
 * KDE branch or KDE points in a histogram branch; consumers narrow by variant.
 */
export function projectDistributionChart(
  input: DistributionChartProjectionInput,
): DistributionChartProjection {
  if (input.variant === 'kde') {
    return {
      variant: 'kde',
      series: input.series.map(meta => ({
        meta,
        points: kde(meta.samples, {
          ...input.kdeOptions,
          // The component prop remains authoritative, as it was before extraction.
          withBand: input.showUncertainty,
        }),
      })),
    };
  }

  return {
    variant: 'histogram',
    series: input.series.map(meta => ({
      meta,
      bins: histogram(meta.samples, input.histogramOptions),
    })),
  };
}

/**
 * Convert a CSS color string into rgba() with the requested alpha.
 * Handles the rgb/rgba and short/long hex forms returned by theme tokens.
 * Unknown CSS color forms are kept unchanged rather than guessed.
 */
function withAlpha(color: string, alpha: number): string {
  const trimmed = color.trim();
  if (trimmed.startsWith('rgba(')) {
    return trimmed.replace(/rgba\(([^)]+)\)/, (_match, body: string) => {
      const parts = body.split(',').map(part => part.trim());
      return 'rgba(' + parts[0] + ', ' + parts[1] + ', ' + parts[2] + ', ' + alpha + ')';
    });
  }
  if (trimmed.startsWith('rgb(')) {
    return trimmed.replace(/rgb\(([^)]+)\)/, 'rgba($1, ' + alpha + ')');
  }
  if (trimmed.startsWith('#')) {
    let hex = trimmed.slice(1);
    if (hex.length === 3) {
      hex = hex.split('').map(character => character + character).join('');
    }
    const red = parseInt(hex.slice(0, 2), 16);
    const green = parseInt(hex.slice(2, 4), 16);
    const blue = parseInt(hex.slice(4, 6), 16);
    return 'rgba(' + red + ', ' + green + ', ' + blue + ', ' + alpha + ')';
  }
  return trimmed;
}

function buildKdeSeries(
  entry: KdeDistributionProjection['series'][number],
) {
  const { meta, points } = entry;
  // Two dashed bounds share the density series name, so one ECharts legend
  // entry toggles the entire curve rather than leaving silent helper series.
  const uncertaintySeries = points[0]?.lower !== undefined
    ? [
      {
        name: meta.name,
        type: 'line',
        symbol: 'none',
        animation: false,
        lineStyle: { width: 1, color: meta.color, type: 'dashed', opacity: 0.5 },
        itemStyle: { color: meta.color },
        z: 8,
        data: points.map(point => [point.x, point.lower ?? 0]),
      },
      {
        name: meta.name,
        type: 'line',
        symbol: 'none',
        animation: false,
        lineStyle: { width: 1, color: meta.color, type: 'dashed', opacity: 0.5 },
        itemStyle: { color: meta.color },
        z: 8,
        data: points.map(point => [point.x, point.upper ?? 0]),
      },
    ]
    : [];

  return [
    ...uncertaintySeries,
    {
      name: meta.name,
      type: 'line',
      smooth: false,
      symbol: 'none',
      animation: false,
      lineStyle: { width: 2, color: meta.color },
      areaStyle: { color: withAlpha(meta.color, 0.18) },
      itemStyle: { color: meta.color },
      z: 10,
      data: points.map(point => [point.x, point.density]),
    },
  ];
}

function buildHistogramSeries(
  entry: HistogramDistributionProjection['series'][number],
  index: number,
) {
  const { meta, bins } = entry;
  return {
    name: meta.name,
    type: 'bar',
    animation: false,
    // Negative gap intentionally overlaps cohorts at the same x coordinate.
    barGap: '-100%',
    barWidth: '90%',
    itemStyle: {
      color: withAlpha(meta.color, 0.45),
      borderColor: meta.color,
      borderWidth: 1,
    },
    z: 5 + index,
    data: bins.map(bin => [bin.center, bin.count]),
  };
}

/** A stable ECharts structure key; data-only updates can use the merge path. */
export function getDistributionChartStructureSignature(
  projection: DistributionChartProjection,
): string {
  if (projection.variant === 'histogram') {
    return projection.series
      .map(({ meta }) => meta.name + ':bar')
      .join('|');
  }

  return projection.series.flatMap(({ meta, points }) => {
    const line = meta.name + ':line';
    return points[0]?.lower !== undefined
      ? [line, line, line]
      : [line];
  }).join('|');
}

/** Build the complete DistributionChart option from typed projection/theme inputs. */
export function buildDistributionChartOption(
  input: DistributionChartOptionInput,
): EChartsOption {
  const { projection, theme } = input;
  const series = projection.variant === 'kde'
    ? projection.series.flatMap(buildKdeSeries)
    : projection.series.map(buildHistogramSeries);
  const seriesNames = Array.from(new Set(projection.series.map(({ meta }) => meta.name)));

  return {
    animation: false,
    backgroundColor: 'transparent',
    grid: { top: 24, bottom: 36, left: 12, right: 16, containLabel: true },
    legend: {
      show: true,
      data: seriesNames,
      // Pin the cohort swatch shape across histogram/KDE and disabled states.
      icon: 'roundRect',
      itemWidth: 14,
      itemHeight: 8,
      top: 0,
      left: 'center',
      textStyle: { color: theme.text, fontSize: 10 },
    },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: projection.variant === 'kde' ? 'line' : 'shadow' },
      backgroundColor: theme.surface,
      borderColor: theme.border,
      textStyle: { color: theme.text, fontSize: 10 },
    },
    xAxis: {
      type: 'value',
      name: input.xAxisLabel ?? '',
      nameLocation: 'middle',
      nameGap: 24,
      nameTextStyle: { color: theme.text, fontSize: 10 },
      axisLine: { lineStyle: { color: theme.border } },
      axisLabel: { color: theme.text, fontSize: 10 },
      splitLine: { lineStyle: { color: theme.grid } },
    },
    yAxis: {
      type: 'value',
      name: input.yAxisLabel ?? (projection.variant === 'kde' ? 'density' : 'count'),
      nameLocation: 'middle',
      nameGap: 36,
      nameTextStyle: { color: theme.text, fontSize: 10 },
      axisLine: { lineStyle: { color: theme.border } },
      axisLabel: { color: theme.text, fontSize: 10 },
      splitLine: { lineStyle: { color: theme.grid } },
    },
    series,
  } satisfies EChartsOption;
}
