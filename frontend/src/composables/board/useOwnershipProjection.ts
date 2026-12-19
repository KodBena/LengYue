/**
 * frontend/src/composables/board/useOwnershipProjection.ts
 *
 * Leaf-local ownership source and facet selector for BoardDisplay. Current
 * and comparison analyses are read reactively at explicit (RawKey, NodeId)
 * addresses. Packet/PV availability is kept distinct from ownership-map
 * availability so Smart mode can accept a matching PV even when the
 * predecessor packet omitted ownership. Only the resulting projection crosses
 * into the renderer; BoardWidget does not subscribe to packet-rate data.
 *
 * License: Public Domain (The Unlicense)
 */
import { computed, type ComputedRef } from 'vue';
import type { BoardAnalysisViewContext } from '../../types/analysis-env';
import type { OwnershipScope } from '../../types/analysis';
import type { BoardId } from '../../types/ids';
import type { GameNode, NodeId } from '../../types/game';
import type { KataCoord, Player } from '../../engine/katago/types';
import { getPath } from '../../engine/navigator';
import { decodeBoardArray, getBoardSize } from '../../engine/util';
import { calculateOwnershipDelta } from '../../engine/ownership-delta';
import {
  chooseSmartOwnershipFacet,
  pvPredictsPlayedMove,
  type OwnershipMoveTransition,
  type OwnershipPvEvidence,
} from '../../engine/ownership-smart-mode';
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

/** A delta cell retains its paired current ownership for directional policies. */
export interface OwnershipDeltaCell extends OwnershipCell {
  readonly currentOwnership: number;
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
  | 'analysis-turn-mismatch'
  | 'incompatible-analysis-context'
  | 'board-size-mismatch'
  | 'malformed-ownership-map'
  | 'invalid-ownership-delta-threshold';

/**
 * The current ownership map is an independent input to dots and stone-liveness
 * markers. It is not replaced when the continuous facet selects a comparison.
 */
export type CurrentOwnershipProjection =
  | { readonly kind: 'not-requested' }
  | { readonly kind: 'available'; readonly cells: readonly OwnershipCell[] }
  | { readonly kind: 'unavailable'; readonly reason: OwnershipProjectionUnavailableReason };

/** The continuous-fill layer alone selects one exclusive ownership facet. */
export type OwnershipContinuousFacet =
  | { readonly kind: 'hidden' }
  | { readonly kind: 'absolute'; readonly cells: readonly OwnershipCell[] }
  | { readonly kind: 'delta'; readonly cells: readonly OwnershipDeltaCell[] }
  | { readonly kind: 'unavailable'; readonly reason: OwnershipProjectionUnavailableReason };

/**
 * Product of independent display channels. The current map remains available
 * to marker layers even when comparison analysis is unavailable; only the
 * continuous facet is exclusive.
 *
 * The union prevents a renderable continuous facet from existing without
 * current ownership evidence, and prevents a not-requested projection from
 * carrying either a marker map or a visible fill.
 */
export type OwnershipProjection =
  | {
      readonly currentOwnership: { readonly kind: 'not-requested' };
      readonly continuousFacet: { readonly kind: 'hidden' };
    }
  | {
      readonly currentOwnership: {
        readonly kind: 'unavailable';
        readonly reason: OwnershipProjectionUnavailableReason;
      };
      readonly continuousFacet:
        | { readonly kind: 'hidden' }
        | { readonly kind: 'unavailable'; readonly reason: OwnershipProjectionUnavailableReason };
    }
  | {
      readonly currentOwnership: {
        readonly kind: 'available';
        readonly cells: readonly OwnershipCell[];
      };
      readonly continuousFacet: OwnershipContinuousFacet;
    };

type OwnershipMapRead =
  | { readonly kind: 'available'; readonly values: readonly number[] }
  | { readonly kind: 'unavailable'; readonly reason: 'not-supplied' | 'malformed' };

interface OwnershipReading {
  readonly boardSize: number;
  readonly turnNumber: number;
  readonly currentPlayer: Player;
  readonly principalVariation: readonly KataCoord[];
  readonly ownership: OwnershipMapRead;
}

type OwnershipRead = AnalysisDeltaRead<OwnershipReading, OwnershipProjectionUnavailableReason>;

interface BoardNodeAddress {
  readonly boardId: BoardId;
  readonly nodeId: NodeId;
}

export interface LastMoveTransition extends OwnershipMoveTransition {
  /** Tree node containing the latest actual move. */
  readonly moveNodeId: NodeId;
  /** Exact tree parent, retained for the existing Last move comparison mode. */
  readonly referenceNodeId: NodeId;
  /**
   * Analysis address for the position from which this move was played.
   * KataGo's turnToNodeId maps a real-move turn to its most recent move node;
   * moveless SGF nodes do not own an analysis turn of their own.
   */
  readonly previousAnalysisNodeId: NodeId;
}

function analysisTurnNumberAtNode(nodes: Record<NodeId, GameNode>, nodeId: NodeId): number {
  let turnNumber = 0;
  for (const id of getPath(nodes, nodeId)) {
    if (nodes[id].move !== null) turnNumber += 1;
  }
  return turnNumber;
}

/**
 * Resolve the last actual move and its pre-move turn. The separate analysis
 * address follows KataGo's real-turn mapping: if comment/setup nodes occur
 * between moves, the prior analysis packet is keyed by the previous move node,
 * not by a moveless tree node with the same turn number.
 */
export function findLastMoveTransition(
  nodes: Record<NodeId, GameNode>,
  currentNodeId: NodeId,
): LastMoveTransition | null {
  const path = getPath(nodes, currentNodeId);
  let turnNumber = 0;
  let previousMoveNodeId: NodeId | null = path[0] ?? null;
  let latest: LastMoveTransition | null = null;

  for (const id of path) {
    const node = nodes[id];
    if (node.move === null) continue;
    turnNumber += 1;
    if (node.parent !== null && previousMoveNodeId !== null) {
      latest = {
        moveNodeId: id,
        referenceNodeId: node.parent,
        previousAnalysisNodeId: previousMoveNodeId,
        move: node.move,
        previousTurnNumber: turnNumber - 1,
        currentTurnNumber: turnNumber,
      };
    }
    previousMoveNodeId = id;
  }
  return latest;
}

/** Public pure resolver retained for consumers that need only the before-position. */
export function findLastMoveReferenceNode(
  nodes: Record<NodeId, GameNode>,
  currentNodeId: NodeId,
): NodeId | null {
  return findLastMoveTransition(nodes, currentNodeId)?.referenceNodeId ?? null;
}

function unavailable(reason: OwnershipProjectionUnavailableReason): OwnershipRead {
  return { kind: 'unavailable', reason };
}

function readOwnershipMap(
  values: readonly number[] | undefined,
  boardSize: number,
): OwnershipMapRead {
  if (values === undefined) return { kind: 'unavailable', reason: 'not-supplied' };
  if (!Array.isArray(values) || values.length !== boardSize * boardSize) {
    return { kind: 'unavailable', reason: 'malformed' };
  }
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < -1 || value > 1) {
      return { kind: 'unavailable', reason: 'malformed' };
    }
  }
  return { kind: 'available', values };
}

