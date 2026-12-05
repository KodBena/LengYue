<script lang="ts">
/**
 * src/components/charts/BaseChart.vue
 *
 * Shared ECharts line/scatter chart shell for the analysis dashboard's
 * per-metric panels (winrate, score lead, distributions, delta panels,
 * etc.): container-size-gated init with a bounded, fail-loud retry
 * (`lib/capped-retry.ts`, cardtrees-fix-next / ledger row 1937),
 * ResizeObserver-driven resize, throttled data/marker redraw, zoom-range
 * and active-index click/hover wiring. Two `<script>` blocks: this one
 * (module scope) holds `globalLegendState`, a true cross-instance
 * singleton; `<script setup>` below holds the per-instance chart logic.
 *
 * ADR-0006 retrofit note (cardtrees-fix-next review finding 2): this
 * header was added when the file was touched under full visibility for
 * the capped-retry mechanization above — it was missing before, which
 * an earlier delivery report in this same arc incorrectly claimed was
 * not the case; see that report's amendment for the correction.
 *
 * License: Public Domain (The Unlicense)
 */
import { reactive } from 'vue';
import { requireSingleTargetResizeObserver, type SingleTargetResizeObserverOwner } from '../../lib/resize-observer-owner';

/**
 * Module-scoped singleton. Preserves user legend selections
 * across component unmounts (tab switches, game switches).
 *
 * Reactive so downstream panels can observe it — e.g.
 * `MergedDeltaPanel` filters its mistake-finder scatter to
 * hide black mistakes when "Black Delta" is toggled off, and
 * white mistakes when "White Delta" is. ECharts handles the
 * line series natively (one series ↔ one legend entry); panels
 * that overlay derived series whose visibility should track
 * another series's legend toggle read this map. Keyed by
 * series `name`; absent / `true` = visible, `false` = hidden.
 */
export const globalLegendState: Record<string, boolean> = reactive({});
</script>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch, nextTick } from 'vue';
import * as echarts from 'echarts';
import { themeColor } from '../../utils/theme-color';
import { CHART_MARKER_DEBOUNCE_MS as DEBOUNCE_MS, BASE_CHART_REDRAW_THROTTLE_MS, CHART_INIT_RETRY_MS, CHART_RENDER_RETRY_TIMEOUT_MS } from '../../lib/timing';
import { createTrailingThrottle } from '../../composables/useThrottledSnapshot';
import { cappedRetry, type CappedRetryHandle } from '../../lib/capped-retry';
import { seriesHasData } from './chart-data';

