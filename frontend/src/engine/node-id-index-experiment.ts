/**
 * Experimental dense integer-indexed game-tree representation for #746.
 * NodeIndex is runtime-local and valid only with its owning registry. The
 * registry preserves canonical session-wide NodeId values at persistence and
 * external boundaries; indexing and reverse translation are both measured.
 * License: Public Domain (The Unlicense)
 */
import type { BoardState, GameNode, NodeId } from '../types';
import type { NodePosition } from './tree';

declare const nodeIndexBrand: unique symbol;
export type NodeIndex = number & { readonly [nodeIndexBrand]: 'NodeIndex' };

export class NodeIndexRegistry {
  readonly #indexByNodeId = new Map<NodeId, NodeIndex>();
  readonly #nodeIdByIndex: NodeId[] = [];

  public register(nodeId: NodeId): NodeIndex {
    const existing = this.#indexByNodeId.get(nodeId);
    if (existing !== undefined) return existing;
    const rawIndex = this.#nodeIdByIndex.length;
    if (!Number.isSafeInteger(rawIndex)) {
      throw new RangeError('NodeIndex registry exhausted the safe integer domain.');
    }
    // Sole NodeIndex mint: its owning registry installs both directions.
    const index = rawIndex as NodeIndex;
    this.#indexByNodeId.set(nodeId, index);
    this.#nodeIdByIndex.push(nodeId);
    return index;
  }

  public requireIndex(nodeId: NodeId): NodeIndex {
    const index = this.#indexByNodeId.get(nodeId);
    if (index === undefined) throw new RangeError('NodeId is not registered in this NodeIndex namespace.');
    return index;
  }

  public requireNodeId(index: NodeIndex): NodeId {
    if (!Number.isSafeInteger(index) || index < 0) {
      throw new RangeError('NodeIndex must be a non-negative safe integer.');
    }
    const nodeId = this.#nodeIdByIndex[index];
    if (nodeId === undefined) throw new RangeError('NodeIndex is not registered in this NodeIndex namespace.');
    return nodeId;
  }

  public get size(): number {
    return this.#nodeIdByIndex.length;
  }
}

export type IndexedGameNode =
  Omit<GameNode, 'id' | 'parent' | 'children' | 'lastVisitedDescendant'> & {
    id: NodeIndex;
    parent: NodeIndex | null;
    children: NodeIndex[];
    lastVisitedDescendant?: NodeIndex;
  };

export type IndexedBoardMetadata = Omit<BoardState, 'rootNodeId' | 'currentNodeId' | 'nodes'>;

export interface IndexedGameTree {
  readonly metadata: IndexedBoardMetadata;
  readonly rootNodeIndex: NodeIndex;
  readonly currentNodeIndex: NodeIndex;
  readonly nodes: Array<IndexedGameNode | undefined>;
  readonly registry: NodeIndexRegistry;
}

export interface IndexedLayoutResult {
  readonly positions: Array<NodePosition | undefined>;
  readonly cols: number;
  readonly rows: number;
}

export function indexBoardTree(board: BoardState): IndexedGameTree {
  const { rootNodeId, currentNodeId, nodes: sourceNodes, ...metadata } = board;
  const sourceValues = Object.values(sourceNodes);
  const registry = new NodeIndexRegistry();
  for (const node of sourceValues) registry.register(node.id);
  if (registry.size !== sourceValues.length) throw new Error('Duplicate canonical NodeId in source graph.');

  const nodes = new Array<IndexedGameNode | undefined>(registry.size);
  for (const source of sourceValues) {
    const { id, parent, children, lastVisitedDescendant, ...payload } = source;
    const index = registry.requireIndex(id);
    nodes[index] = {
      ...payload,
      id: index,
      parent: parent === null ? null : registry.requireIndex(parent),
      children: children.map(childId => registry.requireIndex(childId)),
      ...(lastVisitedDescendant === undefined
        ? {}
        : { lastVisitedDescendant: registry.requireIndex(lastVisitedDescendant) }),
    };
  }
  return {
    metadata,
    rootNodeIndex: registry.requireIndex(rootNodeId),
    currentNodeIndex: registry.requireIndex(currentNodeId),
    nodes,
    registry,
  };
}

