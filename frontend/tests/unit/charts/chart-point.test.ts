/**
 * tests/unit/charts/chart-point.test.ts
 *
 * Table-driven boundary tests for every supported chart point form and for
 * malformed points that must be rejected before reaching BaseChart.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import type { CanonicalChartPoint, ChartSeriesInput } from '../../../src/types';
import { ChartPointDecodeError, normalizeChartSeries } from '../../../src/components/charts/chart-point';

const validSeries: readonly ChartSeriesInput[] = [
  { name: 'tuple', data: [[2, 0.5]] },
  {
    name: 'styled-object',
    type: 'scatter',
    showPoints: true,
    z: 10,
    data: [{
      value: [4, 0.75],
      itemStyle: { color: '#ff2828', borderColor: '#ffffff', borderWidth: 2 },
      symbolSize: 12,
    }],
  },
  {
    name: 'source-gap',
    data: [{
      value: [5, null],
      absenceReason: 'source-value-absent',
    }],
  },
  {
    name: 'stability-gap',
    data: [{
      value: [6, null],
      absenceReason: 'no-analysis-packets',
      stability: {
        nPackets: 0,
        vMin: 0,
        vMax: 0,
        anchor: { kind: 'unavailable', reason: 'no-analysis-packets' },
        nChanges: 0,
      },
    }],
  },
];

const acceptedPointCases: readonly { seriesName: string; expected: CanonicalChartPoint }[] = [
  { seriesName: 'tuple', expected: { x: 2, y: 0.5, metadata: {} } },
  {
    seriesName: 'styled-object',
    expected: {
      x: 4,
      y: 0.75,
      metadata: {
        itemStyle: { color: '#ff2828', borderColor: '#ffffff', borderWidth: 2 },
        symbolSize: 12,
      },
    },
  },
  {
    seriesName: 'source-gap',
    expected: {
      x: 5,
      y: null,
      absenceReason: 'source-value-absent',
      metadata: {},
    },
  },
  {
    seriesName: 'stability-gap',
    expected: {
      x: 6,
      y: null,
      absenceReason: 'no-analysis-packets',
      metadata: {
        stability: {
          nPackets: 0,
          vMin: 0,
          vMax: 0,
          anchor: { kind: 'unavailable', reason: 'no-analysis-packets' },
          nChanges: 0,
        },
      },
    },
  },
];

describe('normalizeChartSeries', () => {
  it.each(acceptedPointCases)('normalizes the accepted $seriesName form', ({ seriesName, expected }) => {
    const series = normalizeChartSeries(validSeries);
    expect(series.find(item => item.name === seriesName)?.points[0]).toEqual(expected);
  });

  it('preserves line/scatter series semantics independently of point form', () => {
    const series = normalizeChartSeries(validSeries);
    expect(series.find(item => item.name === 'styled-object')).toMatchObject({
      type: 'scatter',
      showPoints: true,
      z: 10,
    });
  });

  const malformedPoints: readonly (readonly [string, unknown])[] = [
    ['non-pair tuple', [1]],
    ['tuple gap without a typed reason', [1, null]],
    ['tuple with non-finite X', [Number.NaN, 1]],
    ['tuple with non-finite Y', [1, Number.POSITIVE_INFINITY]],
    ['object without value', { itemStyle: { color: '#fff' } }],
    ['object with malformed value', { value: [1] }],
    ['object null Y without reason', { value: [1, null] }],
    ['object defined Y with reason', { value: [1, 2], absenceReason: 'source-value-absent' }],
    ['object with unknown field', { value: [1, 2], tooltipText: 'unexpected' }],
    ['object with invalid itemStyle', { value: [1, 2], itemStyle: { opacity: 0.5 } }],
    ['object with invalid symbolSize', { value: [1, 2], symbolSize: 0 }],
    ['object with invalid stability count', {
      value: [1, 2],
      stability: { nPackets: -1, vMin: 0, vMax: 0, anchor: { kind: 'not-applicable' }, nChanges: 0 },
    }],
  ];

  it.each(malformedPoints)('rejects malformed %s', (_label, point) => {
    // Deliberately model an untyped JavaScript boundary; runtime validation
    // must reject values even when a caller bypasses TypeScript.
    const untypedSeries = [{ name: 'untrusted', data: [point] }] as unknown as readonly ChartSeriesInput[];
    expect(() => normalizeChartSeries(untypedSeries)).toThrow(ChartPointDecodeError);
  });

  it('rejects an unsupported series discriminator', () => {
    // Deliberately cross the runtime boundary with an invalid series kind.
    const untypedSeries = [{ name: 'bad-type', type: 'bar', data: [[1, 2]] }] as unknown as readonly ChartSeriesInput[];
    expect(() => normalizeChartSeries(untypedSeries)).toThrow(/type must be line or scatter/);
  });
});
