/**
 * tests/integration/useTreeExpansion.test.ts
 *
 * Behavioural contract for game-tree branch visibility. This composable owns
 * only refs and pure graph operations; it registers no Vue lifecycle hooks or
 * watchers, so direct construction is hermetic in this integration test.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import type { GameNode, NodeId } from '../../src/types';
import { getPath } from '../../src/engine/navigator';
import { useTreeExpansion } from '../../src/composables/forest/useTreeExpansion';

function nodeId(value: string): NodeId {
  return value as NodeId; // Fixture factory stands in for engine-minted NodeId values.
}

function makeNode(
  id: string,
  parent: string | null,
  children: readonly string[] = [],
): GameNode {
  return {
    id: nodeId(id),
    parent: parent === null ? null : nodeId(parent),
    children: children.map(nodeId),
    activeChildIndex: 0,
    properties: {},
    move: null,
  };
}

function makeNodes(): Record<NodeId, GameNode> {
  const nodes: Record<NodeId, GameNode> = {};
  const all = [
    makeNode('root', null, ['main', 'branch-a', 'branch-b']),
    makeNode('main', 'root', ['main-leaf']),
    makeNode('main-leaf', 'main'),
    makeNode('branch-a', 'root', ['branch-main', 'branch-path', 'branch-other']),
    makeNode('branch-main', 'branch-a'),
    makeNode('branch-path', 'branch-a', ['path-leaf']),
    makeNode('path-leaf', 'branch-path'),
    makeNode('branch-other', 'branch-a'),
    makeNode('branch-b', 'root'),
  ];
  for (const item of all) nodes[item.id] = item;
  return nodes;
}

describe('useTreeExpansion', () => {
  it('reveals only the non-mainline edges on the current path', () => {
    const nodes = makeNodes();
    const expansion = useTreeExpansion();

    expansion.ensureVisible(nodes, nodeId('path-leaf'));

    expect(expansion.isBranchRevealed(nodeId('root'), nodeId('branch-a'))).toBe(true);
    expect(expansion.isBranchRevealed(nodeId('root'), nodeId('branch-b'))).toBe(false);
    expect(expansion.isBranchRevealed(nodeId('branch-a'), nodeId('branch-path'))).toBe(true);
    expect(expansion.isBranchRevealed(nodeId('branch-a'), nodeId('branch-other'))).toBe(false);
    expect(expansion.isBranchExpanded(nodes, nodeId('root'))).toBe(false);
    expect(expansion.isBranchExpanded(nodes, nodeId('branch-a'))).toBe(false);

    const beforeRepeatedRootEdges = expansion.expandedBranches.value.get(nodeId('root'));
    const beforeRepeatedForkEdges = expansion.expandedBranches.value.get(nodeId('branch-a'));
    expansion.ensureVisible(nodes, nodeId('path-leaf'));
    expect(expansion.expandedBranches.value.get(nodeId('root'))).toBe(beforeRepeatedRootEdges);
    expect(expansion.expandedBranches.value.get(nodeId('branch-a'))).toBe(beforeRepeatedForkEdges);
  });

  it('keeps cursor reveal edge-local while the explicit toggle remains branch-point-wide', () => {
    const nodes = makeNodes();
    const expansion = useTreeExpansion();
    expansion.ensureVisible(nodes, nodeId('path-leaf'));

    // A partly open fork is completed by the explicit user toggle.
    const expanded = expansion.toggle(
      nodes,
      nodeId('branch-a'),
      getPath(nodes, nodeId('path-leaf')),
    );
    expect(expanded).toEqual({ kind: 'expanded' });
    expect(expansion.isBranchExpanded(nodes, nodeId('branch-a'))).toBe(true);
    expect(expansion.isBranchRevealed(nodeId('branch-a'), nodeId('branch-path'))).toBe(true);
    expect(expansion.isBranchRevealed(nodeId('branch-a'), nodeId('branch-other'))).toBe(true);

    const collapsed = expansion.toggle(
      nodes,
      nodeId('branch-a'),
      getPath(nodes, nodeId('path-leaf')),
    );
    expect(collapsed).toEqual({
      kind: 'collapsed',
      cursor: { kind: 'relocated-to-fork', nodeId: nodeId('branch-a') },
    });
    expect(expansion.isBranchExpanded(nodes, nodeId('branch-a'))).toBe(false);
    expect(expansion.isBranchRevealed(nodeId('branch-a'), nodeId('branch-path'))).toBe(false);
    expect(expansion.isBranchRevealed(nodeId('branch-a'), nodeId('branch-other'))).toBe(false);

    // Re-entering the current path restores only its required edge.
    expansion.ensureVisible(nodes, nodeId('path-leaf'));
    expect(expansion.isBranchRevealed(nodeId('branch-a'), nodeId('branch-path'))).toBe(true);
    expect(expansion.isBranchRevealed(nodeId('branch-a'), nodeId('branch-other'))).toBe(false);
  });

  it('preserves a cursor whose path leaves the collapsed fork through its mainline child', () => {
    const nodes = makeNodes();
    const expansion = useTreeExpansion();

    const expanded = expansion.toggle(
      nodes,
      nodeId('branch-a'),
      getPath(nodes, nodeId('branch-main')),
    );
    expect(expanded).toEqual({ kind: 'expanded' });

    const collapsed = expansion.toggle(
      nodes,
      nodeId('branch-a'),
      getPath(nodes, nodeId('branch-main')),
    );
    expect(collapsed).toEqual({
      kind: 'collapsed',
      cursor: { kind: 'preserved' },
    });
    expect(expansion.isBranchExpanded(nodes, nodeId('branch-a'))).toBe(false);
  });

  it('preserves a cursor whose path is outside the collapsed fork', () => {
    const nodes = makeNodes();
    const expansion = useTreeExpansion();
    const currentPath = getPath(nodes, nodeId('main-leaf'));

    expect(expansion.toggle(nodes, nodeId('branch-a'), currentPath)).toEqual({
      kind: 'expanded',
    });
    expect(expansion.toggle(nodes, nodeId('branch-a'), currentPath)).toEqual({
      kind: 'collapsed',
      cursor: { kind: 'preserved' },
    });
    expect(expansion.isBranchExpanded(nodes, nodeId('branch-a'))).toBe(false);
  });

  it('preserves a cursor positioned on the fork being collapsed', () => {
    const nodes = makeNodes();
    const expansion = useTreeExpansion();
    const currentPath = getPath(nodes, nodeId('branch-a'));

    expect(expansion.toggle(nodes, nodeId('branch-a'), currentPath)).toEqual({
      kind: 'expanded',
    });
    expect(expansion.toggle(nodes, nodeId('branch-a'), currentPath)).toEqual({
      kind: 'collapsed',
      cursor: { kind: 'preserved' },
    });
    expect(expansion.isBranchExpanded(nodes, nodeId('branch-a'))).toBe(false);
  });

  it('reports a typed no-op when the target is not a fork', () => {
    const nodes = makeNodes();
    const expansion = useTreeExpansion();

    expect(expansion.toggle(nodes, nodeId('main'), null)).toEqual({
      kind: 'no-op',
      reason: 'not-a-fork',
    });
  });

  it('rebuilds only the toggled fork set from its current graph children', () => {
    const nodes = makeNodes();
    const expansion = useTreeExpansion();
    expansion.toggle(nodes, nodeId('branch-a'), null);

    const replacementNode = makeNode('branch-new', 'branch-a');
    const changedNodes: Record<NodeId, GameNode> = {
      ...nodes,
      [nodeId('branch-a')]: {
        ...nodes[nodeId('branch-a')],
        children: [nodeId('branch-main'), nodeId('branch-path'), nodeId('branch-new')],
      },
      [replacementNode.id]: replacementNode,
    };

    // The old branch-other edge is no longer in the graph. The aggregate
    // expand action must retain current children and discard that stale id.
    expansion.toggle(changedNodes, nodeId('branch-a'), null);
    expect(expansion.isBranchRevealed(nodeId('branch-a'), nodeId('branch-path'))).toBe(true);
    expect(expansion.isBranchRevealed(nodeId('branch-a'), nodeId('branch-new'))).toBe(true);
    expect(expansion.isBranchRevealed(nodeId('branch-a'), nodeId('branch-other'))).toBe(false);
  });

  it('keeps delimiter-bearing parent and child identities structurally separate', () => {
    const nodes: Record<NodeId, GameNode> = {};
    const all = [
      makeNode('root', null, ['main', 'a:b', 'a']),
      makeNode('main', 'root'),
      makeNode('a:b', 'root', ['a:b-main', 'c']),
      makeNode('a:b-main', 'a:b'),
      makeNode('c', 'a:b'),
      makeNode('a', 'root', ['a-main', 'b:c']),
      makeNode('a-main', 'a'),
      makeNode('b:c', 'a'),
    ];
    for (const item of all) nodes[item.id] = item;

    const expansion = useTreeExpansion();
    expansion.toggle(nodes, nodeId('a:b'), null);

    expect(expansion.isBranchRevealed(nodeId('a:b'), nodeId('c'))).toBe(true);
    expect(expansion.isBranchRevealed(nodeId('a'), nodeId('b:c'))).toBe(false);
    expect(expansion.isBranchExpanded(nodes, nodeId('a:b'))).toBe(true);
    expect(expansion.isBranchExpanded(nodes, nodeId('a'))).toBe(false);

    expansion.toggle(nodes, nodeId('a'), null);
    expect(expansion.isBranchRevealed(nodeId('a'), nodeId('b:c'))).toBe(true);
  });
});