const props = withDefaults(defineProps<{
  series: any[];
  title?: string;
  reservedWidth?: number;
  reservedHeight?: number;
  /**
   * Whether the chart is visible/active. When explicitly `false` (the
   * host panel is collapsed), the data/marker `setOption` paths are gated:
   * the chart stays mounted (legend + zoom state retained, instant
   * re-expand) but does NO ECharts work on analysis packets while hidden.
   * On re-activation a single catch-up redraw reflects the latest data.
   * Omitted/`true` ⇒ always active (other BaseChart consumers unaffected).
   */
  active?: boolean;
  // Cursor ACCESSOR (not a value): invoked only in updateMarker / the marker
  // watch below — never in this component's template — so a per-nav cursor
  // move updates the ECharts marker without re-rendering this chart (nor the
  // host / panel that forward it). Accessor contract: see ChartPreviewBox.vue.
  activeIndexAccessor?: () => number | null;
  zoomRange?: [number, number] | null;
  /**
   * Y-axis scaling discipline:
   *
   *   - `'shared'` (default) — one Y-axis with min/max computed across
   *     every visible series's data inside the X-zoom. Right when every
   *     series shares a meaningful scale (e.g., PlayerPanel's per-player
   *     deltas which are all in points-loss units).
   *
   *   - `'per-series'` — each series is min/max-normalised to [0, 1]
   *     across the X-zoom independently, all rendered on a shared
   *     [0, 1] axis with hidden labels (the axis value is uninterpretable
   *     across series). Right when series live on wildly different
   *     scales (the Game State chart: Score Lead spans ~[-361, 361]
   *     for a 19×19 board while Complexity is locked to [0, 1] and
   *     Win Probability to [0, 1]; a shared axis squashes the ratios
   *     onto the score-dominated range and the user loses the shape
   *     of the bounded series). The tooltip restores absolute
   *     magnitudes per series; the chart preserves relative shape
   *     over time, which is the per-position-quality question the
   *     panel is shaped to answer.
   *
   * Per-series mode is the rendering analogue of v1.0.20's quantile
   * color-mode on the rugplot: parametric squashing of multi-scale
   * data onto one axis is the same kind of distribution-flatten the
   * quantile mode fixed on intensity gradients. Constant-valued
   * series (range = 0) are passed through unnormalised (rendered at
   * value, on a degenerate per-series scale) rather than mapped to
   * a meaningless midpoint.
   */
  normalize?: 'shared' | 'per-series';

  /**
   * Optional formatters mapping the chart's raw x-coordinate to a
   * user-facing string. `formatXAxis` formats the axis-tick labels;
   * `formatXTooltip` formats the tooltip's x-header (which by
   * default reads "Move {raw_x}"). Use when the chart's x-space
   * is *not* the user-facing "move number" the consumer wants
   * displayed — e.g., `MergedDeltaPanel`'s parity-interleaved x
   * where each integer is a ply but the user thinks per-colour.
   * When omitted, BaseChart renders raw numeric x values on the
   * axis and the legacy "Move {x}" tooltip header.
   *
   * `formatXAxis` may return the empty string for x's that
   * shouldn't be labelled (e.g. to suppress every-other-tick
   * duplicates in a parity-interleaved layout).
   */
  formatXAxis?: (val: number) => string;
  formatXTooltip?: (val: number) => string;

  /**
   * Optional full-tooltip override. When supplied, replaces the
   * built-in formatter end-to-end — including the X-header and the
   * per-series-row body. Use for charts whose datums carry custom
   * diagnostic fields beyond `[x, y]` (e.g.,
   * `StabilityPanel`'s n_packets + V_max per turn) that the
   * default formatter can't surface. The function receives ECharts'
   * raw params array; consumers can read `params[i].data` for the
   * full datum object (when datums are passed in object form) and
   * render whatever HTML the panel wants. Returning the empty
   * string suppresses the tooltip body entirely.
   */
  tooltipFormatter?: (params: any[]) => string;
}>(), {
  // Vue casts an omitted `boolean`-typed prop to `false`, not `undefined`.
  // Without this default, every consumer that omits `active` (the
  // ReviewSessionPanel intermission chart) would read `active === false`
  // and the updateOptions/updateMarker gate below would suppress the
  // chart's first setOption forever — a blank chart plus a live zr handler
  // calling containPixel on an unconfigured (`_model`-less) instance. The
  // gate is opt-in: omitted ⇒ always active.
  active: true,
});

let markerTimer: number | null = null;
let lastMarkerTime = 0;

// Two pieces of dead code were removed from this module during the
// strict-mode build sweep:
//   - `lastSeriesLength` was assigned in updateOptions but never read.
//   - `onResize` was a function reference never wired to anything;
//     resize is handled by the ResizeObserver attached in initChart().
// If either is needed in the future, restoring them is one line each;
// for now, dead-code removal keeps the module surface honest.
let lastDataRefs: any[] = [];
let lastZoomRange: string = '';
let lastSeriesNames: string = '';
let isInitialized = false;

const emit = defineEmits(['index-click', 'index-hover']);
const chartRef = ref<HTMLElement | null>(null);
let chartInstance: echarts.ECharts | null = null;
// Set when a data/marker redraw was suppressed because the chart was
// inactive (collapsed); flushed by the `active` watch on re-expand.
let pendingRedraw = false;

/**
 * Calculates the strictly visible min/max of Y values, respecting X-zoom and Legend toggles.
 */
