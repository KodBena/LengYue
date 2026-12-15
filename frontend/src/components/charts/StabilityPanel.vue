<!--
  src/components/charts/StabilityPanel.vue
  Per-turn stability metric over the variation path. Reads the
  per-(configHash, extractor, nodeId) trajectories built by
  `stabilityTrajectoryStore` during analysis-service preview
  ingestion, and renders the chosen extractor's log-V-weighted
  stable-fraction as a per-turn series on a chronological-turn
  x-axis.

  Distinct from `MultiresolutionIntervalPanel.vue` (the triangular
  per-interval delta-summary heatmap) — different axis structure,
  different reads. The two share the chart region of the analysis
  dashboard as siblings.

  Custom tooltip surfaces n_packets and V_max per turn so the user
  can distinguish "no data because too few visits" from "no data
  because something's wrong with the metric". The (?) icon next to
  the extractor dropdown surfaces a per-extractor explanation +
  the metric-window's V_term constant.

  Nomenclature: stability is per-*turn* (a game state). The x-axis
  reads "Turn N" not "Move N" — the project distinguishes turns
  (positions) from moves (transitions); stability is a property of
  positions, so turn is the right register.

  License: Public Domain (The Unlicense)
-->
<script setup lang="ts">
import { ref, computed } from 'vue';
import AnalysisChartPanel from './AnalysisChartPanel.vue';
import { useStabilityMetrics } from '../../composables/analysis/useStabilityMetrics';
import { STABILITY_EXTRACTOR_LABELS, DEFAULT_EXTRACTOR_ID } from '../../engine/analysis/stability-extractors';
import {
  STABILITY_METRIC_LABELS,
  STABILITY_METRIC_EXPLANATIONS,
  DEFAULT_METRIC_ID,
} from '../../lib/stability-trajectory';
import type { ChartPointObject, ChartTooltipParam, ChartSeriesInput, ExtractorId, MetricId } from '../../types';
import { mutateBoard } from '../../store';
import { navigateTo } from '../../engine/navigator';
import { themeColor } from '../../utils/theme-color';
import { injectAnalysisContext } from '../../composables/analysis/useAnalysisContext';

// Phase-0 projection seam: self-source from the injected AnalysisContext.
// The active index now reads the context's shared activeMainIndex
// (previously recomputed locally via store.boards.find).
const ctx = injectAnalysisContext();
const boardId        = ctx.boardId;
const variationPath  = ctx.variationPath;
const selectionRange = ctx.selectionRange;
const analysisViewContext = ctx.analysisViewContext;

// V_term constant — duplicated from the useStabilityMetrics default
// so the help text can reference the same value the composable
// computes against. If the default ever moves into a knob-registry
// entry (see `stability-surface-design-space.md`), both reads thread
// through that knob instead.
const V_TERM = 20;

// Default extractor: top1_move is the most-stable extractor in
// practice and produces defined fractions earliest in the search
// trajectory — useful as a starting view that "shows something"
// even with light analysis.
const selectedExtractor = ref<ExtractorId>(DEFAULT_EXTRACTOR_ID);

// Default metric: anchored_at_v_term matches the design note's
// canonical choice (and the prior single-metric behaviour). The
// other three are experimental alternatives — see each one's
// explanation in the help icon.
const selectedMetric = ref<MetricId>(DEFAULT_METRIC_ID);

const extractorChoices = computed<{ id: ExtractorId; label: string }[]>(() =>
  Array.from(STABILITY_EXTRACTOR_LABELS, ([id, label]) => ({ id, label })),
);

const metricChoices = computed<{ id: MetricId; label: string }[]>(() =>
  Array.from(STABILITY_METRIC_LABELS, ([id, label]) => ({ id, label })),
);

