/**
 * src/engine/tree-navigation.ts
 *
 * Domain-neutral LCA traversal over a rooted tree. Tree lookup,
 * cursor mutation, branch-memory write-through, and state-delta
 * application are supplied as typed capabilities. This module has
 * no dependency on a particular board, node, or delta representation.
 *
 * License: Public Domain (The Unlicense)
 */

export interface TreeNavigationPort<TState, TNodeId extends PropertyKey, TNode, TDelta> {
  /** The current cursor position in the caller's state. */
  currentNodeId(state: TState): TNodeId;
  /** Root-to-target path; the caller owns path validity and ordering. */
  pathTo(state: TState, nodeId: TNodeId): readonly TNodeId[];
  /** Resolve one node in the supplied state. Missing ids must fail loudly. */
  nodeAt(state: TState, nodeId: TNodeId): TNode;
  parentId(node: TNode): TNodeId | null;
  childIds(node: TNode): readonly TNodeId[];
  deltaFor(node: TNode): TDelta | null;
  setActiveChildIndex(node: TNode, index: number): void;
  setCurrentNodeId(state: TState, nodeId: TNodeId): void;
  /** Persist the target as the last visited descendant for every target-path node. */
  rememberDescendant(state: TState, ancestorId: TNodeId, targetId: TNodeId): void;
}

/**
 * State-specific undo/redo operations. prepare() derives any context
 * needed for replay once, after undo has completed, rather than
 * recalculating it per delta.
 */
export interface DeltaApplier<TState, TNode, TDelta, TContext> {
  undo(state: TState, delta: TDelta, node: TNode): void;
  prepare(state: TState): TContext;
  redo(state: TState, delta: TDelta, node: TNode, context: TContext): void;
}

/**
 * Move the cursor to targetId by undoing from the current node to the
 * lowest common ancestor, then replaying from that ancestor to target.
 * The generic state/node/delta relationship is expressed by the two
 * required ports; the algorithm itself has no domain-specific reads.
 */
export function navigateToInTree<
  TState,
  TNodeId extends PropertyKey,
  TNode,
  TDelta,
  TContext,
>(
  state: TState,
  targetId: TNodeId,
  tree: TreeNavigationPort<TState, TNodeId, TNode, TDelta>,
  applier: DeltaApplier<TState, TNode, TDelta, TContext>,
): void {
  if (tree.currentNodeId(state) === targetId) return;

  const currentPath = tree.pathTo(state, tree.currentNodeId(state));
  const targetPath = tree.pathTo(state, targetId);

  let lcaIndex = 0;
  while (
    lcaIndex < currentPath.length &&
    lcaIndex < targetPath.length &&
    currentPath[lcaIndex] === targetPath[lcaIndex]
  ) {
    lcaIndex++;
  }

  for (let i = currentPath.length - 1; i >= lcaIndex; i--) {
    const node = tree.nodeAt(state, currentPath[i]);
    const delta = tree.deltaFor(node);
    if (delta !== null) applier.undo(state, delta, node);
  }

  const context = applier.prepare(state);
  for (let i = lcaIndex; i < targetPath.length; i++) {
    const nodeId = targetPath[i];
    const node = tree.nodeAt(state, nodeId);
    const parentId = tree.parentId(node);

    if (parentId !== null) {
      const parent = tree.nodeAt(state, parentId);
      const childIndex = tree.childIds(parent).indexOf(nodeId);
      if (childIndex !== -1) tree.setActiveChildIndex(parent, childIndex);
    }

    const delta = tree.deltaFor(node);
    if (delta !== null) applier.redo(state, delta, node, context);
  }

  tree.setCurrentNodeId(state, targetId);
  for (const ancestorId of targetPath) {
    tree.rememberDescendant(state, ancestorId, targetId);
  }
}
