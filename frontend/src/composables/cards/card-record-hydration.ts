/**
 * src/composables/cards/card-record-hydration.ts
 *
 * Shared effect boundary for loading canonical card records by identity.
 * Concurrent consumers (the root review lifecycle, ForestDirectory, and
 * lazy tree-card hydration) share one in-flight request per CardId. The
 * result is published only through the revision/workspace fence owned by
 * state/card-records.ts.
 *
 * Cache policy: an existing canonical record is reused until workspace reset.
 * This owner intentionally does not poll for edits made in another tab or on
 * another device. A deck pipeline or other explicit authoritative publication
 * is the refresh boundary; cross-tab freshness is a separate concern.
 *
 * License: Public Domain (The Unlicense)
 */

import type { CardId, ReviewCard } from '../../types';
import { backendService } from '../../services/backend-service';
import { recordKnownPosition } from '../../state/known-positions';
import {
  captureWorkspaceGeneration,
  isWorkspaceGenerationCurrent,
  type WorkspaceGenerationCapability,
} from '../../state/card-records';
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

/**
 * A review queue is a user-driven batch, not a bulk-prefetch entitlement.
 * Keep pressure bounded while allowing several independent GETs in flight.
 */
const MAX_CONCURRENT_CARD_HYDRATIONS = 8;
let activeHydrationRequests = 0;
const hydrationPermitWaiters: Array<() => void> = [];

/**
 * The permit belongs to the shared hydration owner, not to an individual
 * batch. Concurrent review and tree batches therefore share one application
 * budget, including batches containing disjoint CardIds.
 */
async function withHydrationPermit<T>(operation: () => Promise<T>): Promise<T> {
  if (activeHydrationRequests >= MAX_CONCURRENT_CARD_HYDRATIONS) {
    await new Promise<void>(resolve => hydrationPermitWaiters.push(resolve));
  } else {
    activeHydrationRequests += 1;
  }

  try {
    return await operation();
  } finally {
    const next = hydrationPermitWaiters.shift();
    if (next) {
      // Transfer the already-counted permit directly to the oldest waiter.
      next();
    } else {
      activeHydrationRequests -= 1;
    }
  }
}

/** Resolve an existing record or share one revision-fenced GET for its CardId. */
async function hydrateCardRecordInGeneration(
  cardId: CardId,
  generation: WorkspaceGenerationCapability,
): Promise<CardRecordHydration> {
  if (!isWorkspaceGenerationCurrent(generation)) return { kind: 'workspace-reset' };

  const existing = getCardRecord(cardId);
  if (existing) return { kind: 'ready', card: existing };

  const snapshot = captureCardRecordSnapshot([cardId]);
  if (snapshot.workspaceGeneration !== generation) return { kind: 'workspace-reset' };

  const pending = inFlight.get(cardId);
  if (pending?.workspaceGeneration === generation) {
    return pending.promise;
  }

  const promise: Promise<CardRecordHydration> = withHydrationPermit(async () => {
    // A caller can wait for capacity across an identity flip. Refuse before
    // issuing the GET rather than letting queued work acquire new authority.
    if (!isWorkspaceGenerationCurrent(generation)) return { kind: 'workspace-reset' };
    const fetched = await backendService.fetchCard(cardId);
    const publication = publishFetchedCard(snapshot, fetched);
    if (publication.kind === 'workspace-reset') return { kind: 'workspace-reset' };
    recordKnownPosition(snapshot.workspaceGeneration, publication.card.contentHash, publication.card.id);
    return { kind: 'ready', card: publication.card };
  });
  const request: PendingCardHydration = {
    workspaceGeneration: generation,
    promise,
  };
  inFlight.set(cardId, request);
  try {
    return await promise;
  } finally {
    if (inFlight.get(cardId) === request) inFlight.delete(cardId);
  }
}

/** Resolve one card using a capability captured before the first async boundary. */
export async function hydrateCardRecord(cardId: CardId): Promise<CardRecordHydration> {
  const generation = captureWorkspaceGeneration();
  return hydrateCardRecordInGeneration(cardId, generation);
}

/**
 * Hydrate a queue under one workspace capability with bounded request fan-out.
 * Workers never mint new authority when dequeuing: after a workspace reset,
 * pending ids are abandoned rather than being fetched under the next identity.
 */
export interface CardRecordHydrationFailure {
  readonly cardId: CardId;
  readonly error: unknown;
}

export type CardRecordBatchHydration =
  | { readonly kind: 'ready' }
  | { readonly kind: 'workspace-reset' }
  | { readonly kind: 'failed'; readonly failures: readonly CardRecordHydrationFailure[] };

/**
 * Hydrate a queue under one workspace capability. The shared permit owner
 * bounds requests across overlapping batches; each worker converts an
 * individual request rejection into a per-card outcome and keeps servicing
 * independent ids. A failed card must not retire the worker or starve the
 * rest of this queue.
 */
export async function hydrateCardRecordsUnderGeneration(
  cardIds: readonly CardId[],
  generation: WorkspaceGenerationCapability,
): Promise<CardRecordBatchHydration> {
  const uniqueIds = [...new Set(cardIds)];
  const failures: CardRecordHydrationFailure[] = [];
  let nextIndex = 0;
  let workspaceReset = false;
  const workerCount = Math.min(MAX_CONCURRENT_CARD_HYDRATIONS, uniqueIds.length);

  await Promise.all(Array.from({ length: workerCount }, async () => {
    while (true) {
      if (!isWorkspaceGenerationCurrent(generation)) {
        workspaceReset = true;
        return;
      }

      const index = nextIndex++;
      if (index >= uniqueIds.length) return;

      const cardId = uniqueIds[index];
      try {
        const result = await hydrateCardRecordInGeneration(cardId, generation);
        if (result.kind === 'workspace-reset') {
          workspaceReset = true;
          return;
        }
      } catch (error) {
        failures.push({ cardId, error });
      }
    }
  }));

  if (workspaceReset || !isWorkspaceGenerationCurrent(generation)) {
    return { kind: 'workspace-reset' };
  }
  return failures.length > 0
    ? { kind: 'failed', failures }
    : { kind: 'ready' };
}

/** Start a batch under the workspace generation current at the call boundary. */
export async function hydrateCardRecords(
  cardIds: readonly CardId[],
): Promise<CardRecordBatchHydration> {
  return hydrateCardRecordsUnderGeneration(cardIds, captureWorkspaceGeneration());
}
