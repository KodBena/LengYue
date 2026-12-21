/**
 * tests/unit/composables/chrome/board-tab-hover-lease.test.ts
 *
 * Pure contract tests for tab-instance ownership of the docked board preview.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import type { BoardId } from '../../../../src/types';
import {
  ownsBoardTabHoverLease,
  type BoardTabHoverLease,
} from '../../../../src/composables/chrome/board-tab-hover-lease';

const boardA = 'board-a' as BoardId;
const boardB = 'board-b' as BoardId;

describe('ownsBoardTabHoverLease', () => {
  it('accepts release only from the exact board-tab instance that owns the preview', () => {
    const current: BoardTabHoverLease = { boardId: boardA, ownerToken: Symbol('current') };

    expect(ownsBoardTabHoverLease(current, current)).toBe(true);
    expect(ownsBoardTabHoverLease(current, {
      boardId: boardA,
      ownerToken: Symbol('stale tab for same board'),
    })).toBe(false);
    expect(ownsBoardTabHoverLease(current, {
      boardId: boardB,
      ownerToken: current.ownerToken,
    })).toBe(false);
    expect(ownsBoardTabHoverLease(null, current)).toBe(false);
  });
});
