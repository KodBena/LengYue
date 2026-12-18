/**
 * frontend/src/composables/board/useOwnershipProjection.ts
 *
 * Leaf-local ownership source and facet selector for BoardDisplay. The current
 * map and comparison map are read from AnalysisLedger at their explicit
 * (BoardAnalysisViewContext, NodeId) addresses. Only the returned projection
 * crosses into the renderer; BoardWidget does not subscribe to packet-rate data.
 *
 * License: Public Domain (The Unlicense)
 */
import { computed, type ComputedRef } from 'vue';
import type { BoardAnalysisViewContext } from '../../types/analysis-env';
import type { OwnershipScope } from '../../types/analysis';
import type { BoardId, NodeId } from '../../types/ids';
import type { GameNode } from '../../types/game';
import { getPath } from '../../engine/navigator';
import { decodeBoardArray, getBoardSize } from '../../engine/util';
import { calculateOwnershipDelta } from '../../engine/ownership-delta';
import { deriveBoardAnalysisViewContext } from '../../state/analysis-config';
import { ledger } from '../../state/analysis-ledger';
import {
  selectedReferenceNode,
  type ReferenceNodeAddress,
} from '../../state/reference-analysis-buffer';
import { boardsById, store } from '../../store';
import {
  useAnalysisDeltaSubscriber,
  type AnalysisDeltaRead,
} from '../analysis/useAnalysisDeltaSubscriber';
export interface OwnershipCell {
  readonly x: number;
  readonly y: number;
  readonly value: number;
}

export type OwnershipProjectionUnavailableReason =
  | 'current-board-unavailable'
  | 'current-node-unavailable'
  | 'current-context-unavailable'
  | 'current-analysis-unavailable'
  | 'current-ownership-unavailable'
  | 'reference-not-selected'
  | 'reference-board-unavailable'
  | 'reference-node-unavailable'
  | 'reference-context-unavailable'
  | 'reference-analysis-unavailable'
  | 'reference-ownership-unavailable'
  | 'no-previous-move'
  | 'incompatible-analysis-context'
  | 'board-size-mismatch'
  | 'malformed-ownership-map';

export type OwnershipProjection =
  | { readonly kind: 'hidden' }
  | { readonly kind: 'absolute'; readonly cells: readonly OwnershipCell[] }
  | { readonly kind: 'delta'; readonly cells: readonly OwnershipCell[] }
  | { readonly kind: 'unavailable'; readonly reason: OwnershipProjectionUnavailableReason };

interface OwnershipReading {
  readonly boardSize: number;
  readonly values: readonly number[];
}

type OwnershipRead = AnalysisDeltaRead<OwnershipReading, OwnershipProjectionUnavailableReason>;

interface BoardNodeAddress {
  readonly boardId: BoardId;
  readonly nodeId: NodeId;
}

function precedingMovePosition(
  nodes: Record<NodeId, GameNode>,
  currentNodeId: NodeId,
): NodeId | null {
  const path = getPath(nodes, currentNodeId);
  for (let index = path.length - 1; index >= 1; index -= 1) {
    const moveNode = nodes[path[index]];
    if (moveNode.move !== null) return moveNode.parent;
  }
  return null;
}

/** Public pure resolver for the 'last-move' scope; moveless nodes are not moves. */
export function findLastMoveReferenceNode(
  nodes: Record<NodeId, GameNode>,
  currentNodeId: NodeId,
): NodeId | null {
  return precedingMovePosition(nodes, currentNodeId);
}

function unavailable(reason: OwnershipProjectionUnavailableReason): OwnershipRead {
  return { kind: 'unavailable', reason };
}

