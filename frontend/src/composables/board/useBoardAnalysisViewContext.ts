/**
 * src/composables/board/useBoardAnalysisViewContext.ts
 *
 * Resolves the analysis identity for a board's visible analysis consumers.
 * Ordinary boards read the active profile; a board in a loaded review session
 * reads the current card's persisted descriptor. The view and query paths use
 * the same state-layer constructor, so neither can drift onto ambient keys.
 *
 * License: Public Domain (The Unlicense)
 */
import { computed, type ComputedRef } from 'vue';
import { store } from '../../store';
import type { AnalysisViewContext, BoardId, ReviewStatus } from '../../types';
import {
  activeAnalysisViewContext,
  deriveAnalysisViewContext,
  deriveReviewCardAnalysisViewDescriptor,
} from '../../state/analysis-config';

/** Explicitly enumerate the states in which the review queue owns the board. */
function reviewOwnsBoardAnalysis(status: ReviewStatus): boolean {
  switch (status) {
    case 'AWAITING_MOVE':
    case 'ANALYZING':
    case 'FINISHED':
    case 'REVIEWED':
      return true;
    case 'IDLE':
    case 'LOADING':
      return false;
    default: {
      const exhaustive: never = status;
      return exhaustive;
    }
  }
}

/**
 * @param getBoardId Accessor so a reused view follows board-tab changes
 *                   without acquiring a dependency on the active board.
 */
export function useBoardAnalysisViewContext(
  getBoardId: () => BoardId | null,
): ComputedRef<AnalysisViewContext> {
  return computed(() => {
    const boardId = getBoardId();
    if (boardId === null) return activeAnalysisViewContext.value;

    const review = store.session.reviews[boardId];
    if (!review || !reviewOwnsBoardAnalysis(review.status)) {
      return activeAnalysisViewContext.value;
    }

    const card = review.queue[review.currentIndex];
    if (!card) {
      return {
        kind: 'unavailable',
        reason: `Review session on board ${boardId} has no current card.`,
      };
    }

    return deriveAnalysisViewContext(deriveReviewCardAnalysisViewDescriptor(card));
  });
}
