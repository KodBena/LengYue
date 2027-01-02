/**
 * Owner-scoped identity reuse for TreeWidget's SVG node and edge projections.
 *
 * The projection value is also its complete semantic key: cache hits compare
 * every input that can affect the rendered record. The cache belongs to one
 * mounted TreeWidget and releases records absent from a completed generation.
 *
 * License: Public Domain (The Unlicense)
 */
import type { GameNode, NodeId } from '../../types';

const nodePassBrand: unique symbol = Symbol('TreeNodeProjectionPass');
const edgePassBrand: unique symbol = Symbol('TreeEdgeProjectionPass');
const treeNodeProjectionBrand: unique symbol = Symbol('TreeNodeProjection');
const treeEdgeProjectionBrand: unique symbol = Symbol('TreeEdgeProjection');

export interface TreeNodeProjectionPass {
  readonly [nodePassBrand]: true;
}

export interface TreeEdgeProjectionPass {
  readonly [edgePassBrand]: true;
}

/**
 * Mutable scratch record owned by TreeWidget for one synchronous projection
 * pass. The producer may reuse this record while walking the tree.
 */
export interface TreeNodeProjectionScratch {
  id: NodeId;
  px: number;
  py: number;
  ix: number;
  iy: number;
  move: GameNode['move'];
  isBranching: boolean;
  isExpanded: boolean;
  parentIdForToggle: NodeId | '';
  isGameHead: boolean;
  isKnownPosition: boolean;
  isReviewStart: boolean;
  isSelectedForMint: boolean;
  isAnalyzing: boolean;
}

/**
 * Read-only cache-side view of a producer-owned scratch record. This is a
 * compile-time view only: no cast, wrapper, or runtime allocation is involved.
 */
export type TreeNodeProjectionInput = Readonly<TreeNodeProjectionScratch>;

/**
 * Mutable edge-geometry scratch record owned by TreeWidget for one synchronous
 * projection pass.
 */
export interface TreeEdgeProjectionScratch {
  parentId: NodeId;
  childId: NodeId;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  elbowOffset: number;
  sameTrack: boolean;
  orientation: 'vertical' | 'horizontal';
}

/** Read-only cache-side view of an edge scratch record. */
export type TreeEdgeProjectionInput = Readonly<TreeEdgeProjectionScratch>;

export interface TreeNodeProjection {
  readonly [treeNodeProjectionBrand]: true;
  readonly id: NodeId;
  readonly px: number;
  readonly py: number;
  readonly ix: number;
  readonly iy: number;
  readonly move: GameNode['move'];
  readonly isBranching: boolean;
  readonly isExpanded: boolean;
  readonly parentIdForToggle: NodeId | '';
  readonly isGameHead: boolean;
  readonly isKnownPosition: boolean;
  readonly isReviewStart: boolean;
  readonly isSelectedForMint: boolean;
  readonly isAnalyzing: boolean;
}

export interface TreeEdgeProjection {
  readonly [treeEdgeProjectionBrand]: true;
  readonly id: string;
  readonly d: string;
}

interface TreeNodeProjectionEntry {
  projection: TreeNodeProjection;
  lastSeenPass: TreeNodeProjectionPass;
}

/**
 * The full geometry dependency set for one rendered edge. Parent/child
 * identities are the nested map key; these fields determine its SVG path.
 */
interface TreeEdgeGeometry {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  elbowOffset: number;
  sameTrack: boolean;
  orientation: 'vertical' | 'horizontal';
}

interface TreeEdgeProjectionEntry extends TreeEdgeGeometry {
  projection: TreeEdgeProjection;
  lastSeenPass: TreeEdgeProjectionPass;
}

function createTreeNodeProjection(input: TreeNodeProjectionInput): TreeNodeProjection {
  return {
    [treeNodeProjectionBrand]: true,
    id: input.id,
    px: input.px,
    py: input.py,
    ix: input.ix,
    iy: input.iy,
    move: input.move,
    isBranching: input.isBranching,
    isExpanded: input.isExpanded,
    parentIdForToggle: input.parentIdForToggle,
    isGameHead: input.isGameHead,
    isKnownPosition: input.isKnownPosition,
    isReviewStart: input.isReviewStart,
    isSelectedForMint: input.isSelectedForMint,
    isAnalyzing: input.isAnalyzing,
  };
}

