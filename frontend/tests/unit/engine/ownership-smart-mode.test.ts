/**
 * tests/unit/engine/ownership-smart-mode.test.ts
 *
 * Smart ownership's move/PV alignment and raw L-infinity cutoff contract.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import type { Move } from '../../../src/types/game';
import {
  chooseSmartOwnershipFacet,
  pvPredictsPlayedMove,
  type OwnershipMoveTransition,
  type OwnershipPvEvidence,
} from '../../../src/engine/ownership-smart-mode';

const transition: OwnershipMoveTransition = {
  move: { x: 3, y: 3, color: 'B', type: 'place' },
  previousTurnNumber: 12,
  currentTurnNumber: 13,
};

const matchingPv: OwnershipPvEvidence = {
  turnNumber: 12,
  currentPlayer: 'B',
  principalVariation: ['D4', 'Q16'],
};

describe('pvPredictsPlayedMove', () => {
  it('accepts a matching first PV move when the PV reaches the current turn', () => {
    expect(pvPredictsPlayedMove(matchingPv, transition, 19)).toBe(true);
  });

  it('rejects empty and too-short PVs instead of treating absent evidence as a match', () => {
    expect(pvPredictsPlayedMove({ ...matchingPv, principalVariation: [] }, transition, 19)).toBe(false);
  });

  it('rejects a packet from a different predecessor turn', () => {
    expect(pvPredictsPlayedMove({ ...matchingPv, turnNumber: 11 }, transition, 19)).toBe(false);
  });

  it('rejects a mismatched player or first move', () => {
    expect(pvPredictsPlayedMove({ ...matchingPv, currentPlayer: 'W' }, transition, 19)).toBe(false);
    expect(pvPredictsPlayedMove({ ...matchingPv, principalVariation: ['C4'] }, transition, 19)).toBe(false);
  });

  it('handles pass as a first PV move without confusing it with an invalid coordinate', () => {
    const passMove: Move = { x: 0, y: 0, color: 'B', type: 'pass' };
    expect(pvPredictsPlayedMove(
      { ...matchingPv, principalVariation: ['pass', 'D4'] },
      { ...transition, move: passMove },
      19,
    )).toBe(true);
    expect(pvPredictsPlayedMove(
      { ...matchingPv, principalVariation: ['??'] },
      transition,
      19,
    )).toBe(false);
  });

  it('requires a one-turn transition', () => {
    expect(pvPredictsPlayedMove(
      matchingPv,
      { ...transition, currentTurnNumber: 14 },
      19,
    )).toBe(false);
  });
});

describe('chooseSmartOwnershipFacet', () => {
  it('uses the base map at or below the raw supremum-norm threshold', () => {
    expect(chooseSmartOwnershipFacet(0, 0)).toEqual({ kind: 'absolute' });
    expect(chooseSmartOwnershipFacet(0.1, 0.1)).toEqual({ kind: 'absolute' });
    expect(chooseSmartOwnershipFacet(0.1001, 0.1)).toEqual({ kind: 'delta' });
  });

  it('uses the declared full domain [0, 2]', () => {
    expect(chooseSmartOwnershipFacet(2, 2)).toEqual({ kind: 'absolute' });
    expect(chooseSmartOwnershipFacet(2, 0)).toEqual({ kind: 'delta' });
    expect(chooseSmartOwnershipFacet(0, 2)).toEqual({ kind: 'absolute' });
  });

  it('refuses an invalid threshold or norm', () => {
    expect(chooseSmartOwnershipFacet(0.2, -0.1)).toEqual({
      kind: 'unavailable', reason: 'invalid-threshold',
    });
    expect(chooseSmartOwnershipFacet(0.2, 2.1)).toEqual({
      kind: 'unavailable', reason: 'invalid-threshold',
    });
    expect(chooseSmartOwnershipFacet(Number.NaN, 0.2)).toEqual({
      kind: 'unavailable', reason: 'invalid-supremum-norm',
    });
  });
});
