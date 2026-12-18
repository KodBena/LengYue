/**
 * tests/integration/useReviewSession.test.ts
 *
 * Tier-3 (composable integration) tests for `useReviewSession`. The
 * composable orchestrates the spaced-repetition review flow — load a
 * card's SGF, await KataGo analysis on the user's submitted move,
 * post the recall delta back to the backend, advance to the next
 * card. Its dependencies that touch the world (the proxy WebSocket,
 * the backend HTTP boundary, the analysis-bundle persistence
 * boundary) are replaced by spy-backed fakes from `tests/fakes/`;
 * the rest of its dependency chain (the store, the navigator, the
 * SGF loader, the Go rules engine, the i18n catalogs) runs for
 * real. That split — fake the effect surfaces, exercise the pure
 * logic — is the load-bearing test pattern: behaviour is verified
 * in the same shape it ships in, but the test does not need a
 * running KataGo or backend.
 *
 * Coverage in Phase 0:
 *
 *   - `endSession`: per-board state is reset to IDLE and the
 *     `showMoveSuggestions` flag is restored. The simplest path —
 *     synchronous, no service calls.
 *   - `startSession([])`: empty queue short-circuits cleanly to
 *     IDLE without entering the LOADING state. Demonstrates basic
 *     async wiring and state-transition observability.
 *   - `processUserMove` timeout: the user's move is applied, the
 *     analysis service is asked, `waitForAnalysis` rejects with
 *     `AnalysisWaitError('timeout')`, the catch path pushes a
 *     system-message and resets status to IDLE. This is the
 *     resource-ownership-audit-relevant path — the
 *     `pendingAnalysisAborts` Map entry must be cleared on the
 *     timeout-side cleanup so a later `endSession` is a no-op
 *     rather than re-aborting a stale controller.
 *
 * Subsequent PRs add coverage for the success path (mocked
 * `waitForAnalysis` resolves with a packet, `submitReview` is
 * called on `finishCard`), the abort path (`loadCard`/`closeBoard`
 * abort an in-flight wait), and the colour-delta accounting in
 * `processUserMove`.
 *
 * License: Public Domain (The Unlicense)
 */

import { ref } from 'vue';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { flushPromises } from '@vue/test-utils';

// vi.mock calls are hoisted to the top of the file (above the
// imports below) by Vitest's transform — the factories run before
// any module-level import resolves, so the mocked surfaces are in
// place when the store and the composable load their service
// singletons. The factories use dynamic `import()` of the fakes
// module so the fakes are constructed once and reused across the
// `beforeEach` reset and the test bodies' assertions.

vi.mock('../../src/services/backend-service', async () => {
  const { fakeBackendService } = await import('../fakes/backend-service');
  return { backendService: fakeBackendService };
});

vi.mock('../../src/services/analysis-service', async () => {
  const { fakeAnalysisService } = await import('../fakes/analysis-service');
  return { analysisService: fakeAnalysisService };
});

vi.mock('../../src/services/analysis-persistence-service', async () => {
  const { fakeAnalysisPersistenceService } = await import('../fakes/analysis-persistence-service');
  return { analysisPersistenceService: fakeAnalysisPersistenceService };
});

// Preserve `AnalysisWaitError` from the real module — the catch
// block in `processUserMove` does `err instanceof AnalysisWaitError`
// and a freshly-defined fake class would fail the check, sending
// the rejection down the unexpected-error throw branch. Only
// `waitForAnalysis` itself is replaced.
vi.mock('../../src/composables/analysis/wait-for-analysis', async () => {
  const actual = await vi.importActual<typeof import('../../src/composables/analysis/wait-for-analysis')>(
    '../../src/composables/analysis/wait-for-analysis',
  );
  return {
    ...actual,
    waitForAnalysis: vi.fn(),
  };
});

// Imports below resolve against the mocked modules. Order is
// load-bearing only in the sense that vi.mock above must be
// registered first; within the import block any order is fine.

import {
  useReviewSession,
} from '../../src/composables/review/useReviewSession';
import { reviewScoreRatio } from '../../src/types/cards';
import { canonicalReviewQueue } from '../../src/state/card-records';
import { publishCardFixture } from '../helpers/card-record-fixtures';
import {
  store,
  addBoard,
  closeBoard,
  mutateReviewSession,
  resetWorkspace,
} from '../../src/store';
import { createInitialBoard } from '../../src/store/board-factory';
import {
  AnalysisWaitError,
  waitForAnalysis,
  type WaitForAnalysisRequest,
} from '../../src/composables/analysis/wait-for-analysis';
import {
  fakeBackendService,
  resetFakeBackendService,
} from '../fakes/backend-service';
import {
  fakeAnalysisService,
  resetFakeAnalysisService,
  FAKE_QUERY_ID,
} from '../fakes/analysis-service';
import { resetFakeAnalysisPersistenceService } from '../fakes/analysis-persistence-service';
import { ledger } from '../../src/state/analysis-ledger';
import {
  activeAnalysisKeys,
  deriveBoardAnalysisViewContext,
} from '../../src/state/analysis-config';
import {
  setVisitsLerpA,
  setVisitsLerpB,
  _resetVisitsLerpForTesting,
} from '../../src/state/visits-lerp';
import type {
  BoardId,
  CardId,
  EbisuModel,
  KataAnalysisResponse,
  ReviewCard,
  ReviewStateChange,
  ReviewSubmission,
} from '../../src/types';

// ── Test fixtures ────────────────────────────────────────────────────────────

const SENTINEL_EBISU: EbisuModel = { alpha: 4, beta: 4, t: 1 };

function makeReviewSubmission(
  card: ReviewCard,
  score: number,
  reviewState: ReviewStateChange = {
    model: card.model,
    lastReviewedAt: card.lastReviewedAt,
    numReviews: card.numReviews,
  },
): ReviewSubmission {
  return {
    reviewState,
    feedback: {
      finished: true,
      acc: score,
      discounted: score,
      visitRatio: reviewScoreRatio(score),
      nEff: 1,
    },
  };
}

function makeReviewCard(overrides: Partial<ReviewCard> = {}): ReviewCard {
  const card: ReviewCard = {
    id: 1 as CardId,
    canonicalContent: '(;FF[4]GM[1]SZ[19])',
    numMoves: 5,
    model: SENTINEL_EBISU,
    lastReviewedAt: null,
    numReviews: 0,
    suspended: false,
    defaultVisits: 1000,
    gamma: 1.0,
    ...overrides,
  };
  return publishCardFixture(card);
}

/**
 * Builds a minimal KataAnalysisResponse for processUserMove's
 * success path. The composable reads:
 *   - `extra[colorKey].deltas[colorMoveCount-1]` for the user's
 *     recall-delta score (defaults to 0.5 if absent).
 *   - `moveInfos.find(m => m.order === 0).move` for the engine's
 *     best-move follow-through (only consulted when the card has
 *     more user-moves to play).
 *
 * This factory keeps the test fixtures explicit about which slots
 * are intentionally populated and which are stubbed-but-irrelevant.
 */
function makeAnalysisPacket(opts: {
  turnNumber: number;
  delta?: number;
  bestMoveGtp?: string;
}): KataAnalysisResponse {
  return {
    isDuringSearch: false,
    turnNumber: opts.turnNumber,
    extra: {
      black: { deltas: opts.delta !== undefined ? { '0': opts.delta } : undefined },
      white: { deltas: opts.delta !== undefined ? { '0': opts.delta } : undefined },
    },
    moveInfos: opts.bestMoveGtp
      ? [{
          move: opts.bestMoveGtp,
          visits: 1000,
          winrate: 0.5,
          scoreLead: 0,
          pv: [],
          order: 0,
        }]
      : [],
    rootInfo: {
      winrate: 0.5,
      scoreLead: 0,
      visits: 1000,
      currentPlayer: 'B',
    },
  } as unknown as KataAnalysisResponse;
}

