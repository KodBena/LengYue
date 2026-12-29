/**
 * Experimental dense integer-indexed game-tree representation for #746.
 *
 * NodeIndex is a dense runtime-local handle, scoped by a unique registry type.
 * The registry retains the canonical session-wide NodeId mapping for
 * persistence, cross-board identity and UI-facing boundaries. Indexing and
 * reverse translation are both included in the benchmark cost.
 *
 * This is an experiment only; the production BoardState and process-wide
 * NodeId stores remain unchanged.
 *
 * License: Public Domain (The Unlicense)
 */
import type {
  BoardState,
  EnginePlayGameSession,
  GameNode,
  NodeId,
} from '../types';
import type { NodePosition } from './tree';

declare const nodeIndexBrand: unique symbol;

/** Numeric handle valid only in the registry namespace that minted it. */
export type NodeIndex<TScope extends symbol> = number & {
  readonly [nodeIndexBrand]: TScope;
};

export class NodeIndexRegistry<TScope extends symbol> {
  readonly #indexByNodeId = new Map<NodeId, NodeIndex<TScope>>();
  readonly #nodeIdByIndex: NodeId[] = [];

  public constructor(scope: TScope) {
    // The unique-symbol token exists to scope the type; it has no runtime
    // identity semantics and need not be stored on the registry.
    void scope;
  }

  public register(nodeId: NodeId): NodeIndex<TScope> {
    const existing = this.#indexByNodeId.get(nodeId);
    if (existing !== undefined) return existing;

    const rawIndex = this.#nodeIdByIndex.length;
    if (!Number.isSafeInteger(rawIndex)) {
      throw new RangeError('NodeIndex registry exhausted the safe integer domain.');
    }
    // Sole NodeIndex mint: this registry owns the dense ordinal and the
    // reverse identity mapping before the branded handle can escape.
    const index = rawIndex as NodeIndex<TScope>;
    this.#indexByNodeId.set(nodeId, index);
    this.#nodeIdByIndex.push(nodeId);
    return index;
  }

  public requireIndex(nodeId: NodeId): NodeIndex<TScope> {
    const index = this.#indexByNodeId.get(nodeId);
    if (index === undefined) {
      throw new RangeError('NodeId is not registered in this NodeIndex namespace.');
    }
    return index;
  }

  public requireNodeId(index: NodeIndex<TScope>): NodeId {
    if (!Number.isSafeInteger(index) || index < 0) {
      throw new RangeError('NodeIndex must be a non-negative safe integer.');
    }
    const nodeId = this.#nodeIdByIndex[index];
    if (nodeId === undefined) {
      throw new RangeError('NodeIndex is not registered in this NodeIndex namespace.');
    }
    return nodeId;
  }

  public get size(): number {
    return this.#nodeIdByIndex.length;
  }
}

export type IndexedGameNode<TScope extends symbol> =
  Omit<GameNode, 'id' | 'parent' | 'children' | 'lastVisitedDescendant'> & {
    id: NodeIndex<TScope>;
    parent: NodeIndex<TScope> | null;
    children: NodeIndex<TScope>[];
    lastVisitedDescendant?: NodeIndex<TScope>;
  };

export interface IndexedGameSession<TScope extends symbol> {
  readonly startNodeIndex: NodeIndex<TScope>;
  readonly config: EnginePlayGameSession['config'];
  readonly currentHeadNodeIndex: NodeIndex<TScope>;
}

export type IndexedBoardMetadata =
  Omit<BoardState, 'rootNodeId' | 'currentNodeId' | 'nodes' | 'games'>;

export interface IndexedGameTree<TScope extends symbol> {
  readonly metadata: IndexedBoardMetadata;
  readonly rootNodeIndex: NodeIndex<TScope>;
  readonly currentNodeIndex: NodeIndex<TScope>;
  readonly nodes: Array<IndexedGameNode<TScope> | undefined>;
  readonly gameSessions: readonly IndexedGameSession<TScope>[];
  readonly registry: NodeIndexRegistry<TScope>;
}

export interface IndexedLayoutResult {
  readonly positions: Array<NodePosition | undefined>;
  readonly cols: number;
  readonly rows: number;
}

/**
 * Translate all graph identity references to a dense numeric namespace.
 * Game sessions are translated too: their map key and moving head are both
 * NodeId references. BranchRangeKey values remain canonical in BoardMetadata;
 * the prototype is limited to the graph/reference representation used by the
 * measured traversal and explicitly does not migrate analysis-range keys.
 */
