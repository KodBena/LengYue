/**
 * tests/unit/charts/base-chart-marker.test.ts
 *
 * Pure witnesses for BaseChart marker projection, including sparse X lookup,
 * absent data, and the one-update/one-patch effect contract.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import type { CanonicalChartSeries } from '../../../src/types';
import { projectBaseChartSeries } from '../../../src/components/charts/base-chart-projection';
import {
  buildBaseChartMarkerSeries,
  buildEmptyBaseChartMarkers,
} from '../../../src/components/charts/base-chart-marker';

const theme = { color: '#123456', borderColor: '#ffffff' };

describe('buildBaseChartMarkerSeries', () => {
  it('uses the indexed point when its X equals the active index', () => {
    const series: CanonicalChartSeries[] = [{
      name: 'line',
      points: [
        { x: 0, y: 0.1, metadata: {} },
        { x: 1, y: 0.9, metadata: {} },
      ],
    }];
    const projected = projectBaseChartSeries(series, 'shared', null);
    expect(buildBaseChartMarkerSeries(projected, 1, theme)).toEqual([{
      markPoint: {
        animation: false,
        silent: true,
        symbol: 'circle',
        symbolSize: 8,
        label: { show: false },
        itemStyle: {
          color: '#123456',
          borderColor: '#ffffff',
          borderWidth: 1,
          shadowBlur: 4,
          shadowColor: 'rgba(0,0,0,0.5)',
        },
        data: [{ coord: [1, 0.9] }],
      },
    }]);
  });

  it('falls back to sparse-X lookup for parity-interleaved series', () => {
    const series: CanonicalChartSeries[] = [{
      name: 'white',
      points: [
        { x: 1, y: 0.4, metadata: {} },
        { x: 3, y: 0.6, metadata: {} },
      ],
    }];
    const projected = projectBaseChartSeries(series, 'shared', null);
    expect(buildBaseChartMarkerSeries(projected, 3, theme)[0].markPoint.data).toEqual([
      { coord: [3, 0.6] },
    ]);
  });

  it('emits an empty marker for an absent point or null Y', () => {
    const series: CanonicalChartSeries[] = [{
      name: 'gapped',
      points: [
        { x: 0, y: 0.4, metadata: {} },
        { x: 1, y: null, metadata: {}, absenceReason: 'source-value-absent' },
      ],
    }];
    const projected = projectBaseChartSeries(series, 'shared', null);
    expect(buildBaseChartMarkerSeries(projected, 1, theme)).toEqual([
      { markPoint: { data: [] } },
    ]);
    expect(buildBaseChartMarkerSeries(projected, 9, theme)).toEqual([
      { markPoint: { data: [] } },
    ]);
  });
});

describe('buildEmptyBaseChartMarkers', () => {
  it('creates exactly one clear patch per series', () => {
    expect(buildEmptyBaseChartMarkers(2)).toEqual([
      { markPoint: { data: [] } },
      { markPoint: { data: [] } },
    ]);
  });
});
