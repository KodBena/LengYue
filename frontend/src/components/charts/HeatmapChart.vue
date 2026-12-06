<!--
  src/components/charts/HeatmapChart.vue
  Stateless Heatmap renderer using ECharts.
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
import {
  type HeatmapCell,
  type HeatmapDatum,
} from '../../composables/analysis/useTriangularHeatmap';
import { STABILITY_HEATMAP_REDRAW_THROTTLE_MS as THROTTLE_MS, CHART_INIT_RETRY_MS, CHART_RENDER_RETRY_TIMEOUT_MS } from '../../lib/timing';
import { createTrailingThrottle } from '../../composables/useThrottledSnapshot';
import { cappedRetry, type CappedRetryHandle } from '../../lib/capped-retry';

// Generic heatmap renderer: `data` is HeatmapDatum[] (objects carrying both
// the visual [x,y,v] tuple and the typed HeatmapCell), so the click / hover
// handlers recover the typed cell directly. Position-thumbnail preview is the
// host's concern, not this renderer's — it emits cell-hover / cell-leave and
// the host (MultiresolutionIntervalPanel) renders the boards.
const props = defineProps<{
  data: HeatmapDatum[];
  maxMoveIndex: number;
  minVal: number;
  maxVal: number;
  zoomRange?: [number, number] | null;
}>();

const emit = defineEmits<{
  'cell-click': [HeatmapCell];
  'cell-hover': [HeatmapCell];
  'cell-leave': [];
}>();

const chartRef = ref<HTMLElement | null>(null);
let chartState: EChartsInstanceState = { kind: 'uninitialized' };
// Init-retry handle (cardtrees-fix-next, ledger row 1937 — the
// capped-retry mechanization of the class named in
// .claude/dispatch-reports/lyt-cardtrees-regression.md). Bounded via
// cappedRetry (lib/capped-retry.ts) instead of a raw self-recursing
// `setTimeout`, capped at CHART_RENDER_RETRY_TIMEOUT_MS wall-clock before
// escalating to a console.warn instead of polling forever.
let initRetry: CappedRetryHandle | null = null;

// ── Throttling and split update paths ───────────────────────────────────────
//
// ECharts' heatmap renderer destroys-and-recreates every Rect on every
// setOption — `HeatmapView.js` calls `group.removeAll()` before
// `_renderOnGridLike` walks the data array and builds fresh Rects. There
// is no cell-level diff. For a typical Go game the triangle holds
// 5k–22k cells; redrawing all of them on every analysis packet (even
// RAF-coalesced at 60 Hz upstream) saturates the main thread and the
// chart visibly janks under fast-backend conditions (NN-cache hits,
// proxy replay-cache replays).
//
// Three independent mitigations compose here:
//   1. Trailing-edge throttle bounds the chart to ≤ 1 redraw per
//      THROTTLE_MS, collapsing packet floods. The stability heatmap is
//      summary information that changes slowly; 4 Hz is plenty.
//   2. Split update paths (`applyData` / `applyAxes` / `applyFull`)
//      send only the option keys that actually changed, skipping
//      tooltip-formatter / category-list rebuild on data-only updates.
//      Cell redraw cost is unchanged (ECharts' fault) but option-merge
//      validation is cheaper, and the split makes the render footprint
//      auditable.
//   3. `lazyUpdate: true` defers ECharts' actual paint to the next
//      animation frame, coalescing the (rare) case of multiple
//      synchronous setOption calls within a tick.
//
// A polymorphic-renderer abstraction is parked as the
// polymorphic-chart-renderer work-status item — when ECharts is replaced for this surface the
// throttle constant and the split-path machinery become renderer
// configuration rather than ECharts-specific workarounds.

type UpdateMode = 'full' | 'data' | 'axes';
const modeRank: Record<UpdateMode, number> = { axes: 0, data: 1, full: 2 };

let pendingMode: UpdateMode | null = null;

