import { describe, expect, it } from 'vitest';
import {
  createRootedGameTree,
  type GameNode,
  type NodeId,
} from '../../../src/types';
import { computeLayout } from '../../../src/engine/tree';

function nodeId(value: string): NodeId {
  return value as NodeId;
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
    const rootId = nodeId('root');
    const nodes = { [rootId]: node(rootId) };

    const tree = createRootedGameTree(rootId, nodes);

    expect(tree.rootNodeId).toBe(rootId);
    expect(tree.nodes).toBe(nodes);
    expect(Object.isFrozen(tree)).toBe(true);
  });

  it('refuses a root identity absent from the node table', () => {
    const rootId = nodeId('missing');
    expect(() => createRootedGameTree(rootId, {})).toThrowError(
      expect.objectContaining({ name: 'RootedGameTreeContractError', code: 'missing-root' }),
    );
  });

  it('refuses a table entry whose node identity does not match the root key', () => {
    const rootId = nodeId('root');
    const nodes = { [rootId]: node(nodeId('other')) };

    expect(() => createRootedGameTree(rootId, nodes)).toThrowError(
      expect.objectContaining({ name: 'RootedGameTreeContractError', code: 'root-id-mismatch' }),
    );
  });

  it('refuses a designated root that has a parent', () => {
    const rootId = nodeId('root');
    const nodes = { [rootId]: node(rootId, nodeId('parent')) };

    expect(() => createRootedGameTree(rootId, nodes)).toThrowError(
      expect.objectContaining({ name: 'RootedGameTreeContractError', code: 'root-has-parent' }),
    );
  });

  it('constructs and lays out a rooted graph without enumerating the node table', () => {
    const rootId = nodeId('root');
    const root = node(rootId);
    const nodes = new Proxy(
      { [rootId]: root } as Record<NodeId, GameNode>,
      {
        ownKeys: () => {
          throw new Error('root lookup must not enumerate the node table');
        },
      },
    );

    const tree = createRootedGameTree(rootId, nodes);
    const layout = computeLayout(tree);

    expect(layout.positions.get(rootId)).toEqual({ gx: 0, gy: 0 });
  });
});
