/**
 * tests/integration/render-count/HeatmapChart.render-count.test.ts
 *
 * Packet-driven heatmap data is pulled through a stable source port in
 * imperative watchers. Updating that source must repaint ECharts without
 * rerunning HeatmapChart's Vue render function.
 *
 * License: Public Domain (The Unlicense)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick, shallowRef } from 'vue';
import HeatmapChart from '../../../src/components/charts/HeatmapChart.vue';
import type { HeatmapChartSource, HeatmapResult } from '../../../src/types/charts';
import type { PlyIndex } from '../../../src/types/game';
import { mountWithRenderCount, type RenderCountHarness } from './render-count';
import { installRenderEnvStubs, removeRenderEnvStubs } from './jsdom-stubs';

const heatmapEcharts = vi.hoisted(() => ({ init: vi.fn() }));
vi.mock('echarts', () => heatmapEcharts);
vi.mock('../../../src/utils/theme-color', () => ({ themeColor: () => '#222222' }));

const chart = {
  setOption: vi.fn(),
  on: vi.fn(),
  resize: vi.fn(),
  dispose: vi.fn(),
};

let priorClientWidth: PropertyDescriptor | undefined;
let priorClientHeight: PropertyDescriptor | undefined;
let harness: RenderCountHarness<typeof HeatmapChart> | null = null;

beforeEach(() => {
  installRenderEnvStubs();
  priorClientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
  priorClientHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 320 });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 240 });
  chart.setOption.mockReset();
  chart.on.mockReset();
  chart.resize.mockReset();
  chart.dispose.mockReset();
  heatmapEcharts.init.mockReset();
  heatmapEcharts.init.mockReturnValue(chart);
});

afterEach(() => {
  harness?.unmount();
  harness = null;
  vi.useRealTimers();
  if (priorClientWidth === undefined) Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth');
  else Object.defineProperty(HTMLElement.prototype, 'clientWidth', priorClientWidth);
  if (priorClientHeight === undefined) Reflect.deleteProperty(HTMLElement.prototype, 'clientHeight');
  else Object.defineProperty(HTMLElement.prototype, 'clientHeight', priorClientHeight);
  removeRenderEnvStubs();
});

function initialResult(): HeatmapResult {
  return { cells: [], min: 0, max: 1, moveCount: 0 };
}

describe('HeatmapChart — render locality', () => {
  it('does not re-render when packet-driven source data changes (but still updates ECharts)', async () => {
    vi.useFakeTimers();
    const result = shallowRef<HeatmapResult>(initialResult());
    const source: HeatmapChartSource = { read: () => result.value };

    harness = mountWithRenderCount(HeatmapChart, { props: { source } });
    await nextTick();
    harness.resetRenderCount();

    result.value = {
      cells: [],
      min: -0.4,
      max: 0.7,
      moveCount: 1,
    };
    await nextTick();
    await vi.advanceTimersByTimeAsync(250);

    expect(harness.renderCount()).toBe(0);
    expect(chart.setOption).toHaveBeenCalledTimes(2);
  });

  it('re-renders on an ordinary prop update (proving the render counter is live)', async () => {
    const result = shallowRef<HeatmapResult>(initialResult());
    const source: HeatmapChartSource = { read: () => result.value };
    // PlyIndex mint: this is a valid absolute root/path range for the prop witness.
    const range = [0, 1] as [PlyIndex, PlyIndex];

    harness = mountWithRenderCount(HeatmapChart, { props: { source } });
    await nextTick();
    harness.resetRenderCount();

    await harness.wrapper.setProps({ zoomRange: range });
    await nextTick();

    expect(harness.renderCount()).toBeGreaterThanOrEqual(1);
  });
});
