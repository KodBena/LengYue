/**
 * Test-only constructors for canonical card-record fixtures.
 *
 * Fixtures are synchronous, so the owner snapshot and publication are adjacent.
 * Production asynchronous reads must capture before I/O and carry that exact
 * snapshot to publishFetchedCard.
 */
import {
  captureCardRecordSnapshot,
  publishFetchedCard,
} from '../../src/state/card-records';
import type { ReviewCard } from '../../src/types';

export function publishCardFixture(card: ReviewCard): ReviewCard {
  const publication = publishFetchedCard(
    captureCardRecordSnapshot([card.id]),
    card,
  );
  if (publication.kind !== 'committed') {
    throw new Error(
      `Test fixture card ${card.id} did not publish: ${publication.kind}.`,
    );
  }
  return publication.card;
}