beforeEach(() => {
  resetFakeBackendService();
  resetFakeAnalysisService();
  resetFakeAnalysisPersistenceService();
  vi.mocked(waitForAnalysis).mockReset();

  // resetWorkspace() drops boards and reviews so each test starts
  // from a known-clean store.
  // Mocked services absorb the cleanup-side calls (stopAllBoardAnalyses,
  // forgetAll) without reaching the real network or proxy.
  resetWorkspace();

  // The session-ephemeral visits-LERP override (state/visits-lerp.ts)
  // is module-scope, not store-scope — resetWorkspace() does not
  // touch it (by design: it's ephemeral to the whole session, not
  // per-workspace). Reset explicitly so a prior test's a/b setting
  // can't bleed into this one.
  _resetVisitsLerpForTesting();
});

// ── Tests ────────────────────────────────────────────────────────────────────

describe('useReviewSession.endSession', () => {
  it('resets per-board review state to IDLE; prefs untouched when no blind-mode snapshot is active', () => {
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;

    // Pre-populate a non-IDLE review-session row so we can observe
    // the reset transitioning every field back to defaults.
    mutateReviewSession(boardId, draft => {
      draft.status = 'AWAITING_MOVE';
      draft.queue = [makeReviewCard().id];
      draft.currentIndex = 0;
      draft.userMovesCount = 3;
      draft.userMoveScores = [0.1, 0.2, 0.3];
      draft.visitsOverride = 500;
    });
    store.session.ui.showMoveSuggestions = false;

    const boardIdRef = ref<BoardId | null>(boardId);
    const { endSession } = useReviewSession(boardIdRef);

    endSession();

    const reviewState = store.session.reviews[boardId];
    expect(reviewState.status).toBe('IDLE');
    expect(reviewState.queue).toEqual([]);
    expect(reviewState.currentIndex).toBe(-1);
    expect(reviewState.startingNodeId).toBeNull();
    expect(reviewState.userMovesCount).toBe(0);
    expect(reviewState.userMoveScores).toEqual([]);
    expect(reviewState.visitsOverride).toBeNull();
    // This state was constructed directly (no loadCard ran), so no
    // blind-mode snapshot is active and endSession has nothing to
    // restore — the pref keeps whatever value the user left it at.
    // The prior contract here was an unconditional force-true, which
    // clobbered a persisted off-preference (history-lessons audit
    // §3.7 leg (ii)); the snapshot/restore flow is pinned by the
    // "blind-mode pref ownership" describe block below.
    expect(store.session.ui.showMoveSuggestions).toBe(false);
  });

  it('is a no-op when boardIdRef.value is null', () => {
    const boardIdRef = ref<BoardId | null>(null);
    const { endSession } = useReviewSession(boardIdRef);

    // Just exercising the early-return path. The contract is "safe
    // to call at any time"; the assertion is that the call doesn't
    // throw and the empty store stays empty.
    expect(() => endSession()).not.toThrow();
    expect(Object.keys(store.session.reviews)).toEqual([]);
  });
});

describe('useReviewSession.startingNodeId (tree-marker data source, ledger row 524)', () => {
  // Pins the reactive projection `TreeWidget`'s "review start" marker
  // (`frontend/src/components/tree/TreeWidget.vue`'s `reviewStartNodeId`
  // prop) is fed from — same synchronous-projection shape as `state`/
  // `currentIndex`, no I/O. See `useReviewSession.ts`'s `startingNodeId`
  // computed and its doc comment for the mechanism this pins.

  it('is null before any card has been loaded (no review session active)', () => {
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;

    const boardIdRef = ref<BoardId | null>(boardId);
    const { startingNodeId } = useReviewSession(boardIdRef);

    expect(startingNodeId.value).toBeNull();
  });

  it('reflects the store row once a review session has a starting node', () => {
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;

    // Constructed directly (mirrors the `processUserMove` timeout
    // test above) rather than driving `loadCard`'s SGF-parse path —
    // the projection under test only needs `reviewData.value
    // .startingNodeId` to exist and change; `loadCard` itself is
    // exercised by the deck-repeat/timeout suites.
    mutateReviewSession(boardId, draft => {
      draft.status = 'AWAITING_MOVE';
      draft.startingNodeId = board.rootNodeId;
    });

    const boardIdRef = ref<BoardId | null>(boardId);
    const { startingNodeId } = useReviewSession(boardIdRef);

    expect(startingNodeId.value).toBe(board.rootNodeId);
  });

  it('clears back to null when the session ends — the marker must disappear reactively', () => {
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;

    mutateReviewSession(boardId, draft => {
      draft.status = 'AWAITING_MOVE';
      draft.startingNodeId = board.rootNodeId;
    });

    const boardIdRef = ref<BoardId | null>(boardId);
    const { startingNodeId, endSession } = useReviewSession(boardIdRef);

    expect(startingNodeId.value).toBe(board.rootNodeId);

    endSession();

    expect(startingNodeId.value).toBeNull();
  });

  it('is null when boardIdRef points at a board with no review row', () => {
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;

    // No mutateReviewSession call — `store.session.reviews[boardId]`
    // stays whatever `addBoard`'s default-init leaves it at (a fresh
    // IDLE row per `store/index.ts`, `startingNodeId: null`).
    const boardIdRef = ref<BoardId | null>(boardId);
    const { startingNodeId } = useReviewSession(boardIdRef);

    expect(startingNodeId.value).toBeNull();
  });
});

describe('useReviewSession.startSession', () => {
  it('transitions status to IDLE on an empty queue without entering LOADING', async () => {
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;

    const boardIdRef = ref<BoardId | null>(boardId);
    const { startSession, state } = useReviewSession(boardIdRef);

    await startSession(canonicalReviewQueue([]));
    await flushPromises();

    expect(state.value).toBe('IDLE');
    // The empty-queue branch returns before the LOADING write, so
    // queue/currentIndex stay at their default-init shape.
    const reviewState = store.session.reviews[boardId];
    expect(reviewState.queue).toEqual([]);
    expect(reviewState.currentIndex).toBe(-1);
  });
});

describe('useReviewSession.processUserMove — timeout path', () => {
  it('cancels the session, surfaces a system-message, and clears the abort entry on KataGo timeout', async () => {
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;

    // Construct an AWAITING_MOVE state directly (rather than going
    // through loadCard, which would parse an SGF and navigate).
    // The composable's processUserMove only reads `currentCard`
    // (derived from queue + currentIndex) and the active board's
    // currentNodeId, both of which we supply here.
    const card = makeReviewCard({ numMoves: 5, defaultVisits: 1000 });
    mutateReviewSession(boardId, draft => {
      draft.status = 'AWAITING_MOVE';
      draft.queue = [card.id];
      draft.currentIndex = 0;
      draft.startingNodeId = board.rootNodeId;
    });

    // Wire the timeout — `vi.mocked` types the spy as a Mock so
    // mockRejectedValueOnce is in scope. The error class comes from
    // the partially-mocked module, which preserves the real
    // `AnalysisWaitError` (see vi.mock above).
    //
    // processUserMove awaits both s_0 and s_1 packets via Promise.all,
    // so the mock is called twice per call. Reject both — Promise.all
    // rejects on the first rejection regardless.
    vi.mocked(waitForAnalysis).mockRejectedValue(new AnalysisWaitError('timeout'));

    const messagesBefore = store.engine.messages.length;

    const boardIdRef = ref<BoardId | null>(boardId);
    const { processUserMove, state } = useReviewSession(boardIdRef);

    await processUserMove(3, 3); // legal first move on an empty board

    // Status reset; user move was counted (the increment happens
    // before the await on waitForAnalysis).
    expect(state.value).toBe('INTERRUPTED');
    expect(store.session.reviews[boardId].userMovesCount).toBe(1);

    // analysisService.analyzeRange was called exactly once with the
    // board's id; the precise turn-range arguments are an
    // implementation detail of the path-projection logic, asserted
    // loosely here.
    expect(fakeAnalysisService.analyzeRange).toHaveBeenCalledTimes(1);
    expect(fakeAnalysisService.analyzeRange.mock.calls[0]?.[0].boardId).toBe(boardId);

    // waitForAnalysis was called and rejected; the catch block
    // pushed a system-message warning. The exact text isn't pinned
    // (the i18n key may evolve) — the contract is "a warning is
    // surfaced", which we verify by counting messages. Two calls
    // total because processUserMove awaits both s_0 and s_1 via
    // Promise.all (the s_0 wait fixes a race where the proxy emits
    // the s_1 packet before s_0).
    expect(waitForAnalysis).toHaveBeenCalledTimes(2);
    expect(store.engine.messages.length).toBe(messagesBefore + 1);
    expect(store.engine.messages[0]?.type).toBe('warning');

    // The backend was not asked to record this move — finishCard's
    // submitReview only fires on the success path.
    expect(fakeBackendService.submitReview).not.toHaveBeenCalled();
  });
});