export function indexBoardTree(board: BoardState) {
  const {
    rootNodeId,
    currentNodeId,
    nodes: sourceNodes,
    games: sourceGames,
    ...metadata
  } = board;
  const sourceEntries = Object.entries(sourceNodes);
  const sourceValues: GameNode[] = [];
  for (const [rawNodeId, node] of sourceEntries) {
    // Record< NodeId, ... > keys become strings at runtime; validate the
    // value/key identity invariant at this boundary before indexing.
    const nodeId = rawNodeId as NodeId;
    if (!node || node.id !== nodeId) {
      throw new Error('BoardState node table key does not match GameNode.id.');
    }
    sourceValues.push(node);
  }

  const scope = Symbol('NodeIndexRegistry');
  const registry = new NodeIndexRegistry(scope);

  for (const node of sourceValues) registry.register(node.id);
  if (registry.size !== sourceValues.length) {
    throw new Error('Duplicate canonical NodeId in source graph.');
  }

  const nodes = new Array<IndexedGameNode<typeof scope> | undefined>(registry.size);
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

  const gameSessions: IndexedGameSession<typeof scope>[] = [];
  for (const rawStartNodeId of Object.keys(sourceGames)) {
    // Record< NodeId, ... > keys become strings at runtime; this is the
    // unavoidable typed-key enumeration boundary, not a new identity mint.
    const startNodeId = rawStartNodeId as NodeId;
    const session = sourceGames[startNodeId];
    if (!session) throw new Error('BoardState games map has an empty session entry.');
    gameSessions.push({
      startNodeIndex: registry.requireIndex(startNodeId),
      config: session.config,
      currentHeadNodeIndex: registry.requireIndex(session.currentHeadNodeId),
    });
  }

  return {
    metadata,
    rootNodeIndex: registry.requireIndex(rootNodeId),
    currentNodeIndex: registry.requireIndex(currentNodeId),
    nodes,
    gameSessions,
    registry,
  };
}

export function restoreIndexedBoardTree<TScope extends symbol>(
  tree: IndexedGameTree<TScope>,
): BoardState {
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

  const games: BoardState['games'] = {};
  for (const session of tree.gameSessions) {
    const startNodeId = tree.registry.requireNodeId(session.startNodeIndex);
    games[startNodeId] = {
      config: session.config,
      currentHeadNodeId: tree.registry.requireNodeId(session.currentHeadNodeIndex),
    };
  }

  return {
    ...tree.metadata,
    rootNodeId: tree.registry.requireNodeId(tree.rootNodeIndex),
    currentNodeId: tree.registry.requireNodeId(tree.currentNodeIndex),
    nodes,
    games,
  };
}

export function filterIndexedSubtree<TScope extends symbol>(
  nodes: readonly (IndexedGameNode<TScope> | undefined)[],
  isBranchRevealed: (
    parentIndex: NodeIndex<TScope>,
    childIndex: NodeIndex<TScope>,
  ) => boolean,
  rootIndex: NodeIndex<TScope>,
): Array<IndexedGameNode<TScope> | undefined> {
  const result = new Array<IndexedGameNode<TScope> | undefined>(nodes.length);

  function visit(nodeIndex: NodeIndex<TScope>): void {
    const node = nodes[nodeIndex];
    if (!node) return;

    const children = node.children;
    if (children.length <= 1) {
      result[nodeIndex] = node;
      for (const childIndex of children) visit(childIndex);
      return;
    }

    let visibleChildren: NodeIndex<TScope>[] | null = null;
    for (let index = 1; index < children.length; index += 1) {
      const childIndex = children[index];
      if (childIndex === undefined) {
        throw new Error('Indexed game tree node has an empty child slot.');
      }
      if (isBranchRevealed(nodeIndex, childIndex)) visibleChildren?.push(childIndex);
      else if (visibleChildren === null) visibleChildren = children.slice(0, index);
    }

    const childrenToVisit = visibleChildren ?? children;
    result[nodeIndex] = visibleChildren === null
      ? node
      : { ...node, children: visibleChildren };
    for (const childIndex of childrenToVisit) visit(childIndex);
  }

  visit(rootIndex);
  return result;
}

