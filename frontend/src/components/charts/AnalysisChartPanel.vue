<!--
  src/components/charts/AnalysisChartPanel.vue

  Collapsible analysis-chart section: a disclosure header, a chart
  area (or an empty-state message when the series has no data), and a
  hover/position preview thumbnail. Shared by ScoreLeadPanel,
  MergedDeltaPanel and the other analysis-tab chart sections.

  License: Public Domain (The Unlicense)
-->
<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted } from 'vue';
import { requireSingleTargetResizeObserver, type SingleTargetResizeObserverOwner } from '../../lib/resize-observer-owner';
import BaseChart from './BaseChart.vue';
import ChartPreviewBox from './ChartPreviewBox.vue';
import { seriesHasData } from './chart-data';
import { normalizeChartSeries } from './chart-point';
import type { ChartSeriesInput, ChartTooltipParam } from '../../types';
import type { BoardSnapshot } from '../../engine/board-geometry';

const props = defineProps<{
  label: string;
  series: readonly ChartSeriesInput[];
  activeIndexAccessor?: () => number | null;
  zoomRange: [number, number];
  // Accessor (not a value) for the hover / position thumbnail, rendered by
  // the isolated <ChartPreviewBox> leaf. Passing `() => preview.value` keeps
  // the per-nav thumbnail read OUT of this host's render, so a thumbnail
  // update re-renders only the leaf — not this host or the panel above it
  // (render-coupling postmortem, 2026-05-29).
  previewAccessor?: () => BoardSnapshot | null;
  // Draw the last-move ring in the preview (the delta panel wants it; the
  // others don't). Static per panel — forwarded to MiniBoard.
  previewShowMarker?: boolean;
  // Second arg is the raw y-coordinate at the cursor (in
  // seriesIndex-0's data space). Optional because most consumers
  // (single-series panels) don't need it; the merged-delta panel
  // does, to disambiguate overlaid series by y-proximity.
  onIndexClick?: (idx: number, y?: number) => void;
  onIndexHover?: (idx: number, y?: number) => void;
  onMouseLeave?: () => void; // New prop for restoration
  playerColor?: 'B' | 'W';
  /** Forwarded to BaseChart; see its `normalize` prop docs. */
  normalize?: 'shared' | 'per-series';
  /** Forwarded to BaseChart; see its `formatXAxis` / `formatXTooltip` prop docs. */
  formatXAxis?: (val: number) => string;
  formatXTooltip?: (val: number) => string;
  /** Forwarded to BaseChart; full-tooltip override. See BaseChart's
   *  `tooltipFormatter` prop docs. */
  tooltipFormatter?: (params: readonly ChartTooltipParam[]) => string;
}>();

const expanded = ref(true);

// M11 (menus-ui audit row 1291): "two full chart frames with axes,
// ticks and a legend — and no data, no empty state… three renderings
// of one absence." `hasData` decides between the real chart (which,
// via BaseChart's own `seriesHasData` gate, never shows a legend for
// series it has nothing to plot) and an actual empty-state message —
// replacing the framed-but-empty axes/grid entirely rather than
// leaving them to render over nothing.
const normalizedSeries = computed(() => normalizeChartSeries(props.series));
const hasData = computed(() => seriesHasData(normalizedSeries.value));

// Responsive preview-hide WITHOUT a container query. `container-type:
// inline-size` + `@container (max-width: …)` re-evaluated on every style flush,
// and ECharts' canvas text rendering forces a synchronous flush per redraw — so
// the CQ recompute scaled with (forced flushes × visible panels): a per-nav
// style-recalc tax with charts visible (the "container-query recompute" entry
// of the since-dissolved deferred-items ledger). A ResizeObserver fires only on ACTUAL width changes (not per
// flush); the boolean toggle is idempotent, so a resize that doesn't cross the
// threshold re-renders nothing.
// magic-literal: 399px is the crossing point where the 160px preview (S6,
// component-shoddiness audit 2026-08-21: widened from 140 to 160 so the
// preview is square against the row's 160px height — see `.preview-box`
// below) + a ~240px chart-area still leave the line traces legible
// (160 + 240 = 400).
const PREVIEW_HIDE_BELOW_PX = 399;
const contentEl = ref<HTMLElement | null>(null);
const narrow = ref(false);
let previewWidthObserver: SingleTargetResizeObserverOwner | null = null;

onMounted(() => {
  const el = contentEl.value;
  if (!el) return;
  // ResizeObserver-cached geometry (ADR-0010 imperative-escape): width is read
  // on the observer's own layout-clean callback, never synchronously on a hot
  // path. A 0 width (the v-show-collapsed state) is treated as not-narrow; the
  // observer re-fires with the real width on re-expand.
  previewWidthObserver = requireSingleTargetResizeObserver((entries) => {
    const w = entries[0]?.contentRect.width ?? 0;
    narrow.value = w > 0 && w <= PREVIEW_HIDE_BELOW_PX;
  });
  previewWidthObserver.setTarget(el);
});

