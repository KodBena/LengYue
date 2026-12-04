/**
 * tests/unit/composables/review-domain-adapter.test.ts
 *
 * Tier-1 tests for the generic review-action contract. The example
 * adapter models question/answer cards, with no board, node, tree,
 * move-coordinate, or path vocabulary.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import {
  beginReviewAction,
  type ReviewDomainAdapter,
} from '../../../src/composables/review/review-domain-adapter';

interface QuestionState {
  readonly question: string;
  readonly expectedAnswer: string;
  readonly attempts: number;
  readonly lastResponse: string | null;
}

interface AnswerAction {
  readonly response: string;
}

interface AttemptContext {
  readonly expectedAnswer: string;
  readonly priorAttempts: number;
}

interface AnswerAnalysis {
  readonly confidence: number;
}

interface EnrichmentLookup {
  readonly hintsUsed: number;
}

interface AnswerScore {
  readonly correct: boolean;
  readonly confidence: number;
  readonly attempts: number;
}

const questionAdapter: ReviewDomainAdapter<
  QuestionState,
  AnswerAction,
  AttemptContext,
  AnswerAnalysis,
  EnrichmentLookup,
  AnswerScore
> = {
  loadContent(canonicalContent) {
    const [question, expectedAnswer] = canonicalContent.split('|');
    if (question === undefined || expectedAnswer === undefined) {
      throw new Error('Question content must be question|answer.');
    }
    return {
      question,
      expectedAnswer,
      attempts: 0,
      lastResponse: null,
    };
  },

  beginAttempt(state) {
    return {
      expectedAnswer: state.expectedAnswer,
      priorAttempts: state.attempts,
    };
  },

  applyAction(state, action) {
    return {
      ...state,
      attempts: state.attempts + 1,
      lastResponse: action.response,
    };
  },

  scoreAttempt(state, attempt, enrichment) {
    return {
      correct: state.lastResponse === attempt.expectedAnswer,
      confidence: 1 / (1 + enrichment.hintsUsed),
      attempts: attempt.priorAttempts + 1,
    };
  },

  bestFollowThroughAction() {
    return null;
  },
};

describe('generic review-action adapter', () => {
  it('captures attempt context before applying an action and scores without a tree', () => {
    const question = questionAdapter.loadContent('capital of Sweden|Stockholm');
    const transition = beginReviewAction(
      question,
      { response: 'Stockholm' },
      questionAdapter,
    );

    expect(transition).not.toBeNull();
    if (transition === null) throw new Error('A valid answer action was rejected.');

    expect(transition.attempt).toEqual({
      expectedAnswer: 'Stockholm',
      priorAttempts: 0,
    });
    expect(transition.state).toMatchObject({
      question: 'capital of Sweden',
      attempts: 1,
      lastResponse: 'Stockholm',
    });
    expect(questionAdapter.scoreAttempt(
      transition.state,
      transition.attempt,
      { hintsUsed: 0 },
    )).toEqual({
      correct: true,
      confidence: 1,
      attempts: 1,
    });
  });
});