export function restoreIndexedBoardTree(tree: IndexedGameTree): BoardState {
  const nodes: Record<NodeId, GameNode> = {};
  for (const indexed of tree.nodes) {
    if (!indexed) continue;
    const { id, parent, children, lastVisitedDescendant, ...payload } = indexed;
    const canonicalId = tree.registry.requireNodeId(id);
    nodes[canonicalId] = {
      ...payload,
      id: canonicalId,
      parent: parent === null ? null : tree.registry.requireNodeId(parent),
      children: children.map(childIndex => tree.registry.requireNodeId(childIndex)),
      ...(lastVisitedDescendant === undefined
        ? {}
        : { lastVisitedDescendant: tree.registry.requireNodeId(lastVisitedDescendant) }),
    };
  }
  return {
    ...tree.metadata,
    rootNodeId: tree.registry.requireNodeId(tree.rootNodeIndex),
    currentNodeId: tree.registry.requireNodeId(tree.currentNodeIndex),
    nodes,
  };
}

export function filterIndexedSubtree(
  nodes: readonly (IndexedGameNode | undefined)[],
  isBranchRevealed: (parentIndex: NodeIndex, childIndex: NodeIndex) => boolean,
  rootIndex: NodeIndex,
): Array<IndexedGameNode | undefined> {
  const result = new Array<IndexedGameNode | undefined>(nodes.length);
  function visit(nodeIndex: NodeIndex): void {
    const node = nodes[nodeIndex];
    if (!node) return;
    const children = node.children;
    if (children.length <= 1) {
      result[nodeIndex] = node;
      for (const childIndex of children) visit(childIndex);
      return;
    }
    let visibleChildren: NodeIndex[] | null = null;
    for (let index = 1; index < children.length; index += 1) {
      const childIndex = children[index];
      if (childIndex === undefined) throw new Error('Indexed game tree node has an empty child slot.');
      if (isBranchRevealed(nodeIndex, childIndex)) visibleChildren?.push(childIndex);
      else if (visibleChildren === null) visibleChildren = children.slice(0, index);
    }
    const childrenToVisit = visibleChildren ?? children;
    result[nodeIndex] = visibleChildren === null ? node : { ...node, children: visibleChildren };
    for (const childIndex of childrenToVisit) visit(childIndex);
  }
  visit(rootIndex);
  return result;
}

interface TrackProfile {
  readonly tracks: ReadonlySet<number>;
  readonly next: TrackProfile | null;
}
interface RelativeChildLayout {
  readonly layout: RelativeSubtreeLayout;
  readonly trackOffset: number;
}
interface RelativeSubtreeLayout {
  readonly nodeIndex: NodeIndex;
  readonly children: readonly RelativeChildLayout[];
  readonly occupancy: TrackProfile;
}

const SINGLE_TRACK_SET: ReadonlySet<number> = new Set([0]);
const SINGLE_NODE_PROFILE: TrackProfile = { tracks: SINGLE_TRACK_SET, next: null };
const EMPTY_RELATIVE_CHILDREN: readonly RelativeChildLayout[] = [];

