/**
 * src/engine/tree.ts
 * Grid-based tree layout logic and tree graph transformations.
 *
 * License: Public Domain (The Unlicense)
 */

import { missingRootContractError } from '../types/game';
import type { NodeId, RootedGameTree } from '../types';
import type { Brand } from '../types/ids';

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
// type errors when indexing `props.tree.nodes` (GameNodeMap) with
// the Map's keys. Tightening the key type to NodeId here propagates honesty
// to the consumer with no consumer-side change required.
export interface LayoutResult {
  positions: Map<NodeId, NodePosition>;
  cols: number; // Total tracks occupied (gx dimension)
  rows: number; // Total depth occupied  (gy dimension)
}

/**
 * The layout algorithm's complete node input. Game-node metadata (cursor
 * memory, SGF properties, move and annotations) is deliberately absent.
 */
interface LayoutNode {
  readonly children: readonly NodeId[];
}

type LayoutNodeMap = Readonly<Record<NodeId, LayoutNode>>;

const rootedLayoutGraphBrand: unique symbol = Symbol('RootedLayoutGraph');

/**
 * A validated root identity paired with only the structural graph consumed
 * by filtering and layout. The private brand prevents arbitrary node maps
 * from entering the layout algorithm.
 */
export interface RootedLayoutGraph {
  readonly [rootedLayoutGraphBrand]: true;
  readonly rootNodeId: NodeId;
  readonly nodes: LayoutNodeMap;
}

function makeRootedLayoutGraph(
  rootNodeId: NodeId,
  nodes: LayoutNodeMap,
): RootedLayoutGraph {
  if (!nodes[rootNodeId]) {
    throw missingRootContractError(rootNodeId);
  }
  return Object.freeze({
    [rootedLayoutGraphBrand]: true as const,
    rootNodeId,
    nodes,
  });
}

/**
 * Give a previously validated game graph its structural layout view without
 * copying or enumerating node records. The narrower type makes unrelated
 * metadata unavailable to the derived computation.
 */
export function rootedLayoutGraphOf(tree: RootedGameTree): RootedLayoutGraph {
  return makeRootedLayoutGraph(tree.rootNodeId, tree.nodes);
}

/**
 * Produces the visible node graph. The first child (index 0) is the
 * always-visible mainline; every later child is an independently visible
 * variation edge keyed by both its parent and child identities.
 */
export function filterToExpandedSubtree(
  tree: RootedGameTree,
  isBranchRevealed: (parentId: NodeId, childId: NodeId) => boolean,
): RootedLayoutGraph {
  const { nodes, rootNodeId } = tree;
  const result: Record<NodeId, LayoutNode> = {};

  function visit(nodeId: NodeId): void {
    const node = nodes[nodeId];
    if (!node) return;

    const children = node.children;
    // Mainline-only nodes need no predicate checks or child-array allocation.
    if (children.length <= 1) {
      result[nodeId] = node;
      for (const childId of children) visit(childId);
      return;
    }

    // Preserve the original child array when every variation edge is visible.
    // Allocate a pruned array only when the first hidden edge is encountered;
    // this avoids one filter result per node on long mainline paths.
    let visibleChildren: NodeId[] | null = null;
    for (let index = 1; index < children.length; index++) {
      const childId = children[index];
      if (isBranchRevealed(nodeId, childId)) {
        visibleChildren?.push(childId);
      } else if (visibleChildren === null) {
        visibleChildren = children.slice(0, index);
      }
    }

    const childrenToVisit = visibleChildren ?? children;
    // Do not spread the reactive GameNode: that would read unrelated
    // metadata and subscribe this derived effect to cursor-only changes.
    result[nodeId] = visibleChildren === null
      ? node
      : { children: visibleChildren };

    for (const childId of childrenToVisit) visit(childId);
  }

  visit(rootNodeId);
  return makeRootedLayoutGraph(rootNodeId, result);
}
/**
 * A persistent per-depth occupancy profile. Each level contains the exact
 * occupied tracks at that depth; the linked tail lets a single-child
 * mainline share its unchanged deeper profile instead of copying it.
 */
interface TrackProfile {
  readonly tracks: ReadonlySet<number>;
  readonly next: TrackProfile | null;
}

