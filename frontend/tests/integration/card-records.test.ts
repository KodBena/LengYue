/**
 * tests/integration/card-records.test.ts
 *
 * Tier-3 contract tests for the workspace-scoped canonical card-record owner.
 * They pin the revision and workspace-generation fences that keep delayed
 * requests from rolling metadata backwards or crossing an identity boundary.
 *
 * License: Public Domain (The Unlicense)
 */

import { beforeEach, describe, expect, it } from 'vitest';
import {
  captureCardRecordSnapshot,
  clearAllCardRecords,
  getCardRecord,
  publishFetchedCard,
  replaceCardRecord,
  updateCardReviewState,
} from '../../src/state/card-records';
import type { CardId, ReviewCard, ReviewStateChange } from '../../src/types';

// The test fixture mints one stable CardId at the typed boundary.
const cardId = 41 as CardId;

function card(overrides: Partial<ReviewCard> = {}): ReviewCard {
  return {
    id: cardId,
    // These brands are fixture literals, not values received from a wire boundary.
    displayOrdinal: 41 as ReviewCard['displayOrdinal'],
    publicId: 'public-41' as ReviewCard['publicId'],
    canonicalContent: '(;FF[4]GM[1]SZ[19])',
    contentHash: 'hash-41' as ReviewCard['contentHash'],
    numMoves: 5,
    model: { alpha: 4, beta: 4, t: 1 },
    lastReviewedAt: null,
    numReviews: 0,
    suspended: false,
    defaultVisits: 1000,
    gamma: 0.95,
    gradingParameter: { data: { analysis_config: { name: 'old' } } },
    tags: ['old'],
    ...overrides,
  };
}

beforeEach(() => clearAllCardRecords());

describe('canonical card-record owner', () => {
  it('refuses a delayed response after a newer metadata publication', () => {
    const original = card();
    replaceCardRecord(original);
    const request = captureCardRecordSnapshot([cardId]);
    const newer = card({
      defaultVisits: 3200,
      tags: ['new'],
      gradingParameter: { data: { analysis_config: { name: 'new' } } },
    });
    replaceCardRecord(newer);

    expect(publishFetchedCard(request, original)).toEqual({
      kind: 'superseded',
      card: newer,
    });
    expect(getCardRecord(cardId)).toEqual(newer);
  });

  it('does not resurrect records from a workspace that was reset during a request', () => {
    const request = captureCardRecordSnapshot([cardId]);
    clearAllCardRecords();

    expect(publishFetchedCard(request, card())).toEqual({ kind: 'workspace-reset' });
    expect(getCardRecord(cardId)).toBeNull();
  });

  it('merges review-owned fields into the latest canonical metadata record', () => {
    const latest = card({
      defaultVisits: 2400,
      gamma: 0.8,
      tags: ['latest'],
      gradingParameter: { data: { analysis_config: { name: 'latest' } } },
    });
    replaceCardRecord(latest);
    const reviewState: ReviewStateChange = {
      model: { alpha: 7, beta: 5, t: 2 },
      lastReviewedAt: new Date('2026-12-15T12:00:00.000Z'),
      numReviews: 3,
    };

    const updated = updateCardReviewState(cardId, reviewState);
    expect(updated).toMatchObject({
      defaultVisits: 2400,
      gamma: 0.8,
      tags: ['latest'],
      gradingParameter: { data: { analysis_config: { name: 'latest' } } },
      ...reviewState,
    });
    expect(getCardRecord(cardId)).toEqual(updated);
  });
});