// Resource ownership at mutation sites (frontend CLAUDE.md) + ADR-0010
// imperative-escape step 4: the ResizeObserver lives outside Vue's reactivity
// graph and MUST be released, or every mounted analysis panel leaks an observer
// for the component's lifetime.
onUnmounted(() => {
  previewWidthObserver?.dispose();
  previewWidthObserver = null;
});
</script>

<template>
  <div class="section">
    <div class="header" @click="expanded = !expanded">
      <span>{{ label }}</span>
      <span class="chevron">{{ expanded ? '▼' : '▶' }}</span>
    </div>

    <div
      ref="contentEl"
      class="content linear-content"
      :class="{ narrow }"
      v-show="expanded"
      @mouseleave="onMouseLeave"
    >
      <div class="chart-area">
        <div v-if="!hasData" class="chart-empty-state" data-testid="chart-empty-state">
          {{ $t('analysisChart.emptyState', { label }) }}
        </div>
        <BaseChart
          v-else
          :series="normalizedSeries"
          :active="expanded"
          :active-index-accessor="activeIndexAccessor"
          :zoom-range="zoomRange"
          :normalize="normalize"
          :format-x-axis="formatXAxis"
          :format-x-tooltip="formatXTooltip"
          :tooltip-formatter="tooltipFormatter"
          @index-hover="onIndexHover"
          @index-click="onIndexClick"
        />
      </div>
      <!-- S6 (component-shoddiness audit, 2026-08-21): previously
           unconditional, so a series with no data rendered the "No …
           data yet." empty-state text (chart-area, above) alongside a
           board-preview thumbnail with nothing to preview — a
           non-square (140×159) wood-texture swatch floating next to a
           message announcing there's nothing to show. Gated on
           `hasData` (the same flag that already gates the chart itself)
           so the empty state, when it shows, actually reads as empty:
           no orphaned preview. -->
      <div v-if="hasData" class="preview-box" :class="playerColor === 'B' ? 'marker-b' : playerColor === 'W' ? 'marker-w' : ''">
        <ChartPreviewBox :accessor="previewAccessor" :show-marker="previewShowMarker" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.section { background: var(--surface-2); border: 1px solid var(--surface-3); border-radius: var(--radius-default); overflow: hidden; }
/* S6 (component-shoddiness audit, 2026-08-21): `justify-content:
   space-between` pinned the disclosure chevron to the panel's far
   right edge — ~600px from the heading text it belongs to on a wide
   panel, with nothing in between. The chevron is the click affordance
   FOR the heading (the whole header row is still clickable via the
   `@click` on `.header` above), so it reads correctly only sitting
   next to the text it discloses. */
.header { padding: 0 var(--space-tight); display: flex; align-items: center; gap: var(--space-tight); cursor: pointer; font-size: var(--text-body); font-weight: bold; color: var(--text-0); background: var(--surface-3); /* text-transform: uppercase; letter-spacing: var(--tracking-default); */}
.header:hover { background: var(--surface-3); color: var(--text-0); }
.content { border-top: 1px solid var(--surface-3); background: var(--surface-0); }
/* The preview-box hides when this row is too narrow for both the chart and the
   140px thumbnail (else the chart collapses to a sliver — the preview-box has no
   flex-shrink and claims its width absolutely while chart-area is the
   sacrificial flex child). This was a `container-type: inline-size` +
   `@container (max-width: 379px)` query; that re-evaluated on EVERY style flush,
   and ECharts forces one per redraw → a per-nav recompute storm (the
   "container-query recompute" entry of the since-dissolved deferred-items
   ledger). It's now driven by a ResizeObserver-toggled
   `.narrow` class (fires only on real width changes) — see the script. The
   379px threshold lives at PREVIEW_HIDE_BELOW_PX there. Dropping `container-type`
   also drops its implied layout/size containment, which is safe here: the
   chart-area and preview-box are fixed-size canvas content; nothing inside
   reflows in a way that containment would have scoped. */
.linear-content { display: flex; height: 160px; align-items: stretch; }
.chart-area { flex: 1; min-width: 0; }
/* M11: a real empty state — no axes, no ticks, no legend naming series
   that have nothing plotted — replacing the chart entirely (not an
   overlay atop it) while `!hasData`. Opaque text on the panel's own
   `--surface-0` background (matches `.content`'s background above),
   never a translucent layer. */
.chart-empty-state {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: var(--space-tight);
  color: var(--text-0);
  font-size: var(--text-body);
  font-style: italic;
}
/* S6: widened 140px → 160px to match `.linear-content`'s 160px height
   (the preview stretches to fill that height via `align-items:
   stretch`) — the swatch was a non-square 140×159, visibly stretching
   the Go grid. 160px square. */
.preview-box { width: 160px; background: var(--surface-0); border-left: 1px solid var(--surface-3); display: flex; align-items: center; justify-content: center; }
.linear-content.narrow .preview-box { display: none; }
.preview-box div { width: 100%; height: 100%; }
.marker-b { border-left: 3px solid var(--player-black); }
.marker-w { border-left: 3px solid var(--player-white); }
.chevron { font-size: var(--text-tiny); color: var(--border-3); }
</style>
