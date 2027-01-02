/**
 * Statistical contracts for the #670 measurement summaries.
 * License: Public Domain (The Unlicense).
 */
import { describe, expect, it } from 'vitest';
import { summarizeTimingSamples } from '../../../src/lib/performance-statistics';

describe('summarizeTimingSamples', () => {
  it('uses the central observation for an odd sample count', () => {
    expect(summarizeTimingSamples([8, 2, 5])).toEqual({
      sampleCount: 3,
      medianMs: 5,
      p90Ms: 8,
      minimumMs: 2,
      maximumMs: 8,
    });
  });

  it('averages the two central observations for an even sample count', () => {
    expect(summarizeTimingSamples([23.85, 11.5, 23.85, 10.6])).toEqual({
      sampleCount: 4,
      medianMs: 17.675,
      p90Ms: 23.85,
      minimumMs: 10.6,
      maximumMs: 23.85,
    });
  });

  it('returns explicit absence for an empty sample set', () => {
    expect(summarizeTimingSamples([])).toEqual({
      sampleCount: 0,
      medianMs: null,
      p90Ms: null,
      minimumMs: null,
      maximumMs: null,
    });
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])(
    'refuses invalid duration %s',
    invalid => {
      expect(() => summarizeTimingSamples([1, invalid])).toThrow(
        'Timing samples must be finite, non-negative milliseconds.',
      );
    },
  );
});
