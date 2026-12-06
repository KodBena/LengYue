/**
 * tests/unit/lib/correlation.test.ts
 *
 * Pairwise Pearson contract tests: missing samples are explicit nulls, and an
 * undefined statistic carries its reason rather than a NaN value sentinel.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import { pearson } from '../../../src/lib/correlation';

describe('pearson', () => {
  it('drops aligned pairs with an explicitly absent sample', () => {
    expect(pearson([1, 2, null], [2, 4, 100])).toEqual({ kind: 'defined', value: 1, n: 2 });
  });
  it('names insufficient paired samples', () => {
    expect(pearson([1, null], [2, 4])).toEqual({ kind: 'undefined', reason: 'insufficient-pairs', n: 1 });
  });
  it('names zero-variance inputs', () => {
    expect(pearson([1, 1], [2, 4])).toEqual({ kind: 'undefined', reason: 'zero-variance', n: 2 });
  });
  it('rejects non-finite values instead of treating malformed numbers as absence', () => {
    expect(() => pearson([Number.NaN], [1])).toThrow(/non-finite sample at index 0/);
    expect(() => pearson([Number.POSITIVE_INFINITY], [1])).toThrow(/non-finite sample at index 0/);
  });
});