const buildOptions = () => {
  const categories = Array.from({ length: props.maxMoveIndex + 1 }, (_, i) => i.toString());
  return {
    animation: false,
    grid: { top: '2%', left: '8%', right: '12%', bottom: '12%', containLabel: false },
    coordinateSystem: 'cartesian2d',
    square: true,
    backgroundColor: 'transparent',
    // No ECharts tooltip: the cell info + start/end position boards render in
    // the host's fixed preview window (driven by cell-hover). Emphasis-on-
    // hover highlight still gives the which-cell feedback.
    tooltip: { show: false },
    xAxis: {
      type: 'category',
      data: categories,
      show: true,
      axisLabel: { fontSize: 9, color: themeColor('--text-0') },
      min: props.zoomRange ? Math.floor(props.zoomRange[0]/2) : 0,
      max: props.zoomRange ? Math.ceil(props.zoomRange[1]/2) : props.maxMoveIndex
    },
    yAxis: {
      type: 'category',
      data: categories,
      show: true,
      axisLabel: { fontSize: 9, color: themeColor('--text-0') },
      min: props.zoomRange ? Math.floor(props.zoomRange[0]/2) : 0,
      max: props.zoomRange ? Math.ceil(props.zoomRange[1]/2) : props.maxMoveIndex
    },
    visualMap: {
      min: props.minVal,
      max: props.maxVal,
      calculable: true,
      orient: 'vertical',
      right: 0,
      top: 'center',
      itemWidth: 10,
      // Heatmap gradient: --heatmap-low (surface-2) -> --heatmap-mid
      // (accent-primary) -> --heatmap-high (state-error). Defined as
      // chart-derived helpers in theme.css.
      inRange: { color: [themeColor('--heatmap-low'), themeColor('--heatmap-mid'), themeColor('--heatmap-high')] },
      textStyle: { color: themeColor('--text-0'), fontSize: 9 }
    },
    series: [{
      type: 'heatmap',
      animation: false,
      data: props.data,
      progressive: 1000,
      progressiveThreshold: 3000,
      itemStyle: { borderWidth: 0 }
    }]
  };
};

// Full setOption. Initial render and category-list change
// (maxMoveIndex) take this path because xAxis/yAxis.data must be
// regenerated for the new category count.
const applyFull = () => {
  const instance = readEChartsInstance(chartState);
  if (!instance) return;
  instance.setOption(buildOptions(), { notMerge: false, lazyUpdate: true });
};

// Data-only setOption: skips tooltip-formatter / axis-categories
// rebuild, sends just the changed series payload and visualMap range.
// ECharts still calls group.removeAll() inside the heatmap renderer, so
// per-cell redraw cost is unchanged; the saving is in option-merge
// validation, which is small but free given the split exists.
const applyData = () => {
  const instance = readEChartsInstance(chartState);
  if (!instance) return;
  instance.setOption({
    visualMap: {
      min: props.minVal,
      max: props.maxVal
    },
    series: [{
      type: 'heatmap',
      data: props.data
    }]
  }, { notMerge: false, lazyUpdate: true });
};

// Axes-only setOption: zoomRange change without data change. Cheaper
// than a full rebuild because ECharts doesn't need to revalidate the
// series or visualMap; just the axis bounds.
const applyAxes = () => {
  const instance = readEChartsInstance(chartState);
  if (!instance) return;
  instance.setOption({
    xAxis: {
      min: props.zoomRange ? Math.floor(props.zoomRange[0]/2) : 0,
      max: props.zoomRange ? Math.ceil(props.zoomRange[1]/2) : props.maxMoveIndex
    },
    yAxis: {
      min: props.zoomRange ? Math.floor(props.zoomRange[0]/2) : 0,
      max: props.zoomRange ? Math.ceil(props.zoomRange[1]/2) : props.maxMoveIndex
    }
  }, { notMerge: false, lazyUpdate: true });
};

const flushUpdate = () => {
  const mode = pendingMode;
  pendingMode = null;
  if (!readEChartsInstance(chartState) || !mode) return;
  if (mode === 'full') applyFull();
  else if (mode === 'data') applyData();
  else applyAxes();
};

// Shared subscriber-projection throttle; the mode-accumulation above is the
// consumer-specific part (promote to the most-thorough mode in the window).
const updateThrottle = createTrailingThrottle(flushUpdate, THROTTLE_MS);

