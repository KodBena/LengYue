/**
 * tests/unit/stability-trajectory.test.ts
 *
 * Pure contract tests for the trajectory metric result union. In particular,
 * metric absence and anchor absence must remain distinct typed states.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import { anchoredAtVMax, anchoredAtVTerm, changeRateInverse, fromObservations, longestRunFraction } from '../../src/lib/stability-trajectory';

describe('stability metric result contract', () => {
  it('returns a finite value with an explicit visit anchor for anchored-at-V-term', () => {
    const trajectory = fromObservations([[1, 'a'], [20, 'a'], [100, 'a']]);
    expect(anchoredAtVTerm(trajectory, 20)).toEqual({
      kind: 'defined', value: 1, isStable: true,
      anchor: { kind: 'at', visits: 20 }, nChanges: 0,
    });
  });
  it('names a closed or invalid metric window instead of returning NaN', () => {
    const trajectory = fromObservations([[1, 'a'], [20, 'a']]);
    expect(anchoredAtVTerm(trajectory, 20)).toMatchObject({
      kind: 'unavailable', reason: 'window-not-open',
      anchor: { kind: 'unavailable', reason: 'window-not-open' },
    });
    expect(anchoredAtVTerm(trajectory, Number.NaN).kind).toBe('unavailable');
  });
  it('distinguishes a missing V-term anchor value from an empty window', () => {
    const trajectory = fromObservations([[1, null], [100, null]]);
    expect(anchoredAtVTerm(trajectory, 20)).toMatchObject({
      kind: 'unavailable', reason: 'no-anchor-value-at-v-term',
      anchor: { kind: 'unavailable', reason: 'no-anchor-value-at-v-term' },
    });
  });
  it('distinguishes an unknown final value for the V-max-anchored metric', () => {
    const trajectory = fromObservations([[1, 'a'], [50, null], [100, null]]);
    expect(anchoredAtVMax(trajectory, 20)).toMatchObject({
      kind: 'unavailable', reason: 'no-value-at-v-max',
      anchor: { kind: 'unavailable', reason: 'no-value-at-v-max' },
    });
  });
  it('names an empty known-value window for the anchor-independent metrics', () => {
    const trajectory = fromObservations([[1, null], [20, null], [100, null]]);
    expect(longestRunFraction(trajectory, 20)).toMatchObject({
      kind: 'unavailable', reason: 'no-known-values-in-window',
      anchor: { kind: 'not-applicable' },
    });
    expect(changeRateInverse(trajectory, 20)).toMatchObject({
      kind: 'unavailable', reason: 'no-known-values-in-window',
      anchor: { kind: 'not-applicable' },
    });
  });
  it('keeps anchor absence explicit for anchor-independent defined metrics', () => {
    const trajectory = fromObservations([[1, 'a'], [20, 'a'], [100, 'b']]);
    expect(changeRateInverse(trajectory, 20)).toMatchObject({
      kind: 'defined', anchor: { kind: 'not-applicable' },
    });
  });
});