function sameNodeProjection(
  cached: TreeNodeProjection,
  input: TreeNodeProjectionInput,
): boolean {
  return cached.id === input.id &&
    cached.px === input.px &&
    cached.py === input.py &&
    cached.ix === input.ix &&
    cached.iy === input.iy &&
    cached.move === input.move &&
    cached.isBranching === input.isBranching &&
    cached.isExpanded === input.isExpanded &&
    cached.parentIdForToggle === input.parentIdForToggle &&
    cached.isGameHead === input.isGameHead &&
    cached.isKnownPosition === input.isKnownPosition &&
    cached.isReviewStart === input.isReviewStart &&
    cached.isSelectedForMint === input.isSelectedForMint &&
    cached.isAnalyzing === input.isAnalyzing;
}

function sameReferences<T extends object>(
  previous: readonly T[] | null,
  next: readonly T[],
): previous is readonly T[] {
  if (!previous || previous.length !== next.length) return false;
  for (let index = 0; index < next.length; index += 1) {
    if (previous[index] !== next[index]) return false;
  }
  return true;
}

/**
 * One instance belongs to one mounted TreeWidget. Begin/project/finish is a
 * synchronous pass protocol: entries absent from a successful pass are
 * released. An aborted pass does not prune the last complete generation.
 */
export class TreeWidgetProjectionCache {
  private readonly nodeEntries = new Map<NodeId, TreeNodeProjectionEntry>();
  private readonly edgeEntries = new Map<NodeId, Map<NodeId, TreeEdgeProjectionEntry>>();
  private activeNodePass: TreeNodeProjectionPass | null = null;
  private activeEdgePass: TreeEdgeProjectionPass | null = null;
  private lastNodeList: readonly TreeNodeProjection[] | null = null;
  private lastEdgeList: readonly TreeEdgeProjection[] | null = null;

  beginNodePass(): TreeNodeProjectionPass {
    if (this.activeNodePass !== null) {
      throw new Error('TreeWidget node projection pass is already active.');
    }
    const pass = Object.freeze({ [nodePassBrand]: true as const });
    this.activeNodePass = pass;
    return pass;
  }

  projectNode(
    pass: TreeNodeProjectionPass,
    input: TreeNodeProjectionInput,
  ): TreeNodeProjection {
    if (this.activeNodePass !== pass) {
      throw new Error('TreeWidget node projection used outside its active pass.');
    }

    const cached = this.nodeEntries.get(input.id);
    if (cached) {
      cached.lastSeenPass = pass;
      if (sameNodeProjection(cached.projection, input)) return cached.projection;
    }

    // Snapshot the input: callers may reuse one scratch record per
    // synchronous projection pass to avoid a per-node allocation.
    const projection = createTreeNodeProjection(input);
    if (cached) cached.projection = projection;
    else this.nodeEntries.set(input.id, { projection, lastSeenPass: pass });
    return projection;
  }

  finishNodePass(
    pass: TreeNodeProjectionPass,
    candidates: TreeNodeProjection[],
  ): readonly TreeNodeProjection[] {
    if (this.activeNodePass !== pass) {
      throw new Error('TreeWidget node projection pass cannot be finished out of order.');
    }
    for (const [id, entry] of this.nodeEntries) {
      if (entry.lastSeenPass !== pass) this.nodeEntries.delete(id);
    }
    this.activeNodePass = null;

    const previous = this.lastNodeList;
    if (sameReferences(previous, candidates)) return previous;
    this.lastNodeList = candidates;
    return candidates;
  }

  abortNodePass(pass: TreeNodeProjectionPass): void {
    if (this.activeNodePass === pass) this.activeNodePass = null;
  }

  beginEdgePass(): TreeEdgeProjectionPass {
    if (this.activeEdgePass !== null) {
      throw new Error('TreeWidget edge projection pass is already active.');
    }
    const pass = Object.freeze({ [edgePassBrand]: true as const });
    this.activeEdgePass = pass;
    return pass;
  }

