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
import { treeBranchKey, useTreeExpansion } from '../../src/composables/forest/useTreeExpansion';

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

    const beforeRepeatedEnsure = expansion.expandedBranches.value;
    expansion.ensureVisible(nodes, nodeId('path-leaf'));
    expect(expansion.expandedBranches.value).toBe(beforeRepeatedEnsure);
  });

  it('keeps cursor reveal edge-local while the explicit toggle remains branch-point-wide', () => {
    const nodes = makeNodes();
    const expansion = useTreeExpansion();
    expansion.ensureVisible(nodes, nodeId('path-leaf'));

    // A partly open fork is completed by the explicit user toggle.
    expansion.toggle(nodes, nodeId('branch-a'));
    expect(expansion.isBranchExpanded(nodes, nodeId('branch-a'))).toBe(true);
    expect(expansion.isBranchRevealed(nodeId('branch-a'), nodeId('branch-path'))).toBe(true);
    expect(expansion.isBranchRevealed(nodeId('branch-a'), nodeId('branch-other'))).toBe(true);

    expansion.toggle(nodes, nodeId('branch-a'));
    expect(expansion.isBranchExpanded(nodes, nodeId('branch-a'))).toBe(false);
    expect(expansion.isBranchRevealed(nodeId('branch-a'), nodeId('branch-path'))).toBe(false);
    expect(expansion.isBranchRevealed(nodeId('branch-a'), nodeId('branch-other'))).toBe(false);

    // Re-entering the current path restores only its required edge.
    expansion.ensureVisible(nodes, nodeId('path-leaf'));
    expect(expansion.isBranchRevealed(nodeId('branch-a'), nodeId('branch-path'))).toBe(true);
    expect(expansion.isBranchRevealed(nodeId('branch-a'), nodeId('branch-other'))).toBe(false);
  });

  it('uses an injective key for arbitrary NodeId string contents', () => {
    const left = treeBranchKey(nodeId('a:b'), nodeId('c'));
    const right = treeBranchKey(nodeId('a'), nodeId('b:c'));
    expect(left).not.toBe(right);
  });
});