function readOwnership(
  address: BoardNodeAddress,
  suppliedContext?: BoardAnalysisViewContext,
): OwnershipRead {
  const board = boardsById.value[address.boardId];
  if (!board) {
    return unavailable(address.boardId === suppliedContext?.boardId
      ? 'current-board-unavailable'
      : 'reference-board-unavailable');
  }
  if (!board.nodes[address.nodeId]) {
    return unavailable(address.boardId === suppliedContext?.boardId
      ? 'current-node-unavailable'
      : 'reference-node-unavailable');
  }

  const context = suppliedContext ?? deriveBoardAnalysisViewContext(address.boardId);
  if (context.kind !== 'ready') {
    return unavailable(address.boardId === suppliedContext?.boardId
      ? 'current-context-unavailable'
      : 'reference-context-unavailable');
  }
  const raw = ledger.getRaw(context.rawKey, address.nodeId);
  if (!raw) {
    return unavailable(address.boardId === suppliedContext?.boardId
      ? 'current-analysis-unavailable'
      : 'reference-analysis-unavailable');
  }
  const ownership = raw.ownership;
  if (ownership === undefined) {
    return unavailable(address.boardId === suppliedContext?.boardId
      ? 'current-ownership-unavailable'
      : 'reference-ownership-unavailable');
  }

  const boardSize = getBoardSize(board);
  if (ownership.length !== boardSize * boardSize
    || ownership.some(value => !Number.isFinite(value) || value < -1 || value > 1)) {
    return unavailable('malformed-ownership-map');
  }
  return {
    kind: 'available',
    rawKey: context.rawKey,
    value: { boardSize, values: ownership },
  };
}

function referenceAddress(
  scope: OwnershipScope,
  boardId: BoardId,
  nodes: Record<NodeId, GameNode>,
  currentNodeId: NodeId,
): BoardNodeAddress | OwnershipProjectionUnavailableReason {
  if (scope === 'reference') {
    const selected: ReferenceNodeAddress | null = selectedReferenceNode.value;
    return selected ?? 'reference-not-selected';
  }
  const nodeId = precedingMovePosition(nodes, currentNodeId);
  return nodeId === null
    ? 'no-previous-move'
    : { boardId, nodeId };
}

/**
 * Owns the sole reactive ownership subscription for the board. The scope
 * selects exactly one facet: 'none' exposes the absolute map; comparison
 * scopes expose only the delta map and never fall back to the absolute map.
 */
export function useOwnershipProjection(
  getBoardId: () => BoardId,
  getCurrentNodeId: () => NodeId,
  getNodes: () => Record<NodeId, GameNode>,
  getAnalysisViewContext: () => BoardAnalysisViewContext,
): ComputedRef<OwnershipProjection> {
  const readCurrent = (): OwnershipRead => readOwnership(
    { boardId: getBoardId(), nodeId: getCurrentNodeId() },
    getAnalysisViewContext(),
  );

  const readReference = (): OwnershipRead => {
    const scope = store.session.ui.ownershipScope;
    const address = referenceAddress(
      scope,
      getBoardId(),
      getNodes(),
      getCurrentNodeId(),
    );
    if (typeof address === 'string') return unavailable(address);
    return readOwnership(address);
  };

  const pairedAnalysis = useAnalysisDeltaSubscriber<OwnershipReading, OwnershipProjectionUnavailableReason>(
    readCurrent,
    readReference,
  );

  return computed<OwnershipProjection>(() => {
    const scope: OwnershipScope = store.session.ui.ownershipScope;
    if (scope === 'none') {
      const layers = store.session.ui.overlayLayers.ownership;
      if (!layers.continuous && !layers.dots && !layers.liveness) return { kind: 'hidden' };
      const current = readCurrent();
      return current.kind === 'available'
        ? { kind: 'absolute', cells: decodeBoardArray(current.value.values, current.value.boardSize) }
        : { kind: 'unavailable', reason: current.reason };
    }

    const pair = pairedAnalysis.value;
    if (pair.kind === 'unavailable') {
      return { kind: 'unavailable', reason: pair.reason };
    }
    if (pair.current.boardSize !== pair.reference.boardSize) {
      return { kind: 'unavailable', reason: 'board-size-mismatch' };
    }
    const delta = calculateOwnershipDelta(
      pair.current.values,
      pair.reference.values,
      pair.current.boardSize,
    );
    if (delta.kind === 'unavailable') {
      return {
        kind: 'unavailable',
        reason: delta.reason === 'board-size-mismatch'
          ? 'board-size-mismatch'
          : 'malformed-ownership-map',
      };
    }
    return {
      kind: 'delta',
      cells: decodeBoardArray(delta.values, pair.current.boardSize),
    };
  });
}
