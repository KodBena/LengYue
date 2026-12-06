/**
 * frontend/src/components/charts/base-chart-interactions.ts
 *
 * Decoders and projections for BaseChart's external ECharts interaction
 * surfaces: legend selection, tooltip callback data, and pointer-to-chart
 * coordinate conversion.
 *
 * License: Public Domain (The Unlicense)
 */
import type * as echarts from 'echarts';
import type { CanonicalChartSeries, ChartTooltipParam } from '../../types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Translate the ECharts legend callback into a validated selection map. */
export function decodeBaseChartLegendSelection(value: unknown): Record<string, boolean> {
  if (!isRecord(value) || !isRecord(value.selected)) {
    throw new Error('BaseChart legend event: selected must be a boolean map');
  }
  const entries: [string, boolean][] = [];
  for (const [name, selected] of Object.entries(value.selected)) {
    if (typeof selected !== 'boolean') {
      throw new Error(`BaseChart legend event: selected["${name}"] must be boolean`);
    }
    entries.push([name, selected]);
  }
  return Object.fromEntries(entries);
}

function readTooltipIndex(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new Error(`BaseChart tooltip: ECharts ${field} is not a non-negative integer`);
  }
  return value;
}

/** Resolve ECharts' callback indices to the current canonical producer point. */
export function decodeBaseChartTooltipParams(
  raw: unknown,
  series: readonly CanonicalChartSeries[],
): readonly ChartTooltipParam[] {
  const rows: readonly unknown[] = Array.isArray(raw) ? raw : [raw];
  return rows.map((row, index) => {
    if (!isRecord(row)) throw new Error(`BaseChart tooltip item ${index} is not an object`);
    const seriesIndex = readTooltipIndex(row.seriesIndex, 'seriesIndex');
    const dataIndex = readTooltipIndex(row.dataIndex, 'dataIndex');
    if (typeof row.seriesName !== 'string') {
      throw new Error(`BaseChart tooltip item ${index} has no seriesName`);
    }
    const marker = typeof row.marker === 'string' ? row.marker : '';
    const point = series[seriesIndex]?.points[dataIndex];
    if (!point) {
      throw new Error(`BaseChart tooltip item ${index} does not resolve to a canonical chart point`);
    }
    return { seriesName: row.seriesName, marker, point };
  });
}

export interface BaseChartTooltipInput {
  readonly series: readonly CanonicalChartSeries[];
  readonly tooltipFormatter?: (params: readonly ChartTooltipParam[]) => string;
  readonly formatXTooltip?: (value: number) => string;
  readonly textColor: string;
}

/** Format the default tooltip or delegate to the consumer's typed override. */
export function formatBaseChartTooltip(raw: unknown, input: BaseChartTooltipInput): string {
  const params = decodeBaseChartTooltipParams(raw, input.series);
  if (input.tooltipFormatter) return input.tooltipFormatter(params);
  const first = params[0]?.point;
  if (!first) return '';
  const xHeader = input.formatXTooltip ? input.formatXTooltip(first.x) : `Move ${first.x}`;
  let result = '<div style="line-height: 1.2; padding: var(--space-tight);">';
  result += `<b style="font-size: var(--text-body); color: ${input.textColor};">${xHeader}</b>`;
  for (const item of params) {
    const value = item.point.y === null ? null : item.point.y.toFixed(2);
    result += `
      <div style="margin-top: 2px; display: flex; align-items: center; gap: var(--space-tight);">
        ${item.marker.replace('width:10px;height:10px', 'width:6px;height:6px')}
        <span style="color: ${input.textColor};">${item.seriesName}:</span>
        <b style="margin-left: auto;">${value ?? '—'}</b>
      </div>`;
  }
  return `${result}</div>`;
}

export interface BaseChartPointerEvent {
  readonly offsetX: number;
  readonly offsetY: number;
}

export interface BaseChartPointerResult {
  readonly index: number;
  readonly value: number;
}

/** ECharts pointer adapter required by the chart's click/hover surface. */
export type BaseChartPointerReader = Pick<echarts.ECharts, 'containPixel' | 'convertFromPixel'>;

/** Return a chart coordinate only when the pointer lies inside the plot grid. */
export function resolveBaseChartPointer(
  chart: BaseChartPointerReader,
  event: BaseChartPointerEvent,
): BaseChartPointerResult | null {
  const pixel = [event.offsetX, event.offsetY];
  if (!chart.containPixel('grid', pixel)) return null;
  const data = chart.convertFromPixel({ seriesIndex: 0 }, pixel);
  return { index: Math.round(data[0]), value: data[1] };
}