// Per-extractor explanation. Surfaced via the (?) icon's native
// title tooltip — same affordance pattern as the rest of the SPA's
// inline help (see RegistryEditor / chrome panels). Reads pair the
// extractor's "what" with the metric's "how" so the user gets one
// coherent explanation per dropdown selection.
const extractorExplanations: Record<string, string> = {
  scoreLead_sign: `Sign of the position's score lead in {-1, 0, +1}. Stable iff the engine never crossed zero from V=${V_TERM} visits onward.`,
  winrate_quintile: `Winrate bucketed into 5 quintiles (0-4). Stable iff the engine's winrate stayed in the same quintile from V=${V_TERM} visits onward.`,
  search_agrees_with_policy: `Whether the search's current top-1 (most-visited move) matches the network's policy-top-1 within moveInfos. Evolves with search — at low V agrees with prior; at high V on positions where MCTS finds something better, disagrees.`,
  top1_move: `The most-visited move. Stable iff the same move stayed top-1 from V=${V_TERM} visits onward.`,
  top3_set: `The set of top-3 most-visited moves (order-insensitive). Stable iff the same triple stayed top-3 from V=${V_TERM} visits onward.`,
  top2_margin_quintile: `Margin between top-1 and top-2 visit counts, bucketed into 5 quintiles. Captures search *confidence* independent of identity — a position where top-1 just barely beats top-2 looks stable in top1_move but is operationally fragile.`,
};

const helpTitle = computed(() => {
  const ext = STABILITY_EXTRACTOR_LABELS.get(selectedExtractor.value) ?? selectedExtractor.value;
  const extExpl = extractorExplanations[selectedExtractor.value] ?? '(no explanation registered)';
  const met = STABILITY_METRIC_LABELS.get(selectedMetric.value) ?? selectedMetric.value;
  const metExpl = STABILITY_METRIC_EXPLANATIONS[selectedMetric.value] ?? '(no explanation registered)';
  return [
    `Per-turn stability over each turn's KataGo search trajectory.`,
    `Each turn's V-axis trajectory is observed via the chosen extractor; the chosen metric aggregates the trajectory into a single [0, 1] scalar per turn. Window: [V_term=${V_TERM}, V_max]. Log-V weighted throughout (rescale-invariant across deployment budgets).`,
    ``,
    `Metric: ${met}.`,
    metExpl,
    ``,
    `Extractor: ${ext}.`,
    extExpl,
  ].join('\n');
});

const metrics = useStabilityMetrics(
  variationPath,
  selectedExtractor,
  selectedMetric,
  () => analysisViewContext.value,
);

const series = computed<ChartSeriesInput[]>(() => {
  const data: ChartPointObject[] = metrics.value.map((metric): ChartPointObject => {
    const stability = {
      nPackets: metric.nPackets,
      vMin: metric.vMin,
      vMax: metric.vMax,
      anchor: metric.anchor,
      nChanges: metric.nChanges,
    };
    if (metric.fraction.kind === 'defined') {
      return {
        value: [metric.turn, metric.fraction.value],
        stability,
      };
    }
    return {
      value: [metric.turn, null],
      absenceReason: metric.fraction.reason,
      stability,
    };
  });
  return [{
    name: 'Stability',
    data,
    // Data-series color, not chrome: reads the chart-series-locked
    // canonical accent so the high-contrast-text override cannot
    // silently recolor this line.
    color: themeColor('--accent-primary-canonical'),
  }];
});

const activeIndex = ctx.activeMainIndex;
const getActiveIndex = () => activeIndex.value;

const zoomRange = computed<[number, number]>(() => [
  Math.max(0, selectionRange.value[0]),
  Math.max(0, selectionRange.value[1]),
]);

function handleClick(idx: number) {
  const nodeId = variationPath.value[idx];
  if (nodeId) {
    mutateBoard(boardId, draft => navigateTo(draft, nodeId));
  }
}

function formatXTooltip(val: number): string {
  return `Turn ${Math.round(val)}`;
}