function readAnalysis(
  address: BoardNodeAddress,
  side: 'current' | 'reference',
  expectedTurnNumber: number,
  suppliedContext?: BoardAnalysisViewContext,
): OwnershipRead {
  const board = boardsById.value[address.boardId];
  if (!board) {
    return unavailable(side === 'current' ? 'current-board-unavailable' : 'reference-board-unavailable');
  }
  if (!board.nodes[address.nodeId]) {
    return unavailable(side === 'current' ? 'current-node-unavailable' : 'reference-node-unavailable');
  }

  const context = suppliedContext ?? deriveBoardAnalysisViewContext(address.boardId);
  if (context.kind !== 'ready') {
    return unavailable(side === 'current' ? 'current-context-unavailable' : 'reference-context-unavailable');
  }
  const raw = ledger.getRaw(context.rawKey, address.nodeId);
  if (!raw) {
    return unavailable(side === 'current' ? 'current-analysis-unavailable' : 'reference-analysis-unavailable');
  }

  // RawAnalysis.turnNumber is KataGo's count of real moves. The caller passes
  // the path-derived count from the memoized transition/reference resolver;
  // packet updates do not need to rewalk the game tree.
  if (raw.turnNumber !== expectedTurnNumber) return unavailable('analysis-turn-mismatch');

  const boardSize = getBoardSize(board);
  return {
    kind: 'available',
    rawKey: context.rawKey,
    value: {
      boardSize,
      turnNumber: raw.turnNumber,
      currentPlayer: raw.rootInfo.currentPlayer,
      principalVariation: raw.moveInfos[0]?.pv ?? [],
      ownership: readOwnershipMap(raw.ownership, boardSize),
    },
  };
}