/**
 * `processUserPass` — the review/quiz-flow pass entry point
 * (pass-support design, touched-file inventory: "pass handling in
 * `processUserMove`-adjacent path"). Mirrors the
 * `processUserMove` timeout-path test above exactly (same
 * deterministic-settle shape via a rejected `waitForAnalysis`), the
 * only difference being that the board mutation comes from
 * `applyPass` rather than `applyGoMove(x, y)` — this pins that the
 * shared `processUserTurn` orchestration (grading query, move count,
 * status transitions) engages identically for a pass.
 */
describe('useReviewSession.processUserPass — review-flow pass case', () => {
  it('applies a pass (not a placement), engages the same grading query, and counts the move', async () => {
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;

    const card = makeReviewCard({ numMoves: 5, defaultVisits: 1000 });
    mutateReviewSession(boardId, draft => {
      draft.status = 'AWAITING_MOVE';
      draft.queue = [card.id];
      draft.currentIndex = 0;
      draft.startingNodeId = board.rootNodeId;
    });

    vi.mocked(waitForAnalysis).mockRejectedValue(new AnalysisWaitError('timeout'));

    const boardIdRef = ref<BoardId | null>(boardId);
    const { processUserPass, state } = useReviewSession(boardIdRef);

    await processUserPass();

    // Same terminal shape as the processUserMove timeout test:
    // status resets to IDLE, the move was counted before the wait.
    expect(state.value).toBe('INTERRUPTED');
    expect(store.session.reviews[boardId].userMovesCount).toBe(1);

    // The board actually advanced via a pass, not a placement: no
    // stones anywhere, and the new node's move is type 'pass'.
    const liveBoard = store.boards.find(b => b.id === boardId)!;
    expect(Object.keys(liveBoard.stones)).toHaveLength(0);
    const passNode = liveBoard.nodes[liveBoard.currentNodeId];
    expect(passNode.move).toEqual({ x: 0, y: 0, color: 'B', type: 'pass' });

    // Same grading machinery as a placed move: one analyzeRange call
    // for this board.
    expect(fakeAnalysisService.analyzeRange).toHaveBeenCalledTimes(1);
    expect(fakeAnalysisService.analyzeRange.mock.calls[0]?.[0].boardId).toBe(boardId);
  });
});

describe('useReviewSession.processUserMove — query-refused recovery (the wedge fix)', () => {
  // Diagnosis (`.claude/dispatch-reports/ruleset-default-wedge-fix.md`):
  // `analysisService.analyzeRange` can refuse query construction
  // synchronously and return null (the engine disconnects between the
  // click and the call being the realistic trigger post-fix-1; a
  // stale, now-fixed ruleset refusal was the pre-fix-1 trigger). The
  // prior shape fell straight into the Promise.all(waitForAnalysis(...))
  // wait below regardless, keyed to a query that was NEVER issued — no
  // packet for it can ever arrive, so the wait sat wedged until
  // KATAGO_ANALYSIS_TIMEOUT_MS elapsed and the timeout branch dropped
  // the session to a terminal IDLE with no path back to the SAME
  // attempted move (the board had already advanced and userMovesCount
  // had already incremented). The fix short-circuits immediately on a
  // null queryId: undoes both, and returns to AWAITING_MOVE at the
  // pre-move position — a state from which retrying the identical
  // (x, y) click is a genuine retry, not a different move.
  //
  // This test forces the refusal directly via the fake (rather than
  // via an unrecognized ruleset, which fix 1 above no longer produces)
  // — the general "query construction refused" class the composable
  // must tolerate regardless of cause.

  it('refuses malformed saved analysis identity before applying the move or dispatching a query', async () => {
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;
    const malformedCard = {
      ...makeReviewCard(),
      gradingParameter: { data: { analysis_config: 'not-an-object' } },
    } as ReviewCard; // The cast injects corrupt persisted metadata at the decoder boundary.
    publishCardFixture(malformedCard);
    mutateReviewSession(boardId, draft => {
      draft.status = 'AWAITING_MOVE';
      draft.queue = [malformedCard.id];
      draft.currentIndex = 0;
      draft.startingNodeId = board.rootNodeId;
    });

    const messagesBefore = store.engine.messages.length;
    const boardIdRef = ref<BoardId | null>(boardId);
    const { processUserMove, state } = useReviewSession(boardIdRef);

    await processUserMove(3, 3);

    // Refusal happens before the state transition: the user can retry after
    // correcting the card metadata, and the malformed descriptor never
    // reaches AnalysisService or waitForAnalysis.
    expect(state.value).toBe('AWAITING_MOVE');
    expect(store.session.reviews[boardId].userMovesCount).toBe(0);
    const boardAfterRefusal = store.boards.find(b => b.id === boardId)!;
    expect(boardAfterRefusal.currentNodeId).toBe(board.rootNodeId);
    expect(Object.keys(boardAfterRefusal.stones)).toHaveLength(0);
    expect(fakeAnalysisService.analyzeRange).not.toHaveBeenCalled();
    expect(waitForAnalysis).not.toHaveBeenCalled();
    expect(store.engine.messages.length).toBe(messagesBefore + 1);
    expect(store.engine.messages[0]?.type).toBe('error');
  });

  it('recovers to AWAITING_MOVE at the pre-move position when analyzeRange refuses (returns null); the SAME move then succeeds once conditions clear', async () => {
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;

    const card = makeReviewCard({ numMoves: 5, defaultVisits: 1000 });
    mutateReviewSession(boardId, draft => {
      draft.status = 'AWAITING_MOVE';
      draft.queue = [card.id];
      draft.currentIndex = 0;
      draft.startingNodeId = board.rootNodeId;
    });

    // Force a single synchronous refusal — analyzeRange returns null
    // exactly as it would when its own internal guards refuse
    // construction (engine disconnected, etc.).
    fakeAnalysisService.analyzeRange.mockReturnValueOnce(null);

    const messagesBefore = store.engine.messages.length;
    const boardIdRef = ref<BoardId | null>(boardId);
    const { processUserMove, state } = useReviewSession(boardIdRef);

    await processUserMove(3, 3);

    // Recovered, not wedged: AWAITING_MOVE (not stuck ANALYZING, not
    // dropped to a dead-end terminal state), the move-count increment
    // was undone, and the board is back at the pre-move position
    // (root) with the placed stone undone — exactly the state needed
    // for retrying the SAME click to be a genuine retry.
    expect(state.value).toBe('AWAITING_MOVE');
    expect(store.session.reviews[boardId].userMovesCount).toBe(0);
    const boardAfterRefusal = store.boards.find(b => b.id === boardId)!;
    expect(boardAfterRefusal.currentNodeId).toBe(board.rootNodeId);
    expect(Object.keys(boardAfterRefusal.stones)).toHaveLength(0);

    // A system message was surfaced (the failure is visible, not
    // silent) — but waitForAnalysis was NEVER called: the fix
    // short-circuits before reaching the wedge-causing wait.
    expect(store.engine.messages.length).toBe(messagesBefore + 1);
    expect(store.engine.messages[0]?.type).toBe('warning');
    expect(waitForAnalysis).not.toHaveBeenCalled();

    // Retry the SAME action. analyzeRange's fake return is re-armed to
    // FAKE_QUERY_ID by default (only the first call was overridden
    // above), and waitForAnalysis is mocked to resolve — the session
    // is genuinely resumable, not reset to another dead end.
    const packet = makeAnalysisPacket({ turnNumber: 1, delta: 0.7, bestMoveGtp: 'Q16' });
    vi.mocked(waitForAnalysis).mockResolvedValue(packet);
    ledger.recordEnrichment(activeAnalysisKeys.value.enrichedKey, board.rootNodeId, {
      black: { deltas: { '0': 0.7 } },
      white: { deltas: { '0': 0.7 } },
    });

    await processUserMove(3, 3);

    expect(state.value).toBe('AWAITING_MOVE');
    expect(store.session.reviews[boardId].userMovesCount).toBe(1);
    expect(fakeAnalysisService.analyzeRange).toHaveBeenCalledTimes(2);
  });
});

