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
import type { AnalysisViewContext, AnalysisViewDescriptor, BoardId, ReviewSessionData } from '../../types';
import {
  activeAnalysisViewContext,
  deriveAnalysisViewContext,
  deriveReviewCardAnalysisViewDescriptor,
} from '../../state/analysis-config';

/** Project review-session state into a descriptor without ambient fallbacks. */
function descriptorForReview(review: ReviewSessionData): AnalysisViewDescriptor {
  switch (review.status) {
    case 'IDLE':
      return { kind: 'active' };
    case 'LOADING':
      return {
        kind: 'unavailable',
        reason: 'The review session is loading its current card.',
      };
    case 'AWAITING_MOVE':
    case 'ANALYZING':
    case 'FINISHED':
    case 'REVIEWED': {
      const card = review.queue[review.currentIndex];
      if (!card) {
        return {
          kind: 'unavailable',
          reason: 'The review session has no current card.',
        };
      }
      return deriveReviewCardAnalysisViewDescriptor(card);
    }
    default: {
      const exhaustive: never = review.status;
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
    if (!review) return activeAnalysisViewContext.value;
    return deriveAnalysisViewContext(descriptorForReview(review));
  });
}
