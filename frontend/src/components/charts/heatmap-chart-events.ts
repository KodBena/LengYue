/**
 * frontend/src/components/charts/heatmap-chart-events.ts
 *
 * Validates ECharts' loose event envelope before forwarding a semantic cell
 * interaction to the host component.
 *
 * License: Public Domain (The Unlicense)
 */
import type { HeatmapCell } from '../../types/charts';
import type { HeatmapChartDatum } from './heatmap-chart-options';

export type HeatmapChartEChartsEventName = 'click' | 'mouseover' | 'mouseout' | 'globalout';

export type HeatmapChartInteraction =
  | { readonly kind: 'cell-click'; readonly cell: HeatmapCell }
  | { readonly kind: 'cell-hover'; readonly cell: HeatmapCell }
  | { readonly kind: 'cell-leave' };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** HeatmapCell's brands are phantom at runtime, so validate their numeric representation. */
function isHeatmapCell(value: unknown, moveCount: number): value is HeatmapCell {
  if (!isRecord(value)) return false;
  return (value.color === 'B' || value.color === 'W')
    && typeof value.s === 'number'
    && Number.isSafeInteger(value.s)
    && value.s >= 0
    && typeof value.t === 'number'
    && Number.isSafeInteger(value.t)
    && value.t >= value.s
    && value.t < moveCount
    && typeof value.value === 'number'
    && Number.isFinite(value.value);
}

function isHeatmapDatum(value: unknown, moveCount: number): value is HeatmapChartDatum {
  if (!isRecord(value)) return false;
  const cell = value.cell;
  if (!isHeatmapCell(cell, moveCount)) return false;
  const coordinate = value.value;
  if (!Array.isArray(coordinate) || coordinate.length !== 3) return false;
  const [x, y, score] = coordinate;
  if (
    typeof x !== 'number' || !Number.isSafeInteger(x)
    || typeof y !== 'number' || !Number.isSafeInteger(y)
    || typeof score !== 'number' || !Number.isFinite(score)
  ) return false;
  const expectedX = cell.color === 'B' ? cell.s : cell.t;
  const expectedY = cell.color === 'B' ? cell.t : cell.s;
  return x === expectedX && y === expectedY && score === cell.value;
}

/** Decode the renderer event into a closed host interaction, or reject it. */
export function decodeHeatmapChartInteraction(
  eventName: HeatmapChartEChartsEventName,
  params: unknown,
  moveCount: number,
): HeatmapChartInteraction | null {
  if (eventName === 'mouseout' || eventName === 'globalout') {
    return { kind: 'cell-leave' };
  }

  if (!Number.isSafeInteger(moveCount) || moveCount < 0 || !isRecord(params)) return null;
  if (params.componentType !== 'series' || params.seriesType !== 'heatmap') return null;
  if (!isHeatmapDatum(params.data, moveCount)) return null;

  return eventName === 'click'
    ? { kind: 'cell-click', cell: params.data.cell }
    : { kind: 'cell-hover', cell: params.data.cell };
}
