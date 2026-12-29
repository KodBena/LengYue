/**
 * tests/helpers/rooted-game-tree.ts
 *
 * Builds the validated layout input from the BoardState that owns both
 * the authoritative root identity and its canonical node table.
 *
 * License: Public Domain (The Unlicense)
 */

import { createRootedGameTree } from '../../src/types';
import type { BoardState, RootedGameTree } from '../../src/types';

/** Build the validated layout input from its single state owner. */
export function rootedGameTreeOf(board: BoardState): RootedGameTree {
  return createRootedGameTree(board);
}
