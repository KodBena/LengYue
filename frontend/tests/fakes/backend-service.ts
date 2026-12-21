/**
 * tests/fakes/backend-service.ts
 *
 * Fake substitute for the `backendService` singleton exported from
 * `src/services/backend-service.ts`. Exposes the subset of the real
 * surface that test subjects in this tree exercise; spy functions
 * (`vi.fn()`) record call arguments and let each test configure
 * return values.
 *
 * Usage pattern (see tests/integration/useReviewSession.test.ts):
 *
 *     vi.mock('../../src/services/backend-service', async () => {
 *       const { fakeBackendService } = await import('../fakes/backend-service');
 *       return { backendService: fakeBackendService };
 *     });
 *
 * The fake is a module-scope singleton; tests must call
 * `resetFakeBackendService()` in their `beforeEach` to clear call
 * records and return-value configurations across tests.
 *
 * Extend by adding more spies as new test subjects exercise more of
 * the BackendService surface — keep the fake's shape strictly to
 * what's actually exercised, so a contributor reading this file
 * sees the test-time contract verbatim.
 *
 * License: Public Domain (The Unlicense)
 */

import { vi } from 'vitest';
import { reviewScoreRatio } from '../../src/types/cards';
import type {
  CardId,
  CardCreatePayload,
  CardBatchCreateRequestPayload,
  CardLineageTree,
  CardMetadataPatch,
  CardPublicId,
  ContentHash,
  ForestStat,
  ResolveRootsResult,
  ReviewCard,
  ReviewFeedback,
  ReviewSubmission,
  TagStat,
} from '../../src/types';

export const fakeBackendService = {
  submitReview: vi.fn<(card: ReviewCard, scores: number[]) => Promise<ReviewSubmission>>(),
  scoreReview: vi.fn<(cardId: CardId, scores: number[]) => Promise<ReviewFeedback>>(),
  createCard: vi.fn<(payload: CardCreatePayload) => Promise<number>>(),
  // Batch card-minting affordance (ledger rows 926/957/1008): one
  // transactional POST /cards/batch call — see
  // src/composables/cards/batch-mint-core.ts for the payload builder
  // and MintCardModal.vue's submit() for the sole caller.
  createCardsBatch: vi.fn<(payload: CardBatchCreateRequestPayload) => Promise<number[]>>(),
  updateCardMetadata: vi.fn<(cardId: CardId, patch: CardMetadataPatch) => Promise<ReviewCard>>(),
  // useLearnPath's dedup-coverage read path (frontend/CLAUDE.md fakes
  // discipline: added when useLearnPath.test.ts started exercising it).
  // Browse-leak-fix (ledger rows 417/423): fetchTreeByRoot takes the
  // per-user display id, not the raw CardId.
  resolveRoots: vi.fn<(cardIds: CardId[]) => Promise<ResolveRootsResult>>(),
  fetchTreeByRoot: vi.fn<(rootCardPublicId: CardPublicId, maxNodes?: number) => Promise<CardLineageTree>>(),
  fetchCard: vi.fn<(cardId: CardId) => Promise<ReviewCard>>(),
  // card-position-annotations Stage A: the stateless hash lookup
  // (`POST /positions/hash`) — exercised by useMinting/useKnownPositions'
  // mint-time duplicate check.
  hashPosition: vi.fn<(rawContent: string) => Promise<ContentHash>>(),
  // card-position-annotations Stage B: the batched hash lookup
  // (`POST /positions/hash-batch`) — exercised by
  // useNodePositionHashes' viewport-driven tree-node cache fill.
  hashPositionsBatch: vi.fn<(rawContents: string[]) => Promise<ContentHash[]>>(),
  // Known-positions boot-time hydrate: the bulk `(content_hash,
  // card_id)` fetch (`GET /cards/hashes`) — exercised by
  // useAppBootstrap's auth-flip-in watcher via
  // useKnownPositions.hydrateKnownPositions.
  fetchKnownPositionHashes:
    vi.fn<() => Promise<Array<{ contentHash: ContentHash; cardId: CardId }>>>(),
  getForestStats: vi.fn<() => Promise<ForestStat[]>>(),
  // App-boot mechanism test (`tests/integration/App-boot.test.ts`,
  // `.claude/dispatch-reports/lyt-boot-restoration.md`): useAppBootstrap's
  // cold-start sequence fetches the tag dictionary unconditionally
  // (`getTags`) — mounting the real App.vue exercises this call.
  getTags: vi.fn<() => Promise<TagStat[]>>(),
};

export function resetFakeBackendService(): void {
  fakeBackendService.submitReview.mockReset().mockImplementation(async card => ({
    reviewState: {
      model: card.model,
      lastReviewedAt: card.lastReviewedAt,
      numReviews: card.numReviews,
    },
    feedback: {
      finished: true,
      acc: 1,
      discounted: 1,
      visitRatio: reviewScoreRatio(1),
      nEff: 1,
    },
  }));
  fakeBackendService.scoreReview.mockReset().mockResolvedValue({
    finished: true,
    acc: 1,
    discounted: 1,
    visitRatio: reviewScoreRatio(1),
    nEff: 1,
  });
  fakeBackendService.createCard.mockReset();
  fakeBackendService.createCardsBatch.mockReset();
  fakeBackendService.updateCardMetadata.mockReset();
  fakeBackendService.resolveRoots.mockReset();
  fakeBackendService.fetchTreeByRoot.mockReset();
  fakeBackendService.fetchCard.mockReset();
  fakeBackendService.hashPosition.mockReset();
  fakeBackendService.hashPositionsBatch.mockReset();
  fakeBackendService.fetchKnownPositionHashes.mockReset().mockResolvedValue([]);
  fakeBackendService.getForestStats.mockReset().mockResolvedValue([]);
  fakeBackendService.getTags.mockReset();
}