// Diagnostic tooltip reads the point's explicit absence reason and
// carried metric metadata. It does not infer a cause from V_min/V_max.
function tooltipFormatter(params: readonly ChartTooltipParam[]): string {
  const point = params[0]?.point;
  if (!point) return '';
  const metadata = point.metadata.stability;
  if (!metadata) throw new Error('StabilityPanel tooltip received a point without stability metadata');

  let valueLine: string;
  let anchorNote = '';
  if (point.y !== null) {
    valueLine = `<b>${point.y.toFixed(3)}</b>`;
    if (metadata.anchor.kind === 'at' && metadata.anchor.visits !== V_TERM) {
      anchorNote = ` <span style="opacity: 0.7;">(anchored at V=${metadata.anchor.visits})</span>`;
    }
  } else {
    switch (point.absenceReason) {
      case 'no-analysis-packets':
        valueLine = 'no analysis (engine has not reached this turn)';
        break;
      case 'window-not-open':
        valueLine = `metric window not open (V_max ${metadata.vMax}, V_term ${V_TERM})`;
        break;
      case 'no-anchor-value-at-v-term':
        valueLine = `no known anchor value at or after V_term ${V_TERM}`;
        break;
      case 'no-value-at-v-max':
        valueLine = 'final value at V_max is unknown';
        break;
      case 'no-known-values-in-window':
        valueLine = 'metric undefined (no usable observations in window)';
        break;
      default:
        throw new Error('StabilityPanel received a null point without an absence reason');
    }
  }

  const rangeLine = metadata.nPackets === 0
    ? '0 packets'
    : `${metadata.nPackets} packet${metadata.nPackets === 1 ? '' : 's'}, V ∈ [${metadata.vMin}, ${metadata.vMax}], ${metadata.nChanges} transition${metadata.nChanges === 1 ? '' : 's'}`;

  return `
    <div style="line-height: 1.4; padding: var(--space-tight);">
      <b style="font-size: var(--text-body);">Turn ${Math.round(point.x)}</b>
      <div style="margin-top: 4px;">Stability: ${valueLine}${anchorNote}</div>
      <div style="margin-top: 2px; font-size: var(--text-small);">${rangeLine}</div>
    </div>
  `;
}
</script>

<template>
  <div class="section">
    <div class="header">
      <span class="title">Stability</span>
      <select
        class="select"
        v-model="selectedExtractor"
        aria-label="Stability extractor"
      >
        <option v-for="c in extractorChoices" :key="c.id" :value="c.id">{{ c.label }}</option>
      </select>
      <select
        class="select"
        v-model="selectedMetric"
        aria-label="Stability aggregation metric"
      >
        <option v-for="c in metricChoices" :key="c.id" :value="c.id">{{ c.label }}</option>
      </select>
      <span class="help-icon" :title="helpTitle" role="button" aria-label="Stability metric explanation">?</span>
    </div>
    <AnalysisChartPanel
      label="Per-Turn Stability (log-V weighted)"
      :series="series"
      :active-index-accessor="getActiveIndex"
      :zoom-range="zoomRange"
      :format-x-tooltip="formatXTooltip"
      :tooltip-formatter="tooltipFormatter"
      :on-index-click="handleClick"
    />
  </div>
</template>

<style scoped>
.section {
  background: var(--surface-2);
  border: 1px solid var(--surface-3);
  border-radius: var(--radius-default);
  overflow: hidden;
  margin-bottom: var(--space-medium);
}
.header {
  padding: var(--space-default) var(--space-medium);
  display: flex;
  align-items: center;
  gap: var(--space-medium);
  background: var(--surface-3);
  border-bottom: 1px solid var(--surface-3);
}
.title {
  font-size: var(--text-body);
  font-weight: bold;
  color: var(--text-0);
  /*
  text-transform: uppercase;
  letter-spacing: var(--tracking-default);
  */
}
.select {
  flex: 1;
  min-width: 0;
  background: var(--surface-0);
  color: var(--text-0);
  border: 1px solid var(--border-2);
  border-radius: var(--radius-default);
  padding: 4px 8px;
  font-size: var(--text-small);
  cursor: pointer;
}
.select:hover { border-color: var(--accent-primary); }
.select:focus { outline: none; border-color: var(--accent-primary); }
.help-icon {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--surface-0);
  color: var(--text-0);
  border: 1px solid var(--border-2);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: var(--text-small);
  font-weight: bold;
  cursor: help;
  flex-shrink: 0;
}
.help-icon:hover { border-color: var(--accent-primary); }
</style>