const getVisibleYBounds = () => {
  // Per-series mode renders every series on a normalised [0, 1] axis.
  // The 10% margin is preserved so the lines don't kiss the chart
  // edge when a series saturates at its own min/max.
  if (props.normalize === 'per-series') {
    return { min: -0.1, max: 1.1 };
  }

  let min = Infinity;
  let max = -Infinity;
  const [startX, endX] = props.zoomRange || [0, Infinity];

  for (let i = 0; i < props.series.length; i++) {
    const s = props.series[i];
    if (globalLegendState[s.name] === false) continue;

    const data = s.data;
    if (!data) continue;

    for (let j = 0; j < data.length; j++) {
      const pt = data[j];
      const x = pt?.value !== undefined ? pt.value[0] : pt?.[0];
      const y = pt?.value !== undefined ? pt.value[1] : pt?.[1];

      if (x >= startX && x <= endX && y != null) {
        if (y < min) min = y;
        if (y > max) max = y;
      }
    }
  }

  if (min === Infinity) return { min: 'dataMin', max: 'dataMax' };
  const range = max - min;
  // magic-literal: 10% Y-axis margin — chart-visualization padding above
  // and below the data range so peaks/troughs don't kiss the chart edge.
  // Conventional default for ECharts axis tuning.
  const margin = range === 0 ? 1 : range * 0.1;
  return { min: min - margin, max: max + margin };
};

/**
 * For `normalize='per-series'`, transform each series's data so that
 * the Y coordinate is the value's position in [0, 1] within the
 * series's own min/max across the X-zoom. The original value is
 * retained on each datum as `rawY` so the tooltip formatter can
 * show absolute magnitudes. Returns props.series unchanged when
 * `normalize !== 'per-series'`.
 */
const getDisplaySeries = () => {
  if (props.normalize !== 'per-series') return props.series;

  const [startX, endX] = props.zoomRange || [0, Infinity];

  return props.series.map(s => {
    if (!s.data || s.data.length === 0) return s;

    let smin = Infinity;
    let smax = -Infinity;
    for (const pt of s.data) {
      const x = pt?.value !== undefined ? pt.value[0] : pt?.[0];
      const y = pt?.value !== undefined ? pt.value[1] : pt?.[1];
      if (x >= startX && x <= endX && y != null) {
        if (y < smin) smin = y;
        if (y > smax) smax = y;
      }
    }

    if (smin === Infinity) return s;
    const range = smax - smin;
    if (range === 0) return s;  // constant series; pass through unnormalised

    const normalized = s.data.map((pt: any) => {
      const x = pt?.value !== undefined ? pt.value[0] : pt?.[0];
      const y = pt?.value !== undefined ? pt.value[1] : pt?.[1];
      if (y == null) return { value: [x, null], rawY: null };
      return { value: [x, (y - smin) / range], rawY: y };
    });

    return { ...s, data: normalized };
  });
};

const getSelectionMap = () => {
  const map: Record<string, boolean> = {};
  props.series.forEach(s => {
    map[s.name] = globalLegendState[s.name] !== false;
  });
  return map;
};

/**
 * High-performance update logic.
 * Detects if a full re-render is needed based on array reference changes.
 */
