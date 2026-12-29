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
  'ast-structural-witness',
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

// PERF-INSTRUMENTATION: optional measurement port; absence means operations execute directly without sampling.
/** An observer owns measurement policy; instrumented code owns phase meaning. */
export interface SgfLoadObserver {
  measure<T>(phase: SgfLoadPhase, operation: () => T): T;
  measureAsync<T>(phase: SgfLoadPhase, operation: () => Promise<T>): Promise<T>;
  record(phase: SgfLoadPhase, durationMs: number): void;
}

// PERF-INSTRUMENTATION: optional synchronous phase wrapper; observer absence directly invokes the operation.
export function measureSgfLoadPhase<T>(
  observer: SgfLoadObserver | undefined,
  phase: SgfLoadPhase,
  operation: () => T,
): T {
  return observer ? observer.measure(phase, operation) : operation();
}

// PERF-INSTRUMENTATION: optional asynchronous phase wrapper; observer absence directly invokes the operation.
export function measureSgfLoadPhaseAsync<T>(
  observer: SgfLoadObserver | undefined,
  phase: SgfLoadPhase,
  operation: () => Promise<T>,
): Promise<T> {
  return observer ? observer.measureAsync(phase, operation) : operation();
}

// PERF-INSTRUMENTATION: optional phase event forwarding; observer absence performs no recording.
export function recordSgfLoadPhase(
  observer: SgfLoadObserver | undefined,
  phase: SgfLoadPhase,
  durationMs: number,
): void {
  observer?.record(phase, durationMs);
}
