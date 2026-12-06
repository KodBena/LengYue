/**
 * frontend/src/lib/correlation.ts
 *
 * Pure pairwise correlation helpers. Pearson is the only
 * implementation today; Spearman / Kendall etc. would land here as
 * additional functions sharing the explicit missing-sample convention.
 *
 * Domain-agnostic — used by the stability cross-correlation panel
 * but knows nothing about extractors or metrics.
 *
 * License: Public Domain (The Unlicense)
 */

export type CorrelationResult =
  | { kind: 'defined'; value: number; n: number }
  | { kind: 'undefined'; reason: 'insufficient-pairs' | 'zero-variance'; n: number };

/**
 * Pairwise Pearson correlation over aligned nullable samples. A null sample
 * means the source metric has no value for that turn; the pair is omitted.
 * Non-finite numeric values are rejected rather than being treated as absence.
 */
export function pearson(
  x: readonly (number | null)[],
  y: readonly (number | null)[],
): CorrelationResult {
  if (x.length !== y.length) {
    throw new Error(`pearson: length mismatch (${x.length} vs ${y.length})`);
  }
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < x.length; i++) {
    const left = x[i];
    const right = y[i];
    if (left === null || right === null) continue;
    if (!Number.isFinite(left) || !Number.isFinite(right)) {
      throw new RangeError(`pearson: non-finite sample at index ${i}`);
    }
    xs.push(left);
    ys.push(right);
  }

  const n = xs.length;
  if (n < 2) return { kind: 'undefined', reason: 'insufficient-pairs', n };

  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += xs[i];
    sumY += ys[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let cov = 0;
  let varX = 0;
  let varY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    cov += dx * dy;
    varX += dx * dx;
    varY += dy * dy;
  }
  const denom = Math.sqrt(varX * varY);
  if (denom <= 0) return { kind: 'undefined', reason: 'zero-variance', n };
  return { kind: 'defined', value: cov / denom, n };
}