interface TrackProfile {
  readonly tracks: ReadonlySet<number>;
  readonly next: TrackProfile | null;
}

interface RelativeChildLayout<TScope extends symbol> {
  readonly layout: RelativeSubtreeLayout<TScope>;
  readonly trackOffset: number;
}

interface RelativeSubtreeLayout<TScope extends symbol> {
  readonly nodeIndex: NodeIndex<TScope>;
  readonly children: readonly RelativeChildLayout<TScope>[];
  readonly occupancy: TrackProfile;
}

const SINGLE_TRACK_SET: ReadonlySet<number> = new Set([0]);
const SINGLE_NODE_PROFILE: TrackProfile = { tracks: SINGLE_TRACK_SET, next: null };
const EMPTY_RELATIVE_CHILDREN: readonly RelativeChildLayout<never>[] = [];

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

function firstAvailableOffset(
  child: TrackProfile,
  occupied: TrackProfile | null,
): number {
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
  return {
    tracks,
    next: mergeProfiles(existing?.next ?? null, incoming.next, offset),
  };
}

function buildIndexedRelativeLayout<TScope extends symbol>(
  nodes: readonly (IndexedGameNode<TScope> | undefined)[],
  nodeIndex: NodeIndex<TScope>,
): RelativeSubtreeLayout<TScope> | null {
  const node = nodes[nodeIndex];
  if (!node) return null;
  if (node.children.length === 0) {
    return {
      nodeIndex,
      children: EMPTY_RELATIVE_CHILDREN,
      occupancy: SINGLE_NODE_PROFILE,
    };
  }

  let childrenOccupancy: TrackProfile | null = null;
  const children: RelativeChildLayout<TScope>[] = [];
  for (let index = 0; index < node.children.length; index += 1) {
    const childIndex = node.children[index];
    if (childIndex === undefined) {
      throw new Error('Indexed game tree node has an empty child slot.');
    }
    const childLayout = buildIndexedRelativeLayout(nodes, childIndex);
    if (!childLayout) {
      throw new Error('Indexed game tree references a missing child node.');
    }
    const trackOffset: number = index === 0
      ? 0
      : firstAvailableOffset(childLayout.occupancy, childrenOccupancy);
    children.push({ layout: childLayout, trackOffset });
    childrenOccupancy = index === 0 && childrenOccupancy === null
      ? childLayout.occupancy
      : mergeProfiles(childrenOccupancy, childLayout.occupancy, trackOffset);
  }

  return {
    nodeIndex,
    children,
    occupancy: { tracks: SINGLE_TRACK_SET, next: childrenOccupancy },
  };
}

export function computeIndexedLayout<TScope extends symbol>(
  nodes: readonly (IndexedGameNode<TScope> | undefined)[],
  rootIndex: NodeIndex<TScope>,
): IndexedLayoutResult {
  const relative = buildIndexedRelativeLayout(nodes, rootIndex);
  if (!relative) return { positions: [], cols: 1, rows: 1 };

  const positions: Array<NodePosition | undefined> = new Array(nodes.length);
  let highestOccupiedTrack = 0;
  let maxDepth = 0;
  function materialize(layout: RelativeSubtreeLayout<TScope>, track: number, depth: number): void {
    positions[layout.nodeIndex] = { gx: track, gy: depth };
    if (track > highestOccupiedTrack) highestOccupiedTrack = track;
    if (depth > maxDepth) maxDepth = depth;
    for (const child of layout.children) {
      materialize(child.layout, track + child.trackOffset, depth + 1);
    }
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

export function projectIndexedIdentities<TScope extends symbol>(
  tree: IndexedGameTree<TScope>,
  nodes: readonly (IndexedGameNode<TScope> | undefined)[],
  layout: IndexedLayoutResult,
): {
  readonly visibleNodeCount: number;
  readonly visibleEdgeCount: number;
  readonly checksum: string;
} {
  const tokens: string[] = [];
  let visibleNodeCount = 0;
  let visibleEdgeCount = 0;
  for (let index = 0; index < layout.positions.length; index += 1) {
    if (!layout.positions[index]) continue;
    // The checked array bounds and registry membership establish this index.
    const nodeIndex = index as NodeIndex<TScope>;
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
  return {
    visibleNodeCount,
    visibleEdgeCount,
    checksum: fnv1a64(tokens.join('\n')),
  };
}
