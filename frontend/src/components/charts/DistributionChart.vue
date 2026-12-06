<!--
  src/components/charts/DistributionChart.vue
  Thin histogram/KDE renderer. Pure projection and ECharts option semantics
  live in distribution-chart-options.ts; this component owns Vue wiring,
  redraw scheduling, and the WU-06 ECharts instance lifetime.

  License: Public Domain (The Unlicense)
-->
<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import * as echarts from 'echarts';
import { ResizeObserverUnavailableError } from '../../lib/resize-observer-owner';
import {
  createEChartsInstanceOwner,
  disposeEChartsInstanceState,
  readEChartsInstance,
  type EChartsInstanceState,
} from '../../lib/echarts-instance-owner';
import { DISTRIBUTION_REDRAW_THROTTLE_MS as THROTTLE_MS } from '../../lib/timing';
import { createTrailingThrottle } from '../../composables/useThrottledSnapshot';
import { themeColor } from '../../utils/theme-color';
import type { DistributionSeries as SharedDistributionSeries } from '../../types/charts';
import {
  buildDistributionChartOption,
  getDistributionChartStructureSignature,
  projectDistributionChart,
} from './distribution-chart-options';
import type { DistributionChartProjection } from './distribution-chart-options';

// Keep the component's existing type export stable while its canonical contract
// lives outside the presentation module.
export type DistributionSeries = SharedDistributionSeries;

const props = defineProps<{
  label: string;
  variant: 'histogram' | 'kde';
  series: DistributionSeries[];
  xAxisLabel?: string;
  yAxisLabel?: string;
  histogramOptions?: import('../../lib/distributions').HistogramOptions;
  kdeOptions?: import('../../lib/distributions').KdeOptions;
  /** KDE-only opt-in for the pointwise 95% asymptotic-SE uncertainty band. */
  showUncertainty?: boolean;
}>();

const expanded = ref(true);
const chartRef = ref<HTMLElement | null>(null);
let chartState: EChartsInstanceState = { kind: 'uninitialized' };
let lastStructureSig = '';

const projection = computed<DistributionChartProjection>(() => projectDistributionChart({
  variant: props.variant,
  series: props.series,
  histogramOptions: props.histogramOptions,
  kdeOptions: props.kdeOptions,
  showUncertainty: props.showUncertainty,
}));

function renderChart(): void {
  const instance = readEChartsInstance(chartState);
  if (!instance) return;

  const currentProjection = projection.value;
  const option = buildDistributionChartOption({
    projection: currentProjection,
    xAxisLabel: props.xAxisLabel,
    yAxisLabel: props.yAxisLabel,
    theme: {
      text: themeColor('--text-0'),
      surface: themeColor('--surface-0'),
      border: themeColor('--border-2'),
      grid: themeColor('--border-1'),
    },
  });

  // Merge only data updates. Cohort, variant, or uncertainty-band structure
  // changes must purge stale ECharts series instead of leaving ghost curves.
  const signature = getDistributionChartStructureSignature(currentProjection);
  const structureChanged = signature !== lastStructureSig;
  lastStructureSig = signature;
  instance.setOption(option, { notMerge: structureChanged });
}

/**
 * Keep the existing 250 ms redraw cadence. Collapsed panels schedule nothing;
 * the expansion watcher paints the current projection after layout is restored.
 */
const renderThrottle = createTrailingThrottle(renderChart, THROTTLE_MS);
function scheduleRender(): void {
  if (readEChartsInstance(chartState) && expanded.value) renderThrottle.schedule();
}

onMounted(() => {
  const element = chartRef.value;
  if (!element) return;
  const acquisition = createEChartsInstanceOwner({
    element,
    initialize: () => echarts.init(element),
  });
  chartState = acquisition;
  if (acquisition.kind === 'unsupported') throw new ResizeObserverUnavailableError();
  try {
    renderChart();
  } catch (error) {
    chartState = disposeEChartsInstanceState(chartState);
    throw error;
  }
});

onUnmounted(() => {
  // Cancel pending paints before releasing the chart instance they would read.
  renderThrottle.cancel();
  chartState = disposeEChartsInstanceState(chartState);
});

watch(
  () => [
    props.series,
    props.variant,
    props.histogramOptions,
    props.kdeOptions,
    props.showUncertainty,
  ],
  scheduleRender,
  { deep: true },
);

watch(expanded, async (now) => {
  if (!now) return;
  await nextTick();
  const instance = readEChartsInstance(chartState);
  if (!instance) return;
  instance.resize();
  renderChart();
});
</script>

<template>
  <div class="section">
    <div class="header" @click="expanded = !expanded">
      <span>{{ label }}</span>
      <span class="chevron">{{ expanded ? '▼' : '▶' }}</span>
    </div>
    <div class="content" v-show="expanded">
      <div ref="chartRef" class="chart-area"></div>
    </div>
  </div>
</template>

<style scoped>
.section {
  background: var(--surface-2);
  border: 1px solid var(--surface-3);
  border-radius: var(--radius-default);
  overflow: hidden;
  margin-bottom: var(--space-tight);
}
.header {
  padding: var(--space-tight) var(--space-tight);
  display: flex;
  justify-content: space-between;
  cursor: pointer;
  font-size: var(--text-body);
  font-weight: bold;
  color: var(--text-0);
  background: var(--surface-3);
}
.header:hover { background: var(--surface-3); color: var(--text-0); }
.content {
  border-top: 1px solid var(--surface-3);
  background: var(--surface-0);
  height: 220px;
}
.chart-area { width: 100%; height: 100%; }
.chevron { font-size: var(--text-tiny); color: var(--border-3); }
</style>
