/**
 * tests/unit/engine/tree.test.ts
 *
 * Pure game-tree visibility and grid-allocation contracts. The fixtures
 * describe directed parent/child relations explicitly so tests pin the
 * branch-edge and occupied-cell semantics, not traversal order.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import { createRootedGameTree } from '../../../src/types';
import { createInitialBoard } from '../../../src/store/board-factory';
import type { GameNode, NodeId, RootedGameTree } from '../../../src/types';
import { computeLayout, filterToExpandedSubtree } from '../../../src/engine/tree';

function nodeId(value: string): NodeId {
  return value as NodeId; // Fixture factory stands in for engine-minted NodeId values.
}

function makeNode(id: string, parent: string | null, children: readonly string[] = []): GameNode {
  return {
    id: nodeId(id),
    parent: parent === null ? null : nodeId(parent),
    children: children.map(nodeId),
    activeChildIndex: 0,
    properties: {},
    move: null,
  };
}

function makeGraph(
  entries: readonly (readonly [string, string | null, children?: readonly string[]])[],
): Record<NodeId, GameNode> {
  const nodes: Record<NodeId, GameNode> = {};
  for (const [id, parent, children = []] of entries) {
    const item = makeNode(id, parent, children);
    nodes[item.id] = item;
  }
  return nodes;
}

function rootedTree(
  nodes: Record<NodeId, GameNode>,
  rootId: NodeId = nodeId('root'),
): RootedGameTree {
  const board = createInitialBoard();
  board.rootNodeId = rootId;
  board.nodes = nodes;
  return createRootedGameTree(board);
}

function expectNoCellCollisions(positions: ReadonlyMap<NodeId, { gx: number; gy: number }>): void {
  const cells = new Set<string>();
  for (const [id, position] of positions) {
    const cell = String(position.gx) + ':' + String(position.gy);
    expect(cells.has(cell), 'duplicate grid cell at ' + cell + ' for ' + id).toBe(false);
    cells.add(cell);
  }
}

describe('filterToExpandedSubtree', () => {
  it('preserves node and child-array identity when no variation edge is pruned', () => {
    const nodes = makeGraph([
      ['root', null, ['main', 'variation']],
      ['main', 'root', ['main-leaf']],
      ['main-leaf', 'main'],
      ['variation', 'root'],
    ]);

    const visible = filterToExpandedSubtree(rootedTree(nodes), () => true);

    expect(visible.rootNodeId).toBe(nodeId('root'));
    expect(visible.nodes[nodeId('root')]).toBe(nodes[nodeId('root')]);
    expect(visible.nodes[nodeId('root')].children).toBe(nodes[nodeId('root')].children);
    expect(visible.nodes[nodeId('main')]).toBe(nodes[nodeId('main')]);
    expect(visible.nodes[nodeId('main-leaf')]).toBe(nodes[nodeId('main-leaf')]);
  });

  it('reveals only selected parent→child edges while preserving each mainline', () => {
    const nodes = makeGraph([
      ['root', null, ['main', 'branch-a', 'branch-b']],
      ['main', 'root', ['main-leaf']],
      ['main-leaf', 'main'],
      ['branch-a', 'root', ['branch-main', 'branch-path', 'branch-hidden']],
      ['branch-main', 'branch-a'],
      ['branch-path', 'branch-a'],
      ['branch-hidden', 'branch-a'],
      ['branch-b', 'root'],
    ]);
    const visible = filterToExpandedSubtree(
      rootedTree(nodes),
      (parentId, childId) =>
        (parentId === nodeId('root') && childId === nodeId('branch-a')) ||
        (parentId === nodeId('branch-a') && childId === nodeId('branch-path')),
    );

    expect(visible.nodes[nodeId('root')].children).toEqual([
      nodeId('main'), nodeId('branch-a'),
    ]);
    expect(visible.nodes[nodeId('branch-a')].children).toEqual([
      nodeId('branch-main'), nodeId('branch-path'),
    ]);
    expect(visible.nodes[nodeId('branch-a')]).toBeDefined();
    expect(visible.nodes[nodeId('branch-hidden')]).toBeUndefined();
    expect(visible.nodes[nodeId('branch-b')]).toBeUndefined();
  });
});

describe('computeLayout', () => {
  it('rejects a missing mainline child instead of allocating a false empty track', () => {
    const nodes = makeGraph([
      ['root', null, ['missing-mainline', 'variation']],
      ['variation', 'root', ['variation-child']],
      ['variation-child', 'variation'],
    ]);

    expect(() => computeLayout(rootedTree(nodes))).toThrow(
      'Game tree node root references missing child missing-mainline',
    );
  });
  it('reuses tracks across disjoint depths and keeps an independent branch local', () => {
    const nodes = makeGraph([
      ['root', null, ['deep', 'independent']],
      ['deep', 'root', ['deep-1']],
      ['deep-1', 'deep', ['deep-2']],
      ['deep-2', 'deep-1', ['deep-main', 'v1', 'v2', 'v3', 'v4', 'v5']],
      ['deep-main', 'deep-2'],
      ['v1', 'deep-2'],
      ['v2', 'deep-2'],
      ['v3', 'deep-2'],
      ['v4', 'deep-2'],
      ['v5', 'deep-2'],
      ['independent', 'root', ['independent-child']],
      ['independent-child', 'independent'],
    ]);

    const full = computeLayout(rootedTree(nodes));
    expect(full.cols).toBe(6);
    expect(full.positions.get(nodeId('v1'))?.gx).toBe(1);
    expect(full.positions.get(nodeId('v5'))?.gx).toBe(5);
    expect(full.positions.get(nodeId('independent'))?.gx).toBe(1);
    expect(full.positions.get(nodeId('independent-child'))?.gx).toBe(1);
    expectNoCellCollisions(full.positions);

    // Removing the deepest variation changes only the occupied tracks that
    // actually belonged to that local fork. The unrelated shallow branch
    // remains at track 1 instead of being renumbered by a global counter.
    const reduced: Record<NodeId, GameNode> = { ...nodes };
    const deepFork = reduced[nodeId('deep-2')];
    reduced[nodeId('deep-2')] = {
      ...deepFork,
      children: deepFork.children.slice(0, -1),
    };
    delete reduced[nodeId('v5')];

    const withoutV5 = computeLayout(rootedTree(reduced));
    expect(withoutV5.cols).toBe(5);
    expect(withoutV5.positions.get(nodeId('independent'))?.gx).toBe(1);
    expect(withoutV5.positions.get(nodeId('independent-child'))?.gx).toBe(1);
    expectNoCellCollisions(withoutV5.positions);
  });

  it('keeps sibling subtrees on distinct tracks where their occupied depths overlap', () => {
    const nodes = makeGraph([
      ['root', null, ['main', 'variation-a', 'variation-b']],
      ['main', 'root', ['main-child']],
      ['main-child', 'main'],
      ['variation-a', 'root', ['a-child']],
      ['a-child', 'variation-a'],
      ['variation-b', 'root', ['b-child']],
      ['b-child', 'variation-b'],
    ]);
    const layout = computeLayout(rootedTree(nodes));
    expect(layout.positions.get(nodeId('main'))?.gx).toBe(0);
    expect(layout.positions.get(nodeId('variation-a'))?.gx).toBe(1);
    expect(layout.positions.get(nodeId('variation-b'))?.gx).toBe(2);
    expect(layout.cols).toBe(3);
    expectNoCellCollisions(layout.positions);
  });
});
