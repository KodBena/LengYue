// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { allocateNodeId } from '../../../src/engine/node-id';
import {
  computeIndexedLayout,
  filterIndexedSubtree,
  indexBoardTree,
  NodeIndexRegistry,
  projectIndexedIdentities,
  restoreIndexedBoardTree,
} from '../../../src/engine/node-id-index-experiment';
import { computeLayout, filterToExpandedSubtree } from '../../../src/engine/tree';
import { createInitialBoard } from '../../../src/store/board-factory';
import type { GameNode, NodeId } from '../../../src/types';

function makeNode(id: NodeId, parent: NodeId | null, children: NodeId[]): GameNode {
  return { id, parent, children, activeChildIndex: 0, properties: {}, move: null };
}

function makeFixture() {
  const board = createInitialBoard();
  const rootId = board.rootNodeId;
  const mainlineId = allocateNodeId('node');
  const variationId = allocateNodeId('node');
  const leafId = allocateNodeId('node');
  board.nodes[rootId]!.children = [mainlineId, variationId];
  board.nodes[mainlineId] = makeNode(mainlineId, rootId, [leafId]);
  board.nodes[variationId] = makeNode(variationId, rootId, []);
  board.nodes[leafId] = makeNode(leafId, mainlineId, []);
  board.games[rootId] = {
    config: { userColor: 'B', engineMaxVisits: 64, engineModel: null },
    currentHeadNodeId: variationId,
  };
  return { board, rootId, variationId };
}

/** Compile-time witness: handles from distinct registries are not substitutable. */
function assertRegistryScopeIsolation(): void {
  const firstScope = Symbol('first');
  const secondScope = Symbol('second');
  const firstRegistry = new NodeIndexRegistry(firstScope);
  const secondRegistry = new NodeIndexRegistry(secondScope);
  const firstIndex = firstRegistry.register(allocateNodeId('node'));
  // @ts-expect-error A NodeIndex is scoped to the unique registry that minted it.
  secondRegistry.requireNodeId(firstIndex);
}
void assertRegistryScopeIsolation;

describe('experimental runtime NodeIndex registry (#746)', () => {
  it('assigns dense indices and round-trips identities across boards', () => {
    const scope = Symbol('test');
    const registry = new NodeIndexRegistry(scope);
    const first = allocateNodeId('root');
    const second = allocateNodeId('root');
    const move = allocateNodeId('node');
    const firstIndex = registry.register(first);
    const secondIndex = registry.register(second);
    const moveIndex = registry.register(move);
    expect([firstIndex, secondIndex, moveIndex]).toEqual([0, 1, 2]);
    expect(registry.size).toBe(3);
    expect(registry.requireNodeId(secondIndex)).toBe(second);
  });

  it('returns the original index when an identity is registered repeatedly', () => {
    const scope = Symbol('repeat');
    const registry = new NodeIndexRegistry(scope);
    const nodeId = allocateNodeId('node');
    expect(registry.register(nodeId)).toBe(registry.register(nodeId));
    expect(registry.size).toBe(1);
  });

  it('refuses identities and indices outside its namespace', () => {
    const scope = Symbol('invalid');
    const registry = new NodeIndexRegistry(scope);
    const registered = allocateNodeId('node');
    const unregistered = allocateNodeId('node');
    const index = registry.register(registered);
    expect(() => registry.requireIndex(unregistered)).toThrow(/not registered/u);
    // Negative/NaN values are malformed external numeric handles.
    expect(() => registry.requireNodeId(-1 as never)).toThrow(/non-negative safe integer/u);
    expect(() => registry.requireNodeId(Number.NaN as never)).toThrow(/non-negative safe integer/u);
    expect(registry.requireNodeId(index)).toBe(registered);
  });

  it('rejects a node table key that disagrees with GameNode.id', () => {
    const { board, rootId } = makeFixture();
    const wrongKey = allocateNodeId('node');
    const malformedNodes: Record<NodeId, GameNode> = {
      [wrongKey]: board.nodes[rootId]!,
    };
    const malformedBoard = { ...board, nodes: malformedNodes };
    expect(() => indexBoardTree(malformedBoard)).toThrow(/node table key/u);
  });

  it('keeps dense indices scoped to their owning registry', () => {
    const firstScope = Symbol('first');
    const secondScope = Symbol('second');
    const firstRegistry = new NodeIndexRegistry(firstScope);
    const secondRegistry = new NodeIndexRegistry(secondScope);
    const first = allocateNodeId('node');
    const second = allocateNodeId('node');
    const firstIndex = firstRegistry.register(first);
    const secondIndex = secondRegistry.register(second);

    // Numeric values overlap, but their unique compile-time scopes do not.
    expect(firstIndex).toBe(secondIndex);
    expect(firstRegistry.requireNodeId(firstIndex)).toBe(first);
    expect(secondRegistry.requireNodeId(secondIndex)).toBe(second);
  });

  it('preserves graph, game-session identity, layout and persistence boundaries', () => {
    const { board, rootId, variationId } = makeFixture();
    const indexed = indexBoardTree(board);
    const rootIndex = indexed.registry.requireIndex(rootId);
    const variationIndex = indexed.registry.requireIndex(variationId);
    const stringFiltered = filterToExpandedSubtree(
      board.nodes,
      (parent, child) => parent === rootId && child === variationId,
      rootId,
    );
    const indexedFiltered = filterIndexedSubtree(
      indexed.nodes,
      (parent, child) => parent === rootIndex && child === variationIndex,
      rootIndex,
    );
    const stringLayout = computeLayout(stringFiltered, rootId);
    const indexedLayout = computeIndexedLayout(indexedFiltered, rootIndex);
    const projection = projectIndexedIdentities(indexed, indexedFiltered, indexedLayout);
    const stringEdgeCount = [...stringLayout.positions.keys()].reduce(
      (count, nodeId) => count + board.nodes[nodeId]!.children
        .filter(childId => stringLayout.positions.has(childId)).length,
      0,
    );

    expect(indexedLayout.cols).toBe(stringLayout.cols);
    expect(indexedLayout.rows).toBe(stringLayout.rows);
    expect(projection.visibleNodeCount).toBe(stringLayout.positions.size);
    expect(projection.visibleEdgeCount).toBe(stringEdgeCount);
    for (const [nodeId, position] of stringLayout.positions) {
      expect(indexedLayout.positions[indexed.registry.requireIndex(nodeId)]).toEqual(position);
    }

    const restored = restoreIndexedBoardTree(indexed);
    expect(restored.rootNodeId).toBe(board.rootNodeId);
    expect(restored.currentNodeId).toBe(board.currentNodeId);
    expect(restored.nodes).toEqual(board.nodes);
    expect(restored.games).toEqual(board.games);
  });
});
