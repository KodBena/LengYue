/**
 * tests/unit/charts/base-chart-projection.test.ts
 *
 * Contract witnesses for the pure BaseChart X-zoom / Y-bound / display-data
 * projection. No Vue or ECharts instance is involved.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import type { CanonicalChartPoint, CanonicalChartSeries } from '../../../src/types';
import {
  computeBaseChartYBounds,
  projectBaseChartSeries,
} from '../../../src/components/charts/base-chart-projection';

function point(x: number, y: number | null): CanonicalChartPoint {
  return y === null
    ? { x, y, metadata: {}, absenceReason: 'source-value-absent' }
    : { x, y, metadata: {} };
}

describe('computeBaseChartYBounds', () => {
  const series: readonly CanonicalChartSeries[] = [
    { name: 'visible', points: [point(0, -20), point(1, 5), point(2, null), point(3, 2)] },
    { name: 'hidden', points: [point(0, -100), point(1, 100)] },
  ];

  it('respects the zoom range, null gaps, and legend selection', () => {
    expect(computeBaseChartYBounds(
      series,
      'shared',
      [1, 3],
      { visible: true, hidden: false },
    )).toEqual({ min: 1.7, max: 5.3 });
  });

  it('uses the established one-unit margin for a constant visible series', () => {
    expect(computeBaseChartYBounds(
      [{ name: 'constant', points: [point(0, 4), point(1, 4)] }],
      'shared',
      null,
      {},
    )).toEqual({ min: 3, max: 5 });
  });

  it('delegates an empty visible range to ECharts dataMin/dataMax', () => {
    expect(computeBaseChartYBounds(
      [{ name: 'hidden', points: [point(0, 1)] }],
      'shared',
      null,
      { hidden: false },
    )).toEqual({ min: 'dataMin', max: 'dataMax' });
  });

  it('keeps the fixed padded frame in per-series mode', () => {
    expect(computeBaseChartYBounds(series, 'per-series', [1, 3], {})).toEqual({
      min: -0.1,
      max: 1.1,
    });
  });
});

describe('projectBaseChartSeries', () => {
  it('normalizes against the zoom window but retains points outside it and absent samples', () => {
    const source: CanonicalChartSeries = {
      name: 'scaled',
      points: [
        point(0, 10),
        point(1, 20),
        point(2, 30),
        point(3, null),
      ],
    };
    const [result] = projectBaseChartSeries([source], 'per-series', [1, 2]);
    expect(result.points.map(value => value.displayY)).toEqual([-1, 0, 1, null]);
    expect(result.data.map(value => value.value)).toEqual([
      [0, -1],
      [1, 0],
      [2, 1],
      [3, null],
    ]);
  });

  it('passes a constant-valued series through without mapping it to a midpoint', () => {
    const source: CanonicalChartSeries = {
      name: 'constant',
      points: [point(0, 7), point(1, 7)],
    };
    const [result] = projectBaseChartSeries([source], 'per-series', null);
    expect(result.points.map(value => value.displayY)).toEqual([7, 7]);
  });

  it('preserves point-level style metadata in the ECharts data projection', () => {
    const source: CanonicalChartSeries = {
      name: 'styled',
      points: [{
        x: 2,
        y: 0.75,
        metadata: { itemStyle: { color: '#ff2828' }, symbolSize: 13 },
      }],
    };
    const [result] = projectBaseChartSeries([source], 'shared', null);
    expect(result.data[0]).toEqual({
      value: [2, 0.75],
      itemStyle: { color: '#ff2828' },
      symbolSize: 13,
    });
  });
});
