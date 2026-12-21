/**
 * src/composables/forest/useTreeExpansion.ts
 *
 * Per-branch visibility state for the Go game tree. The first child of each
 * node is the always-visible mainline; each later parent→child edge is an
 * independently revealed variation edge.
 *
 * ensureVisible is cursor-driven: it reveals only the non-mainline edges on
 * the path to the current node. toggle is the explicit user operation: it
 * opens every variation edge from one branch point when any is hidden, and
 * collapses all of them when all are open.
 *
 * License: Public Domain (The Unlicense)
 */
import { ref, type Ref } from 'vue';
import type { BranchKey, GameNodeMap, NodeId } from '../../types';

/**
 * Sole BranchKey constructor. Length prefixes make the pair encoding
 * injective even when either NodeId contains punctuation (NodeId is only a
 * string brand; it is not constrained to UUID syntax or a delimiter-free
 * alphabet). The assertion mints the brand at its declared construction site.
 */
export function treeBranchKey(parentId: NodeId, childId: NodeId): BranchKey {
  const encoded = String(parentId.length) + ':' + parentId +
    String(childId.length) + ':' + childId;
  // Justified brand mint: both typed endpoints are encoded injectively; this is the sole BranchKey constructor.
  return encoded as BranchKey;
}

export interface TreeExpansionState {
  /** Independently revealed directed parent→child variation edges. */
  readonly expandedBranches: Ref<ReadonlySet<BranchKey>>;
  /** Whether this exact variation edge is visible. Mainline edges are implicit. */
  readonly isBranchRevealed: (parentId: NodeId, childId: NodeId) => boolean;
  /** True only when the parent has variation children and every one is revealed. */
  readonly isBranchExpanded: (nodes: GameNodeMap, parentId: NodeId) => boolean;
  /**
   * Toggle all variation edges at a branch point as one explicit user action.
   * The graph is an input because the operation must enumerate the fork's
   * children; no second child registry is maintained.
   */
  readonly toggle: (nodes: GameNodeMap, parentId: NodeId) => void;
  readonly collapseAll: () => void;
  /** Reveal only the non-mainline edges along the path to nodeId. */
  readonly ensureVisible: (nodes: GameNodeMap, nodeId: NodeId) => void;
}

export function useTreeExpansion(): TreeExpansionState {
  const expandedBranches = ref<ReadonlySet<BranchKey>>(new Set<BranchKey>());

  const isBranchRevealed = (parentId: NodeId, childId: NodeId): boolean =>
    expandedBranches.value.has(treeBranchKey(parentId, childId));

  const isBranchExpanded = (nodes: GameNodeMap, parentId: NodeId): boolean => {
    const variationChildren = nodes[parentId]?.children.slice(1) ?? [];
    return variationChildren.length > 0 &&
      variationChildren.every(childId => isBranchRevealed(parentId, childId));
  };

  const toggle = (nodes: GameNodeMap, parentId: NodeId): void => {
    const variationChildren = nodes[parentId]?.children.slice(1);
    if (!variationChildren || variationChildren.length === 0) return;

    const collapse = variationChildren.every(childId =>
      isBranchRevealed(parentId, childId),
    );
    const next = new Set(expandedBranches.value);
    for (const childId of variationChildren) {
      const key = treeBranchKey(parentId, childId);
      if (collapse) next.delete(key);
      else next.add(key);
    }
    // A non-empty fork always changes at least one edge: collapse removes
    // all present variation keys; expansion adds at least one missing key.
    expandedBranches.value = next;
  };

  const collapseAll = (): void => {
    if (expandedBranches.value.size === 0) return;
    expandedBranches.value = new Set<BranchKey>();
  };

  const ensureVisible = (nodes: GameNodeMap, nodeId: NodeId): void => {
    const requiredBranches: BranchKey[] = [];
    let childId = nodeId;
    let parentId = nodes[childId]?.parent ?? null;

    // Annotated exemption (local/hand-rolled-path-walk): walks the strict
    // ancestor chain while retaining each parent→child relation. Routing
    // through getPath and deriving its edge sequence is sound but behaviour-
    // adjacent to the ADR-0010 nav-cost guard; keep the path-consolidation
    // debt visible rather than change traversal cost in this defect fix.
    // eslint-disable-next-line local/hand-rolled-path-walk -- ensureVisible nav-cost guard; path-consolidation arc owns replacing this parent-chain walk
    while (parentId) {
      const parent = nodes[parentId];
      if (!parent) break;
      const childIndex = parent.children.indexOf(childId);
      if (childIndex > 0) requiredBranches.push(treeBranchKey(parentId, childId));
      childId = parentId;
      parentId = parent.parent;
    }

    if (requiredBranches.length === 0) return;
    const current = expandedBranches.value;
    if (requiredBranches.every(key => current.has(key))) return;

    const next = new Set(current);
    for (const key of requiredBranches) next.add(key);
    expandedBranches.value = next;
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
