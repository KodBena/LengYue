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
declare const workspaceGenerationCapabilityBrand: unique symbol;
const canonicalReviewQueueBrand: unique symbol = Symbol('CanonicalReviewQueue');

/** Opaque monotone revision for one canonical CardId record. */
export type CardRecordRevision = number & {
  readonly [cardRecordRevisionBrand]: true;
};

/** Typed authority to publish workspace-owned state before an identity reset. */
export type WorkspaceGenerationCapability = number & {
  readonly [workspaceGenerationCapabilityBrand]: true;
};

/** A review queue whose identities resolve in one canonical workspace generation. */
export interface CanonicalReviewQueue {
  readonly cardIds: readonly CardId[];
  readonly workspaceGeneration: WorkspaceGenerationCapability;
  readonly [canonicalReviewQueueBrand]: true;
}

interface VersionedCardRecord {
  readonly card: ReviewCard;
  readonly revision: CardRecordRevision;
}

/** Snapshot of record revisions plus the workspace generation at request time. */
export interface CardRecordSnapshot {
  readonly workspaceGeneration: WorkspaceGenerationCapability;
  readonly revisions: ReadonlyMap<CardId, CardRecordRevision | null>;
}

export type CardRecordPublication =
  | { readonly kind: 'committed'; readonly card: ReviewCard }
  | { readonly kind: 'superseded'; readonly card: ReviewCard }
  | { readonly kind: 'workspace-reset' };

const records = reactive(new Map<CardId, VersionedCardRecord>());
let revisionSequence = 0;
let workspaceEpoch = 0;
const mutationTails = new Map<WorkspaceGenerationCapability, Map<CardId, Promise<void>>>();

/** Capture the single workspace-generation capability shared by workspace-owned caches. */
export function captureWorkspaceGeneration(): WorkspaceGenerationCapability {
  // The card-record owner is the single source of truth for workspace identity.
  // This is the one runtime-to-brand mint for the capability.
  return workspaceEpoch as WorkspaceGenerationCapability;
}

/** Refuse a delayed write after the canonical owner has advanced generations. */
export function isWorkspaceGenerationCurrent(capability: WorkspaceGenerationCapability): boolean {
  return capability === workspaceEpoch;
}

function nextRevision(): CardRecordRevision {
  revisionSequence += 1;
  // The single constructor for the opaque revision brand; the runtime
  // counter is monotone and private to this owner.
  return revisionSequence as CardRecordRevision;
}

/**
 * Completion of one serialized card mutation. Queued work from a previous
 * workspace generation is refused before its callback runs; a new identity
 * with a colliding CardId is not held behind that stale operation.
 */
export type CardRecordMutationResult<T> =
  | { readonly kind: 'completed'; readonly value: T }
  | { readonly kind: 'workspace-reset' };

/**
 * Serialize backend writes that mutate the same CardId within one workspace.
 * Metadata PATCH and review submission have overlapping write authority over
 * Ebisu fields when resetPrior is requested; the lease gives those writes one
 * order before their canonical results are committed.
 */
export async function withCardRecordMutation<T>(
  cardId: CardId,
  operation: () => Promise<T>,
): Promise<CardRecordMutationResult<T>> {
  const leaseEpoch = captureWorkspaceGeneration();
  let workspaceTails = mutationTails.get(leaseEpoch);
  if (!workspaceTails) {
    workspaceTails = new Map<CardId, Promise<void>>();
    mutationTails.set(leaseEpoch, workspaceTails);
  }

  const predecessor = workspaceTails.get(cardId) ?? Promise.resolve();
  let release!: () => void;
  const barrier = new Promise<void>(resolve => { release = resolve; });
  const tail = predecessor.then(() => barrier);
  workspaceTails.set(cardId, tail);

  await predecessor;
  try {
    if (!isWorkspaceGenerationCurrent(leaseEpoch)) return { kind: 'workspace-reset' };
    const value = await operation();
    if (!isWorkspaceGenerationCurrent(leaseEpoch)) return { kind: 'workspace-reset' };
    return { kind: 'completed', value };
  } finally {
    release();
    if (workspaceTails.get(cardId) === tail) workspaceTails.delete(cardId);
    if (workspaceTails.size === 0 && mutationTails.get(leaseEpoch) === workspaceTails) {
      mutationTails.delete(leaseEpoch);
    }
  }
}

