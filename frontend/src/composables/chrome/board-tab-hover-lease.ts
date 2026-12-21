/**
 * frontend/src/composables/chrome/board-tab-hover-lease.ts
 *
 * Typed ownership contract for the board rail's docked hover preview. The
 * preview is owned by one mounted BoardTab instance, identified by both its
 * BoardId and an instance token; BoardId alone is not a sufficient lease.
 *
 * License: Public Domain (The Unlicense)
 */
import type { BoardId } from '../../types';

export interface BoardTabHoverLease {
  readonly boardId: BoardId;
  readonly ownerToken: symbol;
}

/**
 * A release is valid only when both the semantic board and the exact tab
 * instance match the currently-held lease.
 */
export function ownsBoardTabHoverLease(
  held: BoardTabHoverLease | null,
  releasing: BoardTabHoverLease,
): boolean {
  return held !== null
    && held.boardId === releasing.boardId
    && held.ownerToken === releasing.ownerToken;
}
