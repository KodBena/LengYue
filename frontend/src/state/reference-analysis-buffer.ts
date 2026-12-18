/**
 * frontend/src/state/reference-analysis-buffer.ts
 *
 * The workspace's selected comparison node. The buffer owns identity only;
 * analysis remains live in AnalysisLedger and is always read through the
 * source board's canonical BoardAnalysisViewContext.
 *
 * Resource ownership is explicit: closing the source board or resetting the
 * workspace clears the identity so it cannot silently bind to a replacement.
 *
 * License: Public Domain (The Unlicense)
 */
import { computed, shallowRef } from 'vue';
import type { BoardId } from '../types/ids';
import type { NodeId } from '../types/game';
import {
  registerBoardCloseHandler,
  registerWorkspaceResetHandler,
  TeardownOrder,
} from '../store/teardown-registry';

export interface ReferenceNodeAddress {
  readonly boardId: BoardId;
  readonly nodeId: NodeId;
}

const referenceNode = shallowRef<ReferenceNodeAddress | null>(null);

/** Read-only reactive identity for every subscriber and control surface. */
export const selectedReferenceNode = computed(() => referenceNode.value);

/** Replace the selected identity; no analysis packet or mutable ledger value is retained. */
export function setReferenceNode(address: ReferenceNodeAddress): void {
  referenceNode.value = Object.freeze({
    boardId: address.boardId,
    nodeId: address.nodeId,
  });
}

/** Clear the reference explicitly, or from the owner's teardown handlers. */
export function clearReferenceNode(): void {
  referenceNode.value = null;
}

registerBoardCloseHandler({
  label: 'reference-analysis-buffer:clear-board',
  order: TeardownOrder.DEFAULT,
  run: (boardId) => {
    if (referenceNode.value?.boardId === boardId) clearReferenceNode();
  },
});

registerWorkspaceResetHandler({
  label: 'reference-analysis-buffer:clear-workspace',
  run: clearReferenceNode,
});