function profilesOverlap(child: TrackProfile, occupied: TrackProfile | null, offset: number): boolean {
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
function firstAvailableOffset(child: TrackProfile, occupied: TrackProfile | null): number {
  for (let offset = 1; ; offset += 1) {
    if (!profilesOverlap(child, occupied, offset)) return offset;
  }
}
function mergeProfiles(
  existing: TrackProfile | null,
  incoming: TrackProfile | null,
  offset: number,
): TrackProfile | null {
  if (!incoming) return existing;
  const tracks = new Set(existing?.tracks ?? []);
  for (const track of incoming.tracks) tracks.add(track + offset);
  return { tracks, next: mergeProfiles(existing?.next ?? null, incoming.next, offset) };
}
function buildIndexedRelativeLayout(
  nodes: readonly (IndexedGameNode | undefined)[],
  nodeIndex: NodeIndex,
): RelativeSubtreeLayout | null {
  const node = nodes[nodeIndex];
  if (!node) return null;
  if (node.children.length === 0) {
    return { nodeIndex, children: EMPTY_RELATIVE_CHILDREN, occupancy: SINGLE_NODE_PROFILE };
  }
  let childrenOccupancy: TrackProfile | null = null;
  const children: RelativeChildLayout[] = [];
  for (let index = 0; index < node.children.length; index += 1) {
    const childIndex = node.children[index];
    if (childIndex === undefined) throw new Error('Indexed game tree node has an empty child slot.');
    const childLayout = buildIndexedRelativeLayout(nodes, childIndex);
    if (!childLayout) throw new Error('Indexed game tree references a missing child node.');
    const trackOffset = index === 0 ? 0 : firstAvailableOffset(childLayout.occupancy, childrenOccupancy);
    children.push({ layout: childLayout, trackOffset });
    childrenOccupancy = index === 0 && childrenOccupancy === null
      ? childLayout.occupancy
      : mergeProfiles(childrenOccupancy, childLayout.occupancy, trackOffset);
  }
  return { nodeIndex, children, occupancy: { tracks: SINGLE_TRACK_SET, next: childrenOccupancy } };
}

export function computeIndexedLayout(
  nodes: readonly (IndexedGameNode | undefined)[],
  rootIndex: NodeIndex,
): IndexedLayoutResult {
  const relative = buildIndexedRelativeLayout(nodes, rootIndex);
  if (!relative) return { positions: [], cols: 1, rows: 1 };
  const positions: Array<NodePosition | undefined> = new Array(nodes.length);
  let highestOccupiedTrack = 0;
  let maxDepth = 0;
  function materialize(layout: RelativeSubtreeLayout, track: number, depth: number): void {
    positions[layout.nodeIndex] = { gx: track, gy: depth };
    if (track > highestOccupiedTrack) highestOccupiedTrack = track;
    if (depth > maxDepth) maxDepth = depth;
    for (const child of layout.children) materialize(child.layout, track + child.trackOffset, depth + 1);
  }
  materialize(relative, 0, 0);
  return { positions, cols: highestOccupiedTrack + 1, rows: maxDepth + 1 };
}

function fnv1a64(value: string): string {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= BigInt(value.charCodeAt(index));
    hash = BigInt.asUintN(64, hash * prime);
  }
  return hash.toString(16).padStart(16, '0');
}

export function projectIndexedIdentities(
  tree: IndexedGameTree,
  nodes: readonly (IndexedGameNode | undefined)[],
  layout: IndexedLayoutResult,
): { readonly visibleNodeCount: number; readonly visibleEdgeCount: number; readonly checksum: string } {
  const tokens: string[] = [];
  let visibleNodeCount = 0;
  let visibleEdgeCount = 0;
  for (let index = 0; index < layout.positions.length; index += 1) {
    if (!layout.positions[index]) continue;
    // The checked array bounds and registry membership establish this index.
    const nodeIndex = index as NodeIndex;
    const node = nodes[nodeIndex];
    if (!node) throw new Error('Indexed layout contains a position for a missing node.');
    const nodeId = tree.registry.requireNodeId(nodeIndex);
    visibleNodeCount += 1;
    tokens.push('N:' + nodeId);
    for (const childIndex of node.children) {
      if (!layout.positions[childIndex]) continue;
      const childId = tree.registry.requireNodeId(childIndex);
      tokens.push('E:' + nodeId + '-' + childId);
      visibleEdgeCount += 1;
    }
  }
  return { visibleNodeCount, visibleEdgeCount, checksum: fnv1a64(tokens.join('\n')) };
}
