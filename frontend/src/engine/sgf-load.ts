/**
 * src/engine/sgf-load.ts
 *
 * The one parser -> typed engine-loader entry point used by real file loads,
 * existing-board loads, and the Node benchmark.
 *
 * License: Public Domain (The Unlicense)
 */

// @ts-ignore — @sabaki/sgf publishes no TypeScript declarations.
import sgf from '@sabaki/sgf';
import { loadSgfDetailed, type SgfLoadResult } from './sgf-loader';
import { measureSgfLoadPhase, type SgfLoadObserver } from './sgf-load-observer';

export function parseAndLoadSgf(
  content: string,
  observer?: SgfLoadObserver,
): SgfLoadResult {
  // PERF-INSTRUMENTATION: optional SGF parser phase boundary; no clock/sampling occurs when observer is absent.
  const parsedOutput: unknown = measureSgfLoadPhase(
    observer,
    'sgf-parse',
    () => sgf.parse(content),
  );
  return loadSgfDetailed(parsedOutput, observer);
}
