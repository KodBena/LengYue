/**
 * tests/unit/engine/rooted-game-tree.test.ts
 *
 * Tests the validated rooted-graph contract, including O(1) boundary
 * refusal and the absence of collection enumeration in root acquisition.
 *
 * License: Public Domain (The Unlicense)
 */

import { describe, expect, it } from 'vitest';
import {
  createRootedGameTree,
  type GameNode,
  type NodeId,
} from '../../../src/types';
import { computeLayout } from '../../../src/engine/tree';
import { createInitialBoard } from '../../../src/store/board-factory';

function nodeId(value: string): NodeId {
  return value as NodeId; // A fixture identity, not a production construction path.
}

function node(id: NodeId, parent: NodeId | null = null): GameNode {
  return {
    id,
    parent,
    children: [],
    activeChildIndex: 0,
    properties: {},
    move: null,
  };
}

describe('createRootedGameTree', () => {
  it('retains the owner node-table reference and validates the authoritative root', () => {
    const board = createInitialBoard();

    const tree = createRootedGameTree(board);

    expect(tree.rootNodeId).toBe(board.rootNodeId);
    expect(tree.nodes).toBe(board.nodes);
    expect(Object.isFrozen(tree)).toBe(true);
  });

  it('refuses a root identity absent from the owner node table', () => {
    const board = createInitialBoard();
    board.rootNodeId = nodeId('missing');

    expect(() => createRootedGameTree(board)).toThrowError(
      expect.objectContaining({ name: 'RootedGameTreeContractError', code: 'missing-root' }),
    );
  });

  it('refuses a table entry whose node identity does not match the owner root key', () => {
    const board = createInitialBoard();
    board.nodes[board.rootNodeId] = node(nodeId('other'));

    expect(() => createRootedGameTree(board)).toThrowError(
      expect.objectContaining({ name: 'RootedGameTreeContractError', code: 'root-id-mismatch' }),
    );
  });

  it('refuses an owner root that has a parent', () => {
    const board = createInitialBoard();
    board.nodes[board.rootNodeId].parent = nodeId('parent');

    expect(() => createRootedGameTree(board)).toThrowError(
      expect.objectContaining({ name: 'RootedGameTreeContractError', code: 'root-has-parent' }),
    );
  });

  it('constructs and lays out a rooted graph without enumerating the owner node table', () => {
    const board = createInitialBoard();
    const rootId = board.rootNodeId;
    const root = board.nodes[rootId];
    board.nodes = new Proxy(
      board.nodes,
      {
        ownKeys: () => {
          throw new Error('root lookup must not enumerate the node table');
        },
      },
    );

    const tree = createRootedGameTree(board);
    const layout = computeLayout(tree);

    expect(layout.positions.get(rootId)).toEqual({ gx: 0, gy: 0 });
    expect(board.nodes[rootId]).toBe(root);
  });
});