function referenceAddress(
  scope: OwnershipScope,
  boardId: BoardId,
  transition: LastMoveTransition | null,
): BoardNodeAddress | OwnershipProjectionUnavailableReason {
  if (scope === 'reference') {
    const selected: ReferenceNodeAddress | null = selectedReferenceNode.value;
    return selected ?? 'reference-not-selected';
  }
  if (scope === 'last-move') {
    return transition === null
      ? 'no-previous-move'
      : { boardId, nodeId: transition.referenceNodeId };
  }
  if (scope === 'smart') {
    return transition === null
      ? 'no-previous-move'
      : { boardId, nodeId: transition.previousAnalysisNodeId };
  }
  return 'no-previous-move';
}

function ownershipUnavailableReason(
  map: Extract<OwnershipMapRead, { readonly kind: 'unavailable' }>,
  side: 'current' | 'reference',
): OwnershipProjectionUnavailableReason {
  return map.reason === 'malformed'
    ? 'malformed-ownership-map'
    : side === 'current' ? 'current-ownership-unavailable' : 'reference-ownership-unavailable';
}

function currentOwnershipProjection(reading: OwnershipRead): Exclude<
  CurrentOwnershipProjection,
  { readonly kind: 'not-requested' }
> {
  if (reading.kind === 'unavailable') {
    return { kind: 'unavailable', reason: reading.reason };
  }
  if (reading.value.ownership.kind === 'unavailable') {
    return {
      kind: 'unavailable',
      reason: ownershipUnavailableReason(reading.value.ownership, 'current'),
    };
  }
  return {
    kind: 'available',
    cells: decodeBoardArray(reading.value.ownership.values, reading.value.boardSize),
  };
}

type DeltaRead =
  | {
      readonly kind: 'available';
      readonly cells: readonly OwnershipDeltaCell[];
      readonly supremumNorm: number;
    }
  | { readonly kind: 'unavailable'; readonly reason: OwnershipProjectionUnavailableReason };

function deltaProjection(current: OwnershipReading, reference: OwnershipReading): DeltaRead {
  if (current.ownership.kind === 'unavailable') {
    return { kind: 'unavailable', reason: ownershipUnavailableReason(current.ownership, 'current') };
  }
  if (reference.ownership.kind === 'unavailable') {
    return { kind: 'unavailable', reason: ownershipUnavailableReason(reference.ownership, 'reference') };
  }
  if (current.boardSize !== reference.boardSize) {
    return { kind: 'unavailable', reason: 'board-size-mismatch' };
  }
  const delta = calculateOwnershipDelta(
    current.ownership.values,
    reference.ownership.values,
    current.boardSize,
  );
  if (delta.kind === 'unavailable') {
    return {
      kind: 'unavailable',
      reason: delta.reason === 'board-size-mismatch' ? 'board-size-mismatch' : 'malformed-ownership-map',
    };
  }
  const decoded = decodeBoardArray(delta.values, current.boardSize);
  const cells: OwnershipDeltaCell[] = [];
  for (let index = 0; index < decoded.length; index += 1) {
    const cell = decoded[index];
    const currentOwnership = current.ownership.values[index];
    if (!cell || currentOwnership === undefined) {
      return { kind: 'unavailable', reason: 'malformed-ownership-map' };
    }
    cells.push({ ...cell, currentOwnership });
  }
  return {
    kind: 'available',
    cells,
    supremumNorm: delta.supremumNorm,
  };
}

/**
 * Owns the sole reactive ownership subscription for the board. The scope
 * selects exactly one facet: 'none' is absolute; comparison scopes are
 * exclusive; 'smart' selects absolute when the preceding PV predicts the
 * actual move or the raw delta's L-infinity norm is within its scalar cutoff.
 */
