/**
 * tests/unit/charts/heatmap-chart-options.test.ts
 *
 * Pure triangular-cell to chart-coordinate and option-frame contracts.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import {
  buildHeatmapChartAxesOption,
  buildHeatmapChartDataOption,
  buildHeatmapChartFullOption,
  heatmapChartAxisBounds,
  projectHeatmapCells,
} from '../../../src/components/charts/heatmap-chart-options';
import type { HeatmapResult } from '../../../src/types/charts';
import type { ColorMoveIndex, PlyIndex } from '../../../src/types/game';

const B = {
  color: 'B',
  s: 0 as ColorMoveIndex, // brand mint in test data: triangular coordinates are colour-local.
  t: 2 as ColorMoveIndex,
  value: 0.45,
} as const;
const W = {
  color: 'W',
  s: 1 as ColorMoveIndex, // brand mint in test data: triangular coordinates are colour-local.
  t: 3 as ColorMoveIndex,
  value: -0.25,
} as const;

const THEME = {
  text: '#111111',
  low: '#222222',
  mid: '#555555',
  high: '#eeeeee',
};

describe('HeatmapChart coordinate projection', () => {
  it('keeps semantic cells unchanged and maps Black upper / White lower triangle coordinates', () => {
    const projected = projectHeatmapCells([B, W]);
    expect(projected).toEqual([
      { value: [0, 2, 0.45], cell: B },
      { value: [3, 1, -0.25], cell: W },
    ]);
    expect(projected[0]?.cell).toBe(B);
    expect(projected[1]?.cell).toBe(W);
  });

  it('maps absolute ply selection to the colour-local axis window', () => {
    const range = [3, 8] as [PlyIndex, PlyIndex]; // brand mint: absolute root-anchored path coordinates.
    expect(heatmapChartAxisBounds(range, 5)).toEqual({ min: 1, max: 4 });
    expect(heatmapChartAxisBounds(null, 5)).toEqual({ min: 0, max: 5 });
  });

  it('builds the established full chart frame with projected data and current axis window', () => {
    const result: HeatmapResult = { cells: [B, W], min: -0.25, max: 0.45, moveCount: 5 };
    const range = [3, 8] as [PlyIndex, PlyIndex]; // brand mint: absolute root-anchored path coordinates.
    const option = buildHeatmapChartFullOption({ result, zoomRange: range, theme: THEME });

    expect(option).toMatchObject({
      animation: false,
      grid: { top: '2%', left: '8%', right: '12%', bottom: '12%', containLabel: false },
      coordinateSystem: 'cartesian2d',
      square: true,
      tooltip: { show: false },
      xAxis: { type: 'category', data: ['0', '1', '2', '3', '4', '5'], min: 1, max: 4 },
      yAxis: { type: 'category', data: ['0', '1', '2', '3', '4', '5'], min: 1, max: 4 },
      visualMap: { min: -0.25, max: 0.45, inRange: { color: [THEME.low, THEME.mid, THEME.high] } },
      series: [{
        type: 'heatmap',
        animation: false,
        progressive: 1000,
        progressiveThreshold: 3000,
        data: [
          { value: [0, 2, 0.45], cell: B },
          { value: [3, 1, -0.25], cell: W },
        ],
      }],
    });
  });

  it('keeps data-only and axes-only patches disjoint', () => {
    const result: HeatmapResult = { cells: [B, W], min: -0.25, max: 0.45, moveCount: 5 };
    const data = buildHeatmapChartDataOption({ result });
    const axes = buildHeatmapChartAxesOption({ moveCount: 5, zoomRange: null });

    expect(data).toMatchObject({
      visualMap: { min: -0.25, max: 0.45 },
      series: [{ type: 'heatmap', data: [{ value: [0, 2, 0.45], cell: B }, { value: [3, 1, -0.25], cell: W }] }],
    });
    expect(data).not.toHaveProperty('xAxis');
    expect(axes).toEqual({ xAxis: { min: 0, max: 5 }, yAxis: { min: 0, max: 5 } });
    expect(axes).not.toHaveProperty('series');
  });
});
