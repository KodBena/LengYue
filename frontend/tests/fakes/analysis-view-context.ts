/**
 * tests/fakes/analysis-view-context.ts
 *
 * Test fixture for callers of the real AnalysisService query constructors.
 * Resolves the canonical board identity from the same state-layer selector
 * production composables use; tests do not hand-assemble cache keys.
 *
 * License: Public Domain (The Unlicense)
 */
import { deriveBoardAnalysisViewContext } from '../../src/state/analysis-config';
import type { BoardId, ReadyBoardAnalysisViewContext } from '../../src/types';

export function readyBoardAnalysisViewContext(
  boardId: BoardId,
): ReadyBoardAnalysisViewContext {
  const context = deriveBoardAnalysisViewContext(boardId);
  if (context.kind !== 'ready') {
    throw new Error(`Test board ${boardId} has no ready analysis view: ${context.reason}`);
  }
  return context;
}
