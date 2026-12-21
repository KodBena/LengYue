/**
 * src/engine/tree.ts
 * Grid-based tree layout logic and tree graph transformations.
 */

import type { GameNode, NodeId } from '../types';

export interface NodePosition {
  gx: number; 
  gy: number; 
  //
  // NOTE ON AXIS CONVENTION
  // These names are intentionally abstract. The *renderer* (TreeWidget) decides
  // which screen axis each maps to via its `orientation` prop:
  //   'vertical'   → gx = screen-x (columns), gy = screen-y (rows, downward)
  //   'horizontal' → gx = screen-y (rows),    gy = screen-x (columns, rightward)
  // Layout algorithms must not encode any assumption about screen orientation.
}

// Branded-type signature discipline (Commit 5a-extension): the positions
// Map's key type was `string`, which forced the consumer (TreeWidget) into
// type errors when indexing `props.nodes` (Record<NodeId, GameNode>) with
// the Map's keys. Tightening the key type to NodeId here propagates honesty
// to the consumer with no consumer-side change required.
export interface LayoutResult {
  positions: Map<NodeId, NodePosition>;
  cols: number; // Total tracks occupied (gx dimension)
  rows: number; // Total depth occupied  (gy dimension)
}

/**
 * Produces the visible node graph. The first child (index 0) is the
 * always-visible mainline; every later child is an independently visible
 * variation edge keyed by both its parent and child identities.
 */
export function filterToExpandedSubtree(
  nodes: Record<NodeId, GameNode>,
  isBranchRevealed: (parentId: NodeId, childId: NodeId) => boolean,
  rootId: NodeId,
): Record<NodeId, GameNode> {
  const result: Record<NodeId, GameNode> = {};

  function visit(nodeId: NodeId): void {
    const node = nodes[nodeId];
    if (!node) return;

    const visibleChildren = node.children.filter(
      (childId, index) => index === 0 || isBranchRevealed(nodeId, childId),
    );
    result[nodeId] = visibleChildren.length === node.children.length
      ? node
      : { ...node, children: visibleChildren };

    for (const childId of visibleChildren) visit(childId);
  }

  visit(rootId);
  return result;
}
/**
 * Standard grid layout algorithm.
 * gy = depth from root (primary axis)
 * gx = branch track (secondary axis)
 */
export function computeLayout(
  nodes: Record<NodeId, GameNode>,
  rootId: NodeId,
): LayoutResult {
  const positions = new Map<NodeId, NodePosition>();
  let maxTrack = 0;
  let maxDepth = 0;

  function assign(nodeId: NodeId, track: number, depth: number): void {
    const node = nodes[nodeId];
    if (!node) return;

    positions.set(nodeId, { gx: track, gy: depth });
    if (depth > maxDepth) maxDepth = depth;

    for (let i = 0; i < node.children.length; i++) {
      if (i === 0) {
        assign(node.children[i], track, depth + 1);
      } else {
        maxTrack++;
        assign(node.children[i], maxTrack, depth + 1);
      }
    }
  }

  assign(rootId, 0, 0);

  return {
    positions,
    cols: maxTrack + 1,
    rows: maxDepth + 1,
  };
}
