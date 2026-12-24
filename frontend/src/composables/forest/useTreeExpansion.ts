/**
 * src/composables/forest/useTreeExpansion.ts
 *
 * Per-edge visibility state for the Go game tree. The first child of each
 * node is the always-visible mainline; each later parent→child edge is an
 * independently revealed variation edge.
 *
 * ensureVisible is cursor-driven: it reveals only the non-mainline edges on
 * the path to the current node. toggle is the explicit user operation: it
 * opens every variation edge from one branch point when any is hidden, and
 * collapses all of them when all are open.
 *
 * The nested parent→children map keeps endpoint identity structural: no
 * composite string is minted on reads, and each mutation touches only the
 * affected fork's child set. A shallow ref publishes one invalidation after
 * each logical operation rather than copying the whole visibility structure.
 *
 * License: Public Domain (The Unlicense)
 */
import { shallowRef, triggerRef, type ShallowRef } from 'vue';
import type { GameNodeMap, NodeId, RootToCurrentPath } from '../../types';

export type TreeExpansionToggleResult =
  | { readonly kind: 'no-op'; readonly reason: 'not-a-fork' }
  | { readonly kind: 'expanded' }
  | {
      readonly kind: 'collapsed';
      readonly cursor:
        | { readonly kind: 'preserved' }
        | { readonly kind: 'relocated-to-fork'; readonly nodeId: NodeId };
    };

export interface TreeExpansionState {
  /** Variation child identities grouped under their parent node identity. */
  readonly expandedBranches: Readonly<ShallowRef<ReadonlyMap<NodeId, ReadonlySet<NodeId>>>>;
  /** Whether this exact variation edge is visible. Mainline edges are implicit. */
  readonly isBranchRevealed: (parentId: NodeId, childId: NodeId) => boolean;
  /** True only when the parent has variation children and every one is revealed. */
  readonly isBranchExpanded: (nodes: GameNodeMap, parentId: NodeId) => boolean;
  /**
   * Toggle every variation edge at a fork. On collapse, the root-to-current
   * path determines whether the cursor would be hidden; if it enters through
   * a non-mainline child, the caller receives a typed relocation to the fork.
   * A branded RootToCurrentPath prevents confusing the active root-to-leaf
   * line with the explicitly selected cursor path.
   */
  readonly toggle: (
    nodes: GameNodeMap,
    parentId: NodeId,
    currentPath: RootToCurrentPath | null,
  ) => TreeExpansionToggleResult;
  /**
   * Low-level reset of local reveal state only; it does not inspect or move
   * the board cursor. It is not a user-facing collapse-all command. Any
   * future caller that exposes this as an action must accept the selected
   * RootToCurrentPath and apply the same board-scoped relocation contract
   * as toggle. There is currently no production call site.
   */
  readonly collapseAll: () => void;
  /** Reveal only the non-mainline edges along the path to nodeId. */
  readonly ensureVisible: (nodes: GameNodeMap, nodeId: NodeId) => void;
}

export function useTreeExpansion(): TreeExpansionState {
  const mutableExpandedBranches = new Map<NodeId, Set<NodeId>>();
  const expandedBranches = shallowRef<ReadonlyMap<NodeId, ReadonlySet<NodeId>>>(mutableExpandedBranches);

  const isBranchRevealed = (parentId: NodeId, childId: NodeId): boolean =>
    expandedBranches.value.get(parentId)?.has(childId) ?? false;

  const isBranchExpanded = (nodes: GameNodeMap, parentId: NodeId): boolean => {
    const children = nodes[parentId]?.children;
    if (!children || children.length <= 1) return false;

    const expandedChildren = expandedBranches.value.get(parentId);
    if (!expandedChildren) return false;

    for (let index = 1; index < children.length; index++) {
      if (!expandedChildren.has(children[index])) return false;
    }
    return true;
  };

  const toggle = (
    nodes: GameNodeMap,
    parentId: NodeId,
    currentPath: RootToCurrentPath | null,
  ): TreeExpansionToggleResult => {
    const children = nodes[parentId]?.children;
    if (!children || children.length <= 1) {
      return { kind: 'no-op', reason: 'not-a-fork' };
    }

    const expandedChildren = mutableExpandedBranches.get(parentId);
    let collapse = true;
    for (let index = 1; index < children.length; index++) {
      if (!expandedChildren?.has(children[index])) {
        collapse = false;
        break;
      }
    }

    if (collapse) {
      // Resolve the first edge below this fork on the selected cursor path.
      // A cursor on the mainline or outside this fork remains visible after
      // collapse; a cursor entering through any variation edge must move to
      // the fork itself so the explicit collapse is not undone by ensureVisible.
      const pathIndex = currentPath?.indexOf(parentId) ?? -1;
      const childOnPath = pathIndex >= 0 ? currentPath?.[pathIndex + 1] : undefined;
      const childIndex = childOnPath === undefined ? -1 : children.indexOf(childOnPath);

      // Removing the parent entry also discards any stale child ids left by
      // a deleted variation under this same fork.
      mutableExpandedBranches.delete(parentId);
      triggerRef(expandedBranches);

      return {
        kind: 'collapsed',
        cursor: childIndex > 0
          ? { kind: 'relocated-to-fork', nodeId: parentId }
          : { kind: 'preserved' },
      };
    }

    // This operation is an explicit user action, so rebuilding only this
    // fork's set is cheap and also prunes deleted/replaced child ids.
    const next = new Set<NodeId>();
    for (let index = 1; index < children.length; index++) {
      next.add(children[index]);
    }
    mutableExpandedBranches.set(parentId, next);
    triggerRef(expandedBranches);
    return { kind: 'expanded' };
  };

  const collapseAll = (): void => {
    if (mutableExpandedBranches.size === 0) return;
    mutableExpandedBranches.clear();
    triggerRef(expandedBranches);
  };

  const ensureVisible = (nodes: GameNodeMap, nodeId: NodeId): void => {
    let changed = false;
    let childId = nodeId;
    let parentId = nodes[childId]?.parent ?? null;

    // Walk the strict ancestor chain while retaining each parent→child
    // relation. Routing through getPath and deriving its edge sequence is
    // sound but behaviour-adjacent to the ADR-0010 nav-cost guard; keep the
    // path-consolidation debt visible rather than change traversal cost here.
    while (parentId) {
      const parent = nodes[parentId];
      if (!parent) break;
      const childIndex = parent.children[0] === childId
        ? 0
        : parent.children.indexOf(childId);

      if (childIndex > 0) {
        let expandedChildren = mutableExpandedBranches.get(parentId);
        if (!expandedChildren) {
          expandedChildren = new Set<NodeId>();
          mutableExpandedBranches.set(parentId, expandedChildren);
        }
        if (!expandedChildren.has(childId)) {
          expandedChildren.add(childId);
          changed = true;
        }
      }

      childId = parentId;
      parentId = parent.parent;
    }

    if (changed) triggerRef(expandedBranches);
  };

  return {
    expandedBranches,
    isBranchRevealed,
    isBranchExpanded,
    toggle,
    collapseAll,
    ensureVisible,
  };
}
