// @vitest-environment node
/**
 * tests/integration/useMoveDeltaAnnotation.test.ts
 *
 * Tier-3 (composable integration) tests for `useMoveDeltaAnnotation` —
 * the board-overlay data source for wiki Wanted #7 / #7.1: the
 * just-played move's delta (vs its parent) and the child's visit count.
 *
 * Acceptance covered here:
 *   - shows delta+visits when the ledger holds both the raw (visits) and
 *     enrichment (delta) halves for the current node;
 *   - absent (null) when the ledger doesn't hold a delta for the node —
 *     both the "nothing recorded" and the "evaluated but no delta yet"
 *     cases;
 *   - the delta value is the SAME authority `MergedDeltaPanel` charts
 *     (`useAnalysisProjection`'s `enriched.deltaSeries`), not a
 *     separately-computed number — proven by cross-checking against a
 *     parallel `useAnalysisProjection` instance for the same board.
 *
 * License: Public Domain (The Unlicense)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
// @ts-ignore — @sabaki/sgf has no published types declaration.
import sgf from '@sabaki/sgf';

// Same service-mock preamble as useAnalysisProjection.test.ts: keeps
// resetWorkspace off the network in jsdom.
vi.mock('../../src/services/analysis-persistence-service', async () => {
  const { fakeAnalysisPersistenceService } = await import('../fakes/analysis-persistence-service');
  return { analysisPersistenceService: fakeAnalysisPersistenceService };
});

vi.mock('../../src/services/analysis-service', async () => {
  const { fakeAnalysisService } = await import('../fakes/analysis-service');
  return { analysisService: fakeAnalysisService };
});

vi.mock('../../src/composables/cards/useThumbnailCache', () => ({
  useThumbnailCache: () => ({
    warmPath: vi.fn(),
  }),
}));

import { loadSgf } from '../../src/engine/sgf-loader';
import { addBoard, mutateBoard, mutateReviewSession, resetWorkspace, store } from '../../src/store';
import { navigateTo } from '../../src/engine/navigator';
import { ledger } from '../../src/state/analysis-ledger';
import { publishCardFixture } from '../helpers/card-record-fixtures';
import { activeAnalysisKeys, activeAnalysisViewContext, deriveBoardAnalysisViewContext } from '../../src/state/analysis-config';
import { useMoveDeltaAnnotation } from '../../src/composables/board/useMoveDeltaAnnotation';
import { useAnalysisProjection } from '../../src/composables/analysis/useAnalysisProjection';
import { useBoardAnalysisViewContext } from '../../src/composables/board/useBoardAnalysisViewContext';
import { useMoveSuggestions } from '../../src/composables/board/use-move-suggestions';
import { withSetup } from './with-setup';
import { resetFakeAnalysisService } from '../fakes/analysis-service';
import { resetFakeAnalysisPersistenceService } from '../fakes/analysis-persistence-service';
import type {
  BoardId,
  BoardState,
  NodeId,
  RawAnalysis,
  ReviewCard,
  CardId,
  CardDisplayOrdinal,
  CardPublicId,
  ContentHash,
} from '../../src/types';

beforeEach(() => {
  resetFakeAnalysisService();
  resetFakeAnalysisPersistenceService();
  resetWorkspace();
  ledger.purgeAll();
});

function setup(source: string): { boardId: BoardId; board: BoardState } {
  const board = loadSgf(sgf.parse(source));
  addBoard(board);
  return { boardId: board.id, board };
}

/** Root → active-leaf node ids, in order (index 0 = root). */
function activePathIds(board: BoardState): NodeId[] {
  const path: NodeId[] = [board.rootNodeId];
  let curr = board.nodes[board.rootNodeId];
  while (curr.children.length > 0) {
    const next = curr.children[curr.activeChildIndex] ?? curr.children[0];
    path.push(next);
    curr = board.nodes[next];
  }
  return path;
}

function navigateToPathIndex(boardId: BoardId, idx: number): NodeId {
  let target!: NodeId;
  mutateBoard(boardId, draft => {
    const path = activePathIds(draft);
    target = path[idx];
    navigateTo(draft, target);
  });
  return target;
}

function rawAt(visits: number): RawAnalysis {
  return {
    id: 'q',
    turnNumber: 0,
    isDuringSearch: false,
    moveInfos: [],
    rootInfo: { winrate: 0.5, scoreLead: 0, visits, currentPlayer: 'B' },
  };
}

