/**
 * src/composables/cards/useCardMetadata.ts
 *
 * The effectful boundary for card-metadata edits. Wraps
 * `backendService.updateCardMetadata` so components don't import the
 * backend service singleton directly (frontend CLAUDE.md layering: effects
 * live in services and are called from composables, never from a component).
 * The PATCH result is committed through the workspace-scoped canonical
 * `CardId -> ReviewCard` owner. Callers express the mutation intent; they do
 * not reconcile private queue/tree snapshots. Publication is fenced against
 * a newer card revision or an identity reset during the request.
 *
 * Domain band (ADR-0003): game-tree-coupled (B2) — speaks `CardId` /
 * `ReviewCard`, the card vocabulary, but no Go rules.
 *
 * License: Public Domain (The Unlicense)
 */
import { backendService } from '../../services/backend-service';
import { learnTags } from './useTags';
import { captureCardRecordSnapshot, publishFetchedCard } from '../../state/card-records';
import type { CardId, CardMetadataPatch, ReviewCard } from '../../types';

export function useCardMetadata(): {
  updateMetadata: (cardId: CardId, patch: CardMetadataPatch) => Promise<ReviewCard>;
} {
  /** Persist a metadata patch; resolves to the updated card. */
  async function updateMetadata(cardId: CardId, patch: CardMetadataPatch): Promise<ReviewCard> {
    const snapshot = captureCardRecordSnapshot([cardId]);
    const updated = await backendService.updateCardMetadata(cardId, patch);
    const publication = publishFetchedCard(snapshot, updated);
    if (publication.kind === 'workspace-reset') {
      throw new Error(
        `Discarded metadata response for card ${cardId}: workspace changed while PATCH was in flight.`,
      );
    }
    // Learn the canonical record's tags. A competing newer write may have
    // superseded this response while it was in flight.
    learnTags(publication.card.tags ?? []);
    return publication.card;
  }
  return { updateMetadata };
}
