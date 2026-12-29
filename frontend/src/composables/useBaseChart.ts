/**
 * frontend/src/composables/useBaseChart.ts
 *
 * Per-instance BaseChart runtime: owns the WU-06 ECharts/ResizeObserver
 * resource, init retry, redraw throttles, watchers, and ECharts effects.
 * Pure projection/options/marker/interaction contracts live beside the
 * renderer under components/charts/.
 *
 * The active-index accessor is invoked only inside the imperative marker
 * watch path; it is deliberately not copied into reactive render state
 * (ADR-0010 read-locality).
 *
 * License: Public Domain (The Unlicense)
 */
import { nextTick, onMounted, onUnmounted, watch, type Ref } from 'vue';
import * as echarts from 'echarts';
import {
  ResizeObserverUnavailableError,
} from '../lib/resize-observer-owner';
import {
  createEChartsInstanceOwner,
  disposeEChartsInstanceState,
  readEChartsInstance,
  type EChartsInstanceState,
} from '../lib/echarts-instance-owner';
import {
  BASE_CHART_REDRAW_THROTTLE_MS,
  CHART_INIT_RETRY_MS,
  CHART_MARKER_DEBOUNCE_MS,
  CHART_RENDER_RETRY_TIMEOUT_MS,
  monotonicNow,
  monotonicElapsedMilliseconds,
  MONOTONIC_TIME_ORIGIN,
  type MonotonicInstant,
} from '../lib/timing';
import { createTrailingThrottle } from './useThrottledSnapshot';
import { cappedRetry, type CappedRetryHandle } from '../lib/capped-retry';
import { themeColor } from '../utils/theme-color';
import { globalLegendState } from '../state/base-chart-legend-state';
import { seriesHasData } from '../components/charts/chart-data';
import type { CanonicalChartPoint } from '../types';
import type { BaseChartEmit, BaseChartProps } from '../components/charts/base-chart-contract';
import {
  computeBaseChartYBounds,
  getBaseChartSelection,
  projectBaseChartSeries,
} from '../components/charts/base-chart-projection';
import {
  buildBaseChartAxisOption,
  buildBaseChartOption,
} from '../components/charts/base-chart-options';
import {
  buildBaseChartMarkerSeries,
  buildEmptyBaseChartMarkers,
} from '../components/charts/base-chart-marker';
import {
  decodeBaseChartLegendSelection,
  formatBaseChartTooltip,
  resolveBaseChartPointer,
} from '../components/charts/base-chart-interactions';

/** Result of one option update, including whether it already refreshed markers. */
type BaseChartUpdateOutcome =
  | 'unavailable'
  | 'deferred'
  | 'unchanged'
  | 'axis-only'
  | 'full';