// Trailing-edge throttle. Coalesces changes within THROTTLE_MS into one
// render and promotes pendingMode to the most-thorough mode requested
// during the window (full > data > axes), so a sequence of (axes, then
// data) collapses correctly into a single data update.
const scheduleUpdate = (mode: UpdateMode) => {
  if (!readEChartsInstance(chartState)) return;
  if (pendingMode === null || modeRank[mode] > modeRank[pendingMode]) {
    pendingMode = mode;
  }
  updateThrottle.schedule();
};

const attemptInitChart = (): boolean => {
  const element = chartRef.value;
  if (!element) return false;
  if (element.clientWidth < 10 || element.clientHeight < 10) return false;

  // Canvas renderer and width-sensitive resize eligibility are heatmap
  // policy; the shared owner pairs this instance with its target observer.
  const acquisition = createEChartsInstanceOwner({
    element,
    initialize: () => echarts.init(element, 'dark', { renderer: 'canvas' }),
    shouldResize: target => target === chartRef.value && target.clientWidth >= 10,
  });
  chartState = acquisition;
  if (acquisition.kind === 'unsupported') throw new ResizeObserverUnavailableError();
  const instance = acquisition.owner.instance;

  try {
    instance.on('click', (params: any) => {
      if (params.componentType === 'series' && params.seriesType === 'heatmap' && params.data?.cell) {
        emit('cell-click', params.data.cell as HeatmapCell); // narrow ECharts' loose param to the HeatmapCell attached to this datum
      }
    });

    // Hover drives the host's fixed preview window; globalout fires when
    // the cursor leaves the chart entirely.
    instance.on('mouseover', (params: any) => {
      if (params.componentType === 'series' && params.seriesType === 'heatmap' && params.data?.cell) {
        emit('cell-hover', params.data.cell as HeatmapCell); // narrow ECharts' loose param to the HeatmapCell attached to this datum
      }
    });
    instance.on('mouseout', () => emit('cell-leave'));
    instance.on('globalout', () => emit('cell-leave'));

    applyFull();
    return true;
  } catch (error) {
    chartState = disposeEChartsInstanceState(chartState);
    throw error;
  }
}

const initChart = () => {
  // Re-init poll interval — gives the ECharts container time to acquire
  // layout. The shared chart init-retry constant from the timing catalog
  // (`lib/timing`); capped at CHART_RENDER_RETRY_TIMEOUT_MS wall-clock
  // before escalating to a console.warn instead of polling forever.
  initRetry = cappedRetry(attemptInitChart, {
    intervalMs: CHART_INIT_RETRY_MS,
    timeoutMs: CHART_RENDER_RETRY_TIMEOUT_MS,
    label: 'HeatmapChart',
    // Escalation-time size read (review finding 1 — the diagnosis's own
    // closure statement names "the container and its measured size" as
    // the minimum loudness bar). `chartRef.value` may have gone away
    // between the last failed attempt and escalation — null-guarded
    // rather than assumed present.
    readSize: () => chartRef.value
      ? { width: chartRef.value.clientWidth, height: chartRef.value.clientHeight }
      : null,
  });
};

onMounted(() => {
  initChart();
});

// Three watchers route to the cheapest applicable update path. When
// multiple props change in the same reactive flush, all watchers fire
// and `scheduleUpdate` promotes pendingMode to the most-thorough mode;
// only the first call schedules the timer, so coalescing is automatic.
watch(() => props.maxMoveIndex, () => scheduleUpdate('full'));
watch(() => [props.data, props.minVal, props.maxVal], () => scheduleUpdate('data'));
watch(() => props.zoomRange, () => scheduleUpdate('axes'));

onUnmounted(() => {
  // Throttle pendingTimer holds a reference to flushUpdate which closes
  // over chartInstance; clear it before disposal so a late callback
  // can't read a disposed instance. The chartInstance null-guard inside
  // flushUpdate would short-circuit safely, but discipline-correct shape
  // is to release the timer at the unmount site (mirrors BaseChart's
  // markerTimer cleanup).
  updateThrottle.cancel();
  initRetry?.cancel();
  chartState = disposeEChartsInstanceState(chartState);
});
</script>

<template>
  <div ref="chartRef" style="width:100%; height:100%; min-height: 240px;"></div>
</template>