describe('useMoveDeltaAnnotation — found (both halves in the ledger)', () => {
  it("returns the just-played move's point, colour, delta, and visits", () => {
    const { boardId, board } = setup('(;FF[4]GM[1]SZ[19];B[pd])');
    const childId = navigateToPathIndex(boardId, 1); // B[pd] — Black's move 0

    const { rawKey, enrichedKey } = activeAnalysisKeys.value;
    ledger.recordRaw(rawKey, childId, rawAt(340));
    ledger.recordEnrichment(enrichedKey, childId, { black: { deltas: { '0': 0.42 } } });

    const annotation = withSetup(() => useMoveDeltaAnnotation(() => board, () => childId, () => deriveBoardAnalysisViewContext(boardId)));
    expect(annotation.value).not.toBeNull();
    expect(annotation.value?.color).toBe('B');
    expect(annotation.value?.visits).toBe(340);
    expect(annotation.value?.delta).toBeCloseTo(0.42);
    // The annotated point is the node's own move — not re-derived from
    // SGF coordinates here (that convention is loadSgf's own contract).
    const move = board.nodes[childId].move;
    expect(move).not.toBeNull();
    expect(annotation.value?.point).toEqual({ x: move!.x, y: move!.y });
  });

  it("White's move indexes deltaSeries.white at colour-local index 0", () => {
    const { boardId, board } = setup('(;FF[4]GM[1]SZ[19];B[pd];W[dp])');
    const childId = navigateToPathIndex(boardId, 2); // W[dp] — White's move 0

    const { rawKey, enrichedKey } = activeAnalysisKeys.value;
    ledger.recordRaw(rawKey, childId, rawAt(150));
    ledger.recordEnrichment(enrichedKey, childId, { white: { deltas: { '0': -0.15 } } });

    const annotation = withSetup(() => useMoveDeltaAnnotation(() => board, () => childId, () => deriveBoardAnalysisViewContext(boardId)));
    expect(annotation.value?.color).toBe('W');
    expect(annotation.value?.visits).toBe(150);
    expect(annotation.value?.delta).toBeCloseTo(-0.15);
  });

  // Review compose step (wf7-child-delta-overlay-review.md finding 1):
  // colour-local index ≥ 1 — a deep Black move with an intervening White
  // move must index deltaSeries.black at 1, not 0 (the ply → colour-local
  // arithmetic, exercised past the trivial first move).
  it("a deep Black move (after an intervening White move) indexes deltaSeries.black at colour-local index 1", () => {
    const { boardId, board } = setup('(;FF[4]GM[1]SZ[19];B[pd];W[dp];B[pp])');
    const childId = navigateToPathIndex(boardId, 3); // B[pp] — Black's move 1

    const { rawKey, enrichedKey } = activeAnalysisKeys.value;
    ledger.recordRaw(rawKey, childId, rawAt(220));
    // Index 0 carries a decoy value: a wrong colour-local index would
    // surface 9.99 instead of the expected 0.31.
    ledger.recordEnrichment(enrichedKey, childId, { black: { deltas: { '0': 9.99, '1': 0.31 } } });

    const annotation = withSetup(() => useMoveDeltaAnnotation(() => board, () => childId, () => deriveBoardAnalysisViewContext(boardId)));
    expect(annotation.value?.color).toBe('B');
    expect(annotation.value?.visits).toBe(220);
    expect(annotation.value?.delta).toBeCloseTo(0.31);
  });

  it('cross-checks against the SAME authority MergedDeltaPanel charts (useAnalysisProjection.enriched.deltaSeries)', () => {
    const { boardId, board } = setup('(;FF[4]GM[1]SZ[19];B[pd])');
    const childId = navigateToPathIndex(boardId, 1);

    const { rawKey, enrichedKey } = activeAnalysisKeys.value;
    ledger.recordRaw(rawKey, childId, rawAt(500));
    ledger.recordEnrichment(enrichedKey, childId, { black: { deltas: { '0': 0.77 } } });

    const annotation = withSetup(() => useMoveDeltaAnnotation(() => board, () => childId, () => deriveBoardAnalysisViewContext(boardId)));
    const projection = withSetup(() => useAnalysisProjection(boardId));

    const chartedDelta = projection.enriched.value.deltaSeries.black[0]?.data.find(([k]) => k === 0)?.[1];
    expect(chartedDelta).toBeCloseTo(0.77);
    expect(annotation.value?.delta).toBe(chartedDelta);
  });
});

