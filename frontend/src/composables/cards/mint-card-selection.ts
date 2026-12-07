/**
 * src/composables/cards/mint-card-selection.ts
 *
 * Non-empty mint-target selection contract and its sole defaulting boundary.
 * An empty UI selection is translated once to the current node; downstream
 * card creation receives only a closed single-or-batch value.
 *
 * License: Public Domain (The Unlicense)
 */

import type { NodeId } from '../../types';

export type NonEmptyReadonlyArray<T> = readonly [T, ...T[]];

export type MintTargetSelection =
  | { readonly kind: 'single'; readonly nodeId: NodeId }
  | { readonly kind: 'batch'; readonly nodeIds: NonEmptyReadonlyArray<NodeId> };

export function resolveMintTargetSelection(
  selectedNodeIds: ReadonlySet<NodeId>,
  currentNodeId: NodeId,
): MintTargetSelection {
  const nodeIds = selectedNodeIds.size === 0 ? [currentNodeId] : [...selectedNodeIds];
  const [first, ...rest] = nodeIds;
  if (first === undefined) {
    throw new Error('Mint target selection must contain at least the current node.');
  }
  if (rest.length === 0) return { kind: 'single', nodeId: first };

  const batchNodeIds: NonEmptyReadonlyArray<NodeId> = [first, ...rest];
  return { kind: 'batch', nodeIds: batchNodeIds };
}

export function mintTargetSelectionToSet(selection: MintTargetSelection): ReadonlySet<NodeId> {
  return selection.kind === 'single'
    ? new Set([selection.nodeId])
    : new Set(selection.nodeIds);
}

export function mintTargetSelectionCount(selection: MintTargetSelection): number {
  return selection.kind === 'single' ? 1 : selection.nodeIds.length;
}
