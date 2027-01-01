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

function createTreeNodeProjection(
  id: NodeId,
  px: number,
  py: number,
  ix: number,
  iy: number,
  move: GameNode['move'],
  isBranching: boolean,
  isExpanded: boolean,
  parentIdForToggle: NodeId | '',
  isGameHead: boolean,
  isKnownPosition: boolean,
  isReviewStart: boolean,
  isSelectedForMint: boolean,
  isAnalyzing: boolean,
): TreeNodeProjection {
  return {
    [treeNodeProjectionBrand]: true,
    id,
    px,
    py,
    ix,
    iy,
    move,
    isBranching,
    isExpanded,
    parentIdForToggle,
    isGameHead,
    isKnownPosition,
    isReviewStart,
    isSelectedForMint,
    isAnalyzing,
  };
}

function sameNodeProjection(
  cached: TreeNodeProjection,
  id: NodeId,
  px: number,
  py: number,
  ix: number,
  iy: number,
  move: GameNode['move'],
  isBranching: boolean,
  isExpanded: boolean,
  parentIdForToggle: NodeId | '',
  isGameHead: boolean,
  isKnownPosition: boolean,
  isReviewStart: boolean,
  isSelectedForMint: boolean,
  isAnalyzing: boolean,
): boolean {
  return cached.id === id &&
    cached.px === px &&
    cached.py === py &&
    cached.ix === ix &&
    cached.iy === iy &&
    cached.move === move &&
    cached.isBranching === isBranching &&
    cached.isExpanded === isExpanded &&
    cached.parentIdForToggle === parentIdForToggle &&
    cached.isGameHead === isGameHead &&
    cached.isKnownPosition === isKnownPosition &&
    cached.isReviewStart === isReviewStart &&
    cached.isSelectedForMint === isSelectedForMint &&
    cached.isAnalyzing === isAnalyzing;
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
    id: NodeId,
    px: number,
    py: number,
    ix: number,
    iy: number,
    move: GameNode['move'],
    isBranching: boolean,
    isExpanded: boolean,
    parentIdForToggle: NodeId | '',
    isGameHead: boolean,
    isKnownPosition: boolean,
    isReviewStart: boolean,
    isSelectedForMint: boolean,
    isAnalyzing: boolean,
  ): TreeNodeProjection {
    if (this.activeNodePass !== pass) {
      throw new Error('TreeWidget node projection used outside its active pass.');
    }

    const cached = this.nodeEntries.get(id);
    if (cached) {
      cached.lastSeenPass = pass;
      if (sameNodeProjection(
        cached.projection,
        id,
        px,
        py,
        ix,
        iy,
        move,
        isBranching,
        isExpanded,
        parentIdForToggle,
        isGameHead,
        isKnownPosition,
        isReviewStart,
        isSelectedForMint,
        isAnalyzing,
      )) {
        return cached.projection;
      }
    }

    const projection = createTreeNodeProjection(
      id,
      px,
      py,
      ix,
      iy,
      move,
      isBranching,
      isExpanded,
      parentIdForToggle,
      isGameHead,
      isKnownPosition,
      isReviewStart,
      isSelectedForMint,
      isAnalyzing,
    );
    if (cached) cached.projection = projection;
    else this.nodeEntries.set(id, { projection, lastSeenPass: pass });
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
    parentId: NodeId,
    childId: NodeId,
    startX: number,
    startY: number,
    endX: number,
    endY: number,
    elbowOffset: number,
    sameTrack: boolean,
    orientation: 'vertical' | 'horizontal',
  ): TreeEdgeProjection {
    if (this.activeEdgePass !== pass) {
      throw new Error('TreeWidget edge projection used outside its active pass.');
    }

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