describe('useMoveDeltaAnnotation — absence (never a zero placeholder)', () => {
  it('is null when nothing has been recorded for the node', () => {
    const { boardId, board } = setup('(;FF[4]GM[1]SZ[19];B[pd])');
    const childId = navigateToPathIndex(boardId, 1);

    const annotation = withSetup(() => useMoveDeltaAnnotation(() => board, () => childId, () => deriveBoardAnalysisViewContext(boardId)));
    expect(annotation.value).toBeNull();
  });

  it('is null when the child has raw (visits) but no enrichment delta yet', () => {
    const { boardId, board } = setup('(;FF[4]GM[1]SZ[19];B[pd])');
    const childId = navigateToPathIndex(boardId, 1);

    const { rawKey } = activeAnalysisKeys.value;
    ledger.recordRaw(rawKey, childId, rawAt(50));

    const annotation = withSetup(() => useMoveDeltaAnnotation(() => board, () => childId, () => deriveBoardAnalysisViewContext(boardId)));
    expect(annotation.value).toBeNull();
  });

  // Review compose step (wf7-child-delta-overlay-review.md finding 1):
  // a pass child consumes a path slot but has no point to annotate —
  // the overlay must render nothing, even when the ledger holds data
  // for the node.
  it('is null for a pass-move child (no point to annotate), even with ledger data present', () => {
    const { boardId, board } = setup('(;FF[4]GM[1]SZ[19];B[pd];W[])');
    const childId = navigateToPathIndex(boardId, 2); // W[] — a pass

    const { rawKey, enrichedKey } = activeAnalysisKeys.value;
    ledger.recordRaw(rawKey, childId, rawAt(80));
    ledger.recordEnrichment(enrichedKey, childId, { white: { deltas: { '0': -0.2 } } });

    const annotation = withSetup(() => useMoveDeltaAnnotation(() => board, () => childId, () => deriveBoardAnalysisViewContext(boardId)));
    expect(annotation.value).toBeNull();
  });

  it('is null at the root (no move to annotate)', () => {
    const { boardId, board } = setup('(;FF[4]GM[1]SZ[19];B[pd])');
    const rootId = navigateToPathIndex(boardId, 0);

    const { rawKey, enrichedKey } = activeAnalysisKeys.value;
    ledger.recordRaw(rawKey, rootId, rawAt(1));
    ledger.recordEnrichment(enrichedKey, rootId, { black: { deltas: { '0': 0.1 } } });

    const annotation = withSetup(() => useMoveDeltaAnnotation(
      () => board,
      () => rootId,
      () => deriveBoardAnalysisViewContext(boardId),
    ));
    expect(annotation.value).toBeNull();
  });
});