/** Workspace-generation check for a review result obtained under a write lease. */
export function updateCardReviewStateIfWorkspaceCurrent(
  snapshot: CardRecordSnapshot,
  cardId: CardId,
  reviewState: ReviewStateChange,
): CardRecordPublication {
  if (!isWorkspaceGenerationCurrent(snapshot.workspaceGeneration)) {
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
  if (!isWorkspaceGenerationCurrent(snapshot.workspaceGeneration)) {
    return { kind: 'workspace-reset' };
  }
  const current = getCardRecord(serverCard.id);
  if (!current) {
    if (!snapshot.revisions.has(serverCard.id) || snapshot.revisions.get(serverCard.id) !== null) {
      throw new Error(
        `Cannot commit metadata PATCH: card ${serverCard.id} disappeared after the request snapshot.`,
      );
    }
    // A PATCH response is a complete ReviewCard projection. When the record
    // was absent at request start, this is the first authoritative value for
    // that identity; the workspace fence above still forbids cross-identity
    // publication.
    return publishFetchedCard(snapshot, serverCard);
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
    const rawServerData = serverCard.gradingParameter?.data;
    const serverData =
      typeof rawServerData === 'object' && rawServerData !== null && !Array.isArray(rawServerData)
        ? rawServerData
        : {};
    const mergedData: Record<string, unknown> = { ...currentData };
    for (const [key, requestedValue] of Object.entries(patch.gradingParameterData)) {
      // undefined is omitted by JSON serialization and therefore means
      // "preserve", not "write undefined". Every actually serialized key
      // must be present in the backend's complete response projection.
      if (requestedValue === undefined) continue;
      if (!Object.prototype.hasOwnProperty.call(serverData, key)) {
        throw new Error(
          `Metadata PATCH response for card ${serverCard.id} omitted updated grading_parameter.data key "${key}".`,
        );
      }
      mergedData[key] = serverData[key];
    }
    gradingParameter = {
      ...(current.gradingParameter ?? {}),
      data: mergedData,
    };
    if (
      Object.prototype.hasOwnProperty.call(patch.gradingParameterData, 'default_visits')
      && patch.gradingParameterData.default_visits !== undefined
    ) {
      defaultVisits = serverCard.defaultVisits;
    }
    if (
      Object.prototype.hasOwnProperty.call(patch.gradingParameterData, 'gamma')
      && patch.gradingParameterData.gamma !== undefined
    ) {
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
      ...(serverCard.currentRecall !== undefined
        ? { currentRecall: serverCard.currentRecall }
        : {}),
      ...(serverCard.halflifeUnits !== undefined
        ? { halflifeUnits: serverCard.halflifeUnits }
        : {}),
    }),
  };
}

/** Whether a request snapshot still belongs to the active workspace generation. */
export function isCardRecordSnapshotCurrent(snapshot: CardRecordSnapshot): boolean {
  return isWorkspaceGenerationCurrent(snapshot.workspaceGeneration);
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

/**
 * The one construction boundary that can introduce the private queue brand.
 * Contextual typing makes the brand field compiler-checked rather than cast.
 */
function makeCanonicalReviewQueue(
  cardIds: readonly CardId[],
  generation: WorkspaceGenerationCapability,
): CanonicalReviewQueue {
  const queue: CanonicalReviewQueue = {
    cardIds: Object.freeze([...cardIds]),
    workspaceGeneration: generation,
    [canonicalReviewQueueBrand]: true,
  };
  return Object.freeze(queue);
}

/** Create the opaque queue value after verifying every identity has a canonical record. */
export function canonicalReviewQueue(cardIds: readonly CardId[]): CanonicalReviewQueue {
  const generation = captureWorkspaceGeneration();
  for (const cardId of cardIds) {
    if (!records.has(cardId)) {
      throw new Error(`Cannot construct review queue: card ${cardId} has no canonical record.`);
    }
  }
  return makeCanonicalReviewQueue(cardIds, generation);
}

/**
 * Seed missing canonical records from a prefetched queue, then return the
 * only queue representation accepted by useReviewSession. An existing
 * canonical value always wins: a prefetch carries no revision proof and
 * therefore has no authority to replace metadata or review state.
 */
export function publishPrefetchedReviewQueue(cards: readonly ReviewCard[]): CanonicalReviewQueue {
  const generation = captureWorkspaceGeneration();
  const cardIds = cards.map(card => rememberCardIfAbsent(card).id);
  if (!isWorkspaceGenerationCurrent(generation)) {
    throw new Error('Cannot publish prefetched review queue after workspace reset.');
  }
  return makeCanonicalReviewQueue(cardIds, generation);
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
  return { workspaceGeneration: captureWorkspaceGeneration(), revisions };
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
  if (!isWorkspaceGenerationCurrent(snapshot.workspaceGeneration)) {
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