const updateOptions = () => {
  if (!chartInstance) return;
  // Collapsed: skip the ECharts option-merge entirely (the per-packet cost
  // this gate exists to eliminate) and remember to catch up on re-expand.
  if (props.active === false) { pendingRedraw = true; return; }

  // 1. Check if references changed (O(Series) cost).
  // Because the parent's computed re-maps data on change, refs are reliable.
  const currentRefs = props.series.map(s => s.data);
  const dataChanged = currentRefs.length !== lastDataRefs.length ||
                      currentRefs.some((ref, i) => ref !== lastDataRefs[i]);

  const currentZoom = JSON.stringify(props.zoomRange);
  const zoomChanged = currentZoom !== lastZoomRange;

  // 2. If nothing changed, exit.
  if (!dataChanged && !zoomChanged && isInitialized) return;

  // 3. If only zoom/bounds changed, do a cheap axis update.
  if (!dataChanged && zoomChanged && isInitialized) {
    lastZoomRange = currentZoom;
    updateAxisOnly();
    return;
  }

  // 4. Heavy update: Data has changed or we are initializing.
  // Use notMerge: true when the set of series names has changed —
  // ECharts retains series across merges when keyed by name, so a
  // legitimate name change (palette swap, series-set restructure,
  // or the empty-series case after a purge: N names → 0 names) would
  // leave the prior names visible alongside the new ones without
  // notMerge. The "purge doesn't clear Game State" bug surfaced
  // exactly here: every BaseChart consumer except ScoreLeadPanel
  // emits at least one always-present stub series (PlayerPanel's
  // `Black Delta` / `White Delta` carry null-valued data when
  // ledger is empty), so their name-set is stable across purge and
  // merge-mode renders correctly. ScoreLeadPanel's mainSeries goes
  // from N palette-driven names to empty, and merge-mode preserves
  // the old names — hence the lingering legend + line traces.
  //
  // When names are stable and only data refs changed, merge mode
  // (notMerge: false) is preserved — that's the optimal path for
  // ponder-stream updates where ECharts' internal animation /
  // scroll / drag state should survive across data refreshes.
  //
  // Calling chartInstance.clear() here would also kill the prior
  // series, but it ALSO clears the backdrop and axis styling —
  // leaving an unconfigured ECharts element that paints as a black
  // void on dark themes. notMerge:true on a setOption that still
  // carries the full chart config (legend / tooltip / grid / axes)
  // replaces the series list cleanly while preserving the frame.
  const currentNames = props.series.map(s => s.name).join('|');
  const namesChanged = currentNames !== lastSeriesNames;
  lastDataRefs = currentRefs;
  lastZoomRange = currentZoom;
  lastSeriesNames = currentNames;
  isInitialized = true;

  const bounds = getVisibleYBounds();

  chartInstance.setOption({
    animation: false,
    backgroundColor: 'transparent',
    legend: {
      // M11 (menus-ui audit row 1291): a legend naming every series
      // reads as an affirmative claim that data for those series
      // exists. Suppress it when every series is empty/all-null —
      // AnalysisChartPanel.vue additionally swaps the whole chart for
      // a real empty-state message in that case, but BaseChart is
      // reused by non-Analysis consumers too (ReviewSessionPanel,
      // TreeWidget, BoardDeltaAnnotation) that render it directly, so
      // the gate belongs here as the shared floor.
      show: seriesHasData(props.series),
      selected: getSelectionMap(),
      textStyle: { color: themeColor('--text-0'), fontSize: 10 },
      top: '0%',
      left: 'center'
    },
    tooltip: {
      trigger: 'axis',
      showContent: true,
      // surface-0 + text-1 matches the SPA's canonical popover
      // styling (e.g., EngineQueueTooltip) rather than the prior
      // surface-1 which is invisible against text-2 in light themes
      // where surface-1 and text-2 both resolve to the same
      // cluster value (per the cluster-12 palette's chrome
      // convention).
      backgroundColor: themeColor('--surface-0'),
      borderColor: themeColor('--border-2'),
      textStyle: { color: themeColor('--text-0'), fontSize: 8 },
      confine: true,
      padding: 0,
      formatter: props.tooltipFormatter ?? ((params: any[]) => {
        let res = `<div style="line-height: 1.2; padding: var(--space-tight);">`;
        const firstParam = params[0];
        const xVal = Array.isArray(firstParam.value) ? firstParam.value[0] : firstParam.value;
        const xHeader = props.formatXTooltip ? props.formatXTooltip(xVal) : `Move ${xVal}`;
        res += `<b style="font-size: var(--text-body); color: ${themeColor('--text-0')};">${xHeader}</b>`;
        params.forEach(item => {
          // When per-series-normalised, the plotted Y is in [0, 1] and
          // the absolute magnitude is carried on the datum as `rawY`.
          // Fall back to the plotted Y for the shared-axis case.
          const dataRaw = (item.data as { rawY?: number } | undefined)?.rawY;
          const yVal = dataRaw !== undefined && dataRaw !== null
            ? dataRaw
            : (Array.isArray(item.value) ? item.value[1] : item.value);
          const val = typeof yVal === 'number' ? yVal.toFixed(2) : yVal;
          res += `
            <div style="margin-top: 2px; display: flex; align-items: center; gap: var(--space-tight);">
              ${item.marker.replace('width:10px;height:10px', 'width:6px;height:6px')}
              <span style="color: ${themeColor('--text-0')};">${item.seriesName}:</span>
              <b style="margin-left: auto;">${val}</b>
            </div>`;
        });
        res += `</div>`;
        return res;
      }),
      // magic-literal: axisPointer opacity 0.5 — chart-visualization role,
      // distinct from --alpha-disabled. Hand-tuned for visible-but-not-
      // intrusive cursor crosshair against the chart background.
      //
      // Chrome, not data-series (disclosed, contrast-tokens-review.md (4)):
      // the axis-pointer crosshair encodes no data — it's cursor
      // chrome, same category as the accent border two lines below on
      // hover state. Reads '--accent-primary' directly (not the
      // chart-series-locked canonical) so it inherits the high-contrast
      // override like any other chrome accent use; the guard test
      // (tests/unit/chart-accent-primary-lock.test.ts) allowlists this
      // exact line.
      axisPointer: { type: 'line', lineStyle: { color: themeColor('--accent-primary'), opacity: 0.5 } }
    },
    grid: {
      // magic-literal: 30px y-axis-grid `left` margin — replaces the
      // prior '10%' which at narrow chart-area widths (29px in the
      // iter-2 audit pre-fix) resolved to ~3px, below the 9px y-axis
      // label fontSize and clipped silently. 30 is enough for a
      // "0.50"-shaped label at fontSize 9 with a few px of breathing
      // room; stable regardless of chart width. If the y-axis label
      // fontSize grows (currently 9, set immediately below), or the
      // longest expected label widens past "0.50"/"+99", retune.
      left: 30,
      right: props.reservedWidth ? `${props.reservedWidth + 20}px` : '5%',
      bottom: props.reservedHeight ? `${props.reservedHeight + 10}px` : '15%',
      top: '15%',
      containLabel: false
    },
    yAxis: {
      type: 'value',
      min: bounds.min,
      max: bounds.max,
      axisLabel: {
        fontSize: 9,
        color: themeColor('--text-0'),
        // Hide the axis labels in per-series mode: a number in [0, 1]
        // doesn't tell the operator which series's scale they're
        // reading, so the label is actively misleading. Hover restores
        // absolute magnitudes via the tooltip's rawY path.
        show: props.normalize !== 'per-series',
        formatter: (val: number) => val.toFixed(2)
      },
      splitLine: { lineStyle: { color: themeColor('--surface-3') } }
    },
    xAxis: {
      type: 'value',
      show: true,
      min: props.zoomRange ? props.zoomRange[0] : 'dataMin',
      max: props.zoomRange ? props.zoomRange[1] : 'dataMax',
      // Spread the `axisLabel` key in *only* when a formatter is
      // provided. Setting it to `undefined` explicitly clobbers
      // ECharts' default tick labels (the symptom: panels that
      // didn't opt into a custom formatter lost their tick
      // labels entirely on `setOption` with `notMerge:
      // namesChanged`).
      ...(props.formatXAxis && {
        axisLabel: { formatter: props.formatXAxis },
      }),
    },
    series: getDisplaySeries().map(s => ({
      name: s.name,
      data: s.data,
      // Default 'line' preserved; scatter / bar / etc. opt in by
      // setting `s.type` on the series object. Per-datum styling
      // (itemStyle, symbolSize) is honoured by ECharts and is the
      // canonical channel for variable-per-point appearance —
      // mistake-finder dots (variable color + size per severity)
      // ride here without further BaseChart plumbing.
      type: s.type ?? 'line',
      smooth: false,
      animation: false,
      symbol: s.showPoints ? 'circle' : 'none',
      symbolSize: s.showPoints ? 4 : 0,
      lineStyle: { width: 2 },
      itemStyle: s.color ? { color: s.color } : undefined,
      z: s.z,
      markPoint: { data: [] }
    }))
  }, { notMerge: namesChanged, lazyUpdate: true });

  updateMarker();
};