  projectEdge(
    pass: TreeEdgeProjectionPass,
    input: TreeEdgeProjectionInput,
  ): TreeEdgeProjection {
    if (this.activeEdgePass !== pass) {
      throw new Error('TreeWidget edge projection used outside its active pass.');
    }

    const {
      parentId,
      childId,
      startX,
      startY,
      endX,
      endY,
      elbowOffset,
      sameTrack,
      orientation,
    } = input;
    let children = this.edgeEntries.get(parentId);
    const cached = children?.get(childId);
    if (cached) {
      cached.lastSeenPass = pass;
      if (
        cached.startX === startX &&
        cached.startY === startY &&
        cached.endX === endX &&
        cached.endY === endY &&
        cached.elbowOffset === elbowOffset &&
        cached.sameTrack === sameTrack &&
        cached.orientation === orientation
      ) {
        return cached.projection;
      }
    }

    let d: string;
    if (sameTrack) {
      d = 'M' + startX + ',' + startY + ' L' + endX + ',' + endY;
    } else if (orientation === 'horizontal') {
      const elbowX = startX + elbowOffset;
      d = 'M' + startX + ',' + startY +
        ' L' + elbowX + ',' + startY +
        ' L' + elbowX + ',' + endY +
        ' L' + endX + ',' + endY;
    } else {
      const elbowY = (startY + endY) / 2;
      d = 'M' + startX + ',' + startY +
        ' L' + startX + ',' + elbowY +
        ' L' + endX + ',' + elbowY +
        ' L' + endX + ',' + endY;
    }

    const projection: TreeEdgeProjection = {
      [treeEdgeProjectionBrand]: true,
      id: parentId + '-' + childId,
      d,
    };
    if (!children) {
      children = new Map();
      this.edgeEntries.set(parentId, children);
    }
    if (cached) {
      cached.startX = startX;
      cached.startY = startY;
      cached.endX = endX;
      cached.endY = endY;
      cached.elbowOffset = elbowOffset;
      cached.sameTrack = sameTrack;
      cached.orientation = orientation;
      cached.projection = projection;
      cached.lastSeenPass = pass;
    } else {
      const geometry: TreeEdgeGeometry = {
        startX,
        startY,
        endX,
        endY,
        elbowOffset,
        sameTrack,
        orientation,
      };
      children.set(childId, { ...geometry, projection, lastSeenPass: pass });
    }
    return projection;
  }

  finishEdgePass(
    pass: TreeEdgeProjectionPass,
    candidates: TreeEdgeProjection[],
  ): readonly TreeEdgeProjection[] {
    if (this.activeEdgePass !== pass) {
      throw new Error('TreeWidget edge projection pass cannot be finished out of order.');
    }
    for (const [parentId, children] of this.edgeEntries) {
      for (const [childId, entry] of children) {
        if (entry.lastSeenPass !== pass) children.delete(childId);
      }
      if (children.size === 0) this.edgeEntries.delete(parentId);
    }
    this.activeEdgePass = null;

    const previous = this.lastEdgeList;
    if (sameReferences(previous, candidates)) return previous;
    this.lastEdgeList = candidates;
    return candidates;
  }

  abortEdgePass(pass: TreeEdgeProjectionPass): void {
    if (this.activeEdgePass === pass) this.activeEdgePass = null;
  }

  clear(): void {
    if (this.activeNodePass !== null || this.activeEdgePass !== null) {
      throw new Error('TreeWidget projection cache cannot clear during an active pass.');
    }
    this.nodeEntries.clear();
    this.edgeEntries.clear();
    this.lastNodeList = null;
    this.lastEdgeList = null;
  }

  /** Opaque identity witnesses for deterministic ownership/reuse tests. */
  nodeProjectionIdentity(id: NodeId): object | undefined {
    return this.nodeEntries.get(id)?.projection;
  }

  edgeProjectionIdentity(parentId: NodeId, childId: NodeId): object | undefined {
    return this.edgeEntries.get(parentId)?.get(childId)?.projection;
  }
}
