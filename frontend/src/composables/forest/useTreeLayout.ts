/**
 * src/composables/forest/useTreeLayout.ts
 *
 * Pluggable Tree Layout Composable.
 *
 * The layout boundary consumes one validated RootedGameTree value. It never
 * attempts to infer the owner-authoritative root from the node collection.
 *
 * License: Public Domain (The Unlicense)
 */

import { shallowRef, watchEffect, markRaw, type Ref } from 'vue';
import type { RootedGameTree } from '../../types';
import {
  computeLayout,
  filterToExpandedSubtree,
  type LayoutResult,
} from '../../engine/tree';
import type { TreeExpansionState } from './useTreeExpansion';

/** A pure layout algorithm over one coherent, validated rooted graph. */
export type TreeLayoutAlgorithm = (tree: RootedGameTree) => LayoutResult;

export interface TreeLayoutState {
  readonly layout: Ref<LayoutResult>;
}

export const gridTreeLayout: TreeLayoutAlgorithm = computeLayout;

const EMPTY_LAYOUT: LayoutResult = {
  positions: new Map(),
  cols: 1,
  rows: 1,
};

/**
 * Returns a reactive LayoutResult that recomputes when graph content or
 * expansion state changes. The RootedGameTree contract was validated at the
 * owner-to-consumer boundary before this composable was called.
 */
export function useTreeLayout(
  treeRef: Ref<RootedGameTree>,
  algorithm: TreeLayoutAlgorithm = gridTreeLayout,
  expansion?: TreeExpansionState,
): TreeLayoutState {
  const layout = shallowRef<LayoutResult>(markRaw({ ...EMPTY_LAYOUT }));

  watchEffect(() => {
    const tree = treeRef.value;

    // Read the shallow visibility-map ref to register the dependency.
    // The composable mutates only affected parent sets, then triggerRef
    // publishes one invalidation per logical toggle/path-reveal operation.
    void expansion?.expandedBranches.value;

    const treeToLayout = expansion
      ? filterToExpandedSubtree(tree, expansion.isBranchRevealed)
      : tree;

    layout.value = markRaw(algorithm(treeToLayout));
  });

  return { layout };
}
