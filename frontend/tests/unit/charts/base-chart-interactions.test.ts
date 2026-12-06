/**
 * tests/unit/charts/base-chart-interactions.test.ts
 *
 * Boundary witnesses for ECharts legend, tooltip, and pointer event shapes.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it, vi } from 'vitest';
import type { CanonicalChartSeries } from '../../../src/types';
import {
  decodeBaseChartLegendSelection,
  decodeBaseChartTooltipParams,
  formatBaseChartTooltip,
  resolveBaseChartPointer,
} from '../../../src/components/charts/base-chart-interactions';

const series: readonly CanonicalChartSeries[] = [{
  name: 'Win rate',
  points: [
    { x: 0, y: 0.25, metadata: {} },
    { x: 1, y: null, metadata: {}, absenceReason: 'source-value-absent' },
  ],
}];

describe('decodeBaseChartLegendSelection', () => {
  it('returns only a validated boolean selection map', () => {
    expect(decodeBaseChartLegendSelection({ selected: { black: true, white: false } })).toEqual({
      black: true,
      white: false,
    });
  });

  it.each([
    null,
    {},
    { selected: null },
    { selected: { black: 1 } },
    { selected: { white: 'false' } },
  ])('rejects malformed legend events', value => {
    expect(() => decodeBaseChartLegendSelection(value)).toThrow(/BaseChart legend event/);
  });
});

describe('decodeBaseChartTooltipParams', () => {
  it('resolves callback indices to the current canonical point', () => {
    expect(decodeBaseChartTooltipParams([{
      seriesIndex: 0,
      dataIndex: 1,
      seriesName: 'Win rate',
      marker: '<span style="width:10px;height:10px"></span>',
    }], series)).toEqual([{
      seriesName: 'Win rate',
      marker: '<span style="width:10px;height:10px"></span>',
      point: series[0].points[1],
    }]);
  });

  it('rejects a callback index that cannot resolve to a point', () => {
    expect(() => decodeBaseChartTooltipParams([{
      seriesIndex: 1,
      dataIndex: 0,
      seriesName: 'not-present',
    }], series)).toThrow(/does not resolve/);
  });

  it('rejects a non-integral callback index', () => {
    expect(() => decodeBaseChartTooltipParams([{
      seriesIndex: 0.5,
      dataIndex: 0,
      seriesName: 'Win rate',
    }], series)).toThrow(/seriesIndex is not a non-negative integer/);
  });
});

describe('formatBaseChartTooltip', () => {
  it('preserves the default x header and raw absolute Y values for null and numeric points', () => {
    const html = formatBaseChartTooltip([
      { seriesIndex: 0, dataIndex: 0, seriesName: 'Win rate' },
      { seriesIndex: 0, dataIndex: 1, seriesName: 'Win rate' },
    ], { series, textColor: '#123456' });
    expect(html).toContain('Move 0');
    expect(html).toContain('0.25');
    expect(html).toContain('—');
    expect(html).toContain('#123456');
  });

  it('delegates the canonical tooltip parameters to the supplied formatter', () => {
    const formatter = vi.fn(() => 'custom');
    expect(formatBaseChartTooltip(
      [{ seriesIndex: 0, dataIndex: 0, seriesName: 'Win rate' }],
      { series, tooltipFormatter: formatter, textColor: '#123456' },
    )).toBe('custom');
    expect(formatter).toHaveBeenCalledWith([{
      seriesName: 'Win rate',
      marker: '',
      point: series[0].points[0],
    }]);
  });
});

describe('resolveBaseChartPointer', () => {
  it('converts an in-grid pointer to rounded X and raw Y', () => {
    const chart = {
      containPixel: vi.fn(() => true),
      convertFromPixel: vi.fn(() => [2.4, 0.625]),
    };
    expect(resolveBaseChartPointer(chart, { offsetX: 12, offsetY: 34 })).toEqual({
      index: 2,
      value: 0.625,
    });
    expect(chart.containPixel).toHaveBeenCalledWith('grid', [12, 34]);
    expect(chart.convertFromPixel).toHaveBeenCalledWith({ seriesIndex: 0 }, [12, 34]);
  });

  it('returns no interaction outside the plot grid', () => {
    const chart = {
      containPixel: vi.fn(() => false),
      convertFromPixel: vi.fn(() => [2.4, 0.625]),
    };
    expect(resolveBaseChartPointer(chart, { offsetX: 12, offsetY: 34 })).toBeNull();
    expect(chart.convertFromPixel).not.toHaveBeenCalled();
  });
});
