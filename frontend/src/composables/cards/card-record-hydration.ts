/**
 * src/composables/cards/card-record-hydration.ts
 *
 * Shared effect boundary for loading canonical card records by identity.
 * Concurrent consumers (the root review lifecycle, ForestDirectory, and
 * lazy tree-card hydration) share one in-flight request per CardId. The
 * result is published only through the revision/workspace fence owned by
 * state/card-records.ts.
 *
 * License: Public Domain (The Unlicense)
 */

import type { CardId, ReviewCard } from '../../types';
import { backendService } from '../../services/backend-service';
import { recordKnownPosition } from '../../state/known-positions';
import type { WorkspaceGenerationCapability } from '../../state/card-records';
import {
  captureCardRecordSnapshot,
  getCardRecord,
  publishFetchedCard,
} from '../../state/card-records';

export type CardRecordHydration =
  | { readonly kind: 'ready'; readonly card: ReviewCard }
  | { readonly kind: 'workspace-reset' };

interface PendingCardHydration {
  readonly workspaceGeneration: WorkspaceGenerationCapability;
  readonly promise: Promise<CardRecordHydration>;
}

const inFlight = new Map<CardId, PendingCardHydration>();

/** Resolve an existing record or share one revision-fenced GET for its CardId. */
export async function hydrateCardRecord(cardId: CardId): Promise<CardRecordHydration> {
  const existing = getCardRecord(cardId);
  if (existing) return { kind: 'ready', card: existing };

  const snapshot = captureCardRecordSnapshot([cardId]);
  const pending = inFlight.get(cardId);
  if (pending?.workspaceGeneration === snapshot.workspaceGeneration) {
    return pending.promise;
  }

  const promise: Promise<CardRecordHydration> = backendService.fetchCard(cardId).then(
    (fetched): CardRecordHydration => {
      const publication = publishFetchedCard(snapshot, fetched);
      if (publication.kind === 'workspace-reset') return { kind: 'workspace-reset' };
      recordKnownPosition(snapshot.workspaceGeneration, publication.card.contentHash, publication.card.id);
      return { kind: 'ready', card: publication.card };
    },
  );
  const request: PendingCardHydration = {
    workspaceGeneration: snapshot.workspaceGeneration,
    promise,
  };
  inFlight.set(cardId, request);
  try {
    return await promise;
  } finally {
    if (inFlight.get(cardId) === request) inFlight.delete(cardId);
  }
}

/** Hydrate a set of queue identities; duplicate ids share a single GET. */
export async function hydrateCardRecords(
  cardIds: readonly CardId[],
): Promise<CardRecordHydration['kind']> {
  const uniqueIds = [...new Set(cardIds)];
  const results = await Promise.all(uniqueIds.map(hydrateCardRecord));
  return results.some(result => result.kind === 'workspace-reset')
    ? 'workspace-reset'
    : 'ready';
}