describe('useReviewSession.processUserMove — happy path', () => {
  it('dispatches the card-recorded analysis descriptor and waits on its paired ledger identity', async () => {
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;
    const cardConfig = {
      bindings: { state_fns: { 'Saved Card': 'saved_state' } },
      symbols: {},
      parameters: {},
    };
    const cardOverrides = { reportAnalysisWinratesAs: 'WHITE' };
    const card = makeReviewCard({
      id: 47 as CardId,
      numMoves: 1,
      gradingParameter: {
        data: {
          analysis_config: cardConfig,
          overrideSettings: cardOverrides,
        },
      },
    });
    mutateReviewSession(boardId, draft => {
      draft.status = 'AWAITING_MOVE';
      draft.queue = [card.id];
      draft.currentIndex = 0;
      draft.startingNodeId = board.rootNodeId;
    });

    const viewContext = deriveBoardAnalysisViewContext(boardId);
    if (viewContext.kind !== 'ready') throw new Error(viewContext.reason);
    ledger.recordEnrichment(viewContext.enrichedKey, board.rootNodeId, {
      black: { deltas: { '0': 0.92 } },
      white: { deltas: { '0': 0.92 } },
    });
    vi.mocked(waitForAnalysis).mockResolvedValue(makeAnalysisPacket({ turnNumber: 1, delta: 0.92 }));
    fakeBackendService.submitReview.mockResolvedValueOnce(makeReviewSubmission(card, 0.92));

    const boardIdRef = ref<BoardId | null>(boardId);
    const session = useReviewSession(boardIdRef);
    await session.processUserMove(3, 3);

    const queryCall = fakeAnalysisService.analyzeRange.mock.calls[0];
    expect(queryCall?.[0]).toEqual(viewContext);
    expect(waitForAnalysis).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        queryId: FAKE_QUERY_ID,
        nodeId: board.rootNodeId,
        turnNumber: 0,
        timeoutMs: expect.any(Number),
      }),
    );
    expect(session.feedback.value?.visitRatio).toBe(0.92);
  });

  it('records the analysis delta on a non-final move and returns to AWAITING_MOVE', async () => {
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;

    const card = makeReviewCard({ numMoves: 5, defaultVisits: 1000 });
    mutateReviewSession(boardId, draft => {
      draft.status = 'AWAITING_MOVE';
      draft.queue = [card.id];
      draft.currentIndex = 0;
      draft.startingNodeId = board.rootNodeId;
    });

    // Engine's best-move follow-through plays Q16 = (15, 15) on
    // 19×19. The engine plays for whoever's turn is next after the
    // user's move; here the user plays B, so the engine plays W.
    const packet = makeAnalysisPacket({
      turnNumber: 1,
      delta: 0.85,
      bestMoveGtp: 'Q16',
    });
    // processUserMove awaits BOTH s_0 and s_1 packets via Promise.all
    // (the s_0 wait was added to fix a race where the proxy emits
    // the s_1 packet before the s_0 packet under cache hits, leaving
    // the path-scan looking at a not-yet-present packet). Use
    // `mockResolvedValue` so both waits resolve with this packet.
    // The s_1 path's fast-path delta lookup finds 0.85 on it.
    vi.mocked(waitForAnalysis).mockResolvedValue(packet);
    // The per-move delta now lives in the enrichment store (keyed by
    // enrichedKey), read via getEnrichment — `waitForAnalysis` returns the
    // raw half only. Seed the enrichment under s_0 (root); the path-scan
    // finds it. Mirrors production, where raw + enrichment land in the same
    // onAnalysisUpdate tick.
    ledger.recordEnrichment(activeAnalysisKeys.value.enrichedKey, board.rootNodeId, {
      black: { deltas: { '0': 0.85 } },
      white: { deltas: { '0': 0.85 } },
    });

    const boardIdRef = ref<BoardId | null>(boardId);
    const { processUserMove, state, userMoveScores } = useReviewSession(boardIdRef);

    await processUserMove(3, 3); // legal first move

    // The delta from the packet is appended to the per-board score
    // list, and the composable transitions back to AWAITING_MOVE
    // (the card has more moves to play).
    expect(userMoveScores.value).toEqual([0.85]);
    expect(state.value).toBe('AWAITING_MOVE');

    // The engine's best-move follow-through fired: Q16 = (15, 15)
    // is now on the board with W as the colour (alternation after
    // the user's B move).
    const updatedBoard = store.boards.find(b => b.id === boardId)!;
    expect(updatedBoard.stones['15,15']).toBe('W');

    // Backend was NOT asked to record yet — submitReview only
    // fires on the FINAL move.
    expect(fakeBackendService.submitReview).not.toHaveBeenCalled();
  });

  it('finds the delta on the s_0 packet via the path-scan when s_1 lacks it', async () => {
    // The proxy attaches each `extra[color].deltas` entry to whatever
    // packet on the analyzed range it chose — most commonly the s_0
    // packet (the position the move was played FROM, since that's
    // where the engine evaluated alternatives). The prior
    // implementation read ONLY `s_1_packet.extra[colorKey].deltas[n]`
    // and silently substituted 0.5 when the proxy chose s_0; the
    // current code mirrors `useEnrichedData.ts`'s pattern and scans
    // every packet on the active path. This test pins the path-scan:
    // s_1 carries no deltas, the ledger has an s_0 packet with the
    // delta, and the score is recorded correctly.
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;

    const card = makeReviewCard({ numMoves: 5 });
    mutateReviewSession(boardId, draft => {
      draft.status = 'AWAITING_MOVE';
      draft.queue = [card.id];
      draft.currentIndex = 0;
      draft.startingNodeId = board.rootNodeId;
    });

    // Pre-populate the enrichment store: the s_0 node (root, the position
    // the user is about to play from) carries the delta for black move index
    // 0, and s_1 carries none — so only the path-scan (not the s_1 fast-path)
    // can find it. The card has no `gradingParameter`, so processUserMove
    // uses `activeAnalysisKeys.value.enrichedKey`; we mirror that here.
    ledger.recordEnrichment(activeAnalysisKeys.value.enrichedKey, board.rootNodeId, {
      black: { deltas: { '0': 0.42 } },
    });

    // The s_1 packet carries no deltas — exactly the case where the
    // prior implementation silently fell back to 0.5. Empty
    // moveInfos also disables the engine follow-through branch so
    // the post-move board state isn't perturbed by a phantom W move.
    // processUserMove awaits both s_0 and s_1 via Promise.all; resolve
    // both with the same empty packet (the delta lookup will fall
    // through to the path-scan, which finds the delta in the ledger).
    const s1Packet = makeAnalysisPacket({ turnNumber: 1 });
    vi.mocked(waitForAnalysis).mockResolvedValue(s1Packet);

    const boardIdRef = ref<BoardId | null>(boardId);
    const { processUserMove, state, userMoveScores } = useReviewSession(boardIdRef);

    await processUserMove(3, 3);

    expect(userMoveScores.value).toEqual([0.42]);
    expect(state.value).toBe('AWAITING_MOVE');
    expect(fakeBackendService.submitReview).not.toHaveBeenCalled();
  });

  it('cancels the session and surfaces a warning when the packet lacks a per-colour deltas entry', async () => {
    // Inversion of the prior `delta=0.5 fallback` test. The composable
    // used to silently substitute 0.5 when the proxy's enrichment was
    // missing; per ADR-0002 (and the shipped fix that removed the
    // sentinel), a missing per-move delta is a contract failure that
    // must surface — not a quietly-recorded "neutral" review. The
    // assertions below pin the loud-failure shape: no score recorded,
    // status reset to IDLE, system-message warning pushed.
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;

    const card = makeReviewCard({ numMoves: 5 });
    mutateReviewSession(boardId, draft => {
      draft.status = 'AWAITING_MOVE';
      draft.queue = [card.id];
      draft.currentIndex = 0;
      draft.startingNodeId = board.rootNodeId;
    });

    // No deltas, no moveInfos — pure "analysis came back but
    // didn't include enrichment" shape. Both s_0 and s_1 waits
    // resolve with this empty packet; the path-scan finds nothing
    // in the ledger either, so the loud-failure branch fires.
    const packet = makeAnalysisPacket({ turnNumber: 1 });
    vi.mocked(waitForAnalysis).mockResolvedValue(packet);

    const messagesBefore = store.engine.messages.length;

    const boardIdRef = ref<BoardId | null>(boardId);
    const { processUserMove, state, userMoveScores } = useReviewSession(boardIdRef);

    await processUserMove(3, 3);

    expect(userMoveScores.value).toEqual([]);
    expect(state.value).toBe('INTERRUPTED');
    expect(store.engine.messages.length).toBe(messagesBefore + 1);
    // pushSystemMessage `unshift`s — newest message is at index 0,
    // not at `messagesBefore`. Mirrors the assertion shape in the
    // sibling timeout test above.
    expect(store.engine.messages[0]?.type).toBe('warning');
    // Pin the message text against either the i18n catalog rendering
    // (en is the active locale in tests) or the key-fallback path that
    // vue-i18n emits when a catalog entry is absent. Either form
    // satisfies the loudness contract.
    expect(store.engine.messages[0]?.text).toMatch(
      /missingPerMoveDelta|carried no per-move/,
    );
    // submitReview was NOT called — the session cancelled before the
    // final-move branch could fire.
    expect(fakeBackendService.submitReview).not.toHaveBeenCalled();
  });

  it('fires submitReview and transitions to FINISHED on the final move', async () => {
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;

    // numMoves=1 → the first user move is the last; finishCard
    // fires immediately after the wait resolves.
    const card = makeReviewCard({ id: 42 as CardId, numMoves: 1 });
    mutateReviewSession(boardId, draft => {
      draft.status = 'AWAITING_MOVE';
      draft.queue = [card.id];
      draft.currentIndex = 0;
      draft.startingNodeId = board.rootNodeId;
    });

    const packet = makeAnalysisPacket({ turnNumber: 1, delta: 0.92 });
    // Both s_0 and s_1 waits resolve with this raw packet (Promise.all); the
    // delta is read from the enrichment store, seeded here under s_0 (root).
    vi.mocked(waitForAnalysis).mockResolvedValue(packet);
    ledger.recordEnrichment(activeAnalysisKeys.value.enrichedKey, board.rootNodeId, {
      black: { deltas: { '0': 0.92 } },
      white: { deltas: { '0': 0.92 } },
    });
    fakeBackendService.submitReview.mockResolvedValueOnce(makeReviewSubmission(card, 0.92));

    const boardIdRef = ref<BoardId | null>(boardId);
    const { processUserMove, state, userMoveScores } = useReviewSession(boardIdRef);

    await processUserMove(3, 3);

    // Final-move branch: status is FINISHED, and the mutating request
    // returns both the updated card and the exact aggregate used by Ebisu.
    expect(state.value).toBe('FINISHED');
    expect(userMoveScores.value).toEqual([0.92]);
    expect(fakeBackendService.submitReview).toHaveBeenCalledTimes(1);
    expect(fakeBackendService.submitReview).toHaveBeenCalledWith(card, [0.92]);
    expect(fakeBackendService.scoreReview).not.toHaveBeenCalled();
    expect(store.session.reviews[boardId]?.feedback?.visitRatio).toBe(0.92);
    // Move-suggestions visibility was revealed by finishCard (the
    // intermission reveal — an owned write, not a restore).
    expect(store.session.ui.showMoveSuggestions).toBe(true);
  });

  it('preserves newer card metadata when the older review response arrives last', async () => {
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;
    const card = makeReviewCard({ id: 45 as CardId, numMoves: 1, tags: ['original'] });
    mutateReviewSession(boardId, draft => {
      draft.status = 'AWAITING_MOVE';
      draft.queue = [card.id];
      draft.currentIndex = 0;
      draft.startingNodeId = board.rootNodeId;
    });

    const packet = makeAnalysisPacket({ turnNumber: 1, delta: 0.92 });
    vi.mocked(waitForAnalysis).mockResolvedValue(packet);
    ledger.recordEnrichment(activeAnalysisKeys.value.enrichedKey, board.rootNodeId, {
      black: { deltas: { '0': 0.92 } },
      white: { deltas: { '0': 0.92 } },
    });

    let resolveSubmission!: (submission: ReviewSubmission) => void;
    fakeBackendService.submitReview.mockImplementationOnce(
      () => new Promise<ReviewSubmission>(resolve => { resolveSubmission = resolve; }),
    );

    const boardIdRef = ref<BoardId | null>(boardId);
    const session = useReviewSession(boardIdRef);
    const movePromise = session.processUserMove(3, 3);

    await vi.waitFor(() => {
      expect(fakeBackendService.submitReview).toHaveBeenCalledTimes(1);
    });
    expect(session.persistence.value).toEqual({ kind: 'pending' });

    // Simulate the metadata PATCH publication while POST /review is still
    // pending. The canonical owner publishes it; the later review result must
    // merge its review-only fields into THIS current record.
    const patchedCard: ReviewCard = {
      ...card,
      tags: ['patched'],
      suspended: true,
      defaultVisits: 1600,
      gamma: 0.85,
      gradingParameter: { data: { analysis_config: { name: 'new palette' } } },
    };
    publishCardFixture(patchedCard);

    const reviewState: ReviewStateChange = {
      model: { alpha: 7, beta: 5, t: 2 },
      lastReviewedAt: new Date('2026-12-15T12:00:00.000Z'),
      numReviews: 3,
    };
    resolveSubmission(makeReviewSubmission(card, 0.92, reviewState));
    await movePromise;

    expect(session.currentCard.value).toMatchObject({
      tags: ['patched'],
      suspended: true,
      defaultVisits: 1600,
      gamma: 0.85,
      gradingParameter: { data: { analysis_config: { name: 'new palette' } } },
      ...reviewState,
    });
    expect(session.feedback.value?.visitRatio).toBe(0.92);
    expect(session.persistence.value).toEqual({ kind: 'complete' });
  });

  it('preserves a metadata PATCH published after the review response', async () => {
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;
    const card = makeReviewCard({ id: 46 as CardId, numMoves: 1 });
    mutateReviewSession(boardId, draft => {
      draft.status = 'AWAITING_MOVE';
      draft.queue = [card.id];
      draft.currentIndex = 0;
      draft.startingNodeId = board.rootNodeId;
    });

    const packet = makeAnalysisPacket({ turnNumber: 1, delta: 0.92 });
    vi.mocked(waitForAnalysis).mockResolvedValue(packet);
    ledger.recordEnrichment(activeAnalysisKeys.value.enrichedKey, board.rootNodeId, {
      black: { deltas: { '0': 0.92 } },
      white: { deltas: { '0': 0.92 } },
    });
    fakeBackendService.submitReview.mockResolvedValueOnce(
      makeReviewSubmission(card, 0.92, {
        model: { alpha: 7, beta: 5, t: 2 },
        lastReviewedAt: new Date('2026-12-15T12:00:00.000Z'),
        numReviews: 3,
      }),
    );

    const boardIdRef = ref<BoardId | null>(boardId);
    const session = useReviewSession(boardIdRef);
    await session.processUserMove(3, 3);
    expect(session.persistence.value).toEqual({ kind: 'complete' });

    // The later PATCH publication replaces the canonical record and remains
    // intact; both response orders have an explicit regression lock.
    const patchedCard: ReviewCard = {
      ...session.currentCard.value!,
      tags: ['patch-after-review'],
      suspended: true,
      defaultVisits: 1800,
      gamma: 0.8,
    };
    publishCardFixture(patchedCard);

    expect(session.currentCard.value).toMatchObject({
      tags: ['patch-after-review'],
      suspended: true,
      defaultVisits: 1800,
      gamma: 0.8,
      model: { alpha: 7, beta: 5, t: 2 },
      numReviews: 3,
    });
    expect(session.feedback.value?.visitRatio).toBe(0.92);
  });

  it('retries only below-threshold grind cards and records Ebisu once on first encounter', async () => {
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;
    // The test fixture assigns a known card identity at the domain boundary.
    const cardId = 43 as CardId;
    const card = makeReviewCard({ id: cardId, numMoves: 1 });
    const packet = makeAnalysisPacket({ turnNumber: 1, delta: 0.92 });
    const boardIdRef = ref<BoardId | null>(boardId);
    const session = useReviewSession(boardIdRef);

    fakeBackendService.scoreReview.mockResolvedValueOnce({
      finished: true,
      acc: 0.92,
      discounted: 0.92,
      visitRatio: reviewScoreRatio(0.92),
      nEff: 1,
    });
    fakeBackendService.submitReview.mockResolvedValueOnce(
      makeReviewSubmission(card, 0.5),
    );
    vi.mocked(waitForAnalysis).mockResolvedValue(packet);

    await session.startSession(canonicalReviewQueue([card.id]), {
      kind: 'grind',
      threshold: reviewScoreRatio(0.8),
    });
    expect(session.state.value).toBe('AWAITING_MOVE');

    const firstStart = store.session.reviews[boardId]?.startingNodeId;
    if (!firstStart) throw new Error('startSession did not populate startingNodeId');
    ledger.recordEnrichment(activeAnalysisKeys.value.enrichedKey, firstStart, {
      black: { deltas: { '0': 0.92 } },
      white: { deltas: { '0': 0.92 } },
    });

    await session.processUserMove(3, 3);

    expect(session.state.value).toBe('FINISHED');
    expect(store.session.reviews[boardId]?.grindPendingCardIds).toEqual([card.id]);
    expect(fakeBackendService.submitReview).toHaveBeenCalledTimes(1);
    expect(fakeBackendService.scoreReview).not.toHaveBeenCalled();
    expect(store.session.reviews[boardId]?.feedback?.visitRatio).toBe(0.5);

    // The failed card starts a fresh, shuffled round; its already-recorded
    // first encounter is retained as session state.
    session.nextCard();
    await flushPromises();

    expect(session.state.value).toBe('AWAITING_MOVE');
    expect(session.currentIndex.value).toBe(0);
    expect(session.queue.value).toHaveLength(1);
    expect(session.grindRound.value).toBe(2);

    const secondStart = store.session.reviews[boardId]?.startingNodeId;
    if (!secondStart) throw new Error('next grind round did not populate startingNodeId');
    ledger.recordEnrichment(activeAnalysisKeys.value.enrichedKey, secondStart, {
      black: { deltas: { '0': 0.92 } },
      white: { deltas: { '0': 0.92 } },
    });

    await session.processUserMove(3, 3);

    expect(session.state.value).toBe('FINISHED');
    expect(store.session.reviews[boardId]?.feedback?.visitRatio).toBe(0.92);
    expect(store.session.reviews[boardId]?.grindPendingCardIds).toEqual([]);
    expect(fakeBackendService.scoreReview).toHaveBeenCalledTimes(1);
    // The second, primed encounter is score-only; the history update is
    // deliberately not submitted again.
    expect(fakeBackendService.submitReview).toHaveBeenCalledTimes(1);

    session.nextCard();
    expect(session.state.value).toBe('IDLE');
  });

  it('requeues a grind card skipped before it meets the threshold', async () => {
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;
    // The test fixture assigns a known card identity at the domain boundary.
    const cardId = 44 as CardId;
    const card = makeReviewCard({ id: cardId, numMoves: 1 });
    const boardIdRef = ref<BoardId | null>(boardId);
    const session = useReviewSession(boardIdRef);

    await session.startSession(canonicalReviewQueue([card.id]), {
      kind: 'grind',
      threshold: reviewScoreRatio(0.8),
    });
    expect(session.state.value).toBe('AWAITING_MOVE');

    session.nextCard();
    await flushPromises();

    expect(session.state.value).toBe('AWAITING_MOVE');
    expect(session.grindRound.value).toBe(2);
    expect(session.currentCard.value?.id).toBe(card.id);
    expect(fakeBackendService.submitReview).not.toHaveBeenCalled();
    expect(fakeBackendService.scoreReview).not.toHaveBeenCalled();

    session.endSession();
  });
});

