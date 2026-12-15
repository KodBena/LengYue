/**
 * src/state/card-records.ts
 *
 * Workspace-scoped canonical owner for card records. Persisted review queues
 * and per-board card-tree projections retain only CardId identities; every
 * consumer resolves mutable card metadata through this one owner.
 *
 * Async publication is revision-fenced. A response may publish only when the
 * card revision and workspace epoch still match the snapshot captured before
 * its request. This prevents a delayed GET/PATCH response from rolling back a
 * newer mutation or resurrecting records from a prior identity.
 *
 * License: Public Domain (The Unlicense)
 */

import { reactive } from 'vue';
import type { CardId, CardMetadataPatch, ReviewCard, ReviewStateChange } from '../types';
import { registerWorkspaceResetHandler } from '../store/teardown-registry';

declare const cardRecordRevisionBrand: unique symbol;

/** Opaque monotone revision for one canonical CardId record. */
export type CardRecordRevision = number & {
  readonly [cardRecordRevisionBrand]: true;
};

interface VersionedCardRecord {
  readonly card: ReviewCard;
  readonly revision: CardRecordRevision;
}

/** Snapshot of record revisions plus the workspace generation at request time. */
export interface CardRecordSnapshot {
  readonly workspaceEpoch: number;
  readonly revisions: ReadonlyMap<CardId, CardRecordRevision | null>;
}

export type CardRecordPublication =
  | { readonly kind: 'committed'; readonly card: ReviewCard }
  | { readonly kind: 'superseded'; readonly card: ReviewCard }
  | { readonly kind: 'workspace-reset' };

const records = reactive(new Map<CardId, VersionedCardRecord>());
let revisionSequence = 0;
let workspaceEpoch = 0;
const mutationTails = new Map<CardId, Promise<void>>();

function nextRevision(): CardRecordRevision {
  revisionSequence += 1;
  // The single constructor for the opaque revision brand; the runtime
  // counter is monotone and private to this owner.
  return revisionSequence as CardRecordRevision;
}

/**
 * Serialize backend writes that mutate the same CardId. Metadata PATCH and
 * review submission have overlapping write authority over the Ebisu fields
 * when resetPrior is requested; the operation lock gives those writes one
 * order before their canonical results are committed.
 */
export async function withCardRecordMutation<T>(
  cardId: CardId,
  operation: () => Promise<T>,
): Promise<T> {
  const predecessor = mutationTails.get(cardId) ?? Promise.resolve();
  let release!: () => void;
  const barrier = new Promise<void>(resolve => { release = resolve; });
  const tail = predecessor.then(() => barrier);
  mutationTails.set(cardId, tail);

  await predecessor;
  try {
    return await operation();
  } finally {
    release();
    if (mutationTails.get(cardId) === tail) mutationTails.delete(cardId);
  }
}

/** Workspace-generation check for a review result obtained under a write lease. */
export function updateCardReviewStateIfWorkspaceCurrent(
  snapshot: CardRecordSnapshot,
  cardId: CardId,
  reviewState: ReviewStateChange,
): CardRecordPublication {
  if (snapshot.workspaceEpoch !== workspaceEpoch) {
    return { kind: 'workspace-reset' };
  }
  return { kind: 'committed', card: updateCardReviewState(cardId, reviewState) };
}

/**
 * Commit only the fields named by a successful metadata PATCH. Review state
 * may have changed while the request was in flight; it remains current unless
 * this PATCH explicitly requested resetPrior. Grading-parameter data retains
 * the backend's one-level merge semantics.
 */
