/**
 * src/composables/cards/useCardMetadata.ts
 *
 * The effectful boundary for card-metadata edits. Wraps
 * `backendService.updateCardMetadata` so components don't import the
 * backend service singleton directly (frontend CLAUDE.md layering: effects
 * live in services and are called from composables, never from a component).
 * The PATCH result is committed through the workspace-scoped canonical
 * `CardId -> ReviewCard` owner. Callers express the mutation intent; they do
 * not reconcile private queue/tree snapshots. The write is serialized per
 * CardId and commits only its declared patch fields, preserving review state
 * that changed independently while the request was pending. Identity resets
 * fence the response.
 *
 * Domain band (ADR-0003): game-tree-coupled (B2) — speaks `CardId` /
 * `ReviewCard`, the card vocabulary, but no Go rules.
 *
 * License: Public Domain (The Unlicense)
 */
import { backendService } from '../../services/backend-service';
import { learnTags } from './useTags';
import {
  captureCardRecordSnapshot,
  commitCardMetadataPatch,
  withCardRecordMutation,
} from '../../state/card-records';
import type { CardId, CardMetadataPatch, ReviewCard } from '../../types';

export function useCardMetadata(): {
  updateMetadata: (cardId: CardId, patch: CardMetadataPatch) => Promise<ReviewCard>;
} {
  /** Persist a metadata patch; resolves to the updated card. */
  async function updateMetadata(cardId: CardId, patch: CardMetadataPatch): Promise<ReviewCard> {
    const mutation = await withCardRecordMutation(cardId, async () => {
      const snapshot = captureCardRecordSnapshot([cardId]);
      const serverCard = await backendService.updateCardMetadata(cardId, patch);
      return commitCardMetadataPatch(snapshot, patch, serverCard);
    });
    if (mutation.kind === 'workspace-reset' || mutation.value.kind === 'workspace-reset') {
      throw new Error(
        `Discarded metadata response for card ${cardId}: workspace changed while PATCH was in flight.`,
      );
    }
    const updated = mutation.value.card;
    // Learn the canonical record's tags. Other per-card writes are serialized
    // with this PATCH and the owner publishes one complete current record.
    learnTags(updated.tags ?? []);
    return updated;
  }
  return { updateMetadata };
}
