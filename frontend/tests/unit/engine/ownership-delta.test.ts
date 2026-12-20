/**
 * tests/unit/engine/ownership-delta.test.ts
 *
 * Ownership comparison algebra and replaceable visual transfer functions.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import { findLastMoveReferenceNode, findLastMoveTransition } from '../../../src/composables/board/useOwnershipProjection';
import type { GameNode, NodeId } from '../../../src/types/game';
import {
  calculateOwnershipDelta,
  ownershipAbsoluteStyle,
  ownershipDeltaDirectionEligible,
  ownershipDeltaOpacityPolicy,
  ownershipDeltaRamp,
  ownershipDeltaStyle,
  ownershipDeltaTransform,
  ownershipSignalOpacity,
  OWNERSHIP_DELTA_NEGATIVE_COLOR,
  OWNERSHIP_DELTA_POSITIVE_COLOR,
} from '../../../src/engine/ownership-delta';
import { DEFAULT_OWNERSHIP_SIGNAL_OPACITY_GAIN } from '../../../src/types/analysis';

const policy = {
  deadband: 0.05,
  ceiling: 0.55,
  gain: DEFAULT_OWNERSHIP_SIGNAL_OPACITY_GAIN,
};
const deltaPolicy = ownershipDeltaOpacityPolicy(policy);

describe('ownership delta algebra', () => {
  it('uses current-minus-reference and normalizes the full [-2, 2] difference to [-1, 1]', () => {
    expect(ownershipDeltaTransform(1, -1)).toBe(1);
    expect(ownershipDeltaTransform(-1, 1)).toBe(-1);
    expect(ownershipDeltaTransform(0.5, -0.5)).toBe(0.5);
  });

  it('projects each point and preserves neutral zero', () => {
    expect(calculateOwnershipDelta([1, 0, -1, 0.4], [-1, 0, 1, 0.2], 2)).toEqual({
      kind: 'available',
      values: [1, 0, -1, 0.1],
      supremumNorm: 2,
    });
  });

  it('refuses mismatched board dimensions and malformed arrays', () => {
    expect(calculateOwnershipDelta([0], [0], 2)).toEqual({
      kind: 'unavailable', reason: 'malformed-current-map',
    });
    expect(calculateOwnershipDelta([0, 0, 0, 0], [0], 2)).toEqual({
      kind: 'unavailable', reason: 'malformed-reference-map',
    });
  });

  it('refuses non-finite and out-of-domain ownership values', () => {
    expect(calculateOwnershipDelta([Number.NaN], [0], 1)).toEqual({
      kind: 'unavailable', reason: 'invalid-current-value',
    });
    expect(calculateOwnershipDelta([0], [2], 1)).toEqual({
      kind: 'unavailable', reason: 'invalid-reference-value',
    });
  });
});

describe('ownership visual transfer functions', () => {
  it.each([
    { current: 0.7, delta: 0.2, eligible: true },
    { current: 0.7, delta: -0.2, eligible: false },
    { current: -0.7, delta: 0.2, eligible: false },
    { current: -0.7, delta: -0.2, eligible: true },
    { current: 0, delta: 0.2, eligible: false },
    { current: 0.7, delta: 0, eligible: false },
  ])('applies the strict current-direction predicate: c=$current, d=$delta', ({ current, delta, eligible }) => {
    expect(ownershipDeltaDirectionEligible(delta, {
      kind: 'same-direction-as-current',
      currentOwnership: current,
    })).toBe(eligible);
  });

  it('fails closed for non-finite directional inputs and permits unrestricted mode', () => {
    expect(ownershipDeltaDirectionEligible(Number.NaN, {
      kind: 'same-direction-as-current', currentOwnership: 0.5,
    })).toBe(false);
    expect(ownershipDeltaDirectionEligible(0.5, {
      kind: 'same-direction-as-current', currentOwnership: Number.POSITIVE_INFINITY,
    })).toBe(false);
    expect(ownershipDeltaDirectionEligible(Number.NaN, { kind: 'unrestricted' })).toBe(true);
  });

  it('suppresses only opacity, preserving signed colour selection and the allowed transfer', () => {
    const allowed = ownershipDeltaStyle(-0.4, deltaPolicy, {
      kind: 'same-direction-as-current', currentOwnership: -0.8,
    });
    const suppressed = ownershipDeltaStyle(-0.4, deltaPolicy, {
      kind: 'same-direction-as-current', currentOwnership: 0.8,
    });
    expect(allowed.opacity).toBe(ownershipSignalOpacity(-0.4, deltaPolicy));
    expect(suppressed.opacity).toBe(0);
    expect(suppressed.fill).toBe(allowed.fill);
    expect(suppressed.fill).toBe(ownershipDeltaRamp(-0.4));
  });

  it('uses the configured gain in the nonlinear opacity response', () => {
    expect(DEFAULT_OWNERSHIP_SIGNAL_OPACITY_GAIN).toBe(5);
    for (const value of [-0.75, -0.2, 0.2, 0.75]) {
      const expected = Math.min(
        policy.ceiling,
        Math.tanh(policy.gain * Math.abs(value)) * policy.ceiling,
      );
      expect(ownershipSignalOpacity(value, policy)).toBeCloseTo(expected, 12);
    }
  });

  it('threads a retuned gain through both absolute and delta opacity policies', () => {
    const tunedPolicy = { ...policy, gain: 2 };
    const expectedAbsolute = Math.min(
      tunedPolicy.ceiling,
      Math.tanh(tunedPolicy.gain * 0.2) * tunedPolicy.ceiling,
    );
    const expectedDelta = Math.tanh(tunedPolicy.gain * 0.2);
    expect(ownershipSignalOpacity(0.2, tunedPolicy)).toBeCloseTo(expectedAbsolute, 12);
    expect(ownershipSignalOpacity(0.2, ownershipDeltaOpacityPolicy(tunedPolicy)))
      .toBeCloseTo(expectedDelta, 12);
  });
  it('rejects non-finite inputs before tanh can map infinity to a finite magnitude', () => {
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(ownershipSignalOpacity(value, policy)).toBe(0);
    }
  });
  it('keeps base ownership configurable while delta opacity has a fixed unit ceiling', () => {
    const magnitude = 0.4;
    const baseExpected = Math.min(
      policy.ceiling,
      Math.tanh(policy.gain * magnitude) * policy.ceiling,
    );
    const deltaExpected = Math.tanh(policy.gain * magnitude);
    expect(ownershipDeltaOpacityPolicy(policy)).toEqual({
      deadband: policy.deadband,
      gain: policy.gain,
      ceiling: 1,
    });
    expect(ownershipAbsoluteStyle(magnitude, policy).opacity).toBeCloseTo(baseExpected, 12);
    expect(ownershipDeltaStyle(magnitude, deltaPolicy, { kind: 'unrestricted' }).opacity)
      .toBeCloseTo(deltaExpected, 12);
    expect(ownershipSignalOpacity(-magnitude, policy))
      .toBe(ownershipAbsoluteStyle(-magnitude, policy).opacity);
  });

  it('has a neutral transparent dead-band and a distinct diverging ramp', () => {
    expect(ownershipDeltaStyle(0, deltaPolicy, { kind: 'unrestricted' }).opacity).toBe(0);
    expect(ownershipDeltaStyle(0.01, deltaPolicy, { kind: 'unrestricted' }).opacity).toBe(0);
    expect(ownershipDeltaRamp(-0.5)).toBe(OWNERSHIP_DELTA_NEGATIVE_COLOR);
    expect(ownershipDeltaRamp(0.5)).toBe(OWNERSHIP_DELTA_POSITIVE_COLOR);
    expect(ownershipDeltaRamp(-0.5)).not.toBe(ownershipAbsoluteStyle(-0.5, policy).fill);
    expect(ownershipDeltaRamp(0.5)).not.toBe(ownershipAbsoluteStyle(0.5, policy).fill);
  });
});

describe('last-move reference position', () => {
  // Test-only brand mints: the fixture is a closed four-node tree with stable ids.
  const rootId = 'root' as NodeId;
  const moveOneId = 'move-one' as NodeId;
  const setupId = 'setup' as NodeId;
  const moveTwoId = 'move-two' as NodeId;
  const commentId = 'comment' as NodeId;
  const nodes: Record<NodeId, GameNode> = {
    [rootId]: {
      id: rootId, parent: null, children: [moveOneId], activeChildIndex: 0,
      properties: {}, move: null,
    },
    [moveOneId]: {
      id: moveOneId, parent: rootId, children: [setupId], activeChildIndex: 0,
      properties: {}, move: { x: 3, y: 3, color: 'B', type: 'place' },
    },
    [setupId]: {
      id: setupId, parent: moveOneId, children: [moveTwoId], activeChildIndex: 0,
      properties: { AB: ['dd'] }, move: null,
    },
    [moveTwoId]: {
      id: moveTwoId, parent: setupId, children: [commentId], activeChildIndex: 0,
      properties: {}, move: { x: 4, y: 4, color: 'W', type: 'place' },
    },
    [commentId]: {
      id: commentId, parent: moveTwoId, children: [], activeChildIndex: 0,
      properties: { C: ['note'] }, move: null,
    },
  };

  it('resolves the position immediately before the most recent actual move', () => {
    expect(findLastMoveReferenceNode(nodes, moveTwoId)).toBe(setupId);
  });

  it('skips trailing moveless nodes but retains the exact position before that move', () => {
    expect(findLastMoveReferenceNode(nodes, commentId)).toBe(setupId);
    expect(findLastMoveTransition(nodes, commentId)).toEqual({
      moveNodeId: moveTwoId,
      referenceNodeId: setupId,
      previousAnalysisNodeId: moveOneId,
      move: { x: 4, y: 4, color: 'W', type: 'place' },
      previousTurnNumber: 1,
      currentTurnNumber: 2,
    });
  });

  it('returns absence when the path contains no actual move', () => {
    expect(findLastMoveReferenceNode({ [rootId]: nodes[rootId] }, rootId)).toBeNull();
  });
});