describe('board-scoped analysis view context', () => {
  function cardWithSavedAnalysis(
    cardId: number,
    analysisConfig: Record<string, unknown>,
    engineOverrides: Record<string, unknown>,
  ): ReviewCard {
    return publishCardFixture({
      id: cardId as CardId, // Test fixture mints a domain id.
      displayOrdinal: cardId as CardDisplayOrdinal, // Test fixture mints a display ordinal.
      publicId: `public-${cardId}` as CardPublicId, // Test fixture mints an opaque public handle.
      canonicalContent: '(;FF[4]GM[1]SZ[19])',
      contentHash: '0'.repeat(64) as ContentHash, // Fixed valid-shaped test digest.
      numMoves: 1,
      model: { alpha: 4, beta: 4, t: 1 },
      lastReviewedAt: null,
      numReviews: 0,
      suspended: false,
      defaultVisits: 100,
      gamma: 0.9,
      gradingParameter: {
        data: {
          analysis_config: analysisConfig,
          overrideSettings: engineOverrides,
        },
      },
      tags: [],
    });
  }

  it('uses the review card A raw/enriched identity while the active profile has diverged to B', () => {
    const { boardId, board } = setup('(;FF[4]GM[1]SZ[19];B[pd])');
    const childId = navigateToPathIndex(boardId, 1);

    // Make the active profile an intentionally different palette B and
    // different engine framing. The saved card descriptor below remains A.
    const environment = store.profile.settings.engine.katago.analysis_env;
    const activePalette = environment.palettes.find(palette => palette.id === environment.activePaletteId)
      ?? environment.palettes[0];
    if (!activePalette) throw new Error('test profile has no active palette fixture');
    environment.activePaletteId = activePalette.id;
    activePalette.state_fns = { 'Profile B': 'profile_state' };
    store.profile.settings.engine.katago.overrideSettings = {
      reportAnalysisWinratesAs: 'BLACK',
    };
    store.engine.selectedModel = 'profile-model-b';

    const cardConfig = {
      bindings: { state_fns: { 'Card A': 'card_state' } },
      symbols: {},
      parameters: {},
    };
    const cardOverrides = { reportAnalysisWinratesAs: 'WHITE' };
    const card = cardWithSavedAnalysis(501, cardConfig, cardOverrides);
    mutateReviewSession(boardId, draft => {
      draft.status = 'REVIEWED';
      draft.queue = [card.id];
      draft.currentIndex = 0;
    });

    const boardContext = withSetup(() => useBoardAnalysisViewContext(() => boardId));
    const cardView = boardContext.value;
    if (cardView.kind !== 'ready') throw new Error('saved card analysis context was not ready');
    const profileView = activeAnalysisViewContext.value;

    expect(cardView.descriptor.kind).toBe('card');
    expect(cardView.seedNames).toEqual(['Card A']);
    expect(profileView.seedNames).toEqual(['Profile B']);
    expect(cardView.engineOverrides).toEqual(cardOverrides);
    expect(profileView.engineOverrides).toEqual({ reportAnalysisWinratesAs: 'BLACK' });
    // Model is intentionally shared between both descriptors in this
    // comparison, isolating the raw-key difference to engine overrides.
    expect(cardView.model).toBe(profileView.model);
    expect(cardView.rawKey).not.toBe(profileView.rawKey);
    expect(cardView.enrichedKey).not.toBe(profileView.enrichedKey);

    // Two packets deliberately disagree. The card's raw packet supplies
    // visits and moveInfos; its enriched packet supplies the displayed delta.
    ledger.recordRaw(cardView.rawKey, childId, { ...rawAt(440), id: 'card-A-raw' });
    ledger.recordEnrichment(cardView.enrichedKey, childId, { black: { deltas: { '0': 0.27 } } });
    ledger.recordRaw(profileView.rawKey, childId, { ...rawAt(990), id: 'profile-B-raw' });
    ledger.recordEnrichment(profileView.enrichedKey, childId, { black: { deltas: { '0': 0.93 } } });

    const annotation = withSetup(() => useMoveDeltaAnnotation(
      () => board,
      () => childId,
      () => boardContext.value,
    ));
    const suggestions = withSetup(() => useMoveSuggestions(
      () => boardId,
      () => childId,
      () => boardContext.value,
    ));

    expect(annotation.value?.visits).toBe(440);
    expect(annotation.value?.delta).toBeCloseTo(0.27);
    expect(suggestions.packet.value?.id).toBe('card-A-raw');
  });

  it('uses the active profile context on an ordinary non-review board', () => {
    const { boardId, board } = setup('(;FF[4]GM[1]SZ[19];B[pd])');
    const childId = navigateToPathIndex(boardId, 1);
    const context = withSetup(() => useBoardAnalysisViewContext(() => boardId));
    const active = activeAnalysisViewContext.value;

    expect(context.value.kind).toBe('ready');
    if (context.value.kind !== 'ready') throw new Error('active analysis context unavailable');
    expect(context.value.descriptor.kind).toBe('active');
    expect(context.value.rawKey).toBe(active.rawKey);
    expect(context.value.enrichedKey).toBe(active.enrichedKey);

    ledger.recordRaw(active.rawKey, childId, { ...rawAt(315), id: 'active-profile-raw' });
    ledger.recordEnrichment(active.enrichedKey, childId, { black: { deltas: { '0': 0.61 } } });
    const annotation = withSetup(() => useMoveDeltaAnnotation(
      () => board,
      () => childId,
      () => context.value,
    ));
    expect(annotation.value?.visits).toBe(315);
    expect(annotation.value?.delta).toBeCloseTo(0.61);
  });

  it('refuses malformed saved card configuration instead of falling back to active profile keys', () => {
    const { boardId, board } = setup('(;FF[4]GM[1]SZ[19];B[pd])');
    const childId = navigateToPathIndex(boardId, 1);
    const malformedCard = cardWithSavedAnalysis(502, {
      bindings: { state_fns: { 'Malformed': 'bad' } },
      invalid: true,
    }, {});
    // This malformed value is deliberately injected through persisted-domain
    // test state to exercise the runtime descriptor decoder's refusal path.
    const corruptedCard = {
      ...malformedCard,
      gradingParameter: { data: { analysis_config: 'not-an-object' } },
    } as ReviewCard; // The cast is the explicit corrupt-persistence fixture.
    publishCardFixture(corruptedCard);
    mutateReviewSession(boardId, draft => {
      draft.status = 'REVIEWED';
      draft.queue = [corruptedCard.id];
      draft.currentIndex = 0;
    });

    const context = withSetup(() => useBoardAnalysisViewContext(() => boardId));
    expect(context.value.kind).toBe('unavailable');

    ledger.recordRaw(activeAnalysisViewContext.value.rawKey, childId, rawAt(123));
    const annotation = withSetup(() => useMoveDeltaAnnotation(
      () => board,
      () => childId,
      () => context.value,
    ));
    expect(annotation.value).toBeNull();
  });
});
