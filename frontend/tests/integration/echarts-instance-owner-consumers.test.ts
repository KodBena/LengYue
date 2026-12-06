/**
 * tests/integration/echarts-instance-owner-consumers.test.ts
 *
 * Consumer-level lifecycle witnesses for BaseChart, HeatmapChart,
 * DistributionChart, and the per-tree forest renderer.
 *
 * License: Public Domain (The Unlicense)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, shallowRef } from 'vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import BaseChart from '../../src/components/charts/BaseChart.vue';
import HeatmapChart from '../../src/components/charts/HeatmapChart.vue';
import DistributionChart from '../../src/components/charts/DistributionChart.vue';
import {
  useEChartsForestRender,
  type ForestChartConfig,
  type ForestChartHandle,
} from '../../src/composables/analysis/useEChartsForestRender';
import type { CardId, CanonicalChartSeries } from '../../src/types';
import type { ColorMoveIndex, PlyIndex } from '../../src/types/game';
import type { EChartsTreeNode, HeatmapCell, HeatmapChartSource, HeatmapResult, NodePayload } from '../../src/types/charts';
import { installRenderEnvStubs, removeRenderEnvStubs } from './render-count/jsdom-stubs';

const echartsMock = vi.hoisted(() => ({ init: vi.fn() }));
vi.mock('echarts', () => echartsMock);
vi.mock('../../src/utils/theme-color', () => ({ themeColor: () => '#222222' }));

interface PointerEvent {
  readonly offsetX: number;
  readonly offsetY: number;
}

type PointerHandler = (event: PointerEvent) => void;

interface FakeChart {
  setOption: ReturnType<typeof vi.fn>;
  on: ReturnType<typeof vi.fn>;
  getZr: ReturnType<typeof vi.fn>;
  containPixel: ReturnType<typeof vi.fn>;
  convertFromPixel: ReturnType<typeof vi.fn>;
  readonly rendererEvents: Map<string, PointerHandler>;
  readonly chartEvents: Map<string, (params: unknown) => void>;
  resize: ReturnType<typeof vi.fn>;
  dispose: ReturnType<typeof vi.fn>;
}

class RecordingResizeObserver {
  static instances: RecordingResizeObserver[] = [];
  readonly targets: Element[] = [];
  disconnectCalls = 0;
  private disconnected = false;

  constructor(private readonly callback: ResizeObserverCallback) {
    RecordingResizeObserver.instances.push(this);
  }

  observe(target: Element): void {
    this.targets.push(target);
  }

  unobserve(_target: Element): void {}

  disconnect(): void {
    this.disconnectCalls += 1;
    this.disconnected = true;
  }

  deliver(target: Element): void {
    if (this.disconnected) return;
    this.callback([{ target } as ResizeObserverEntry], this as unknown as ResizeObserver);
  }
}

const activeWrappers = new Set<VueWrapper>();
let priorResizeObserver: PropertyDescriptor | undefined;
let priorClientWidth: PropertyDescriptor | undefined;
let priorClientHeight: PropertyDescriptor | undefined;
let clientWidthReads = 0;
let clientHeightReads = 0;
const charts: FakeChart[] = [];

const SERIES: readonly CanonicalChartSeries[] = [{
  name: 'series',
  points: [
    { x: 0, y: 1, metadata: {} },
    { x: 1, y: 2, metadata: {} },
  ],
}];

function makeChart(): FakeChart {
  const rendererEvents = new Map<string, PointerHandler>();
  const chartEvents = new Map<string, (params: unknown) => void>();
  return {
    setOption: vi.fn(),
    on: vi.fn((name: string, handler: (params: unknown) => void) => { chartEvents.set(name, handler); }),
    getZr: vi.fn(() => ({
      on: vi.fn((name: string, handler: PointerHandler) => {
        rendererEvents.set(name, handler);
      }),
    })),
    containPixel: vi.fn(() => false),
    convertFromPixel: vi.fn(() => [0, 0]),
    rendererEvents,
    chartEvents,
    resize: vi.fn(),
    dispose: vi.fn(),
  };
}

function track<T extends VueWrapper>(wrapper: T): T {
  activeWrappers.add(wrapper);
  return wrapper;
}

function unmount(wrapper: VueWrapper): void {
  if (!activeWrappers.delete(wrapper)) return;
  wrapper.unmount();
}

beforeEach(() => {
  installRenderEnvStubs();
  priorResizeObserver = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');
  Object.defineProperty(globalThis, 'ResizeObserver', {
    configurable: true,
    writable: true,
    value: RecordingResizeObserver,
  });
  priorClientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
  priorClientHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
  clientWidthReads = 0;
  clientHeightReads = 0;
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => { clientWidthReads++; return 320; } });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => { clientHeightReads++; return 240; } });
  RecordingResizeObserver.instances = [];
  charts.length = 0;
  echartsMock.init.mockReset();
  echartsMock.init.mockImplementation(() => {
    const instance = makeChart();
    charts.push(instance);
    return instance;
  });
});

afterEach(() => {
  for (const wrapper of [...activeWrappers]) unmount(wrapper);
  vi.useRealTimers();
  if (priorResizeObserver === undefined) Reflect.deleteProperty(globalThis, 'ResizeObserver');
  else Object.defineProperty(globalThis, 'ResizeObserver', priorResizeObserver);
  if (priorClientWidth === undefined) Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth');
  else Object.defineProperty(HTMLElement.prototype, 'clientWidth', priorClientWidth);
  if (priorClientHeight === undefined) Reflect.deleteProperty(HTMLElement.prototype, 'clientHeight');
  else Object.defineProperty(HTMLElement.prototype, 'clientHeight', priorClientHeight);
  removeRenderEnvStubs();
});

describe('ECharts instance ownership consumers', () => {
  it('BaseChart translates ZRender click and hover events into its public index events', async () => {
    const wrapper = track(mount(BaseChart, {
      props: { series: SERIES },
    }));
    await flushPromises();

    const chart = charts[0];
    chart.containPixel.mockReturnValue(true);
    chart.convertFromPixel.mockReturnValue([4.6, 0.625]);

    const click = chart.rendererEvents.get('click');
    const move = chart.rendererEvents.get('mousemove');
    expect(click).toBeDefined();
    expect(move).toBeDefined();

    const pointer = { offsetX: 120, offsetY: 64 };
    click?.(pointer);
    move?.(pointer);

    expect(wrapper.emitted('index-click')).toEqual([[5, 0.625]]);
    expect(wrapper.emitted('index-hover')).toEqual([[5, 0.625]]);

    // Events outside the plot grid are intentionally ignored.
    chart.containPixel.mockReturnValue(false);
    click?.(pointer);
    move?.(pointer);
    expect(wrapper.emitted('index-click')).toHaveLength(1);
    expect(wrapper.emitted('index-hover')).toHaveLength(1);

    unmount(wrapper);
  });

  it('BaseChart releases its chart and resize subscription, then remounts with a fresh pair', async () => {
    const first = track(mount(BaseChart, {
      props: { series: SERIES },
    }));
    await flushPromises();

    expect(charts).toHaveLength(1);
    const firstObserver = RecordingResizeObserver.instances[0];
    firstObserver.deliver(firstObserver.targets[0]);
    expect(charts[0].resize).toHaveBeenCalledTimes(1);

    unmount(first);
    expect(charts[0].dispose).toHaveBeenCalledTimes(1);
    expect(firstObserver.disconnectCalls).toBe(1);
    firstObserver.deliver(firstObserver.targets[0]);
    expect(charts[0].resize).toHaveBeenCalledTimes(1);

    const second = track(mount(BaseChart, {
      props: { series: SERIES },
    }));
    await flushPromises();
    expect(charts).toHaveLength(2);
    unmount(second);
    expect(charts[1].dispose).toHaveBeenCalledTimes(1);
    expect(RecordingResizeObserver.instances[1].disconnectCalls).toBe(1);
  });

  it('HeatmapChart preserves projection, update-path promotion, event validation, and resize-local reads', async () => {
    vi.useFakeTimers();

    // Test fixture mints: these values represent the producer's colour-local indices.
    const blackCell: HeatmapCell = {
      color: 'B',
      s: 0 as ColorMoveIndex,
      t: 1 as ColorMoveIndex,
      value: 0.4,
    };
    const whiteCell: HeatmapCell = {
      color: 'W',
      s: 0 as ColorMoveIndex,
      t: 1 as ColorMoveIndex,
      value: -0.2,
    };
    const snapshot = shallowRef<HeatmapResult>({
      cells: [blackCell, whiteCell],
      min: -0.2,
      max: 0.4,
      moveCount: 2,
    });
    const source: HeatmapChartSource = { read: () => snapshot.value };

    const wrapper = track(mount(HeatmapChart, {
      props: { source },
    }));
    await flushPromises();

    expect(charts).toHaveLength(1);
    expect(echartsMock.init).toHaveBeenCalledWith(
      expect.any(HTMLElement),
      'dark',
      { renderer: 'canvas' },
    );
    const chart = charts[0];
    const fullOption = chart.setOption.mock.calls[0]?.[0];
    expect(fullOption).toMatchObject({
      tooltip: { show: false },
      xAxis: { type: 'category', data: ['0', '1', '2'] },
      yAxis: { type: 'category', data: ['0', '1', '2'] },
      visualMap: { min: -0.2, max: 0.4 },
      series: [{
        type: 'heatmap',
        progressive: 1000,
        progressiveThreshold: 3000,
        data: [
          { value: [0, 1, 0.4], cell: blackCell },
          { value: [1, 0, -0.2], cell: whiteCell },
        ],
      }],
    });
    expect(chart.setOption.mock.calls[0]?.[1]).toEqual({ notMerge: false, lazyUpdate: true });

    // The ECharts event boundary returns semantic cells, never raw event data.
    chart.chartEvents.get('click')?.({
      componentType: 'series',
      seriesType: 'heatmap',
      data: { value: [0, 1, 0.4], cell: blackCell },
    });
    chart.chartEvents.get('mouseover')?.({
      componentType: 'series',
      seriesType: 'heatmap',
      data: { value: [1, 0, -0.2], cell: whiteCell },
    });
    chart.chartEvents.get('click')?.({
      componentType: 'series',
      seriesType: 'heatmap',
      data: { value: [9, 0, 0.4], cell: blackCell },
    });
    chart.chartEvents.get('click')?.({
      componentType: 'xAxis',
      seriesType: 'heatmap',
      data: { value: [0, 1, 0.4], cell: blackCell },
    });
    chart.chartEvents.get('globalout')?.(null);
    expect(wrapper.emitted('cell-click')).toEqual([[blackCell]]);
    expect(wrapper.emitted('cell-hover')).toEqual([[whiteCell]]);
    expect(wrapper.emitted('cell-leave')).toEqual([[]]);

    // Initialization may inspect the element once. Subsequent size changes
    // are owned by the ResizeObserver callback; data/axis updates must not
    // synchronously read layout dimensions.
    clientWidthReads = 0;
    clientHeightReads = 0;
    const observer = RecordingResizeObserver.instances[0];
    observer.deliver(observer.targets[0]);
    expect(chart.resize).toHaveBeenCalledTimes(1);
    expect(clientWidthReads).toBe(1);
    expect(clientHeightReads).toBe(0);
    const resizeReadCounts = { width: clientWidthReads, height: clientHeightReads };

    // Axes-only update must not walk or replace the heatmap series.
    const firstRange = [1, 3] as [PlyIndex, PlyIndex]; // PlyIndex mint: this test uses absolute root-anchored path positions.
    await wrapper.setProps({ zoomRange: firstRange });
    await vi.advanceTimersByTimeAsync(250);
    const axesPatch = chart.setOption.mock.calls[1]?.[0];
    expect(axesPatch).toMatchObject({
      xAxis: { min: 0, max: 2 },
      yAxis: { min: 0, max: 2 },
    });
    expect(axesPatch).not.toHaveProperty('series');
    expect(chart.setOption.mock.calls[1]?.[1]).toEqual({ notMerge: false, lazyUpdate: true });
    expect(clientWidthReads).toBe(resizeReadCounts.width);
    expect(clientHeightReads).toBe(resizeReadCounts.height);

    // Data-only update patches visualMap + series data, keeping axes intact.
    snapshot.value = {
      ...snapshot.value,
      cells: [{ ...blackCell, value: 0.5 }, whiteCell],
      min: -0.2,
      max: 0.5,
    };
    await vi.advanceTimersByTimeAsync(250);
    const dataPatch = chart.setOption.mock.calls[2]?.[0];
    expect(dataPatch).toMatchObject({
      visualMap: { min: -0.2, max: 0.5 },
      series: [{
        data: [
          { value: [0, 1, 0.5], cell: { ...blackCell, value: 0.5 } },
          { value: [1, 0, -0.2], cell: whiteCell },
        ],
      }],
    });
    expect(dataPatch).not.toHaveProperty('xAxis');
    expect(clientWidthReads).toBe(resizeReadCounts.width);
    expect(clientHeightReads).toBe(resizeReadCounts.height);

    // Same-flush moveCount + cell + zoom changes promote the work to full.
    const promotedBlackCell: HeatmapCell = {
      ...blackCell,
      t: 2 as ColorMoveIndex, // ColorMoveIndex mint: the enlarged test result contains this colour-local endpoint.
      value: 0.5,
    };
    const widenedRange = [2, 5] as [PlyIndex, PlyIndex]; // PlyIndex mint: absolute path positions.
    const propUpdate = wrapper.setProps({ zoomRange: widenedRange });
    snapshot.value = {
      cells: [promotedBlackCell, whiteCell],
      min: -0.2,
      max: promotedBlackCell.value,
      moveCount: 3,
    };
    await propUpdate;
    await vi.advanceTimersByTimeAsync(250);
    const promotedFull = chart.setOption.mock.calls[3]?.[0];
    expect(promotedFull).toMatchObject({
      xAxis: { data: ['0', '1', '2', '3'], min: 1, max: 3 },
      yAxis: { data: ['0', '1', '2', '3'], min: 1, max: 3 },
      series: [{
        data: [
          { value: [0, 2, promotedBlackCell.value], cell: promotedBlackCell },
          { value: [1, 0, whiteCell.value], cell: whiteCell },
        ],
      }],
    });
    expect(chart.setOption.mock.calls[3]?.[1]).toEqual({ notMerge: false, lazyUpdate: true });
    expect(clientWidthReads).toBe(resizeReadCounts.width);
    expect(clientHeightReads).toBe(resizeReadCounts.height);

    unmount(wrapper);
    expect(chart.dispose).toHaveBeenCalledTimes(1);
    expect(observer.disconnectCalls).toBe(1);
  });

  it('DistributionChart preserves variant options and purges only when series structure changes', async () => {
    vi.useFakeTimers();
    const wrapper = track(mount(DistributionChart, {
      props: {
        label: 'Distribution',
        variant: 'histogram',
        series: [{ name: 'cohort', samples: [1, 2, 3], color: '#ffffff' }],
      },
    }));

    expect(charts).toHaveLength(1);
    const chart = charts[0];
    const histogramCall = chart.setOption.mock.calls[0];
    expect(histogramCall?.[0]).toMatchObject({
      tooltip: { axisPointer: { type: 'shadow' } },
      yAxis: { name: 'count' },
      series: [{ name: 'cohort', type: 'bar', barGap: '-100%', barWidth: '90%' }],
    });
    expect(histogramCall?.[1]).toEqual({ notMerge: true });

    // A variant and uncertainty-band transition changes the series structure:
    // two dashed bounds plus the main KDE curve must replace the old bar series.
    await wrapper.setProps({ variant: 'kde', showUncertainty: true });
    await vi.advanceTimersByTimeAsync(250);
    const bandedKdeCall = chart.setOption.mock.calls[1];
    expect(bandedKdeCall?.[0]).toMatchObject({
      tooltip: { axisPointer: { type: 'line' } },
      yAxis: { name: 'density' },
      series: [
        { name: 'cohort', type: 'line', lineStyle: { type: 'dashed' }, z: 8 },
        { name: 'cohort', type: 'line', lineStyle: { type: 'dashed' }, z: 8 },
        { name: 'cohort', type: 'line', smooth: false, z: 10 },
      ],
    });
    expect(bandedKdeCall?.[1]).toEqual({ notMerge: true });

    // Replacing samples without changing names/types/band count is a merge.
    await wrapper.setProps({
      series: [{ name: 'cohort', samples: [1, 3, 5, 7], color: '#ffffff' }],
    });
    await vi.advanceTimersByTimeAsync(250);
    const dataOnlyCall = chart.setOption.mock.calls[2];
    expect(dataOnlyCall?.[1]).toEqual({ notMerge: false });

    // Removing the band removes two same-name line series and requires a purge.
    await wrapper.setProps({ showUncertainty: false });
    await vi.advanceTimersByTimeAsync(250);
    const unbandedKdeCall = chart.setOption.mock.calls[3];
    expect(unbandedKdeCall?.[0]).toMatchObject({
      series: [{ name: 'cohort', type: 'line', z: 10 }],
    });
    expect(unbandedKdeCall?.[1]).toEqual({ notMerge: true });

    const observer = RecordingResizeObserver.instances[0];
    observer.deliver(observer.targets[0]);
    expect(chart.resize).toHaveBeenCalledTimes(1);

    unmount(wrapper);
    expect(chart.dispose).toHaveBeenCalledTimes(1);
    expect(observer.disconnectCalls).toBe(1);
  });

  it('forest renderer releases each per-tree pair and reacquires when a keyed host element is replaced', () => {
    let handle!: ForestChartHandle<NodePayload>;
    const host = track(mount(defineComponent({
      setup() {
        handle = useEChartsForestRender<NodePayload>();
        return () => null;
      },
    })));

    const firstElement = document.createElement('div');
    const secondElement = document.createElement('div');
    const payload: NodePayload = { kind: 'stub', cardId: 'card-1' as CardId }; // Test-only brand witness for one opaque card key.
    const data: EChartsTreeNode = { name: 'root', payload };
    const configFor = (el: HTMLElement): ForestChartConfig<NodePayload> => ({
      treeKey: 'root',
      el,
      data,
      orient: 'TB',
      renderedNodeCount: 1,
      tooltipFor: () => 'root',
      onClick: () => {},
      onHover: () => {},
      onLeave: () => {},
    });

    handle.syncCharts([configFor(firstElement)]);
    expect(charts).toHaveLength(1);
    const firstObserver = RecordingResizeObserver.instances[0];
    firstObserver.deliver(firstElement);
    expect(charts[0].resize).toHaveBeenCalledTimes(1);

    handle.syncCharts([configFor(secondElement)]);
    expect(charts).toHaveLength(2);
    expect(charts[0].dispose).toHaveBeenCalledTimes(1);
    expect(firstObserver.disconnectCalls).toBe(1);

    const secondObserver = RecordingResizeObserver.instances[1];
    secondObserver.deliver(secondElement);
    expect(charts[1].resize).toHaveBeenCalledTimes(1);

    unmount(host);
    expect(charts[1].dispose).toHaveBeenCalledTimes(1);
    expect(secondObserver.disconnectCalls).toBe(1);
  });
});
