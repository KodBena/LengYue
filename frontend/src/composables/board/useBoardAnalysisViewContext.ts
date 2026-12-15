/**
 * src/composables/board/useBoardAnalysisViewContext.ts
 *
 * Reactive projection of the state-layer board analysis identity resolver.
 * The selector itself lives in state/analysis-config.ts so query producers and
 * display readers share exactly one board→descriptor decision.
 *
 * License: Public Domain (The Unlicense)
 */
import { computed, type ComputedRef } from 'vue';
import type { BoardAnalysisViewContext, BoardId } from '../../types';
import { deriveBoardAnalysisViewContext } from '../../state/analysis-config';

/**
 * @param getBoardId Accessor so a reused view follows board-tab changes
 *                   without acquiring a dependency on the active board.
 */
export function useBoardAnalysisViewContext(
  getBoardId: () => BoardId | null,
): ComputedRef<BoardAnalysisViewContext> {
  return computed(() => deriveBoardAnalysisViewContext(getBoardId()));
}
