// @vitest-environment node
/**
 * tests/integration/useCardTreeData.test.ts
 *
 * Tier-3 tests for the card-tree slot's producer ownership. The slot has three
 * producers — the deck pipeline (`runPipeline`), the review session
 * (`seedFromQueue`), both stamping `source: 'matched'`, and the navigator
 * browse (`loadBrowse`/`loadBrowseForest`), stamping `source: 'browse'` — but
 * one clearer: the browse policy's null-selection `clearBrowse`. The fix is
 * that `clearBrowse` clears ONLY browse-owned content, so a slot a pipeline or
 * review owns survives the unmount/remount-driven null-clear (the forest
 * vanishing on tab-away/back, for BOTH card-metadata-during-review and
 * pipeline-preview). See `frontend/docs/notes/board-scope.md`.
 *
 * License: Public Domain (The Unlicense)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { computed } from 'vue';

// useCardTreeData imports the backend-service singleton at module load; the
// producers (not exercised here — we set the slot directly) are its only
// callers, so a stub surface keeps the test off the network.
vi.mock('../../src/services/backend-service', () => ({
  backendService: {
    fetchTreeByRoot: vi.fn(),
    queryForest: vi.fn(),
    resolveRoots: vi.fn(),
    fetchCard: vi.fn(),
  },
}));

import { withSetup } from './with-setup';
import { useCardTreeData } from '../../src/composables/cards/useCardTreeData';
import { backendService } from '../../src/services/backend-service';
import { mutateReviewSession } from '../../src/store';
import { clearAllCardRecords } from '../../src/state/card-records';
import { publishCardFixture } from '../helpers/card-record-fixtures';
import {
  getOrCreateBoardCardTree,
  getBoardCardTree,
  clearAllBoardCardTrees,
  type ForestSource,
} from '../../src/composables/cards/board-card-trees';
import type { BoardId, CardId, CardLineageTree, ReviewCard } from '../../src/types';

const BOARD = 'board-a' as BoardId;
const FAKE_TREE = { rootCardId: 1 } as unknown as CardLineageTree;

beforeEach(() => {
  clearAllBoardCardTrees();
  clearAllCardRecords();
  vi.mocked(backendService.fetchCard).mockReset();
  vi.mocked(backendService.resolveRoots).mockReset();
});

function makeCard(id: number, overrides: Partial<ReviewCard> = {}): ReviewCard {
  return {
    id: id as CardId, // Test fixture mints a domain CardId.
    displayOrdinal: id as ReviewCard['displayOrdinal'],
    publicId: `public-${id}` as ReviewCard['publicId'],
    canonicalContent: '(;FF[4]GM[1]SZ[19])',
    contentHash: 'a'.repeat(64) as ReviewCard['contentHash'],
    numMoves: 5,
    model: { alpha: 4, beta: 4, t: 1 },
    lastReviewedAt: null,
    numReviews: 0,
    suspended: false,
    defaultVisits: 1000,
    gamma: 0.95,
    tags: [],
    ...overrides,
  };
}

function seedSlot(source: ForestSource): void {
  const slot = getOrCreateBoardCardTree(BOARD);
  slot.forest = [FAKE_TREE];
  slot.source = source;
}

describe('board card-tree slot identity', () => {
  it('returns the same reactive slot through both accessors', () => {
    const created = getOrCreateBoardCardTree(BOARD);
    expect(getBoardCardTree(BOARD)).toBe(created);
    expect(getOrCreateBoardCardTree(BOARD)).toBe(created);
  });
});

describe('useCardTreeData.clearBrowse — producer ownership', () => {
  it("does NOT clear a slot the pipeline/review owns ('matched')", () => {
    const tree = withSetup(() => useCardTreeData(computed(() => BOARD)));
    seedSlot('matched');
    tree.clearBrowse();
    // The null-selection clear leaves pipeline/review content intact — the fix.
    expect(getOrCreateBoardCardTree(BOARD).forest).toHaveLength(1);
    expect(getOrCreateBoardCardTree(BOARD).source).toBe('matched');
  });

  it("clears a browse-owned slot ('browse') and drops its ownership", () => {
    const tree = withSetup(() => useCardTreeData(computed(() => BOARD)));
    seedSlot('browse');
    tree.clearBrowse();
    expect(getOrCreateBoardCardTree(BOARD).forest).toHaveLength(0);
    expect(getOrCreateBoardCardTree(BOARD).source).toBeNull();
  });

  it('is a safe no-op on an empty (null-source) slot', () => {
    const tree = withSetup(() => useCardTreeData(computed(() => BOARD)));
    getOrCreateBoardCardTree(BOARD); // empty, source null
    expect(() => tree.clearBrowse()).not.toThrow();
    expect(getOrCreateBoardCardTree(BOARD).forest).toHaveLength(0);
  });
});


describe('useCardTreeData.seedFromQueue — canonical record publication', () => {
  it('does not let a delayed GET overwrite metadata committed while hydration is pending', async () => {
    const card = makeCard(41);
    const tree = withSetup(() => useCardTreeData(computed(() => BOARD)));
    mutateReviewSession(BOARD, draft => {
      draft.queue = [card.id];
      draft.currentIndex = 0;
    });

    let resolveFetch!: (card: ReviewCard) => void;
    vi.mocked(backendService.fetchCard).mockReturnValueOnce(
      new Promise<ReviewCard>(resolve => { resolveFetch = resolve; }),
    );
    vi.mocked(backendService.resolveRoots).mockResolvedValueOnce({
      unmatchedCardIds: [],
      roots: [],
    });

    const hydration = tree.seedFromQueue([card.id]);
    const newer = makeCard(41, { defaultVisits: 3200, tags: ['reviewed-later'] });
    publishCardFixture(newer);
    resolveFetch(card);
    await hydration;

    expect(tree.cards.value.get(card.id)).toEqual(newer);
    expect(getOrCreateBoardCardTree(BOARD).cardIds).toEqual(new Set([card.id]));
  });

  it('does not publish an old queue forest when the persisted queue changes during hydration', async () => {
    const oldCard = makeCard(51);
    const currentCard = makeCard(52);
    const tree = withSetup(() => useCardTreeData(computed(() => BOARD)));
    mutateReviewSession(BOARD, draft => {
      draft.queue = [oldCard.id];
      draft.currentIndex = 0;
    });

    let resolveOldFetch!: (card: ReviewCard) => void;
    vi.mocked(backendService.fetchCard).mockImplementation(cardId => {
      if (cardId === oldCard.id) {
        return new Promise<ReviewCard>(resolve => { resolveOldFetch = resolve; });
      }
      return Promise.resolve(currentCard);
    });
    vi.mocked(backendService.resolveRoots).mockResolvedValue({
      unmatchedCardIds: [],
      roots: [],
    });

    const oldHydration = tree.seedFromQueue([oldCard.id]);
    mutateReviewSession(BOARD, draft => {
      draft.queue = [currentCard.id];
      draft.currentIndex = 0;
    });
    resolveOldFetch(oldCard);
    await oldHydration;

    await vi.waitFor(() => {
      expect(getOrCreateBoardCardTree(BOARD).cardIds).toEqual(new Set([currentCard.id]));
    });
    expect(tree.cards.value.has(currentCard.id)).toBe(true);
    expect(tree.cards.value.has(oldCard.id)).toBe(false);
  });
});