export function useOwnershipProjection(
  getBoardId: () => BoardId,
  getCurrentNodeId: () => NodeId,
  getNodes: () => Record<NodeId, GameNode>,
  getAnalysisViewContext: () => BoardAnalysisViewContext,
): ComputedRef<OwnershipProjection> {
  const lastMoveTransition = computed(
    () => findLastMoveTransition(getNodes(), getCurrentNodeId()),
  );

  // The selected reference can be any node/board, but its turn coordinate
  // changes only when that identity or its game-tree path changes. Memoize
  // it separately so reactive ledger packet updates remain O(1) in path depth.
  const selectedReferenceTurnNumber = computed<number | null>(() => {
    const selected = selectedReferenceNode.value;
    if (!selected) return null;
    const board = boardsById.value[selected.boardId];
    if (!board || !board.nodes[selected.nodeId]) return null;
    return analysisTurnNumberAtNode(board.nodes, selected.nodeId);
  });

  const readCurrent = (): OwnershipRead => {
    const transition = lastMoveTransition.value;
    return readAnalysis(
      { boardId: getBoardId(), nodeId: getCurrentNodeId() },
      'current',
      transition?.currentTurnNumber ?? 0,
      getAnalysisViewContext(),
    );
  };

  const readReference = (): OwnershipRead => {
    const scope = store.session.ui.ownershipScope;
    const transition = lastMoveTransition.value;
    const address = referenceAddress(scope, getBoardId(), transition);
    if (typeof address === 'string') return unavailable(address);

    // Both comparison scopes resolve to the previous real-move turn. Only
    // the user-selected reference needs an independently memoized path count.
    const expectedTurnNumber = scope === 'reference'
      ? selectedReferenceTurnNumber.value ?? 0
      : transition?.previousTurnNumber ?? 0;
    return readAnalysis(address, 'reference', expectedTurnNumber);
  };

  // Share one reactive current-packet read between the independent marker
  // channel and the paired comparison. The reference read is lazy: marker-only
  // display does not require a comparison packet.
  const currentAnalysis = computed(() => readCurrent());
  const pairedAnalysis = useAnalysisDeltaSubscriber<OwnershipReading, OwnershipProjectionUnavailableReason>(
    () => currentAnalysis.value,
    readReference,
  );

  return computed<OwnershipProjection>(() => {
    const layers = store.session.ui.overlayLayers.ownership;
    if (!layers.continuous && !layers.dots && !layers.liveness) {
      return {
        currentOwnership: { kind: 'not-requested' },
        continuousFacet: { kind: 'hidden' },
      };
    }

    // This channel is projected from the current packet alone. It survives
    // missing/incompatible reference evidence and never follows the selected
    // continuous facet.
    const currentOwnership = currentOwnershipProjection(currentAnalysis.value);
    if (currentOwnership.kind === 'unavailable') {
      return {
        currentOwnership,
        continuousFacet: layers.continuous
          ? { kind: 'unavailable', reason: currentOwnership.reason }
          : { kind: 'hidden' },
      };
    }

    if (!layers.continuous) {
      return { currentOwnership, continuousFacet: { kind: 'hidden' } };
    }

    const scope: OwnershipScope = store.session.ui.ownershipScope;
    if (scope === 'none') {
      return {
        currentOwnership,
        continuousFacet: { kind: 'absolute', cells: currentOwnership.cells },
      };
    }

    const pair = pairedAnalysis.value;
    if (pair.kind === 'unavailable') {
      return {
        currentOwnership,
        continuousFacet: { kind: 'unavailable', reason: pair.reason },
      };
    }

    if (scope === 'smart') {
      const transition = lastMoveTransition.value;
      if (transition === null) {
        return {
          currentOwnership,
          continuousFacet: { kind: 'unavailable', reason: 'no-previous-move' },
        };
      }
      const pvEvidence: OwnershipPvEvidence = {
        turnNumber: pair.reference.turnNumber,
        currentPlayer: pair.reference.currentPlayer,
        principalVariation: pair.reference.principalVariation,
      };
      if (pvPredictsPlayedMove(pvEvidence, transition, pair.reference.boardSize)) {
        return {
          currentOwnership,
          continuousFacet: { kind: 'absolute', cells: currentOwnership.cells },
        };
      }
    }

    const delta = deltaProjection(pair.current, pair.reference);
    if (delta.kind === 'unavailable') {
      return {
        currentOwnership,
        continuousFacet: { kind: 'unavailable', reason: delta.reason },
      };
    }

    if (scope === 'smart') {
      const choice = chooseSmartOwnershipFacet(
        delta.supremumNorm,
        store.session.ui.ownershipDeltaThreshold,
      );
      if (choice.kind === 'unavailable') {
        return {
          currentOwnership,
          continuousFacet: {
            kind: 'unavailable',
            reason: 'invalid-ownership-delta-threshold',
          },
        };
      }
      if (choice.kind === 'absolute') {
        return {
          currentOwnership,
          continuousFacet: { kind: 'absolute', cells: currentOwnership.cells },
        };
      }
    }

    return {
      currentOwnership,
      continuousFacet: { kind: 'delta', cells: delta.cells },
    };
  });
}
