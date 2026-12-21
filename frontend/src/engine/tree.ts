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
 * A subtree positioned relative to its own root. Occupancy is exact rather
 * than a max-depth contour: a depth may have holes, and those holes are
 * available to an unrelated sibling subtree.
 */
interface RelativeChildLayout {
  readonly layout: RelativeSubtreeLayout;
  readonly trackOffset: number;
}

interface RelativeSubtreeLayout {
  readonly nodeId: NodeId;
  readonly children: RelativeChildLayout[];
  readonly occupiedTracksByDepth: Map<number, Set<number>>;
}

/**
 * Returns the first positive horizontal offset whose translated occupied
 * cells do not intersect any track already allocated at the same depth.
 */
function firstAvailableOffset(
  child: RelativeSubtreeLayout,
  occupiedTracksByDepth: ReadonlyMap<number, ReadonlySet<number>>,
): number {
  for (let offset = 1; ; offset++) {
    let collides = false;
    for (const [depth, childTracks] of child.occupiedTracksByDepth) {
      const occupied = occupiedTracksByDepth.get(depth + 1);
      if (!occupied) continue;
      for (const track of childTracks) {
        if (occupied.has(track + offset)) {
          collides = true;
          break;
        }
      }
      if (collides) break;
    }
    if (!collides) return offset;
  }
}

function buildRelativeLayout(
  nodes: Record<NodeId, GameNode>,
  nodeId: NodeId,
): RelativeSubtreeLayout | null {
  const node = nodes[nodeId];
  if (!node) return null;

  const occupiedTracksByDepth = new Map<number, Set<number>>([
    [0, new Set([0])],
  ]);
  const children: RelativeChildLayout[] = [];

  for (let index = 0; index < node.children.length; index++) {
    const childLayout = buildRelativeLayout(nodes, node.children[index]);
    if (!childLayout) continue;

    // The mainline child continues in its parent's track. Each variation
    // starts to the right, but may reuse a track that is free at every depth
    // its subtree actually occupies.
    const trackOffset = index === 0
      ? 0
      : firstAvailableOffset(childLayout, occupiedTracksByDepth);
    children.push({ layout: childLayout, trackOffset });

    for (const [depth, childTracks] of childLayout.occupiedTracksByDepth) {
      const parentDepth = depth + 1;
      let occupied = occupiedTracksByDepth.get(parentDepth);
      if (!occupied) {
        occupied = new Set<number>();
        occupiedTracksByDepth.set(parentDepth, occupied);
      }
      for (const track of childTracks) occupied.add(track + trackOffset);
    }
  }

  return { nodeId, children, occupiedTracksByDepth };
}

/**
 * Standard grid layout. Each variation subtree receives the first track
 * offset that is collision-free against its siblings at every shared depth.
 * The relative allocation tree is built bottom-up, then materialised once
 * top-down; no DFS-global counter can strand tracks or move an unrelated
 * branch merely because another subtree has more variation edges.
 */
export function computeLayout(
  nodes: Record<NodeId, GameNode>,
  rootId: NodeId,
): LayoutResult {
  const relative = buildRelativeLayout(nodes, rootId);
  if (!relative) return { positions: new Map(), cols: 1, rows: 1 };

  const positions = new Map<NodeId, NodePosition>();
  let maxTrack = 0;
  let maxDepth = 0;

  function materialize(layout: RelativeSubtreeLayout, track: number, depth: number): void {
    positions.set(layout.nodeId, { gx: track, gy: depth });
    if (track > maxTrack) maxTrack = track;
    if (depth > maxDepth) maxDepth = depth;
    for (const child of layout.children) {
      materialize(child.layout, track + child.trackOffset, depth + 1);
    }
  }

  materialize(relative, 0, 0);
  return { positions, cols: maxTrack + 1, rows: maxDepth + 1 };
}