const updateAxisOnly = () => {
  if (!chartInstance || !isInitialized) return;
  const bounds = getVisibleYBounds();
  chartInstance.setOption({
    xAxis: { 
      min: props.zoomRange ? props.zoomRange[0] : 'dataMin',
      max: props.zoomRange ? props.zoomRange[1] : 'dataMax'
    },
    yAxis: {
      min: bounds.min,
      max: bounds.max
    }
  }, { notMerge: false, lazyUpdate: true });
};

const updateMarker = () => {
  // Collapsed: defer the marker setOption too (per-nav work while hidden).
  if (props.active === false) { pendingRedraw = true; return; }
  // Read the cursor through the accessor; the marker path is this function +
  // the watch below, decoupled from the Vue render tree.
  const activeIdx = props.activeIndexAccessor ? props.activeIndexAccessor() : null;
  if (!chartInstance || activeIdx == null || !isInitialized) {
    if (chartInstance) {
      chartInstance.setOption({
        series: props.series.map(() => ({ markPoint: { data: [] } }))
      }, false);
    }
    return;
  }

  // Use the same display-series transformation the chart's setOption
  // path uses, so the marker is placed at the normalised Y coordinate
  // in per-series mode (otherwise it would land off-chart at the raw
  // y-value while the chart's data is in [0, 1]).
  const displaySeries = getDisplaySeries();
  const seriesUpdates = displaySeries.map(s => {
    // No cast: `s` is already `any` (props.series is any[] — part of the
    // recorded no-explicit-any backlog, see eslint.config.js header), so
    // the historical `as any[]` here added nothing. The two element
    // shapes (tuple vs { value } datum) are handled structurally by
    // getX/getY below.
    const data = s.data;
    if (!data || data.length === 0) return { markPoint: { data: [] } };

    let point = data[activeIdx];
    const getX = (p: any) => p?.value !== undefined ? p.value[0] : p?.[0];
    const getY = (p: any) => p?.value !== undefined ? p.value[1] : p?.[1];

    if (!point || getX(point) !== activeIdx) {
      point = data.find((d: any) => getX(d) === activeIdx);
    }

    const yVal = getY(point);
    if (!point || yVal == null) return { markPoint: { data: [] } };

    return {
      markPoint: {
        animation: false,
        silent: true,
        symbol: 'circle',
        symbolSize: 8,
        label: { show: false },
        itemStyle: {
          // Chart marker (the active-index dot), not chrome — reads the
          // chart-series-locked canonical anchor per
          // contrast-tokens-review.md (3).
          color: themeColor('--accent-primary-canonical'),
          borderColor: themeColor('--text-0'),
          borderWidth: 1,
          shadowBlur: 4,
          shadowColor: 'rgba(0,0,0,0.5)'
        },
        data: [{ coord: [activeIdx, yVal] }]
      }
    };
  });

  chartInstance.setOption({ series: seriesUpdates }, { notMerge: false, lazyUpdate: true });
};

