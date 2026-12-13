/**
 * Pure boundary tests for the persisted review-session policy.
 * A JSON round-trip erases the ReviewThreshold brand, so rehydration
 * must reconstruct it from a validated numeric value.
 */
import { describe, expect, it } from 'vitest';

import {
  parseReviewSessionMode,
  reviewThreshold,
  STANDARD_REVIEW_MODE,
} from '../../src/types/cards';

describe('review session policy decoding', () => {
  it.each([undefined, null])('treats a legacy absent mode (%s) as standard', value => {
    expect(parseReviewSessionMode(value)).toBe(STANDARD_REVIEW_MODE);
  });

  it('reconstructs the branded grind threshold after persistence', () => {
    const mode = parseReviewSessionMode({ kind: 'grind', threshold: 0.8 });

    expect(mode).toEqual({ kind: 'grind', threshold: reviewThreshold(0.8) });
  });

  it('accepts only the standard discriminator for standard mode', () => {
    expect(parseReviewSessionMode({ kind: 'standard' })).toBe(STANDARD_REVIEW_MODE);
  });

  it.each([
    null,
    'grind',
    [],
    { kind: 'unknown' },
    { kind: 'grind', threshold: '0.8' },
    { kind: 'grind', threshold: Number.NaN },
    { kind: 'grind', threshold: -0.01 },
    { kind: 'grind', threshold: 1.01 },
  ])('refuses malformed persisted mode %j', value => {
    if (value === null) return;
    expect(() => parseReviewSessionMode(value)).toThrow();
  });

  it('admits both closed interval endpoints for a threshold', () => {
    expect(reviewThreshold(0)).toBe(0);
    expect(reviewThreshold(1)).toBe(1);
  });

  it.each([-0.01, 1.01, Number.NaN, Number.POSITIVE_INFINITY])(
    'refuses a threshold outside the closed unit interval (%s)',
    value => {
      expect(() => reviewThreshold(value)).toThrow(RangeError);
    },
  );
});
