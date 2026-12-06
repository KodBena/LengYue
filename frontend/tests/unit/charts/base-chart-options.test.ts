/**
 * tests/unit/charts/base-chart-options.test.ts
 *
 * Contract witnesses for the complete BaseChart option frame and the
 * minimal zoom/legend axis patch.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it, vi } from 'vitest';
import type { CanonicalChartSeries } from '../../../src/types';
import { projectBaseChartSeries, computeBaseChartYBounds } from '../../../src/components/charts/base-chart-projection';
import {
  buildBaseChartAxisOption,
  buildBaseChartOption,
} from '../../../src/components/charts/base-chart-options';

const series: readonly CanonicalChartSeries[] = [{
  name: 'visible',
  points: [
    { x: 0, y: 0.25, metadata: {} },
    { x: 1, y: 0.75, metadata: {} },
  ],
}];

const theme = {
  text: '#111111',
  surface0: '#ffffff',
  border2: '#999999',
  surface3: '#eeeeee',
  axisPointer: '#333333',
};

describe('buildBaseChartOption', () => {
  it('builds the full option using the supplied projection, theme, legend and callbacks', () => {
    const tooltipFormatter = vi.fn(() => 'tooltip');
    const displaySeries = projectBaseChartSeries(series, 'shared', null);
    const option = buildBaseChartOption({
      displaySeries,
      yBounds: computeBaseChartYBounds(series, 'shared', null, {}),
      zoomRange: null,
      normalize: 'shared',
      selection: { visible: false },
      hasData: true,
      tooltipFormatter,
      theme,
    });

    expect(option.legend).toMatchObject({
      show: true,
      selected: { visible: false },
      textStyle: { color: '#111111', fontSize: 10 },
    });
    expect(option.tooltip).toMatchObject({
      trigger: 'axis',
      backgroundColor: '#ffffff',
      borderColor: '#999999',
      confine: true,
      formatter: tooltipFormatter,
    });
    expect(option.yAxis).toMatchObject({
      min: 0.2,
      max: 0.8,
      axisLabel: { show: true, color: '#111111' },
    });
    expect(option.xAxis).toMatchObject({
      min: 'dataMin',
      max: 'dataMax',
    });
    expect(option.series).toEqual([{
      name: 'visible',
      data: [
        { value: [0, 0.25] },
        { value: [1, 0.75] },
      ],
      type: 'line',
      smooth: false,
      animation: false,
      symbol: 'none',
      symbolSize: 0,
      lineStyle: { width: 2 },
      itemStyle: undefined,
      z: undefined,
      markPoint: { data: [] },
    }]);
  });

  it('omits axisLabel when no custom formatter is supplied and hides per-series labels', () => {
    const displaySeries = projectBaseChartSeries(series, 'per-series', null);
    const option = buildBaseChartOption({
      displaySeries,
      yBounds: { min: -0.1, max: 1.1 },
      zoomRange: null,
      normalize: 'per-series',
      selection: { visible: true },
      hasData: true,
      tooltipFormatter: () => '',
      theme,
    });

    expect(option.xAxis).not.toHaveProperty('axisLabel');
    expect(option.yAxis).toMatchObject({ axisLabel: { show: false } });
  });

  it('forwards a custom axis formatter only when one is present', () => {
    const formatXAxis = (value: number) => `x=${value}`;
    const option = buildBaseChartOption({
      displaySeries: projectBaseChartSeries(series, 'shared', [0, 1]),
      yBounds: { min: 0.2, max: 0.8 },
      zoomRange: [0, 1],
      formatXAxis,
      selection: {},
      hasData: false,
      tooltipFormatter: () => '',
      theme,
    });
    expect(option.xAxis).toMatchObject({ min: 0, max: 1, axisLabel: { formatter: formatXAxis } });
    expect(option.legend).toMatchObject({ show: false });
  });
});

describe('buildBaseChartAxisOption', () => {
  it('returns only the current x-zoom and visible y bounds', () => {
    expect(buildBaseChartAxisOption([3, 8], { min: -2, max: 2 })).toEqual({
      xAxis: { min: 3, max: 8 },
      yAxis: { min: -2, max: 2 },
    });
  });

  it('restores ECharts data bounds when the zoom is absent', () => {
    expect(buildBaseChartAxisOption(null, { min: 'dataMin', max: 'dataMax' })).toEqual({
      xAxis: { min: 'dataMin', max: 'dataMax' },
      yAxis: { min: 'dataMin', max: 'dataMax' },
    });
  });
});
