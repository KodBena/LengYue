/**
 * src/composables/board/pv-animation-types.ts
 *
 * Public configuration, displayed-move, and controller contracts for PV
 * playback. Kept apart from the scheduler and state transitions so board
 * renderers consume the same typed playback surface.
 *
 * License: Public Domain (The Unlicense)
 */
import type { ComputedRef } from 'vue';
import type { PvVariationMove } from '../../engine/board-geometry';
import type { PvPreviewDirection } from './pv-playback-state';

export type PvMode = 'instant' | 'sequential' | 'window';
export type PvAnnotation = 'none' | 'from1' | 'fromCurrent';

/**
 * Construction-time shape — mode is required; omitted fields use defaults.
 */
export interface PvConfig {
  mode: PvMode;
  stepDelayMs?: number;
  windowDurationMs?: number;
  cycle?: boolean;
  pvOpacity?: number;
  annotation?: PvAnnotation;
}

/** Persisted shape — every field required at UISession.pvAnimation. */
export type PvAnimationSettings = Required<PvConfig>;

/**
 * One move in a PV sequence. The engine-owned board-geometry shape is reused
 * because BoardSnapshot.pv and live board preview share the same coordinates.
 */
export type PvMove = PvVariationMove;

/** A PV move augmented with the resolved opacity for the current frame. */
export interface PvStoneDisplay extends PvMove {
  opacity: number;
}

/** Typed owner-facing contract for PV playback and manual preview. */
export interface PvAnimationController {
  readonly startPv: (moves: PvMove[]) => void;
  readonly stopPv: () => void;
  readonly displayStones: ComputedRef<PvStoneDisplay[]>;
  readonly cfg: Readonly<PvAnimationSettings>;
  readonly manualCursor: ComputedRef<number | null>;
  readonly beginManualPreview: () => void;
  readonly stepManualPreview: (direction: PvPreviewDirection) => void;
  readonly endManualPreview: () => void;
}
