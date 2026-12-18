/**
 * frontend/src/engine/ownership-smart-mode.ts
 *
 * Pure policy for the adaptive ownership facet. KataGo PV turn positions are
 * real-move counts, not tree-node indices; callers supply the predecessor and
 * destination turn indices derived from the same root-to-current path.
 *
 * License: Public Domain (The Unlicense)
 */
import type { Move, StoneColor } from '../types/game';
import { fromGtp } from './util';
import { OWNERSHIP_DELTA_THRESHOLD_RANGE } from '../types/analysis';

export interface OwnershipPvEvidence {
  /** KataGo turn index for the position from which the PV was searched. */
  readonly turnNumber: number;
  /** Side to move at that position. */
  readonly currentPlayer: StoneColor;
  /** First entry is the candidate move; empty PVs are valid absence. */
  readonly principalVariation: readonly string[];
}

export interface OwnershipMoveTransition {
  readonly move: Move;
  /** Real-move count at the position immediately before the played move. */
  readonly previousTurnNumber: number;
  /** Real-move count at the position reached by the played move. */
  readonly currentTurnNumber: number;
}

/**
 * True only when a predecessor analysis actually predicts this exact played
 * move. The packet must describe the predecessor position, the PV must extend
 * through the move's turn, and the player/coordinate (including pass) agree.
 *
 * Malformed/empty PV evidence is a non-match, not an exception or an implicit
 * match. The smart-mode caller then evaluates the ownership delta instead.
 */
export function pvPredictsPlayedMove(
  evidence: OwnershipPvEvidence,
  transition: OwnershipMoveTransition,
  boardSize: number,
): boolean {
  const turnDistance = transition.currentTurnNumber - transition.previousTurnNumber;
  if (
    !Number.isSafeInteger(evidence.turnNumber)
    || evidence.turnNumber !== transition.previousTurnNumber
    || !Number.isSafeInteger(transition.previousTurnNumber)
    || !Number.isSafeInteger(transition.currentTurnNumber)
    || turnDistance !== 1
    || !Array.isArray(evidence.principalVariation)
    || evidence.principalVariation.length < turnDistance
    || evidence.turnNumber + evidence.principalVariation.length < transition.currentTurnNumber
    || evidence.currentPlayer !== transition.move.color
    || !Number.isSafeInteger(boardSize)
    || boardSize <= 0
  ) {
    return false;
  }

  const firstMove = evidence.principalVariation[0];
  if (typeof firstMove !== 'string' || firstMove.length === 0) return false;

  if (transition.move.type === 'pass') {
    return firstMove.toLowerCase() === 'pass';
  }

  try {
    const predictedPoint = fromGtp(firstMove, boardSize);
    return predictedPoint !== null
      && predictedPoint.x === transition.move.x
      && predictedPoint.y === transition.move.y;
  } catch {
    // A malformed KataGo PV cannot establish a match. It remains eligible
    // for the ordinary checked ownership-delta branch.
    return false;
  }
}

export type SmartOwnershipFacetChoice =
  | { readonly kind: 'absolute' }
  | { readonly kind: 'delta' }
  | { readonly kind: 'unavailable'; readonly reason: 'invalid-threshold' | 'invalid-supremum-norm' };

/**
 * Apply the scalar cutoff to the raw (pre-normalization) L-infinity distance.
 * Equality belongs to the base-map side: only a value strictly above the
 * configured cutoff selects the delta facet.
 */
export function chooseSmartOwnershipFacet(
  supremumNorm: number,
  threshold: number,
): SmartOwnershipFacetChoice {
  const [minimum, maximum] = OWNERSHIP_DELTA_THRESHOLD_RANGE;
  if (!Number.isFinite(threshold) || threshold < minimum || threshold > maximum) {
    return { kind: 'unavailable', reason: 'invalid-threshold' };
  }
  if (!Number.isFinite(supremumNorm) || supremumNorm < minimum || supremumNorm > maximum) {
    return { kind: 'unavailable', reason: 'invalid-supremum-norm' };
  }
  return supremumNorm <= threshold ? { kind: 'absolute' } : { kind: 'delta' };
}
