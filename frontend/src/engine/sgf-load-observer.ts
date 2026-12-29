/**
 * src/engine/sgf-load-observer.ts
 *
 * Typed observation contract shared by the pure Node benchmark and the SPA.
 * Production loading does not allocate marks or timers when no observer is
 * supplied.
 *
 * License: Public Domain (The Unlicense)
 */

export const SGF_LOAD_PHASES = [
  'file-read',
  'sgf-parse',
  'ast-to-engine-transform',
  'leading-setup-normalization',
  'full-graph-hydration',
  'active-path-selection',
  'board-publication',
  'visible-subtree-filter',
  'tree-layout',
  'node-edge-projection',
  'vue-render-patch',
  'first-stable-frame',
  'node-position-hash-fill-debounce',
  'node-position-hash-fill-flush',
  'delayed-node-position-hash-fill',
] as const;

export type SgfLoadPhase = typeof SGF_LOAD_PHASES[number];

/** An observer owns measurement policy; instrumented code owns phase meaning. */
export interface SgfLoadObserver {
  measure<T>(phase: SgfLoadPhase, operation: () => T): T;
  measureAsync<T>(phase: SgfLoadPhase, operation: () => Promise<T>): Promise<T>;
  record(phase: SgfLoadPhase, durationMs: number): void;
}

export function measureSgfLoadPhase<T>(
  observer: SgfLoadObserver | undefined,
  phase: SgfLoadPhase,
  operation: () => T,
): T {
  return observer ? observer.measure(phase, operation) : operation();
}

export function measureSgfLoadPhaseAsync<T>(
  observer: SgfLoadObserver | undefined,
  phase: SgfLoadPhase,
  operation: () => Promise<T>,
): Promise<T> {
  return observer ? observer.measureAsync(phase, operation) : operation();
}

export function recordSgfLoadPhase(
  observer: SgfLoadObserver | undefined,
  phase: SgfLoadPhase,
  durationMs: number,
): void {
  observer?.record(phase, durationMs);
}