const debouncedUpdateMarker = () => {
  const now = performance.now();
  if (markerTimer) clearTimeout(markerTimer);
  if (now - lastMarkerTime > DEBOUNCE_MS) {
    updateMarker();
    lastMarkerTime = now;
  } else {
    markerTimer = window.setTimeout(() => {
      updateMarker();
      lastMarkerTime = performance.now();
    }, DEBOUNCE_MS);
  }
};

let resizeObserver: SingleTargetResizeObserverOwner | null = null;
// Init-retry handle: captured so onUnmounted can cancel it. Failure mode if
// uncancelled — a chart unmounted while a retry is pending (TabWidget lazy
// unmount, App.vue's `:key`-driven board remount) leaves a closure that
// reschedules itself forever against a dead `chartRef`/`chartInstance`,
// never satisfying `chartRef.value` and never calling `echarts.init` for
// that mount (mirrors HeatmapChart's `initRetry` cleanup, HeatmapChart.vue).
// Bounded via cappedRetry (lib/capped-retry.ts) rather than a raw
// self-recursing `setTimeout` — the ADR-0011 Rule 2 mechanization of the
// class named in .claude/dispatch-reports/lyt-cardtrees-regression.md: an
// uncapped retry against a container that never resolves polls forever
// with no signal that anything is wrong.
let initRetry: CappedRetryHandle | null = null;

const attemptInitChart = (): boolean => {
  if (!chartRef.value || chartRef.value.clientHeight === 0) return false;

  chartInstance = echarts.init(chartRef.value, 'dark');

  // FLUID RESIZE: Listen to the actual DOM element, not the window.
  resizeObserver = requireSingleTargetResizeObserver(() => {
    chartInstance?.resize();
  });
  resizeObserver.setTarget(chartRef.value);

  chartInstance.on('legendselectchanged', (params: any) => {
    Object.assign(globalLegendState, params.selected);
    updateAxisOnly();
  });

  const zr = chartInstance.getZr();
  // Click/hover emit two args: the rounded x-coordinate (in
  // seriesIndex-0's space) and the raw y-coordinate at the
  // pixel under the cursor. Existing single-arg listeners
  // (ScoreLeadPanel, PlayerPanel) ignore the y harmlessly via
  // JavaScript's positional-args slack; the merged-delta panel
  // consumes the y to disambiguate which of its overlaid series
  // the user clicked closest to (per-color move dispatch).
  // `containPixel` dereferences the chart's internal `_model`, which is
  // only built by the first `setOption` (updateOptions). A chart can be
  // init'd-but-not-yet-configured — e.g. it mounts while collapsed
  // (`active === false`) and the gate defers the first setOption. Guard on
  // `isInitialized` (set true exactly when setOption first runs) so a stray
  // pointer event over an unconfigured instance is a no-op, not a crash.
  zr.on('click', (params) => {
    if (!isInitialized) return;
    const point = [params.offsetX, params.offsetY];
    if (chartInstance!.containPixel('grid', point)) {
      const data = chartInstance!.convertFromPixel({ seriesIndex: 0 }, point);
      emit('index-click', Math.round(data[0]), data[1]);
    }
  });
  zr.on('mousemove', (params) => {
    if (!isInitialized) return;
    const point = [params.offsetX, params.offsetY];
    if (chartInstance!.containPixel('grid', point)) {
      const data = chartInstance!.convertFromPixel({ seriesIndex: 0 }, point);
      emit('index-hover', Math.round(data[0]), data[1]);
    }
  });

  updateOptions();
  return true;
};

