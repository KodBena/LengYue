/**
 * tests/unit/charts/chart-data.test.ts
 *
 * Pure contract tests for the shared predicate over canonical chart series.
 * Point-shape decoding is tested at the chart-point boundary.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, it, expect } from 'vitest';
import { normalizeChartSeries } from '../../../src/components/charts/chart-point';
import { seriesHasData } from '../../../src/components/charts/chart-data';

describe('seriesHasData', () => {
  it('is false for undefined/null series', () => {
    expect(seriesHasData(undefined)).toBe(false);
    expect(seriesHasData(null)).toBe(false);
  });

  it('is false for an empty series array', () => {
    expect(seriesHasData([])).toBe(false);
  });

  it('is false when every canonical series has an empty point array', () => {
    expect(seriesHasData(normalizeChartSeries([
      { name: 'empty-a', data: [] },
      { name: 'empty-b', data: [] },
    ]))).toBe(false);
  });

  it('is false when every canonical point has a null Y value', () => {
    expect(seriesHasData(normalizeChartSeries([
      { name: 'tuple-gaps', data: [[0, null], [1, null]] },
      {
        name: 'object-gaps',
        data: [{ value: [0, null], absenceReason: 'no-analysis-packets' }],
      },
    ]))).toBe(false);
  });

  it('is true when any canonical point has a non-null Y value', () => {
    expect(seriesHasData(normalizeChartSeries([
      { name: 'gaps', data: [[0, null]] },
      { name: 'values', data: [[0, null], [1, 0.5]] },
    ]))).toBe(true);
  });

  it('treats a genuine zero Y value as data, not absence', () => {
    expect(seriesHasData(normalizeChartSeries([
      { name: 'zero', data: [[0, 0]] },
    ]))).toBe(true);
  });
});