interface RelativeChildLayout {
  readonly layout: RelativeSubtreeLayout;
  readonly trackOffset: number;
}

interface RelativeSubtreeLayout {
  readonly nodeId: NodeId;
  readonly children: readonly RelativeChildLayout[];
  /** Occupied tracks by depth relative to this subtree's root. */
  readonly occupancy: TrackProfile;
}

const GRID_LAYOUT_POLICY = 'grid-track-profile-v1' as const;

/**
 * Complete semantic input to one relative-subtree derivation:
 * - the node identity;
 * - the immutable ordered direct-edge collection;
 * - the ordered child relative-layout results and their track offsets.
 */
interface RelativeSubtreeLayoutInput {
  readonly nodeId: NodeId;
  readonly sourceChildren: readonly NodeId[];
  readonly childResults: readonly RelativeChildLayout[];
}

/**
 * Opaque composite key for a relative layout derivation. Its legs are the
 * complete typed dependency set declared by RelativeSubtreeLayoutInput plus
 * the layout policy. Consumers cannot construct one outside the sole mint.
 */
type RelativeSubtreeLayoutKey = Brand<
  RelativeSubtreeLayoutInput & { readonly policy: typeof GRID_LAYOUT_POLICY },
  'RelativeSubtreeLayoutKey'
>;

/** Sole mint for the complete relative-layout key. */
function createRelativeSubtreeLayoutKey(
  input: RelativeSubtreeLayoutInput,
): RelativeSubtreeLayoutKey {
  // The assertion introduces only the phantom brand; every runtime key leg
  // is supplied here, at the single audited construction site.
  return { ...input, policy: GRID_LAYOUT_POLICY } as RelativeSubtreeLayoutKey;
}

interface RelativeSubtreeLayoutCacheEntry {
  readonly key: RelativeSubtreeLayoutKey;
  readonly layout: RelativeSubtreeLayout;
}

/**
 * Per-owner cache for the grid algorithm. The root identity scopes the cache;
 * each entry is reusable only when its immutable direct-edge array and every
 * recursively derived child-layout identity still match.
 *
 * The cache is deliberately instance-owned (normally by useTreeLayout), not
 * process-global. It retains one current relative derivation per visited
 * NodeId for the owner's rooted-graph lifetime.
 */
const gridLayoutReuseEntries = new WeakMap<
  GridTreeLayoutReuseCache,
  Map<NodeId, RelativeSubtreeLayoutCacheEntry>
>();

export class GridTreeLayoutReuseCache {
  readonly rootNodeId: NodeId;

  constructor(tree: RootedLayoutGraph) {
    this.rootNodeId = tree.rootNodeId;
    gridLayoutReuseEntries.set(this, new Map());
  }

  /**
   * Opaque identity witness for deterministic reuse tests. The cached layout
   * object and its mutable implementation details are not exposed.
   */
  relativeLayoutIdentity(nodeId: NodeId): object | undefined {
    return gridLayoutReuseEntries.get(this)?.get(nodeId)?.layout;
  }
}

function entriesForGridLayoutReuse(
  cache: GridTreeLayoutReuseCache,
): Map<NodeId, RelativeSubtreeLayoutCacheEntry> {
  const entries = gridLayoutReuseEntries.get(cache);
  if (!entries) {
    throw new Error('Grid tree layout reuse cache was not constructed by its owner.');
  }
  return entries;
}

/**
 * The single-node profile is immutable and shared across all leaves. Parent
 * profiles never mutate a child's track sets; merges always allocate their
 * own destination set.
 */
const SINGLE_TRACK_SET: ReadonlySet<number> = new Set([0]);
const SINGLE_NODE_PROFILE: TrackProfile = {
  tracks: SINGLE_TRACK_SET,
  next: null,
};
const EMPTY_RELATIVE_CHILDREN: readonly RelativeChildLayout[] = [];

/** Returns true when the translated child profile intersects occupied cells. */
function profilesOverlap(
  child: TrackProfile,
  occupied: TrackProfile | null,
  offset: number,
): boolean {
  let childLevel: TrackProfile | null = child;
  let occupiedLevel = occupied;
  while (childLevel && occupiedLevel) {
    for (const track of childLevel.tracks) {
      if (occupiedLevel.tracks.has(track + offset)) return true;
    }
    childLevel = childLevel.next;
    occupiedLevel = occupiedLevel.next;
  }
  return false;
}