const initChart = async () => {
  await nextTick();
  // Re-init poll interval — gives the ECharts container time to acquire
  // layout. The shared chart init-retry constant from the timing catalog
  // (`lib/timing`), also used by HeatmapChart; capped at
  // CHART_RENDER_RETRY_TIMEOUT_MS wall-clock before escalating to a
  // console.warn instead of polling forever.
  initRetry = cappedRetry(attemptInitChart, {
    intervalMs: CHART_INIT_RETRY_MS,
    timeoutMs: CHART_RENDER_RETRY_TIMEOUT_MS,
    label: 'BaseChart',
    // Escalation-time size read (review finding 1 — the diagnosis's own
    // closure statement names "the container and its measured size" as
    // the minimum loudness bar). `chartRef.value` may have gone away
    // between the last failed attempt and escalation (component
    // unmounted mid-retry, though onUnmounted's cancel() ordinarily
    // pre-empts that) — null-guarded rather than assumed present.
    readSize: () => chartRef.value
      ? { width: chartRef.value.clientWidth, height: chartRef.value.clientHeight }
      : null,
  });
};

// Series-data redraw throttle (the shared subscriber-projection mechanism).
// The parent re-maps `series` (new refs) on every analysis packet; without
// coalescing, `updateOptions` -> setOption (the expensive ECharts
// option-merge) would run at the packet rate (~24/s). `updateOptions` reads
// the latest props at execution time, so the coalesced redraw always reflects
// the newest data. The zoom watch below stays prompt (user-driven, debounced
// upstream).
const dataThrottle = createTrailingThrottle(updateOptions, BASE_CHART_REDRAW_THROTTLE_MS);

watch(() => props.zoomRange, updateOptions, { deep: false });
watch(() => props.series, dataThrottle.schedule, { deep: false });
watch(() => (props.activeIndexAccessor ? props.activeIndexAccessor() : null), debouncedUpdateMarker);
// Re-expand: flush the redraw/marker deferred while collapsed, so the chart
// catches up to the latest data in one pass (vs having run setOption per
// packet while hidden). Only AnalysisChartPanel passes `active`; consumers
// that omit it never gate, so this watch never fires for them.
watch(() => props.active, (now) => {
  if (now !== false && pendingRedraw) {
    pendingRedraw = false;
    updateOptions();
    updateMarker();
  }
});


onMounted(initChart);
onUnmounted(() => {
  // Clear the debounced marker timer first so its callback doesn't
  // fire post-unmount and read a now-disposed chartInstance. The
  // existing callback's null-check would short-circuit safely, but
  // releasing the timer on unmount is the discipline-correct shape.
  if (markerTimer) clearTimeout(markerTimer);
  // Release the data-redraw throttle timer too, so a pending setOption
  // can't fire into a disposed chartInstance.
  dataThrottle.cancel();
  // Release the init-retry: without this, a chart unmounted while a retry
  // is pending leaks a closure that keeps polling a dead
  // chartRef/chartInstance (see the declaration comment above). Mirrors
  // HeatmapChart.vue's `initRetry` cleanup.
  initRetry?.cancel();
  resizeObserver?.dispose();
  resizeObserver = null;
  chartInstance?.dispose();
});
</script>

<template>
  <div ref="chartRef" style="width: 100%; height: 100%;"></div>
</template>
