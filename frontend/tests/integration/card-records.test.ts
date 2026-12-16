/**
 * tests/integration/card-records.test.ts
 *
 * Tier-3 contract tests for the workspace-scoped canonical card-record owner.
 * They pin the revision and workspace-generation fences that keep delayed
 * requests from rolling metadata backwards or crossing an identity boundary.
 *
 * License: Public Domain (The Unlicense)
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  captureCardRecordSnapshot,
  clearAllCardRecords,
  commitCardMetadataPatch,
  getCardRecord,
  publishFetchedCard,
  replaceCardRecord,
  updateCardReviewState,
} from '../../src/state/card-records';
import type { CardId, CardMetadataPatch, ReviewCard, ReviewStateChange } from '../../src/types';

vi.mock('../../src/services/backend-service', () => ({
  backendService: { fetchCard: vi.fn() },
}));

import { backendService } from '../../src/services/backend-service';
import { hydrateCardRecord } from '../../src/composables/cards/card-record-hydration';
import { withCardRecordMutation } from '../../src/state/card-records';
import { lookupKnownPosition, purgeKnownPositions } from '../../src/state/known-positions';

// The test fixture mints one stable CardId at the typed boundary.
const cardId = 41 as CardId;

function card(overrides: Partial<ReviewCard> = {}): ReviewCard {
  return {
    id: cardId,
    // These brands are fixture literals, not values received from a wire boundary.
    displayOrdinal: 41 as ReviewCard['displayOrdinal'], // Fixture mints the opaque per-user display ordinal.
    publicId: 'public-41' as ReviewCard['publicId'], // Fixture mints the opaque public handle.
    canonicalContent: '(;FF[4]GM[1]SZ[19])',
    contentHash: 'hash-41' as ReviewCard['contentHash'], // Fixed synthetic test digest, not a decoded wire value.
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

beforeEach(() => {
  clearAllCardRecords();
  purgeKnownPositions();
  vi.mocked(backendService.fetchCard).mockReset();
});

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

  it('merges a PATCH write set into the current record without erasing a newer review result', () => {
    const original = card();
    replaceCardRecord(original);
    const snapshot = captureCardRecordSnapshot([cardId]);
    const latestReview = updateCardReviewState(cardId, {
      model: { alpha: 9, beta: 6, t: 3 },
      lastReviewedAt: new Date('2026-12-15T13:00:00.000Z'),
      numReviews: 4,
    });
    const patch: CardMetadataPatch = { tags: ['patched'] };
    const staleServerResponse = card({
      tags: ['patched'],
      model: original.model,
      lastReviewedAt: original.lastReviewedAt,
      numReviews: original.numReviews,
    });

    const publication = commitCardMetadataPatch(snapshot, patch, staleServerResponse);
    expect(publication.kind).toBe('committed');
    if (publication.kind !== 'committed') throw new Error('Expected metadata publication.');
    expect(publication.card.tags).toEqual(['patched']);
    expect(publication.card.model).toEqual(latestReview.model);
    expect(publication.card.lastReviewedAt).toEqual(latestReview.lastReviewedAt);
    expect(publication.card.numReviews).toBe(latestReview.numReviews);
  });

  it('merges grading_parameter.data at one level and preserves sibling keys', () => {
    const original = card({
      gradingParameter: { data: { analysis_config: { name: 'keep' }, default_visits: 1000 } },
    });
    replaceCardRecord(original);
    const snapshot = captureCardRecordSnapshot([cardId]);
    const patch: CardMetadataPatch = {
      gradingParameterData: { default_visits: 3200 },
    };
    const serverResponse = card({
      defaultVisits: 3200,
      gradingParameter: { data: { analysis_config: { name: 'keep' }, default_visits: 3200 } },
    });

    const publication = commitCardMetadataPatch(snapshot, patch, serverResponse);
    expect(publication.kind).toBe('committed');
    if (publication.kind !== 'committed') throw new Error('Expected metadata publication.');
    expect(publication.card.gradingParameter).toEqual({
      data: { analysis_config: { name: 'keep' }, default_visits: 3200 },
    });
    expect(publication.card.defaultVisits).toBe(3200);
  });

  it('preserves grading data for keys omitted by JSON serialization', () => {
    const original = card({
      defaultVisits: 1800,
      gradingParameter: { data: { default_visits: 1800, analysis_config: { name: 'keep' } } },
    });
    replaceCardRecord(original);
    const snapshot = captureCardRecordSnapshot([cardId]);
    const patch: CardMetadataPatch = {
      gradingParameterData: { default_visits: undefined },
    };
    const serverResponse = card({
      defaultVisits: 1800,
      gradingParameter: { data: { default_visits: 1800, analysis_config: { name: 'keep' } } },
    });

    const publication = commitCardMetadataPatch(snapshot, patch, serverResponse);
    expect(publication.kind).toBe('committed');
    if (publication.kind !== 'committed') throw new Error('Expected metadata publication.');
    expect(publication.card.defaultVisits).toBe(1800);
    expect(publication.card.gradingParameter).toEqual(serverResponse.gradingParameter);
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


describe('workspace-aware card hydration and write serialization', () => {
  it('does not let an old workspace request occupy the new workspace CardId slot', async () => {
    let resolveOld!: (value: ReviewCard) => void;
    let resolveNew!: (value: ReviewCard) => void;
    vi.mocked(backendService.fetchCard)
      .mockImplementationOnce(() => new Promise<ReviewCard>(resolve => { resolveOld = resolve; }))
      .mockImplementationOnce(() => new Promise<ReviewCard>(resolve => { resolveNew = resolve; }));

    const oldRequest = hydrateCardRecord(cardId);
    clearAllCardRecords();
    const newRequest = hydrateCardRecord(cardId);

    expect(backendService.fetchCard).toHaveBeenCalledTimes(2);
    const newCard = card({
      contentHash: 'hash-new-workspace' as ReviewCard['contentHash'],
      defaultVisits: 4200,
      tags: ['new-workspace'],
    });
    resolveNew(newCard);
    await expect(newRequest).resolves.toEqual({ kind: 'ready', card: newCard });

    resolveOld(card());
    await expect(oldRequest).resolves.toEqual({ kind: 'workspace-reset' });
    expect(getCardRecord(cardId)).toEqual(newCard);
    expect(lookupKnownPosition(newCard.contentHash)).toBe(cardId);
    expect(lookupKnownPosition(card().contentHash)).toBeUndefined();
  });


  it('refuses queued work from an old workspace without blocking the new workspace', async () => {
    const events: string[] = [];
    let releaseFirst!: () => void;
    const firstBarrier = new Promise<void>(resolve => { releaseFirst = resolve; });

    const first = withCardRecordMutation(cardId, async () => {
      events.push('old:first:start');
      await firstBarrier;
      events.push('old:first:end');
    });
    const queuedOld = withCardRecordMutation(cardId, async () => {
      events.push('old:queued-ran');
    });

    await Promise.resolve();
    expect(events).toEqual(['old:first:start']);
    clearAllCardRecords();

    const newWorkspace = withCardRecordMutation(cardId, async () => {
      events.push('new:ran');
    });
    const newResult = await newWorkspace;
    expect(newResult.kind).toBe('completed');
    expect(events).toEqual(['old:first:start', 'new:ran']);

    releaseFirst();
    const [firstResult, queuedResult] = await Promise.all([first, queuedOld]);
    expect(firstResult.kind).toBe('workspace-reset');
    expect(queuedResult.kind).toBe('workspace-reset');
    expect(events).toEqual(['old:first:start', 'new:ran', 'old:first:end']);
  });

  it('serializes writes for the same CardId but does not couple distinct cards', async () => {
    const otherCardId = 42 as CardId; // Test fixture mints an independent CardId.
    const events: string[] = [];
    let releaseFirst!: () => void;
    const firstBarrier = new Promise<void>(resolve => { releaseFirst = resolve; });

    const first = withCardRecordMutation(cardId, async () => {
      events.push('first:start');
      await firstBarrier;
      events.push('first:end');
    });
    const second = withCardRecordMutation(cardId, async () => {
      events.push('second');
    });
    const independent = withCardRecordMutation(otherCardId, async () => {
      events.push('independent');
    });

    await Promise.resolve();
    expect(events).toEqual(['first:start', 'independent']);
    releaseFirst();
    const [firstResult, secondResult, independentResult] = await Promise.all([
      first, second, independent,
    ]);
    expect(firstResult.kind).toBe('completed');
    expect(secondResult.kind).toBe('completed');
    expect(independentResult.kind).toBe('completed');
    expect(events).toEqual(['first:start', 'independent', 'first:end', 'second']);
  });
});