describe('useReviewSession.processUserMove — visits LERP override (wiki wanted-feature 3, ledger rows 503/504)', () => {
  // The seam under test is the `const visits = lerpVisits(...)` line
  // in processUserMove — the ONE place a card's specific visit count
  // (effectiveVisits: override-or-defaultVisits) is transformed
  // before reaching `analysisService.analyzeRange`'s `visits`
  // argument (position 4). These tests observe that argument
  // directly via the fake's spy, which is the actual value that
  // would reach the engine query.

  it('at defaults (a=1, b=0) the visits count reaching analyzeRange is byte-identical to the card\'s defaultVisits — the regression lock', async () => {
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;

    const card = makeReviewCard({ numMoves: 5, defaultVisits: 1000 });
    mutateReviewSession(boardId, draft => {
      draft.status = 'AWAITING_MOVE';
      draft.queue = [card.id];
      draft.currentIndex = 0;
      draft.startingNodeId = board.rootNodeId;
    });
    // Refuse the query synchronously so the test doesn't need to
    // drive the wait/enrichment machinery — analyzeRange is called
    // (and its arguments recorded) before that refusal is observed.
    fakeAnalysisService.analyzeRange.mockReturnValueOnce(null);

    const boardIdRef = ref<BoardId | null>(boardId);
    const { processUserMove } = useReviewSession(boardIdRef);
    await processUserMove(3, 3);

    expect(fakeAnalysisService.analyzeRange).toHaveBeenCalledTimes(1);
    expect(fakeAnalysisService.analyzeRange.mock.calls[0]?.[4]).toBe(1000);
  });

  it('a configured a/b transforms the visits count that reaches analyzeRange', async () => {
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;

    const card = makeReviewCard({ numMoves: 5, defaultVisits: 1000 });
    mutateReviewSession(boardId, draft => {
      draft.status = 'AWAITING_MOVE';
      draft.queue = [card.id];
      draft.currentIndex = 0;
      draft.startingNodeId = board.rootNodeId;
    });
    setVisitsLerpA(2);
    setVisitsLerpB(100);
    fakeAnalysisService.analyzeRange.mockReturnValueOnce(null);

    const boardIdRef = ref<BoardId | null>(boardId);
    const { processUserMove } = useReviewSession(boardIdRef);
    await processUserMove(3, 3);

    // 2 * 1000 + 100 = 2100.
    expect(fakeAnalysisService.analyzeRange.mock.calls[0]?.[4]).toBe(2100);
  });

  it('a negative b that would drive the raw value below 1 floors to the minimum positive integer visits count', async () => {
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;

    const card = makeReviewCard({ numMoves: 5, defaultVisits: 5 });
    mutateReviewSession(boardId, draft => {
      draft.status = 'AWAITING_MOVE';
      draft.queue = [card.id];
      draft.currentIndex = 0;
      draft.startingNodeId = board.rootNodeId;
    });
    setVisitsLerpA(1);
    setVisitsLerpB(-1000);
    fakeAnalysisService.analyzeRange.mockReturnValueOnce(null);

    const boardIdRef = ref<BoardId | null>(boardId);
    const { processUserMove } = useReviewSession(boardIdRef);
    await processUserMove(3, 3);

    expect(fakeAnalysisService.analyzeRange.mock.calls[0]?.[4]).toBe(1);
  });

  it('applies on top of a per-card sticky visitsOverride too — the transform composes with the existing override, not just defaultVisits', async () => {
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;

    const card = makeReviewCard({ numMoves: 5, defaultVisits: 1000 });
    mutateReviewSession(boardId, draft => {
      draft.status = 'AWAITING_MOVE';
      draft.queue = [card.id];
      draft.currentIndex = 0;
      draft.startingNodeId = board.rootNodeId;
      draft.visitsOverride = 200; // user's sticky per-card override takes precedence over defaultVisits
    });
    setVisitsLerpA(3);
    setVisitsLerpB(0);
    fakeAnalysisService.analyzeRange.mockReturnValueOnce(null);

    const boardIdRef = ref<BoardId | null>(boardId);
    const { processUserMove } = useReviewSession(boardIdRef);
    await processUserMove(3, 3);

    // effectiveVisits resolves to the override (200), THEN the LERP
    // applies: 3 * 200 = 600.
    expect(fakeAnalysisService.analyzeRange.mock.calls[0]?.[4]).toBe(600);
  });
});

