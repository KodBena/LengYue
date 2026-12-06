/**
 * tests/integration/echarts-instance-owner-consumers.test.ts
 *
 * Consumer-level lifecycle witnesses for BaseChart, HeatmapChart,
 * DistributionChart, and the per-tree forest renderer.
 *
 * License: Public Domain (The Unlicense)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent } from 'vue';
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
import type { EChartsTreeNode, NodePayload } from '../../src/types/charts';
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
  return {
    setOption: vi.fn(),
    on: vi.fn(),
    getZr: vi.fn(() => ({
      on: vi.fn((name: string, handler: PointerHandler) => {
        rendererEvents.set(name, handler);
      }),
    })),
    containPixel: vi.fn(() => false),
    convertFromPixel: vi.fn(() => [0, 0]),
    rendererEvents,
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
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 320 });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 240 });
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

  it('HeatmapChart releases its canvas chart and its target observer', async () => {
    const wrapper = track(mount(HeatmapChart, {
      props: { data: [], maxMoveIndex: 0, minVal: 0, maxVal: 1 },
    }));
    await flushPromises();

    expect(charts).toHaveLength(1);
    const observer = RecordingResizeObserver.instances[0];
    observer.deliver(observer.targets[0]);
    expect(charts[0].resize).toHaveBeenCalledTimes(1);

    unmount(wrapper);
    expect(charts[0].dispose).toHaveBeenCalledTimes(1);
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
