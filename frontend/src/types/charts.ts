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