/**
 * Returns the first positive horizontal offset whose translated occupied
 * cells do not intersect any track already allocated at the same depth.
 */
function firstAvailableOffset(
  child: TrackProfile,
  occupied: TrackProfile | null,
): number {
  for (let offset = 1; ; offset++) {
    if (!profilesOverlap(child, occupied, offset)) return offset;
  }
}

/**
 * Union an incoming profile, translated by offset, with an existing one.
 * The recursion stops as soon as the incoming subtree has no deeper cells;
 * the untouched existing tail is shared by reference.
 */
function mergeProfiles(
  existing: TrackProfile | null,
  incoming: TrackProfile | null,
  offset: number,
): TrackProfile | null {
  if (!incoming) return existing;

  const tracks = new Set(existing?.tracks ?? []);
  for (const track of incoming.tracks) tracks.add(track + offset);
  return {
    tracks,
    next: mergeProfiles(existing?.next ?? null, incoming.next, offset),
  };
}


function rememberGridRelativeLayout(
  cacheEntries: Map<NodeId, RelativeSubtreeLayoutCacheEntry> | undefined,
  nodeId: NodeId,
  sourceChildren: readonly NodeId[],
  layout: RelativeSubtreeLayout,
): RelativeSubtreeLayout {
  if (cacheEntries) {
    const input: RelativeSubtreeLayoutInput = {
      nodeId,
      sourceChildren,
      childResults: layout.children,
    };
    cacheEntries.set(nodeId, {
      key: createRelativeSubtreeLayoutKey(input),
      layout,
    });
  }
  return layout;
}

function buildRelativeLayoutFromChildResults(
  nodeId: NodeId,
  sourceChildren: readonly NodeId[],
  childResults: readonly RelativeSubtreeLayout[],
  cacheEntries: Map<NodeId, RelativeSubtreeLayoutCacheEntry>,
): RelativeSubtreeLayout {
  if (childResults.length === 0) {
    return rememberGridRelativeLayout(cacheEntries, nodeId, sourceChildren, {
      nodeId,
      children: EMPTY_RELATIVE_CHILDREN,
      occupancy: SINGLE_NODE_PROFILE,
    });
  }

  let childrenOccupancy: TrackProfile | null = null;
  const children: RelativeChildLayout[] = [];

  for (let index = 0; index < childResults.length; index++) {
    const childLayout = childResults[index];
    const trackOffset: number = index === 0
      ? 0
      : firstAvailableOffset(childLayout.occupancy, childrenOccupancy);
    children.push({ layout: childLayout, trackOffset });
    childrenOccupancy = index === 0 && childrenOccupancy === null
      ? childLayout.occupancy
      : mergeProfiles(childrenOccupancy, childLayout.occupancy, trackOffset);
  }

  return rememberGridRelativeLayout(cacheEntries, nodeId, sourceChildren, {
    nodeId,
    children,
    occupancy: { tracks: SINGLE_TRACK_SET, next: childrenOccupancy },
  });
}


