<!--
  src/components/charts/HeatmapChart.vue
  Typed, imperative ECharts canvas host for the triangular interval heatmap.
  License: Public Domain (The Unlicense)
-->
<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch } from 'vue';
import { ResizeObserverUnavailableError } from '../../lib/resize-observer-owner';
import {
  createEChartsInstanceOwner,
  disposeEChartsInstanceState,
  readEChartsInstance,
  type EChartsInstanceState,
} from '../../lib/echarts-instance-owner';
import * as echarts from 'echarts';
import { themeColor } from '../../utils/theme-color';
import type { HeatmapCell, HeatmapChartSource } from '../../types/charts';
import type { PlyIndex } from '../../types/game';
import { STABILITY_HEATMAP_REDRAW_THROTTLE_MS as THROTTLE_MS, CHART_INIT_RETRY_MS, CHART_RENDER_RETRY_TIMEOUT_MS } from '../../lib/timing';
import { createTrailingThrottle } from '../../composables/useThrottledSnapshot';
import { cappedRetry, type CappedRetryHandle } from '../../lib/capped-retry';
import {
  buildHeatmapChartAxesOption,
  buildHeatmapChartDataOption,
  buildHeatmapChartFullOption,
  type HeatmapChartZoomRange,
} from './heatmap-chart-options';
import {
  decodeHeatmapChartInteraction,
  type HeatmapChartEChartsEventName,
} from './heatmap-chart-events';

// Stable source port: packet-driven analysis results are read by effects,
// never by the component's Vue render function.
const props = defineProps<{
  source: HeatmapChartSource;
  zoomRange?: HeatmapChartZoomRange;
}>();

const emit = defineEmits<{
  'cell-click': [HeatmapCell];
  'cell-hover': [HeatmapCell];
  'cell-leave': [];
}>();

const chartRef = ref<HTMLElement | null>(null);
let chartState: EChartsInstanceState = { kind: 'uninitialized' };
let initRetry: CappedRetryHandle | null = null;

type UpdateMode = 'full' | 'data' | 'axes';
const modeRank: Record<UpdateMode, number> = { axes: 0, data: 1, full: 2 };
let pendingMode: UpdateMode | null = null;

// ECharts' heatmap series recreates cell graphics on setOption. Keep its
// expensive cell traversal behind the 250 ms subscriber throttle; no
// per-cell DOM/SVG nodes or parallel canvas renderer are introduced.
const applyFull = () => {
  const instance = readEChartsInstance(chartState);
  if (!instance) return;
  const result = props.source.read();
  instance.setOption(buildHeatmapChartFullOption({
    result,
    zoomRange: props.zoomRange ?? null,
    theme: {
      text: themeColor('--text-0'),
      low: themeColor('--heatmap-low'),
      mid: themeColor('--heatmap-mid'),
      high: themeColor('--heatmap-high'),
    },
  }), { notMerge: false, lazyUpdate: true });
};

const applyData = () => {
  const instance = readEChartsInstance(chartState);
  if (!instance) return;
  instance.setOption(buildHeatmapChartDataOption({
    result: props.source.read(),
  }), { notMerge: false, lazyUpdate: true });
};

const applyAxes = () => {
  const instance = readEChartsInstance(chartState);
  if (!instance) return;
  const result = props.source.read();
  instance.setOption(buildHeatmapChartAxesOption({
    moveCount: result.moveCount,
    zoomRange: props.zoomRange ?? null,
  }), { notMerge: false, lazyUpdate: true });
};

const flushUpdate = () => {
  const mode = pendingMode;
  pendingMode = null;
  if (!readEChartsInstance(chartState) || !mode) return;
  if (mode === 'full') applyFull();
  else if (mode === 'data') applyData();
  else applyAxes();
};

const updateThrottle = createTrailingThrottle(flushUpdate, THROTTLE_MS);

const scheduleUpdate = (mode: UpdateMode) => {
  if (!readEChartsInstance(chartState)) return;
  if (pendingMode === null || modeRank[mode] > modeRank[pendingMode]) {
    pendingMode = mode;
  }
  updateThrottle.schedule();
};

function forwardChartEvent(eventName: HeatmapChartEChartsEventName, params: unknown): void {
  const interaction = decodeHeatmapChartInteraction(
    eventName,
    params,
    props.source.read().moveCount,
  );
  if (!interaction) return;
  if (interaction.kind === 'cell-click') emit('cell-click', interaction.cell);
  else if (interaction.kind === 'cell-hover') emit('cell-hover', interaction.cell);
  else emit('cell-leave');
}

const attemptInitChart = (): boolean => {
  const element = chartRef.value;
  if (!element) return false;
  if (element.clientWidth < 10 || element.clientHeight < 10) return false;

  // Renderer and width-sensitive resize policy belong to this heatmap;
  // the WU-06 owner owns the ECharts instance + WU-05 target observer.
  const acquisition = createEChartsInstanceOwner({
    element,
    initialize: () => echarts.init(element, 'dark', { renderer: 'canvas' }),
    shouldResize: target => target === chartRef.value && target.clientWidth >= 10,
  });
  chartState = acquisition;
  if (acquisition.kind === 'unsupported') throw new ResizeObserverUnavailableError();
  const instance = acquisition.owner.instance;

  try {
    instance.on('click', (params: unknown) => forwardChartEvent('click', params));
    instance.on('mouseover', (params: unknown) => forwardChartEvent('mouseover', params));
    instance.on('mouseout', () => forwardChartEvent('mouseout', null));
    instance.on('globalout', () => forwardChartEvent('globalout', null));
    applyFull();
    return true;
  } catch (error) {
    chartState = disposeEChartsInstanceState(chartState);
    throw error;
  }
};

const initChart = () => {
  initRetry = cappedRetry(attemptInitChart, {
    intervalMs: CHART_INIT_RETRY_MS,
    timeoutMs: CHART_RENDER_RETRY_TIMEOUT_MS,
    label: 'HeatmapChart',
    readSize: () => chartRef.value
      ? { width: chartRef.value.clientWidth, height: chartRef.value.clientHeight }
      : null,
  });
};

onMounted(initChart);

// The source is a stable object. This effect-only watch performs the data
// reads; packet changes do not become component props or template reads.
watch(() => props.source.read().moveCount, () => scheduleUpdate('full'));
watch(() => {
  const result = props.source.read();
  return [result.cells, result.min, result.max] as const;
}, () => scheduleUpdate('data'));
watch(() => props.zoomRange, () => scheduleUpdate('axes'));

onUnmounted(() => {
  updateThrottle.cancel();
  initRetry?.cancel();
  chartState = disposeEChartsInstanceState(chartState);
});
</script>

<template>
  <div ref="chartRef" style="width:100%; height:100%; min-height: 240px;"></div>
</template>
