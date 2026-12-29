import { createRootedGameTree } from '../../src/types';
import type { BoardState, RootedGameTree } from '../../src/types';

/** Build the validated layout input from the board that owns both fields. */
export function rootedGameTreeOf(
  board: Pick<BoardState, 'rootNodeId' | 'nodes'>,
): RootedGameTree {
  return createRootedGameTree(board.rootNodeId, board.nodes);
}