describe('useReviewSession — abort cleanup', () => {
  // The composable manages a module-scope per-board map of pending
  // AbortControllers (`pendingAnalysisAborts`). The abort must fire
  // when:
  //   - loadCard is called (user transitions to a different card)
  //   - closeBoard is called (the entire board is being torn down)
  //   - resetWorkspace is called (identity flip)
  //
  // The tests below mock waitForAnalysis to install an
  // abort-listener and resolve the test promise when the abort
  // fires. This both pins the cleanup behaviour and verifies that
  // the composable's per-board map is keyed correctly (a wrong key
  // would mean the cleanup misses its target controller).

  /**
   * Build a mock waitForAnalysis that exposes a flag indicating
   * whether the AbortSignal was triggered. The returned promise
   * rejects with AnalysisWaitError('aborted') when the signal
   * fires; processUserMove's catch silent-returns on that.
   */
  function abortableMock(): { aborted: () => boolean } {
    let abortFired = false;
    const impl = (request: WaitForAnalysisRequest) => {
      return new Promise<never>((_resolve, reject) => {
        request.signal?.addEventListener('abort', () => {
          abortFired = true;
          reject(new AnalysisWaitError('aborted'));
        });
      });
    };
    // processUserMove awaits both s_0 and s_1 via Promise.all, so each
    // invocation consumes two queued implementations. The
    // resetWorkspace test creates two abortableMock()s for different
    // boards; using `mockImplementationOnce` (×2 per helper) keeps
    // each helper's flag bound to its own board's waits without one
    // helper's mockImplementation clobbering the other's.
    vi.mocked(waitForAnalysis).mockImplementationOnce(impl).mockImplementationOnce(impl);
    return { aborted: () => abortFired };
  }

  it('nextCard (which calls loadCard internally) aborts the in-flight wait on the active board', async () => {
    // loadCard is intentionally not surfaced on the composable's
    // public return — it's invoked through nextCard / startSession.
    // For the abort-on-card-transition path, the test uses nextCard
    // against a two-card queue; nextCard delegates to
    // loadCard(currentIndex + 1) when the queue has more cards.
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;

    const card1 = makeReviewCard({ id: 1 as CardId, numMoves: 5 });
    const card2 = makeReviewCard({ id: 2 as CardId, numMoves: 5 });
    mutateReviewSession(boardId, draft => {
      draft.status = 'AWAITING_MOVE';
      draft.queue = [card1.id, card2.id];
      draft.currentIndex = 0;
      draft.startingNodeId = board.rootNodeId;
    });

    const wait = abortableMock();
    const boardIdRef = ref<BoardId | null>(boardId);
    const composable = useReviewSession(boardIdRef);

    // Kick off processUserMove without awaiting — the wait promise
    // is pending against the abort signal.
    const movePromise = composable.processUserMove(3, 3);

    // Advance to the next card. nextCard invokes
    // loadCard(currentIndex + 1) which begins by aborting the
    // pending wait via `pendingAnalysisAborts.get(bId)?.abort()`.
    composable.nextCard();
    await movePromise;

    expect(wait.aborted()).toBe(true);
  });

  it('closeBoard fires AbortController.abort() on the closing board\'s pending wait', async () => {
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;

    const card = makeReviewCard({ numMoves: 5 });
    mutateReviewSession(boardId, draft => {
      draft.status = 'AWAITING_MOVE';
      draft.queue = [card.id];
      draft.currentIndex = 0;
      draft.startingNodeId = board.rootNodeId;
    });

    const wait = abortableMock();
    const boardIdRef = ref<BoardId | null>(boardId);
    const composable = useReviewSession(boardIdRef);

    const movePromise = composable.processUserMove(3, 3);

    // closeBoard's resource-ownership cleanup chain calls
    // abortBoardReview(boardId) which fires the controller. (The
    // analysisService and ledger calls in closeBoard are absorbed
    // by the fakes / pure module-scope state respectively.)
    closeBoard(boardId);
    await movePromise;

    expect(wait.aborted()).toBe(true);
  });

  it('resetWorkspace fires AbortController.abort() on every pending wait', async () => {
    // Two boards, two pending waits — resetWorkspace's
    // abortAllReviews must fire both.
    const boardA = createInitialBoard();
    const boardB = createInitialBoard();
    addBoard(boardA);
    addBoard(boardB);

    const card = makeReviewCard({ numMoves: 5 });
    for (const board of [boardA, boardB]) {
      mutateReviewSession(board.id, draft => {
        draft.status = 'AWAITING_MOVE';
        draft.queue = [card.id];
        draft.currentIndex = 0;
        draft.startingNodeId = board.rootNodeId;
      });
    }

    const waitA = abortableMock();
    const waitB = abortableMock();

    // Drive each board's processUserMove. The composable reads
    // `boardIdRef.value` to find the active board; we point each
    // composable instance at its own board.
    const refA = ref<BoardId | null>(boardA.id);
    const refB = ref<BoardId | null>(boardB.id);
    const compA = useReviewSession(refA);
    const compB = useReviewSession(refB);

    // boardB is the active board (last addBoard call wins
    // `store.activeBoardIndex`); processUserMove on compA mutates
    // store via activeBoardIndex which is currently boardB. Move
    // the cursor explicitly to keep each composable's call
    // self-consistent.
    store.activeBoardIndex = store.boards.findIndex(b => b.id === boardA.id);
    const moveA = compA.processUserMove(3, 3);
    store.activeBoardIndex = store.boards.findIndex(b => b.id === boardB.id);
    const moveB = compB.processUserMove(3, 3);

    resetWorkspace();
    await Promise.all([moveA, moveB]);

    expect(waitA.aborted()).toBe(true);
    expect(waitB.aborted()).toBe(true);
  });
});

