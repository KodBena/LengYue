/**
 * src/composables/board/pv-playback-state.ts
 *
 * Pure state transitions for the manual PV-preview session. The cursor is a
 * prefix length in the PV line; the captured frame preserves non-prefix
 * animation modes until the user takes the first manual step.
 *
 * License: Public Domain (The Unlicense)
 */
import type { ComputedRef } from 'vue';
import type { PausedPvAction } from './pv-animation-scheduler';

export type PvPreviewDirection = -1 | 1;

export interface FollowingPvAnimation {
  readonly kind: 'following';
}

export interface ManualPvPreview {
  readonly kind: 'manual';
  /** Number of PV moves currently shown (a prefix length in [0, moves.length]). */
  readonly cursor: number;
  /** Exact frame captured on entry; window mode need not be a PV prefix. */
  readonly visibleAtStart: ReadonlySet<number>;
  /** False until the first wheel step, so entry itself never changes the frame. */
  readonly stepped: boolean;
  /** Remaining animation deadlines, captured when manual navigation began. */
  readonly pausedActions: readonly PausedPvAction[];
}

export type PvPlaybackState = FollowingPvAnimation | ManualPvPreview;

/** Coordinate-independent input port for manual PV navigation. */
export interface PvManualPreviewPort {
  readonly manualCursor: ComputedRef<number | null>;
  beginManualPreview(): void;
  stepManualPreview(direction: PvPreviewDirection): void;
  endManualPreview(): void;
}

export function createManualPvPreview(
  moveNumbers: readonly number[],
  visibleAtStart: ReadonlySet<number>,
  pausedActions: readonly PausedPvAction[],
): ManualPvPreview {
  const cursor = moveNumbers.reduce(
    (frontier, moveNumber, index) => visibleAtStart.has(moveNumber) ? index + 1 : frontier,
    0,
  );
  return {
    kind: 'manual',
    cursor,
    visibleAtStart: new Set(visibleAtStart),
    stepped: false,
    pausedActions,
  };
}

export function updateManualPvPreviewSource(
  current: ManualPvPreview,
  moveCount: number,
  visibleAtStart: ReadonlySet<number>,
  pausedActions: readonly PausedPvAction[],
): ManualPvPreview {
  return {
    ...current,
    cursor: Math.min(current.cursor, moveCount),
    visibleAtStart: new Set(visibleAtStart),
    pausedActions,
  };
}

export function stepManualPvPreview(
  current: ManualPvPreview,
  direction: PvPreviewDirection,
  moveCount: number,
): ManualPvPreview {
  const cursor = Math.max(0, Math.min(moveCount, current.cursor + direction));
  return {
    ...current,
    cursor,
    stepped: current.stepped || cursor !== current.cursor,
  };
}

export function isManualPvMoveVisible(
  current: ManualPvPreview,
  moveNumber: number,
  index: number,
): boolean {
  return current.stepped
    ? index < current.cursor
    : current.visibleAtStart.has(moveNumber);
}
