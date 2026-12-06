/**
 * tests/unit/charts/heatmap-chart-events.test.ts
 *
 * Unknown ECharts event envelope validation and semantic interaction decoding.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import { decodeHeatmapChartInteraction } from '../../../src/components/charts/heatmap-chart-events';
import type { HeatmapCell } from '../../../src/types/charts';
import type { ColorMoveIndex } from '../../../src/types/game';

const cell: HeatmapCell = {
  color: 'W',
  s: 0 as ColorMoveIndex, // brand mint: test value is a colour-local move index.
  t: 1 as ColorMoveIndex,
  value: 0.25,
};
const validEvent = {
  componentType: 'series',
  seriesType: 'heatmap',
  data: { value: [1, 0, 0.25], cell },
};

describe('HeatmapChart event decoder', () => {
  it('returns typed semantic click and hover interactions', () => {
    expect(decodeHeatmapChartInteraction('click', validEvent, 2)).toEqual({
      kind: 'cell-click',
      cell,
    });
    expect(decodeHeatmapChartInteraction('mouseover', validEvent, 2)).toEqual({
      kind: 'cell-hover',
      cell,
    });
  });

  it('turns renderer leave signals into cell-leave without requiring datum payload', () => {
    expect(decodeHeatmapChartInteraction('mouseout', null, 0)).toEqual({ kind: 'cell-leave' });
    expect(decodeHeatmapChartInteraction('globalout', undefined, 0)).toEqual({ kind: 'cell-leave' });
  });

  it.each([
    ['foreign component', { ...validEvent, componentType: 'xAxis' }],
    ['foreign series', { ...validEvent, seriesType: 'line' }],
    ['bad category coordinates', { ...validEvent, data: { ...validEvent.data, value: [0, 1, 0.25] } }],
    ['mismatched value', { ...validEvent, data: { ...validEvent.data, value: [1, 0, 0.5] } }],
    ['missing cell', { ...validEvent, data: { value: [1, 0, 0.25] } }],
    ['unsafe local endpoint', { ...validEvent, data: { value: [1, 0, 0.25], cell: { ...cell, t: Number.MAX_SAFE_INTEGER } } }],
  ])('rejects %s events', (_label, payload) => {
    expect(decodeHeatmapChartInteraction('click', payload, 2)).toBeNull();
  });

  it('rejects non-record and invalid move-count input', () => {
    expect(decodeHeatmapChartInteraction('click', null, 2)).toBeNull();
    expect(decodeHeatmapChartInteraction('click', validEvent, -1)).toBeNull();
  });
});
