/**
 * tests/unit/engine/tree-navigation.test.ts
 *
 * Tier-1 contract tests for the domain-neutral LCA traversal. A small
 * non-Go tree and delta model proves the algorithm depends only on
 * its declared tree and delta ports.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it, vi } from 'vitest';
import {
  navigateToInTree,
  type DeltaApplier,
  type TreeNavigationPort,
} from '../../../src/engine/tree-navigation';

interface ExampleDelta {
  readonly value: string;
}

interface ExampleNode {
  readonly id: string;
  readonly parent: string | null;
  readonly children: string[];
  activeChildIndex: number;
  readonly delta: ExampleDelta | null;
}

interface ExampleState {
  readonly nodes: Record<string, ExampleNode>;
  currentNodeId: string;
  readonly applied: string[];
  readonly lastVisited: Map<string, string>;
}

function makeNode(
  id: string,
  parent: string | null,
  delta: string | null,
  children: string[] = [],
): ExampleNode {
  return {
    id,
    parent,
    children,
    activeChildIndex: 0,
    delta: delta === null ? null : { value: delta },
  };
}

function makeState(): ExampleState {
  const root = makeNode('root', null, null, ['a', 'b']);
  const a = makeNode('a', 'root', 'a', ['a1']);
  const a1 = makeNode('a1', 'a', 'a1');
  const b = makeNode('b', 'root', 'b', ['b1']);
  const b1 = makeNode('b1', 'b', 'b1');
  return {
    nodes: { root, a, a1, b, b1 },
    currentNodeId: 'a1',
    applied: ['a', 'a1'],
    lastVisited: new Map(),
  };
}

const treePort: TreeNavigationPort<ExampleState, string, ExampleNode, ExampleDelta> = {
  currentNodeId: state => state.currentNodeId,
  pathTo(state, targetId) {
    const path: string[] = [];
    let current: string | null = targetId;
    while (current !== null) {
      path.unshift(current);
      current = state.nodes[current].parent;
    }
    return path;
  },
  nodeAt: (state, nodeId) => state.nodes[nodeId],
  parentId: node => node.parent,
  childIds: node => node.children,
  deltaFor: node => node.delta,
  setActiveChildIndex: (node, index) => { node.activeChildIndex = index; },
  setCurrentNodeId: (state, nodeId) => { state.currentNodeId = nodeId; },
  rememberDescendant: (state, ancestorId, targetId) => {
    state.lastVisited.set(ancestorId, targetId);
  },
};

const deltaApplier: DeltaApplier<ExampleState, ExampleNode, ExampleDelta, undefined> = {
  undo(state, delta) {
    expect(state.applied.pop()).toBe(delta.value);
  },
  prepare: () => undefined,
  redo(state, delta) {
    state.applied.push(delta.value);
  },
};

describe('navigateToInTree', () => {
  it('undoes to the LCA, replays the target branch, and writes branch memory', () => {
    const state = makeState();

    navigateToInTree(state, 'b1', treePort, deltaApplier);

    expect(state.applied).toEqual(['b', 'b1']);
    expect(state.currentNodeId).toBe('b1');
    expect(state.nodes.root.activeChildIndex).toBe(1);
    expect(state.nodes.b.activeChildIndex).toBe(0);
    expect(state.lastVisited).toEqual(new Map([
      ['root', 'b1'],
      ['b', 'b1'],
      ['b1', 'b1'],
    ]));
  });

  it('does no work when the target is already current', () => {
    const state = makeState();
    const prepare = vi.fn(() => undefined);
    const applier: DeltaApplier<ExampleState, ExampleNode, ExampleDelta, undefined> = {
      ...deltaApplier,
      prepare,
    };

    navigateToInTree(state, 'a1', treePort, applier);

    expect(prepare).not.toHaveBeenCalled();
    expect(state.applied).toEqual(['a', 'a1']);
    expect(state.lastVisited.size).toBe(0);
  });
});