describe('useReviewSession — blind-mode pref ownership', () => {
  // The session-UI prefs the review flow flips (`showMoveSuggestions`,
  // `treeExpanded`) are PERSISTED user preferences (session.ui rides
  // buildPersistencePayload), previously force-overwritten on session
  // exit. The owner in blind-mode-prefs.ts snapshots them at flow
  // entry and restores at every exit; finishCard's force-enable of
  // suggestions is preserved as the deliberate intermission reveal
  // (maintainer-approved 2026-06-10), while treeExpanded is restored
  // there. These tests drive the REAL loadCard path (startSession →
  // SGF parse → blind-mode entry) so the snapshot capture under test
  // is the production one.

  it('preference-off user: suggestions revealed during the intermission, restored off at session end', async () => {
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;

    // The user's standing preferences before the session: suggestions
    // OFF (the preference the old force-true clobbered), tree expanded.
    store.session.ui.showMoveSuggestions = false;
    store.session.ui.treeExpanded = true;

    // numMoves=1 → the first user move is the last; finishCard fires
    // immediately after the wait resolves.
    const card = makeReviewCard({ id: 7 as CardId, numMoves: 1 });
    const packet = makeAnalysisPacket({ turnNumber: 1, delta: 0.9 });
    vi.mocked(waitForAnalysis).mockResolvedValue(packet);
    fakeBackendService.submitReview.mockResolvedValueOnce(makeReviewSubmission(card, 0.9));

    const boardIdRef = ref<BoardId | null>(boardId);
    const composable = useReviewSession(boardIdRef);

    await composable.startSession(canonicalReviewQueue([card.id]));
    await flushPromises();

    // Blind mode entered through the owner: both prefs forced off,
    // snapshot captured {showMoveSuggestions: false, treeExpanded: true}.
    expect(composable.state.value).toBe('AWAITING_MOVE');
    expect(store.session.ui.showMoveSuggestions).toBe(false);
    expect(store.session.ui.treeExpanded).toBe(false);

    // Seed the per-move delta on the LIVE board's root — loadCard
    // replaced the tab's board with the parsed card SGF, so the node
    // ids differ from the pre-session board's.
    const liveBoard = store.boards.find(b => b.id === boardId)!;
    ledger.recordEnrichment(activeAnalysisKeys.value.enrichedKey, liveBoard.rootNodeId, {
      black: { deltas: { '0': 0.9 } },
      white: { deltas: { '0': 0.9 } },
    });

    await composable.processUserMove(3, 3);

    // Intermission: suggestions revealed (deliberate pedagogy — an
    // owned write); treeExpanded restored to the user's pre-review
    // value rather than left collapsed.
    expect(composable.state.value).toBe('FINISHED');
    expect(store.session.ui.showMoveSuggestions).toBe(true);
    expect(store.session.ui.treeExpanded).toBe(true);

    composable.endSession();

    // Session over: the user's standing OFF preference comes back —
    // the reveal does not outlive the session (and, since session.ui
    // is persisted, does not survive into the next reload either).
    expect(store.session.ui.showMoveSuggestions).toBe(false);
    expect(store.session.ui.treeExpanded).toBe(true);
  });

  it('closeBoard mid-review restores the snapshot (the reviews-row deletion is the exit the status watcher observes), with or without a pending wait', async () => {
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;

    // Defaults from resetWorkspace: both prefs true.
    expect(store.session.ui.showMoveSuggestions).toBe(true);
    expect(store.session.ui.treeExpanded).toBe(true);

    const card = makeReviewCard({ numMoves: 5 });
    const boardIdRef = ref<BoardId | null>(boardId);
    const composable = useReviewSession(boardIdRef);

    await composable.startSession(canonicalReviewQueue([card.id]));
    await flushPromises();

    expect(store.session.ui.showMoveSuggestions).toBe(false);
    expect(store.session.ui.treeExpanded).toBe(false);

    // Close the board while AWAITING_MOVE — no analysis wait is in
    // flight, so this also pins that the restore is keyed on snapshot
    // ownership, not on a pending AbortController. The release fires
    // when closeBoard's BOARD_SCOPED_STORE_CELLS drain deletes the
    // reviews row (the owner's exit predicate reads `undefined`),
    // before abortBoardReview even runs.
    closeBoard(boardId);

    expect(store.session.ui.showMoveSuggestions).toBe(true);
    expect(store.session.ui.treeExpanded).toBe(true);
  });

  it('loadCard parse failure preserves the intermission until explicit session end', async () => {
    // A failed target-card transition must not end the session or
    // discard its outgoing FINISHED intermission. FINISHED is active
    // under blindModePrefs' exit contract; only IDLE releases the
    // snapshot. The user must retain the current card and the explicit
    // End Session path while the malformed target is being corrected.
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;

    store.session.ui.showMoveSuggestions = false;
    store.session.ui.treeExpanded = true;

    // Card 1 is valid with numMoves=1, so one move reaches FINISHED
    // (the intermission reveal). Card 2's SGF parses to an empty
    // sabaki tree list; loadSgf indexes [0] and throws — the real
    // parse-failure path, not a stubbed one.
    const card1 = makeReviewCard({ id: 11 as CardId, numMoves: 1 });
    const card2 = makeReviewCard({ id: 12 as CardId, numMoves: 1, canonicalContent: '' });

    const packet = makeAnalysisPacket({ turnNumber: 1, delta: 0.9 });
    vi.mocked(waitForAnalysis).mockResolvedValue(packet);
    fakeBackendService.submitReview.mockResolvedValueOnce(makeReviewSubmission(card1, 0.9));

    const boardIdRef = ref<BoardId | null>(boardId);
    const composable = useReviewSession(boardIdRef);

    await composable.startSession(canonicalReviewQueue([card1.id, card2.id]));
    await flushPromises();
    expect(composable.state.value).toBe('AWAITING_MOVE');

    // Seed the per-move delta on the LIVE board's root (loadCard
    // replaced the tab's board with the parsed card SGF).
    const liveBoard = store.boards.find(b => b.id === boardId)!;
    ledger.recordEnrichment(activeAnalysisKeys.value.enrichedKey, liveBoard.rootNodeId, {
      black: { deltas: { '0': 0.9 } },
      white: { deltas: { '0': 0.9 } },
    });

    await composable.processUserMove(3, 3);

    // Intermission on card 1: the reveal is live — exactly the value
    // the enumerated-exit shape leaked into persistence.
    expect(composable.state.value).toBe('FINISHED');
    expect(store.session.ui.showMoveSuggestions).toBe(true);

    // Advance. nextCard fire-and-forgets loadCard(1); parsing fails,
    // so the attempted transition restores the prior FINISHED status
    // and current index instead of converting a transient target-card
    // error into a session exit.
    composable.nextCard();
    await flushPromises();

    expect(composable.state.value).toBe('FINISHED');
    expect(composable.currentIndex.value).toBe(0);
    expect(composable.currentCard.value?.id).toBe(card1.id);
    // The intermission reveal remains flow-owned because the session
    // is still active; it is not the user's saved preference.
    expect(store.session.ui.showMoveSuggestions).toBe(true);
    expect(store.session.ui.treeExpanded).toBe(true);

    // Explicit End Session is the actual exit: the status watcher
    // releases the snapshot and restores the preference-off user's
    // original values. A new session must then capture afresh.
    composable.endSession();
    await flushPromises();
    expect(composable.state.value).toBe('IDLE');
    expect(store.session.ui.showMoveSuggestions).toBe(false);
    expect(store.session.ui.treeExpanded).toBe(true);
    await composable.startSession(canonicalReviewQueue([makeReviewCard({ id: 13 as CardId, numMoves: 1 }).id]));
    await flushPromises();
    expect(composable.state.value).toBe('AWAITING_MOVE');
    expect(store.session.ui.treeExpanded).toBe(false); // blind again — fresh capture
    composable.endSession();
    expect(store.session.ui.showMoveSuggestions).toBe(false);
    expect(store.session.ui.treeExpanded).toBe(true);
  });

  it('analysis-timeout interruption remains active until explicit session end restores prefs', async () => {
    // The second runtime-demonstrated leak from PR #382's
    // out-of-frame audit: KataGo times out mid-card, processUserMove's
    // catch sets status IDLE — an exit no hand-enumerated release()
    // hooked, leaving a preference-ON user blind and persisted. The
    // status watcher quantifies over this exit like any other.
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;

    // Defaults from resetWorkspace: both prefs true (preference-ON).
    expect(store.session.ui.showMoveSuggestions).toBe(true);
    expect(store.session.ui.treeExpanded).toBe(true);

    const card = makeReviewCard({ numMoves: 5 });
    vi.mocked(waitForAnalysis).mockRejectedValue(new AnalysisWaitError('timeout'));

    const boardIdRef = ref<BoardId | null>(boardId);
    const composable = useReviewSession(boardIdRef);

    // Real entry path: startSession → loadCard parses the card SGF
    // and applies the blind writes through the owner.
    await composable.startSession(canonicalReviewQueue([card.id]));
    await flushPromises();
    expect(composable.state.value).toBe('AWAITING_MOVE');
    expect(store.session.ui.showMoveSuggestions).toBe(false);
    expect(store.session.ui.treeExpanded).toBe(false);

    await composable.processUserMove(3, 3);

    // An unanswered query is durably INTERRUPTED, not an exit: keep the
    // review-owned blind-mode preferences until the user explicitly ends.
    expect(composable.state.value).toBe('INTERRUPTED');
    expect(store.session.ui.showMoveSuggestions).toBe(false);
    expect(store.session.ui.treeExpanded).toBe(false);

    composable.endSession();
    expect(composable.state.value).toBe('IDLE');
    expect(store.session.ui.showMoveSuggestions).toBe(true);
    expect(store.session.ui.treeExpanded).toBe(true);
  });

  it('a manual mid-review toggle updates the snapshot — the user\'s new choice wins at session end', async () => {
    const board = createInitialBoard();
    addBoard(board);
    const boardId: BoardId = board.id;

    // Preference-off user again, so the mid-review toggle is
    // distinguishable from a stale-snapshot restore.
    store.session.ui.showMoveSuggestions = false;

    const card = makeReviewCard({ numMoves: 5 });
    const boardIdRef = ref<BoardId | null>(boardId);
    const composable = useReviewSession(boardIdRef);

    await composable.startSession(canonicalReviewQueue([card.id]));
    await flushPromises();
    expect(store.session.ui.showMoveSuggestions).toBe(false);

    // The user peeks mid-review: the keybinding action's direct
    // toggle is an external write (not the owner's), which the sync
    // watcher routes into the snapshot.
    store.session.ui.showMoveSuggestions = true;

    composable.endSession();

    // The user's new choice survives the restore — endSession lands
    // on the mid-review TRUE, not the stale pre-review FALSE …
    expect(store.session.ui.showMoveSuggestions).toBe(true);
    // … while the untouched key still restores to its captured value.
    expect(store.session.ui.treeExpanded).toBe(true);
  });
});
