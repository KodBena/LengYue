/**
 * tests/unit/engine/ownership-delta.test.ts
 *
 * Ownership comparison algebra and replaceable visual transfer functions.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import {
  calculateOwnershipDelta,
  ownershipAbsoluteStyle,
  ownershipDeltaRamp,
  ownershipDeltaStyle,
  ownershipDeltaTransform,
  ownershipSignalOpacity,
} from '../../../src/engine/ownership-delta';

const policy = { deadband: 0.05, ceiling: 0.55 };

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
  it('uses the same opacity function for absolute ownership and normalized delta', () => {
    const magnitudes = [0, 0.04, 0.05, 0.2, 0.75, 1];
    for (const magnitude of magnitudes) {
      expect(ownershipAbsoluteStyle(magnitude, policy).opacity)
        .toBe(ownershipDeltaStyle(magnitude, policy).opacity);
      expect(ownershipSignalOpacity(-magnitude, policy))
        .toBe(ownershipAbsoluteStyle(-magnitude, policy).opacity);
    }
  });

  it('has a neutral transparent dead-band and a distinct diverging ramp', () => {
    expect(ownershipDeltaStyle(0, policy).opacity).toBe(0);
    expect(ownershipDeltaStyle(0.01, policy).opacity).toBe(0);
    expect(ownershipDeltaRamp(-0.5)).toBe('#32cbe8');
    expect(ownershipDeltaRamp(0.5)).toBe('#e65bc5');
    expect(ownershipDeltaRamp(-0.5)).not.toBe(ownershipAbsoluteStyle(-0.5, policy).fill);
    expect(ownershipDeltaRamp(0.5)).not.toBe(ownershipAbsoluteStyle(0.5, policy).fill);
  });
});