export function commitCardMetadataPatch(
  snapshot: CardRecordSnapshot,
  patch: CardMetadataPatch,
  serverCard: ReviewCard,
): CardRecordPublication {
  if (snapshot.workspaceEpoch !== workspaceEpoch) {
    return { kind: 'workspace-reset' };
  }
  const current = getCardRecord(serverCard.id);
  if (!current) {
    throw new Error(
      `Cannot commit metadata PATCH: card ${serverCard.id} has no canonical record.`,
    );
  }

  let gradingParameter = current.gradingParameter;
  let defaultVisits = current.defaultVisits;
  let gamma = current.gamma;
  if (patch.gradingParameterData !== undefined) {
    const rawData = current.gradingParameter?.data;
    const currentData =
      typeof rawData === 'object' && rawData !== null && !Array.isArray(rawData)
        ? rawData
        : {};
    gradingParameter = {
      ...(current.gradingParameter ?? {}),
      data: { ...currentData, ...patch.gradingParameterData },
    };
    if (Object.prototype.hasOwnProperty.call(patch.gradingParameterData, 'default_visits')) {
      defaultVisits = serverCard.defaultVisits;
    }
    if (Object.prototype.hasOwnProperty.call(patch.gradingParameterData, 'gamma')) {
      gamma = serverCard.gamma;
    }
  }

  return {
    kind: 'committed',
    card: replaceCardRecord({
      ...current,
      ...(patch.tags !== undefined ? { tags: serverCard.tags } : {}),
      ...(patch.numMoves !== undefined ? { numMoves: serverCard.numMoves } : {}),
      ...(patch.suspended !== undefined ? { suspended: serverCard.suspended } : {}),
      ...(patch.gradingParameterData !== undefined
        ? { gradingParameter, defaultVisits, gamma }
        : {}),
      ...(patch.resetPrior === true
        ? {
            model: serverCard.model,
            lastReviewedAt: serverCard.lastReviewedAt,
            numReviews: serverCard.numReviews,
          }
        : {}),
    }),
  };
}

/** Read the current canonical record; absence remains distinct from an empty card. */
export function getCardRecord(cardId: CardId): ReviewCard | null {
  return records.get(cardId)?.card ?? null;
}

/** Project a set of identities into the currently available canonical records. */
export function getCardRecords(cardIds: ReadonlySet<CardId>): ReadonlyMap<CardId, ReviewCard> {
  const result = new Map<CardId, ReviewCard>();
  for (const cardId of cardIds) {
    const card = getCardRecord(cardId);
    if (card) result.set(cardId, card);
  }
  return result;
}

/** Add a prefetched record only when no canonical record exists yet. */
export function rememberCardIfAbsent(card: ReviewCard): ReviewCard {
  const existing = getCardRecord(card.id);
  if (existing) return existing;
  records.set(card.id, { card, revision: nextRevision() });
  return card;
}

/** Replace the canonical record at an explicit authoritative mutation boundary. */
export function replaceCardRecord(card: ReviewCard): ReviewCard {
  records.set(card.id, { card, revision: nextRevision() });
  return card;
}

/**
 * Capture the dependency revisions before an asynchronous request.
 * Omitted ids means snapshot the known key set; unknown ids in a later result
 * are treated as absent at capture time.
 */
export function captureCardRecordSnapshot(
  cardIds?: readonly CardId[],
): CardRecordSnapshot {
  const revisions = new Map<CardId, CardRecordRevision | null>();
  if (cardIds) {
    for (const cardId of cardIds) {
      revisions.set(cardId, records.get(cardId)?.revision ?? null);
    }
  } else {
    for (const [cardId, record] of records) {
      revisions.set(cardId, record.revision);
    }
  }
  return { workspaceEpoch, revisions };
}

/**
 * Publish a fetched record only if the workspace and card revision still
 * match the request's starting snapshot. A newer writer wins without being
 * overwritten by an older response.
 */
export function publishFetchedCard(
  snapshot: CardRecordSnapshot,
  fetched: ReviewCard,
): CardRecordPublication {
  if (snapshot.workspaceEpoch !== workspaceEpoch) {
    return { kind: 'workspace-reset' };
  }

  const expectedRevision = snapshot.revisions.get(fetched.id) ?? null;
  const current = records.get(fetched.id);
  if ((current?.revision ?? null) !== expectedRevision) {
    if (!current) {
      throw new Error(
        `Card record ${fetched.id} changed revision but has no canonical owner.`,
      );
    }
    return { kind: 'superseded', card: current.card };
  }

  replaceCardRecord(fetched);
  return { kind: 'committed', card: fetched };
}

/**
 * Merge the review operation's exclusive result fields into the current card.
 * Metadata PATCH and delayed review responses therefore share one owner and
 * the review response cannot replace independent grading/tag metadata.
 */
export function updateCardReviewState(
  cardId: CardId,
  reviewState: ReviewStateChange,
): ReviewCard {
  const current = getCardRecord(cardId);
  if (!current) {
    throw new Error(`Cannot apply review state: card ${cardId} has no canonical record.`);
  }
  return replaceCardRecord({ ...current, ...reviewState });
}

/** Clear all tenant-owned card records and fence every in-flight publication. */
export function clearAllCardRecords(): void {
  records.clear();
  workspaceEpoch += 1;
}

registerWorkspaceResetHandler({
  label: 'card-records:clear-all',
  run: clearAllCardRecords,
});