export function useBaseChart(
  props: Readonly<BaseChartProps>,
  emit: BaseChartEmit,
  chartRef: Ref<HTMLElement | null>,
) {
  let chartState: EChartsInstanceState = { kind: 'uninitialized' };
  let initRetry: CappedRetryHandle | null = null;
  let markerTimer: number | null = null;
  let lastMarkerTime: MonotonicInstant = MONOTONIC_TIME_ORIGIN;
  let lastDataRefs: readonly (readonly CanonicalChartPoint[])[] = [];
  let lastZoomRange: string | undefined = '';
  let lastSeriesNames = '';
  let isInitialized = false;
  let pendingRedraw = false;

  const getVisibleYBounds = () => computeBaseChartYBounds(
    props.series,
    props.normalize,
    props.zoomRange,
    globalLegendState,
  );

  const getDisplaySeries = () => projectBaseChartSeries(
    props.series,
    props.normalize,
    props.zoomRange,
  );

  const getSelectionMap = () => getBaseChartSelection(props.series, globalLegendState);

  const updateAxisOnly = () => {
    const instance = readEChartsInstance(chartState);
    if (!instance || !isInitialized) return;
    instance.setOption(
      buildBaseChartAxisOption(props.zoomRange, getVisibleYBounds()),
      { notMerge: false, lazyUpdate: true },
    );
  };

  /**
   * Exactly one owner writes each marker patch. This function contains no
   * duplicated ECharts call; buildBaseChartMarkerSeries is pure and can be
   * tested independently from this effect.
   */
  const updateMarker = () => {
    if (props.active === false) {
      pendingRedraw = true;
      return;
    }

    // Accessor invocation stays inside this imperative path, never the Vue
    // template or a high-frequency parent composition/render node.
    const activeIndex = props.activeIndexAccessor
      ? props.activeIndexAccessor()
      : null;
    const instance = readEChartsInstance(chartState);
    if (!instance || activeIndex === null || activeIndex === undefined || !isInitialized) {
      if (instance) {
        instance.setOption({
          series: buildEmptyBaseChartMarkers(props.series.length),
        }, false);
      }
      return;
    }

    const markers = buildBaseChartMarkerSeries(
      getDisplaySeries(),
      activeIndex,
      {
        color: themeColor('--accent-primary-canonical'),
        borderColor: themeColor('--text-0'),
      },
    );
    instance.setOption(
      { series: markers },
      { notMerge: false, lazyUpdate: true },
    );
  };

  const updateOptions = (): BaseChartUpdateOutcome => {
    const instance = readEChartsInstance(chartState);
    if (!instance) return 'unavailable';

    // Collapsed charts remain mounted for legend/zoom continuity but must
    // perform no per-packet ECharts work until the host is re-expanded.
    if (props.active === false) {
      pendingRedraw = true;
      return 'deferred';
    }

    const currentRefs = props.series.map(item => item.points);
    const dataChanged = currentRefs.length !== lastDataRefs.length
      || currentRefs.some((points, index) => points !== lastDataRefs[index]);
    const currentZoom = JSON.stringify(props.zoomRange);
    const zoomChanged = currentZoom !== lastZoomRange;

    if (!dataChanged && !zoomChanged && isInitialized) return 'unchanged';

    // User-driven zoom is a cheap axis patch; the series datum refs are
    // stable, so retain the renderer's current series/interaction state.
    if (!dataChanged && zoomChanged && isInitialized) {
      lastZoomRange = currentZoom;
      updateAxisOnly();
      return 'axis-only';
    }

    const currentNames = props.series.map(item => item.name).join('|');
    const namesChanged = currentNames !== lastSeriesNames;
    lastDataRefs = currentRefs;
    lastZoomRange = currentZoom;
    lastSeriesNames = currentNames;
    isInitialized = true;

    const option = buildBaseChartOption({
      displaySeries: getDisplaySeries(),
      yBounds: getVisibleYBounds(),
      zoomRange: props.zoomRange,
      reservedWidth: props.reservedWidth,
      reservedHeight: props.reservedHeight,
      normalize: props.normalize,
      formatXAxis: props.formatXAxis,
      selection: getSelectionMap(),
      hasData: seriesHasData(props.series),
      tooltipFormatter: raw => formatBaseChartTooltip(raw, {
        series: props.series,
        tooltipFormatter: props.tooltipFormatter,
        formatXTooltip: props.formatXTooltip,
        textColor: themeColor('--text-0'),
      }),
      theme: {
        text: themeColor('--text-0'),
        surface0: themeColor('--surface-0'),
        border2: themeColor('--border-2'),
        surface3: themeColor('--surface-3'),
        axisPointer: themeColor('--accent-primary'),
      },
    });

    // Name-set changes require a complete option replacement: ECharts
    // otherwise retains removed names (notably ScoreLead's N → 0 purge).
    // For stable names, merge mode preserves renderer-owned interaction
    // state while streaming data updates.
    instance.setOption(option, { notMerge: namesChanged, lazyUpdate: true });

    // A full option frame clears marker state, then this one explicit marker
    // patch restores the current cursor if the host supplied an accessor.
    updateMarker();
    return 'full';
  };

  const debouncedUpdateMarker = () => {
    const now = monotonicNow();
    if (markerTimer !== null) clearTimeout(markerTimer);
    if (monotonicElapsedMilliseconds(lastMarkerTime, now) > CHART_MARKER_DEBOUNCE_MS) {
      updateMarker();
      lastMarkerTime = now;
      return;
    }
    markerTimer = window.setTimeout(() => {
      markerTimer = null;
      updateMarker();
      lastMarkerTime = monotonicNow();
    }, CHART_MARKER_DEBOUNCE_MS);
  };

  const attemptInitChart = (): boolean => {
    const element = chartRef.value;
    if (!element || element.clientHeight === 0) return false;

    const acquisition = createEChartsInstanceOwner({
      element,
      initialize: () => echarts.init(element, 'dark'),
    });
    chartState = acquisition;
    if (acquisition.kind === 'unsupported') {
      throw new ResizeObserverUnavailableError();
    }
    const instance = acquisition.owner.instance;

    try {
      instance.on('legendselectchanged', (raw: unknown) => {
        const selected = decodeBaseChartLegendSelection(raw);
        Object.assign(globalLegendState, selected);
        updateAxisOnly();
      });

      const renderer = instance.getZr();
      // Read the current lifecycle state at delivery time; a late renderer
      // callback after teardown must not use a stale chart instance.
      renderer.on('click', params => {
        const current = readEChartsInstance(chartState);
        if (!isInitialized || !current) return;
        const result = resolveBaseChartPointer(current, params);
        if (result) emit('index-click', result.index, result.value);
      });
      renderer.on('mousemove', params => {
        const current = readEChartsInstance(chartState);
        if (!isInitialized || !current) return;
        const result = resolveBaseChartPointer(current, params);
        if (result) emit('index-hover', result.index, result.value);
      });

      updateOptions();
      return true;
    } catch (error) {
      chartState = disposeEChartsInstanceState(chartState);
      throw error;
    }
  };

  const initChart = async (): Promise<void> => {
    // Wait for Vue's DOM patch before reading the host element's dimensions.
    await nextTick();
    initRetry = cappedRetry(attemptInitChart, {
      intervalMs: CHART_INIT_RETRY_MS,
      timeoutMs: CHART_RENDER_RETRY_TIMEOUT_MS,
      label: 'BaseChart',
      readSize: () => chartRef.value
        ? { width: chartRef.value.clientWidth, height: chartRef.value.clientHeight }
        : null,
    });
  };

  // Streaming series data is coalesced at the existing 4 Hz cadence. The
  // callback reads the latest props when it fires; X zoom remains prompt.
  const dataThrottle = createTrailingThrottle(
    () => { updateOptions(); },
    BASE_CHART_REDRAW_THROTTLE_MS,
  );

  watch(() => props.zoomRange, () => { updateOptions(); }, { deep: false });
  watch(() => props.series, dataThrottle.schedule, { deep: false });
  // This getter invokes the cursor accessor in the watcher tracking scope,
  // not in render. No cursor value enters the component's render graph.
  watch(
    () => (props.activeIndexAccessor ? props.activeIndexAccessor() : null),
    debouncedUpdateMarker,
  );
  watch(() => props.active, now => {
    if (now !== false && pendingRedraw) {
      pendingRedraw = false;
      const outcome = updateOptions();
      // updateOptions() already refreshed the marker after a full option
      // frame. On an unchanged/axis-only path the marker still needs one
      // catch-up patch; never write it twice on re-expansion.
      if (outcome !== 'full') updateMarker();
    }
  });

  onMounted(() => { void initChart(); });
  onUnmounted(() => {
    if (markerTimer !== null) clearTimeout(markerTimer);
    dataThrottle.cancel();
    initRetry?.cancel();
    chartState = disposeEChartsInstanceState(chartState);
  });

}
