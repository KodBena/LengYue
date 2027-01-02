/**
 * Typed optional observation boundary for filter, layout, and asynchronous
 * hash-fill phases. An absent observer means direct execution with no sampling.
 *
 * License: Public Domain (The Unlicense)
 */

export const TREE_LAYOUT_MEASUREMENT_PHASES = [
  'visible-subtree-filter',
  'tree-layout',
  'node-position-hash-fill',
] as const;

export type TreeLayoutMeasurementPhase =
  typeof TREE_LAYOUT_MEASUREMENT_PHASES[number];

export interface TreeLayoutMeasurementObserver {
  measure<T>(
    phase: TreeLayoutMeasurementPhase,
    operation: () => T,
  ): T;
  measureAsync<T>(
    phase: TreeLayoutMeasurementPhase,
    operation: () => Promise<T>,
  ): Promise<T>;
}

/** Preserve operation semantics exactly when measurement is not requested. */
export function measureTreeLayoutPhase<T>(
  observer: TreeLayoutMeasurementObserver | undefined,
  phase: TreeLayoutMeasurementPhase,
  operation: () => T,
): T {
  return observer === undefined
    ? operation()
    : observer.measure(phase, operation);
}

/** Preserve the unobserved async operation without clock reads or sample recording. */
export function measureTreeLayoutPhaseAsync<T>(
  observer: TreeLayoutMeasurementObserver | undefined,
  phase: TreeLayoutMeasurementPhase,
  operation: () => Promise<T>,
): Promise<T> {
  return observer === undefined
    ? operation()
    : observer.measureAsync(phase, operation);
}