function buildRelativeLayout(
  nodes: LayoutNodeMap,
  nodeId: NodeId,
  reuseCache?: GridTreeLayoutReuseCache,
): RelativeSubtreeLayout | null {
  const node = nodes[nodeId];
  if (!node) return null;

  const cacheEntries = reuseCache
    ? entriesForGridLayoutReuse(reuseCache)
    : undefined;
  const cached = cacheEntries?.get(nodeId);
  const cachedKey = cached?.key;

  // A cache candidate needs the same policy and edge/result arity. The
  // ordered edge values and child-layout identities are checked recursively.
  // This admits equal filtered copies while rejecting a deeper changed node.
  const canCheckCache =
    cachedKey !== undefined &&
    cachedKey.policy === GRID_LAYOUT_POLICY &&
    cachedKey.nodeId === nodeId &&
    cachedKey.sourceChildren.length === node.children.length &&
    cachedKey.childResults.length === node.children.length;

  if (canCheckCache) {
    // Keep this list unallocated on a hit. It is materialized only after the
    // first child differs, seeded with the already-verified cached prefix.
    let changedChildResults: RelativeSubtreeLayout[] | null = null;

    for (let index = 0; index < node.children.length; index++) {
      const childId = node.children[index];
      const childLayout = buildRelativeLayout(nodes, childId, reuseCache);
      if (!childLayout) {
        throw new Error(
          'Game tree node ' + nodeId + ' references missing child ' + childId,
        );
      }

      if (changedChildResults === null) {
        if (
          cachedKey!.sourceChildren[index] === childId &&
          cachedKey!.childResults[index]?.layout === childLayout
        ) continue;

        changedChildResults = cachedKey!.childResults
          .slice(0, index)
          .map(child => child.layout);
      }

      changedChildResults.push(childLayout);
    }

    if (changedChildResults === null) {
      return cached!.layout;
    }

    return buildRelativeLayoutFromChildResults(
      nodeId,
      node.children,
      changedChildResults,
      cacheEntries!,
    );
  }

  // Cold nodes and nodes whose direct-edge arity changed retain the original
  // one-pass construction: no intermediate child-result array is allocated.
  if (node.children.length === 0) {
    return rememberGridRelativeLayout(cacheEntries, nodeId, node.children, {
      nodeId,
      children: EMPTY_RELATIVE_CHILDREN,
      occupancy: SINGLE_NODE_PROFILE,
    });
  }

  let childrenOccupancy: TrackProfile | null = null;
  const children: RelativeChildLayout[] = [];

  for (let index = 0; index < node.children.length; index++) {
    const childId = node.children[index];
    const childLayout = buildRelativeLayout(nodes, childId, reuseCache);
    if (!childLayout) {
      // A child id in the graph is a reference, not an optional suggestion.
      // Silently skipping a missing mainline child would allocate later
      // variations at a positive offset and fabricate an empty mainline
      // track. Any dangling child reference is an invalid graph boundary.
      throw new Error(
        'Game tree node ' + nodeId + ' references missing child ' + childId,
      );
    }

    // The mainline child continues in its parent's track and can share its
    // whole profile. Each variation starts to the right, but may reuse a
    // track that is free at every depth its subtree actually occupies.
    const trackOffset: number = index === 0
      ? 0
      : firstAvailableOffset(childLayout.occupancy, childrenOccupancy);
    children.push({ layout: childLayout, trackOffset });
    childrenOccupancy = index === 0 && childrenOccupancy === null
      ? childLayout.occupancy
      : mergeProfiles(childrenOccupancy, childLayout.occupancy, trackOffset);
  }

  return rememberGridRelativeLayout(cacheEntries, nodeId, node.children, {
    nodeId,
    children,
    occupancy: { tracks: SINGLE_TRACK_SET, next: childrenOccupancy },
  });
}
/**
 * Standard grid layout. Each variation subtree receives the first track
 * offset that is collision-free against its siblings at every shared depth.
 * The relative allocation tree is built bottom-up, then materialised once
 * top-down; no DFS-global counter can strand tracks or move an unrelated
 * branch merely because another subtree has more variation edges.
 */
export function computeLayout(
  tree: RootedLayoutGraph,
  reuseCache?: GridTreeLayoutReuseCache,
): LayoutResult {
  const { nodes, rootNodeId } = tree;
  if (reuseCache && reuseCache.rootNodeId !== rootNodeId) {
    throw new Error(
      `Grid tree layout cache belongs to root ${reuseCache.rootNodeId}, not ${rootNodeId}.`,
    );
  }
  const relative = buildRelativeLayout(nodes, rootNodeId, reuseCache);
  if (!relative) {
    throw missingRootContractError(rootNodeId);
  }

  const positions = new Map<NodeId, NodePosition>();
  let highestOccupiedTrack = 0;
  let maxDepth = 0;

  function materialize(layout: RelativeSubtreeLayout, track: number, depth: number): void {
    positions.set(layout.nodeId, { gx: track, gy: depth });
    if (track > highestOccupiedTrack) highestOccupiedTrack = track;
    if (depth > maxDepth) maxDepth = depth;
    for (const child of layout.children) {
      materialize(child.layout, track + child.trackOffset, depth + 1);
    }
  }

  materialize(relative, 0, 0);
  return { positions, cols: highestOccupiedTrack + 1, rows: maxDepth + 1 };
}
