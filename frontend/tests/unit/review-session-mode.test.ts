/**
 * Pure boundary tests for the persisted review-session policy.
 * A JSON round-trip erases the ReviewThreshold brand, so rehydration
 * must reconstruct it from a validated numeric value.
 */
import { describe, expect, it } from 'vitest';

import {
  DEFAULT_GRIND_THRESHOLD,
  parseReviewSessionMode,
  reviewScoreRatio,
  STANDARD_REVIEW_MODE,
} from '../../src/types/cards';

describe('review session policy decoding', () => {
  it.each([undefined, null])('treats a legacy absent mode (%s) as standard', value => {
    expect(parseReviewSessionMode(value)).toBe(STANDARD_REVIEW_MODE);
  });

  it('reconstructs the branded grind threshold after persistence', () => {
    const mode = parseReviewSessionMode({ kind: 'grind', threshold: 0.8 });

    expect(mode).toEqual({ kind: 'grind', threshold: reviewScoreRatio(0.8) });
  });

  it('accepts only the standard discriminator for standard mode', () => {
    expect(parseReviewSessionMode({ kind: 'standard' })).toBe(STANDARD_REVIEW_MODE);
  });

  it.each([
    'grind',
    [],
    { kind: 'unknown' },
    { kind: 'grind', threshold: '0.8' },
    { kind: 'grind', threshold: Number.NaN },
    { kind: 'grind', threshold: -0.01 },
    { kind: 'grind', threshold: 1.01 },
  ])('refuses malformed persisted mode %j', value => {
    expect(() => parseReviewSessionMode(value)).toThrow();
  });

  it('uses the unit interval directly, with a perfect-score default', () => {
    expect(DEFAULT_GRIND_THRESHOLD).toBe(1);
    expect(reviewScoreRatio(0)).toBe(0);
    expect(reviewScoreRatio(1)).toBe(1);
    expect(parseReviewSessionMode({ kind: 'grind', threshold: 1 })).toEqual({
      kind: 'grind',
      threshold: DEFAULT_GRIND_THRESHOLD,
    });
  });

  it.each([-0.01, 1.01, Number.NaN, Number.POSITIVE_INFINITY])(
    'refuses a score ratio outside the closed unit interval (%s)',
    value => {
      expect(() => reviewScoreRatio(value)).toThrow(RangeError);
    },
  );
});
