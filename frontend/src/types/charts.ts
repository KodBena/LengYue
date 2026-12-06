/**
 * frontend/src/types/charts.ts
 *
 * Shared chart input/output shapes. These are type contracts between
 * analysis composables and rendering adapters, not component-owned
 * declarations. Keep runtime conversion and chart lifecycle code with
 * their respective adapters/composables.
 *
 * License: Public Domain (The Unlicense).
 */
import type { CardId, CardTreeExpandKey } from './ids';
import type { ColorMoveIndex, StoneColor } from './game';
import type { StabilityMetricAnchor, StabilityPointAbsenceReason } from './analysis';

/** Series data accepted by the generic distribution-chart component. */
export interface DistributionSeries {
  /** Legend entry + tooltip key. ECharts toggles all series sharing
   *  this name together, which is how the band-helper sub-series
   *  (for KDE uncertainty) stay tied to their main density curve. */
  name: string;
  samples: number[];
  /** Base color. Lines / bar borders render at full opacity; fills
   *  and uncertainty bands render with reduced alpha so multiple
   *  cohorts can overlap without occlusion. */
  color: string;
}

/** Semantic triangular-analysis cell, independent of any renderer coordinate system. */
export interface HeatmapCell {
  readonly color: StoneColor;
  readonly s: ColorMoveIndex;
  readonly t: ColorMoveIndex;
  readonly value: number;
}

/** Analysis result shared by the multiresolution chart and interval-summary lookup. */
export interface HeatmapResult {
  readonly cells: readonly HeatmapCell[];
  readonly min: number;
  readonly max: number;
  readonly moveCount: number;
}

/**
 * Stable pull port for packet-driven heatmap results. Its read method is consumed
 * only from effects/watchers, never from a Vue render function.
 */
export interface HeatmapChartSource {
  read(): HeatmapResult;
}

/** Discriminated payload carried by each card-tree ECharts datum. */
export type NodePayload =
  | { kind: 'card'; cardId: CardId; role: 'active' | 'context' }
  | { kind: 'stub'; cardId: CardId }
  | { kind: 'bucket'; bucketId: CardTreeExpandKey; parentCardId: CardId };

/** Minimal tree-node shape authored by the card-tree chart adapter. */
export interface EChartsTreeNode {
  name: string;
  children?: EChartsTreeNode[];
  itemStyle?: Record<string, unknown>;
  label?: Record<string, unknown>;
  symbolSize?: number;
  payload: NodePayload;
}


/** Named reason attached to an object-form chart point whose Y value is absent. */
export type ChartPointAbsenceReason = 'source-value-absent' | StabilityPointAbsenceReason;

/** The supported per-datum ECharts style subset used by chart producers. */
export interface ChartPointItemStyle {
  readonly color?: string;
  readonly borderColor?: string;
  readonly borderWidth?: number;
}

/** Diagnostic payload rendered by the StabilityPanel tooltip. */
export interface StabilityChartPointMetadata {
  readonly nPackets: number;
  readonly vMin: number;
  readonly vMax: number;
  readonly anchor: StabilityMetricAnchor;
  readonly nChanges: number;
}

/** Explicit metadata accepted on object-form points. */
export interface ChartPointMetadata {
  readonly itemStyle?: ChartPointItemStyle;
  readonly symbolSize?: number;
  readonly stability?: StabilityChartPointMetadata;
}

/** Null tuple Y has the single meaning source-value-absent; object gaps carry specific reasons. */
export type ChartPointTuple = readonly [x: number, y: number | null];

/** Object point with a defined Y coordinate. */
export type ChartPointObjectWithValue = ChartPointMetadata & {
  readonly value: readonly [x: number, y: number];
  readonly absenceReason?: never;
};

/** Object point with an absent Y coordinate and an explicit reason. */
export type ChartPointObjectWithoutValue = ChartPointMetadata & {
  readonly value: readonly [x: number, y: null];
  readonly absenceReason: ChartPointAbsenceReason;
};

/** Closed set of chart datum forms accepted at the chart adapter boundary. */
export type ChartPointObject = ChartPointObjectWithValue | ChartPointObjectWithoutValue;
export type ChartPointInput = ChartPointTuple | ChartPointObject;

/** Series contract accepted from analysis and review chart producers. */
export interface ChartSeriesInput {
  readonly name: string;
  readonly data: readonly ChartPointInput[];
  readonly color?: string;
  readonly type?: 'line' | 'scatter';
  readonly showPoints?: boolean;
  readonly z?: number;
}

/** Shared coordinates/metadata for a canonical chart point. */
export interface CanonicalChartPointBase {
  readonly x: number;
  readonly metadata: ChartPointMetadata;
}

/**
 * Canonical point union: a null Y can never exist without a closed absence
 * reason. Consumers narrow the reason through the Y discriminator.
 */
export type CanonicalChartPoint =
  | (CanonicalChartPointBase & { readonly y: number; readonly absenceReason?: never })
  | (CanonicalChartPointBase & { readonly y: null; readonly absenceReason: ChartPointAbsenceReason });

/** Canonical series passed to BaseChart after the single input decoder. */
export interface CanonicalChartSeries {
  readonly name: string;
  readonly points: readonly CanonicalChartPoint[];
  readonly color?: string;
  readonly type?: 'line' | 'scatter';
  readonly showPoints?: boolean;
  readonly z?: number;
}

/** Custom tooltip arguments are resolved to canonical points before reaching consumers. */
export interface ChartTooltipParam {
  readonly seriesName: string;
  readonly marker: string;
  readonly point: CanonicalChartPoint;
}
