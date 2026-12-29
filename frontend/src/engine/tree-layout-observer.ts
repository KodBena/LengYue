/**
 * Typed optional observation boundary for the two synchronous tree-layout
 * phases. An absent observer means direct execution with no clock reads.
 *
 * License: Public Domain (The Unlicense)
 */

export const TREE_LAYOUT_MEASUREMENT_PHASES = [
  'visible-subtree-filter',
  'tree-layout',
] as const;

export type TreeLayoutMeasurementPhase =
  typeof TREE_LAYOUT_MEASUREMENT_PHASES[number];

export interface TreeLayoutMeasurementObserver {
  measure<T>(
    phase: TreeLayoutMeasurementPhase,
    operation: () => T,
  ): T;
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
