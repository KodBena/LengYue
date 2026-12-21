/**
 * src/composables/board/pv-playback-state.ts
 *
 * Pure state transitions for the manual PV-preview session. Manual display
 * is either the exact captured frame (preserving non-prefix window mode) or
 * a cursor-controlled PV prefix.
 *
 * License: Public Domain (The Unlicense)
 */
import type { ComputedRef } from 'vue';
import type { PausedPvAction } from './pv-animation-scheduler';

export type PvPreviewDirection = -1 | 1;

export interface FollowingPvAnimation {
  readonly kind: 'following';
}

export type ManualPvPreviewDisplay =
  | {
      readonly kind: 'captured-frame';
      /** Prefix frontier used if the user takes the first wheel step. */
      readonly cursor: number;
      /** Exact frame captured on entry; window mode need not be a PV prefix. */
      readonly visibleMoveNumbers: ReadonlySet<number>;
    }
  | {
      readonly kind: 'prefix';
      /** Number of PV moves currently shown (a prefix length in [0, moves.length]). */
      readonly cursor: number;
    };

export interface ManualPvPreview {
  readonly kind: 'manual';
  readonly display: ManualPvPreviewDisplay;
  /** Remaining animation deadlines, captured when manual navigation began. */
  readonly pausedActions: readonly PausedPvAction[];
}

/** Entry policy is explicit: preserving the current frame and rewinding are different states. */
export type PvManualPreviewEntryPolicy =
  | { readonly kind: 'preserve-current-frame' }
  | { readonly kind: 'rewind-to-start' };

/** Terminal state: this owner can no longer play or resume a PV. */
export interface DisposedPvAnimation {
  readonly kind: 'disposed';
}

export type PvPlaybackState =
  | FollowingPvAnimation
  | ManualPvPreview
  | DisposedPvAnimation;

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
  entryPolicy: PvManualPreviewEntryPolicy,
): ManualPvPreview {
  let display: ManualPvPreviewDisplay;
  switch (entryPolicy.kind) {
    case 'rewind-to-start':
      display = { kind: 'prefix', cursor: 0 };
      break;
    case 'preserve-current-frame': {
      const cursor = moveNumbers.reduce(
        (frontier, moveNumber, index) => visibleAtStart.has(moveNumber) ? index + 1 : frontier,
        0,
      );
      display = {
        kind: 'captured-frame',
        cursor,
        visibleMoveNumbers: new Set(visibleAtStart),
      };
      break;
    }
    default: {
      const unhandledPolicy: never = entryPolicy;
      return unhandledPolicy;
    }
  }
  return { kind: 'manual', display, pausedActions };
}

export function updateManualPvPreviewSource(
  current: ManualPvPreview,
  moveCount: number,
  visibleAtStart: ReadonlySet<number>,
  pausedActions: readonly PausedPvAction[],
): ManualPvPreview {
  const cursor = Math.min(current.display.cursor, moveCount);
  const display: ManualPvPreviewDisplay = current.display.kind === 'captured-frame'
    ? {
        kind: 'captured-frame',
        cursor,
        visibleMoveNumbers: new Set(visibleAtStart),
      }
    : { kind: 'prefix', cursor };
  return { ...current, display, pausedActions };
}

export function stepManualPvPreview(
  current: ManualPvPreview,
  direction: PvPreviewDirection,
  moveCount: number,
): ManualPvPreview {
  const cursor = Math.max(0, Math.min(moveCount, current.display.cursor + direction));
  // At a boundary, preserve a captured non-prefix frame until a step can
  // actually move the cursor; otherwise the first wheel input could blank it.
  if (cursor === current.display.cursor) return current;
  return { ...current, display: { kind: 'prefix', cursor } };
}

export function isManualPvMoveVisible(
  current: ManualPvPreview,
  moveNumber: number,
  index: number,
): boolean {
  return current.display.kind === 'prefix'
    ? index < current.display.cursor
    : current.display.visibleMoveNumbers.has(moveNumber);
}
