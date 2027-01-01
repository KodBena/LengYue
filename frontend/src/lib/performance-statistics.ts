/**
 * Typed summaries for monotonic timing samples.
 *
 * The median is the conventional middle value: for an even sample count it
 * is the arithmetic mean of the two central observations. Percentiles use
 * the nearest-rank definition, independently of the median definition.
 *
 * License: Public Domain (The Unlicense)
 */
export interface TimingSampleSummary {
  readonly sampleCount: number;
  readonly medianMs: number | null;
  readonly p90Ms: number | null;
  readonly minimumMs: number | null;
  readonly maximumMs: number | null;
}

function nearestRank(sorted: readonly number[], fraction: number): number | null {
  if (sorted.length === 0) return null;
  const rank = Math.ceil(sorted.length * fraction);
  return sorted[Math.max(0, rank - 1)] ?? null;
}

function medianOfSorted(sorted: readonly number[]): number | null {
  if (sorted.length === 0) return null;
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle] ?? null;
  const lower = sorted[middle - 1];
  const upper = sorted[middle];
  if (lower === undefined || upper === undefined) {
    throw new Error('Timing median received an inconsistent sorted sample count.');
  }
  return (lower + upper) / 2;
}

/**
 * Summarize non-negative finite durations. Invalid samples are refused rather
 * than silently sorted into a plausible-looking distribution.
 */
export function summarizeTimingSamples(
  samplesMs: readonly number[],
): TimingSampleSummary {
  for (const sample of samplesMs) {
    if (!Number.isFinite(sample) || sample < 0) {
      throw new RangeError('Timing samples must be finite, non-negative milliseconds.');
    }
  }

  const sorted = [...samplesMs].sort((left, right) => left - right);
  return {
    sampleCount: sorted.length,
    medianMs: medianOfSorted(sorted),
    p90Ms: nearestRank(sorted, 0.9),
    minimumMs: sorted[0] ?? null,
    maximumMs: sorted[sorted.length - 1] ?? null,
  };
}
