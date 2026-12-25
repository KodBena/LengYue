/**
 * tests/integration/useLearnPath.test.ts
 *
 * "Learn this path" (wiki #8, ledger rows 660/700/706-708/718 — see
 * src/composables/cards/useLearnPath.ts's module header for the full
 * design). Updated for the batch card-minting affordance
 * (commissioner-designed, ledger rows 926/957/1008): candidates rank
 * by `order` ascending (unit-tested separately in
 * tests/unit/composables/learn-path-policy.test.ts); the best move at
 * each node is a SPINE, descended first, never carded; ranks 2..K are
 * DEVIATIONS, recursively expanded as their own subtree; the walk
 * grows the board's live tree and adds every mintable position it
 * finds to `mint-selection.ts`'s selection AS IT GOES — `explore()`
 * mints NOTHING, ever (there is no more separate `confirmMint()` /
 * `runLearnPath()` — minting is the generic "Mint card(s)" affordance,
 * exercised elsewhere); an unanalyzed frontier fails loudly with a
 * partial-result report; an already-minted position is skipped
 * (not added to the selection).
 *
 * ── Determinism trick ─────────────────────────────────────────────────
 * `applyGoMove`'s node ids are allocated from the runtime session namespace (src/engine/node-id.ts), so
 * a node id can't be predicted in the abstract. The "existing-child
 * reuse" branch in `applyGoMove` is the way out: the anchor board
 * fixture below is built by actually PLAYING every position the test
 * needs (spine chains, deviation siblings) from a scratch root first,
 * via `applyGoMove` directly — each sibling branch is built by
 * resetting the cursor to the branch point while grafting on the
 * `nodes` map accumulated so far (so earlier siblings are visible for
 * existing-child reuse) — then the fully-built `nodes` map is spliced
 * onto a fresh, EMPTY-stones root cursor (the "anchor" board the walk
 * actually starts from). When `useLearnPath` independently calls
 * `applyGoMove` for the same moves, `src/logic.ts`'s existing-child-
 * reuse fires and lands on exactly these precomputed node ids — so the
 * ledger can be seeded at known positions and dedup fixtures can reuse
 * the same `serializeActivePath` call the production code uses.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../../src/services/backend-service', async () => {
  const { fakeBackendService } = await import('../fakes/backend-service');
  return { backendService: fakeBackendService };
});

// Commission ledger row 881 (the walk drives the engine for an
// unanalyzed position): `useLearnPath.ts` calls the existing one-shot
// query service. The ledger projection and query-scoped completion channel
// remain REAL for this test: the fake updates the former and asynchronously
// publishes the exact dispatched query packet on the latter.
vi.mock('../../src/services/analysis-service', async () => {
  const { fakeAnalysisService } = await import('../fakes/analysis-service');
  return { analysisService: fakeAnalysisService };
});

import { store, addBoard, closeBoard, mutateBoard } from '../../src/store';
import { createInitialBoard } from '../../src/store/board-factory';
import { applyGoMove } from '../../src/logic';
import { navigateTo } from '../../src/engine/navigator';
import { serializeActivePath } from '../../src/engine/sgf-writer';
import { ledger } from '../../src/state/analysis-ledger';
import { activeAnalysisKeys } from '../../src/state/analysis-config';
import {
  useLearnPath,
  LearnPathError,
  LearnPathPreconditionError,
} from '../../src/composables/cards/useLearnPath';
import { getSelectedNodeIds } from '../../src/composables/cards/mint-selection';
import { fakeBackendService, resetFakeBackendService } from '../fakes/backend-service';
import {
  fakeAnalysisService,
  resetFakeAnalysisService,
  FAKE_QUERY_ID,
  publishFakeQueryAnalysisPacket,
} from '../fakes/analysis-service';
import { recordKnownPosition, purgeKnownPositions } from '../../src/state/known-positions';
import {
  captureCardRecordSnapshot,
  captureWorkspaceGeneration,
  clearAllCardRecords,
  publishFetchedCard,
} from '../../src/state/card-records';
import en from '../../src/locales/en.json';
import type { BoardId, BoardState, CardId, CardLineageTree, CardPublicId, ContentHash, GameDisplayOrdinal, NodeId, RawAnalysis, ReviewCard } from '../../src/types';

const ANCHOR_CARD_ID = 1000 as CardId;
const EXISTING_Q16_CARD_ID = 1001 as CardId;
// Browse-leak-fix (ledger rows 417/423): resolveRoots/fetchTreeByRoot
// speak per-user display ids, not raw CardId/GameSourceId — see
// useLearnPath.ts's loadExistingDescendantContent for the read path.
const ANCHOR_ROOT_PUBLIC_ID = 'card-pub-1000' as CardPublicId;
const GAME_DISPLAY_ORDINAL = 5000 as GameDisplayOrdinal;

// A yield hook that resolves on a microtask, not a real
// requestAnimationFrame — fast and deterministic for tests, and
// exercises the exact seam `LearnPathParams.yieldStep` exists for
// (never a wall-clock delay).
const microtaskYield = () => Promise.resolve();

function rawWithMoves(moves: readonly { move: string; order: number }[]): RawAnalysis {
  return {
    id: 'synthetic',
    turnNumber: 0,
    isDuringSearch: false,
    moveInfos: moves.map(m => ({ move: m.move, order: m.order, visits: 100, winrate: 0.5, scoreLead: 0, pv: [] })),
    rootInfo: { winrate: 0.5, scoreLead: 0, visits: 100, currentPlayer: 'B' },
  };
}

function stubReviewCard(id: CardId, canonicalContent: string): ReviewCard {
  return {
    id,
    canonicalContent,
    numMoves: 1,
    model: { alpha: 1, beta: 1, t: 1 },
    lastReviewedAt: null,
    numReviews: 0,
    suspended: false,
    defaultVisits: 1000,
  } as ReviewCard;
}

/**
 * The fixture used across this file's tests. Coordinates (see the GTP
 * strings below) are chosen so every branch's stones stay disjoint
 * along its own path — no captures, no illegal-point collisions.
 *
 *              root (B to move)
 *           D4(spine) \  Q16(deviation, dedup-EXISTING)
 *            D4 node (W to move)
 *      C17(spine) \  P9(deviation)
 *       C17 node (B to move)
 *   Q3(spine) \  pass(deviation, unplayable)
 *
 * D4/C17/Q3 form the full-depth spine (never carded). P9 (D4's own
 * deviation) and Q16 (root's own deviation) are the two candidate
 * positions. C17's "pass" deviation is unplayable. Neither P9's nor
 * Q16's OWN subtree has recorded analysis — both are frontiers at
 * their respective depths (2 and 1).
 */
function buildAnchorBoard() {
  const base = createInitialBoard();

  const D4 = { move: 'D4', x: 3, y: 3 };
  const C17 = { move: 'C17', x: 2, y: 16 };
  const Q3 = { move: 'Q3', x: 15, y: 2 };
  const P9 = { move: 'P9', x: 14, y: 8 };
  const Q16 = { move: 'Q16', x: 15, y: 15 };

  const atD4 = applyGoMove(base, D4.x, D4.y)!;
  const atD4C17 = applyGoMove(atD4, C17.x, C17.y)!;
  const atD4C17Q3 = applyGoMove(atD4C17, Q3.x, Q3.y)!;

  // D4's deviation (P9): reset cursor to D4, keep the accumulated
  // `nodes` (which already has D4 -> C17 -> Q3) so C17 stays D4's
  // FIRST child (spine / rank 1) and P9 becomes its second (deviation
  // / rank 2).
  const d4ResetForP9: BoardState = { ...atD4, nodes: atD4C17Q3.nodes };
  const atD4P9 = applyGoMove(d4ResetForP9, P9.x, P9.y)!;

  // Root's deviation (Q16): reset cursor to root, keep everything
  // accumulated so far, so D4 stays root's first child (spine / rank 1)
  // and Q16 becomes its second (deviation / rank 2).
  const rootResetForQ16: BoardState = { ...base, nodes: atD4P9.nodes };
  const atQ16 = applyGoMove(rootResetForQ16, Q16.x, Q16.y)!;

  const board: BoardState = { ...base, nodes: atQ16.nodes, currentNodeId: base.rootNodeId };
  const rootNode = board.nodes[board.rootNodeId];
  const d4NodeId = rootNode.children[0];
  const q16NodeId = rootNode.children[1];
  const d4Node = board.nodes[d4NodeId];
  const c17NodeId = d4Node.children[0];
  const p9NodeId = d4Node.children[1];

  // Q16's canonical content — via the SAME applyGoMove + serializeActivePath
  // calls the composable will make independently; existing-child reuse
  // guarantees byte-identical output.
  const atQ16FromBoard = applyGoMove(board, Q16.x, Q16.y)!;
  const q16Sgf = serializeActivePath(atQ16FromBoard);

  return { board, moves: { D4, C17, Q3, P9, Q16 }, nodeIds: { d4NodeId, c17NodeId, p9NodeId, q16NodeId }, q16Sgf };
}

function mockDedupFakes(
  existingContent: readonly { cardId: CardId; sgf: string }[],
  anchorCardId: CardId = ANCHOR_CARD_ID,
) {
  fakeBackendService.resolveRoots.mockResolvedValue({
    roots: [{ rootCardPublicId: ANCHOR_ROOT_PUBLIC_ID, gameSourceDisplayOrdinal: GAME_DISPLAY_ORDINAL, cardIdsInTree: [anchorCardId] }],
    unmatchedCardIds: [],
  });
  fakeBackendService.fetchTreeByRoot.mockResolvedValue({
    rootCardPublicId: ANCHOR_ROOT_PUBLIC_ID,
    gameSourceDisplayOrdinal: GAME_DISPLAY_ORDINAL,
    tree: { id: anchorCardId, children: existingContent.map(e => ({ id: e.cardId, children: [] })) },
  } satisfies CardLineageTree);
  // Existing descendants are canonical records, not independent
  // fetch results. The production path resolves them through the shared
  // generation-fenced hydration owner.
  for (const entry of existingContent) {
    const card = stubReviewCard(entry.cardId, entry.sgf);
    const publication = publishFetchedCard(captureCardRecordSnapshot([card.id]), card);
    if (publication.kind !== 'committed') {
      throw new Error(`Learn Path fixture card ${card.id} did not publish.`);
    }
  }
  fakeBackendService.fetchCard.mockImplementation(async (id: CardId) => {
    const hit = existingContent.find(e => e.cardId === id);
    if (!hit) throw new Error(`unexpected fetchCard(${id})`);
    return stubReviewCard(hit.cardId, hit.sgf);
  });
}

/**
 * Anchor-resolution fixture support (commission row 832 generalization):
 * `resolveAnchor` runs `useKnownPositions.checkForDuplicate` against
 * `serializeActivePath(board)` for the board's CURRENT cursor position
 * — even the legacy "board loaded from a card, cursor at its root"
 * flow goes through this same generic path (it just happens to
 * serialize to exactly that card's own content). Tests that exercise
 * the legacy fast path record a known-position entry for the anchor
 * board's current-position content so `resolveAnchor` finds
 * `ANCHOR_CARD_ID` — preserving the old byte-identical behavior under
 * the new generalized mechanism.
 *
 * `hashPosition` is faked as content-identity (the raw SGF string cast
 * to `ContentHash`) for this file's tests — a valid simplification for
 * a stateless-hash FAKE (real hashing is exercised elsewhere,
 * `useMinting-duplicate-check.test.ts` and the backend's own hash-route
 * tests); what THIS suite needs is "same content resolves to the same
 * key," which content-identity gives for free without wiring an actual
 * hash function through the fake.
 */
function mockContentIdentityHashing() {
  fakeBackendService.hashPosition.mockImplementation(
    async (raw: string) => raw as unknown as ContentHash,
  );
}

function seedAnchorKnownPosition(board: BoardState, anchorCardId: CardId): void {
  recordKnownPosition(captureWorkspaceGeneration(), serializeActivePath(board) as unknown as ContentHash, anchorCardId);
}

beforeEach(() => {
  resetFakeBackendService();
  mockContentIdentityHashing();
  clearAllCardRecords();
  purgeKnownPositions();
  ledger.purgeAll();
  store.boards.length = 0;
  store.activeBoardIndex = 0;

  resetFakeAnalysisService();
  // Precondition (commission row 881): `explore()` now refuses upfront
  // when the engine isn't connected. Every pre-existing test in this
  // file predates that check and doesn't care about it, so the default
  // here is 'connected'; the dedicated precondition test below
  // overrides to 'disconnected'.
  store.engine.status = 'connected';
  // Default for every PRE-EXISTING test in this file (written before
  // on-demand analysis existed): a position with no recorded analysis
  // is a synchronous engine REFUSAL, not a stall. This reproduces the
  // old "missing analysis = frontier" behavior exactly (same outcome,
  // same synchronous timing, no real engine round-trip) for every
  // fixture below that never seeded analysis for a given node on
  // purpose. The dedicated on-demand-analysis describe block further
  // down overrides this per-test to exercise the 'ok' / abort paths.
  fakeAnalysisService.analyzeActiveNode.mockImplementation(() => null);
});

function seedLedger(board: BoardState, nodeIds: { d4NodeId: NodeId; c17NodeId: NodeId; p9NodeId: NodeId }, moves: ReturnType<typeof buildAnchorBoard>['moves']) {
  ledger.recordRaw(activeAnalysisKeys.value.rawKey, board.rootNodeId, rawWithMoves([
    { move: moves.D4.move, order: 0 },
    { move: moves.Q16.move, order: 1 },
  ]));
  ledger.recordRaw(activeAnalysisKeys.value.rawKey, nodeIds.d4NodeId, rawWithMoves([
    { move: moves.C17.move, order: 0 },
    { move: moves.P9.move, order: 1 },
  ]));
  ledger.recordRaw(activeAnalysisKeys.value.rawKey, nodeIds.c17NodeId, rawWithMoves([
    { move: moves.Q3.move, order: 0 },
    { move: 'pass', order: 1 },
  ]));
  // Deliberately NOT seeding p9NodeId or the root's Q16-child node — both are frontiers.
}

describe('useLearnPath.explore — spine-first walk, live growth, marks the selection instead of minting', () => {
  it('grows the tree live (spine fully before deviations), mints NOTHING, and marks the selection', async () => {
    const { board, moves, nodeIds, q16Sgf } = buildAnchorBoard();
    board.sourceCardId = ANCHOR_CARD_ID;
    seedAnchorKnownPosition(board, ANCHOR_CARD_ID);
    addBoard(board);
    const boardId = board.id as BoardId;

    seedLedger(board, nodeIds, moves);
    mockDedupFakes([{ cardId: EXISTING_Q16_CARD_ID, sgf: q16Sgf }]);

    const steps: string[] = [];
    const yieldStep = async () => {
      const live = store.boards.find(b => b.id === boardId)!;
      const move = live.nodes[live.currentNodeId].move;
      steps.push(move && move.type === 'place' ? `${move.x},${move.y}` : 'unknown');
      await Promise.resolve();
    };

    const { explore } = useLearnPath();
    const exploration = await explore({ boardId, depth: 3, topK: 2, yieldStep });

    // Spine-first live growth: the FULL D4 -> C17 -> Q3 spine is grown
    // (and awaited) before either deviation (P9, then Q16) appears —
    // "pass" produces no growth step (unplayable, never applied).
    expect(steps).toEqual([
      `${moves.D4.x},${moves.D4.y}`,
      `${moves.C17.x},${moves.C17.y}`,
      `${moves.Q3.x},${moves.Q3.y}`,
      `${moves.P9.x},${moves.P9.y}`,
      `${moves.Q16.x},${moves.Q16.y}`,
    ]);

    // No card minted during explore — row 718/926: exploring never mints.
    expect(fakeBackendService.createCard).not.toHaveBeenCalled();
    expect(fakeBackendService.createCardsBatch).not.toHaveBeenCalled();

    // Summary counts: 2 pending deviations (P9, Q16), 1 already exists (Q16).
    expect(exploration.pendingSeedCount).toBe(2);
    expect(exploration.existingCount).toBe(1);
    expect(exploration.frontierCount).toBe(2);
    expect(exploration.unplayableCount).toBe(1);
    expect(exploration.anchorCardId).toBe(ANCHOR_CARD_ID);

    // Selection: pending minus existing — only P9's node is marked.
    const selected = getSelectedNodeIds(boardId);
    expect(selected.size).toBe(1);
    expect(selected.has(nodeIds.p9NodeId)).toBe(true);
    expect(exploration.addedNodeIds).toEqual([nodeIds.p9NodeId]);

    // The user's cursor is restored to the anchor root; the grown tree persists.
    const finalBoard = store.boards.find(b => b.id === boardId)!;
    expect(finalBoard.currentNodeId).toBe(board.rootNodeId);
    expect(finalBoard.nodes[nodeIds.p9NodeId]).toBeDefined();
    expect(finalBoard.nodes[nodeIds.c17NodeId]).toBeDefined();
  });
});

describe('useLearnPath.explore — board-identity safety (fresh-context review BLOCKER)', () => {
  it('closing an unrelated earlier board mid-walk does not corrupt it', async () => {
    // Reviewer's exact scenario: Board A (index 0, unrelated) -> Board B
    // (index 1, the walk's anchor) -> Board C (index 2, unrelated,
    // pre-moved so its currentNodeId/stones are distinguishable from B's
    // root). A `boardIndex` resolved once and threaded across yields
    // would, after A closes and splices the array, write B's data into
    // whatever now occupies A's old slot — which, after the splice, is
    // the board that WAS at index 1 (B itself shifts to index 0; C shifts
    // to index 1). The fix re-resolves by BoardId at every write, so this
    // must be a no-op for both A (gone) and C (untouched).
    const boardA = createInitialBoard();
    const { board: boardB, moves, nodeIds } = buildAnchorBoard();
    boardB.sourceCardId = ANCHOR_CARD_ID;
    seedAnchorKnownPosition(boardB, ANCHOR_CARD_ID);
    const boardCBase = createInitialBoard();
    const boardC = applyGoMove(boardCBase, 10, 10)!; // pre-moved, distinguishable
    boardC.sourceCardId = undefined; // irrelevant to this board; just needs to be untouched

    addBoard(boardA);
    addBoard(boardB);
    addBoard(boardC);
    const boardIdB = boardB.id as BoardId;
    const boardIdC = boardC.id as BoardId;
    const cSnapshotBefore = {
      currentNodeId: boardC.currentNodeId,
      stones: { ...boardC.stones },
    };

    seedLedger(boardB, nodeIds, moves);
    mockDedupFakes([]);

    let calls = 0;
    const yieldStep = async () => {
      calls++;
      if (calls === 1) {
        // Close A (the earlier, unrelated board) on the walk's very
        // first yield checkpoint — exactly the reviewer's repro.
        closeBoard(boardA.id as BoardId);
      }
      await Promise.resolve();
    };

    const { explore } = useLearnPath();
    // Must not throw, and must not corrupt C.
    await explore({ boardId: boardIdB, depth: 3, topK: 2, yieldStep });

    const liveC = store.boards.find(b => b.id === boardIdC)!;
    expect(liveC).toBeDefined();
    expect(liveC.currentNodeId).toBe(cSnapshotBefore.currentNodeId);
    expect(liveC.stones).toEqual(cSnapshotBefore.stones);

    // A is genuinely gone (closeBoard did its job — this isn't testing
    // closeBoard itself, just confirming the premise).
    expect(store.boards.find(b => b.id === (boardA.id as BoardId))).toBeUndefined();
  });

  // Re-review's coverage close (wf8-learn-this-path-rereview.md): the
  // ANCHOR board's own close mid-walk — the abort path itself. The walk
  // must end cleanly (no throw) and must not resurrect the closed board
  // by writing into whatever now occupies its old array slot.
  it('closing the ANCHOR board mid-walk aborts cleanly without resurrecting it', async () => {
    const boardA = createInitialBoard();
    const { board: boardB, moves, nodeIds } = buildAnchorBoard();
    boardB.sourceCardId = ANCHOR_CARD_ID;
    seedAnchorKnownPosition(boardB, ANCHOR_CARD_ID);
    const boardCBase = createInitialBoard();
    const boardC = applyGoMove(boardCBase, 10, 10)!;
    boardC.sourceCardId = undefined;

    addBoard(boardA);
    addBoard(boardB);
    addBoard(boardC);
    const boardIdB = boardB.id as BoardId;
    const boardIdC = boardC.id as BoardId;
    const cSnapshotBefore = {
      currentNodeId: boardC.currentNodeId,
      stones: { ...boardC.stones },
    };

    seedLedger(boardB, nodeIds, moves);
    mockDedupFakes([]);

    let calls = 0;
    const yieldStep = async () => {
      calls++;
      if (calls === 1) {
        closeBoard(boardIdB); // the anchor itself
      }
      await Promise.resolve();
    };

    const { explore } = useLearnPath();
    // Must not throw — the walk aborts at its next BoardId re-resolution.
    await explore({ boardId: boardIdB, depth: 3, topK: 2, yieldStep });

    // The anchor stays closed: no stale-index write resurrects it into
    // another slot, and C (now occupying a shifted index) is untouched.
    expect(store.boards.find(b => b.id === boardIdB)).toBeUndefined();
    const liveC = store.boards.find(b => b.id === boardIdC)!;
    expect(liveC).toBeDefined();
    expect(liveC.currentNodeId).toBe(cSnapshotBefore.currentNodeId);
    expect(liveC.stones).toEqual(cSnapshotBefore.stones);
  });
});

describe('useLearnPath.explore — fails loudly on missing params rather than defaulting silently', () => {
  it('rejects depth < 1 and topK < 1 with LearnPathPreconditionError (a LearnPathError)', async () => {
    const { board } = buildAnchorBoard();
    board.sourceCardId = ANCHOR_CARD_ID;
    addBoard(board);
    const boardId = board.id as BoardId;
    const { explore } = useLearnPath();

    await expect(explore({ boardId, depth: 0, topK: 1 })).rejects.toThrow(LearnPathError);
    await expect(explore({ boardId, depth: 1, topK: 0 })).rejects.toThrow(LearnPathError);
    await expect(explore({ boardId, depth: 0, topK: 1 })).rejects.toThrow(LearnPathPreconditionError);
  });
});

describe('useLearnPath.discardExploration — un-marks exactly this exploration\'s own additions', () => {
  it('clears only the NodeIds this exploration added, leaving unrelated selection entries and the tree itself untouched', async () => {
    const { board, moves, nodeIds, q16Sgf } = buildAnchorBoard();
    board.sourceCardId = ANCHOR_CARD_ID;
    seedAnchorKnownPosition(board, ANCHOR_CARD_ID);
    addBoard(board);
    const boardId = board.id as BoardId;

    seedLedger(board, nodeIds, moves);
    mockDedupFakes([{ cardId: EXISTING_Q16_CARD_ID, sgf: q16Sgf }]);

    const { explore, discardExploration } = useLearnPath();
    const exploration = await explore({ boardId, depth: 3, topK: 2, yieldStep: microtaskYield });

    expect(getSelectedNodeIds(boardId).size).toBe(1);
    discardExploration(exploration);
    expect(getSelectedNodeIds(boardId).size).toBe(0);
    expect(fakeBackendService.createCard).not.toHaveBeenCalled();
    expect(fakeBackendService.createCardsBatch).not.toHaveBeenCalled();
  });
});

/**
 * Generalized anchor resolution (commission row 832): the two v1
 * preconditions this describe block used to pin — "requires
 * sourceCardId", "requires cursor at the board root" — are REJECTED
 * narrowing, deleted from `useLearnPath.ts` (not softened to a
 * warning). These four tests are their replacement, covering the
 * ratified design's outcomes, updated for the batch card-minting
 * affordance (rows 926/957/1008): a genuinely new anchor position is
 * no longer minted — it is ADDED TO THE SELECTION instead, and
 * `LearnPathExploration.anchorCardId` reports `null` for that case.
 */
describe('useLearnPath.explore — generalized anchor resolution (commission row 832)', () => {
  /** A board with NO sourceCardId (plain SGF-loaded / fresh board), cursor mid-game at D4. */
  function buildMidGameNoCardBoard() {
    const base = createInitialBoard();
    const D4 = { move: 'D4', x: 3, y: 3 };
    const board = applyGoMove(base, D4.x, D4.y)!;
    return { board, D4 };
  }

  it('(a) a genuinely new anchor position (no sourceCardId) is added to the selection instead of minted, and the walk proceeds from it', async () => {
    const { board } = buildMidGameNoCardBoard();
    expect(board.sourceCardId).toBeUndefined();
    addBoard(board);
    const boardId = board.id as BoardId;
    const startingNodeId = board.currentNodeId;

    // Deliberately no `seedAnchorKnownPosition` call — this position is
    // genuinely new, so `checkForDuplicate` must miss.
    ledger.recordRaw(activeAnalysisKeys.value.rawKey, startingNodeId, rawWithMoves([
      { move: 'C17', order: 0 }, // spine — never carded
      { move: 'Q16', order: 1 }, // deviation — pending seed
    ]));

    // A fresh anchor has no descendants yet — resolveRoots/fetchTreeByRoot
    // are never called for it (no CardId to fetch descendants for).
    fakeBackendService.resolveRoots.mockImplementation(() => {
      throw new Error('resolveRoots must not be called for a fresh, not-yet-minted anchor');
    });

    const { explore } = useLearnPath();
    const exploration = await explore({ boardId, depth: 1, topK: 2, yieldStep: microtaskYield });

    // Row 926/957/1008: no anchor mint — the anchor's own position is
    // added to the selection instead. Row 718's "no auto-mint of
    // deviations" still holds — Q16 is only a pending seed.
    expect(fakeBackendService.createCard).not.toHaveBeenCalled();
    expect(fakeBackendService.createCardsBatch).not.toHaveBeenCalled();

    expect(exploration.anchorCardId).toBeNull();
    expect(exploration.pendingSeedCount).toBe(1); // Q16
    expect(exploration.existingCount).toBe(0);
    expect(exploration.frontierCount).toBe(0);
    expect(exploration.unplayableCount).toBe(0);

    // The anchor's own NodeId AND Q16's are both selected.
    const selected = getSelectedNodeIds(boardId);
    expect(selected.has(startingNodeId)).toBe(true);
    expect(exploration.addedNodeIds).toContain(startingNodeId);
    expect(selected.size).toBe(2); // anchor + Q16

    // Cursor restored to exactly where it started (mid-game, not the tree's own root).
    const finalBoard = store.boards.find(b => b.id === boardId)!;
    expect(finalBoard.currentNodeId).toBe(startingNodeId);
    expect(finalBoard.currentNodeId).not.toBe(board.rootNodeId);
  });

  it('(b) anchors to an existing card at the current position and selects nothing for the anchor itself', async () => {
    const { board } = buildMidGameNoCardBoard();
    addBoard(board);
    const boardId = board.id as BoardId;

    ledger.recordRaw(activeAnalysisKeys.value.rawKey, board.currentNodeId, rawWithMoves([
      { move: 'C17', order: 0 },
    ]));

    // This exact position already has a card — recorded exactly the way
    // a prior mint (this session, or hydrated at boot) would have.
    seedAnchorKnownPosition(board, ANCHOR_CARD_ID);
    mockDedupFakes([], ANCHOR_CARD_ID);

    const { explore } = useLearnPath();
    // topK=1: only the spine (never carded) — no deviation to conflate
    // with the anchor's own selection state, isolating the assertion below.
    const exploration = await explore({ boardId, depth: 1, topK: 1, yieldStep: microtaskYield });

    expect(fakeBackendService.createCard).not.toHaveBeenCalled();
    expect(fakeBackendService.createCardsBatch).not.toHaveBeenCalled();
    expect(exploration.anchorCardId).toBe(ANCHOR_CARD_ID);
    expect(getSelectedNodeIds(boardId).has(board.currentNodeId)).toBe(false);
    expect(exploration.addedNodeIds).toEqual([]);
  });

  it('(c) the legacy card-loaded-at-root flow is byte-identical: anchors to sourceCardId\'s own card, no mint, no anchor selection', async () => {
    const { board, moves, nodeIds, q16Sgf } = buildAnchorBoard();
    board.sourceCardId = ANCHOR_CARD_ID;
    // The current position (board's own root, since currentNodeId ===
    // rootNodeId here) already IS anchor card ANCHOR_CARD_ID's content —
    // step 1 of the general resolution finds it without needing the
    // `sourceCardId` field at all.
    seedAnchorKnownPosition(board, ANCHOR_CARD_ID);
    addBoard(board);
    const boardId = board.id as BoardId;

    seedLedger(board, nodeIds, moves);
    mockDedupFakes([{ cardId: EXISTING_Q16_CARD_ID, sgf: q16Sgf }]);

    const { explore } = useLearnPath();
    const exploration = await explore({ boardId, depth: 3, topK: 2, yieldStep: microtaskYield });

    // Byte-identical to the pre-generalization behavior: no anchor mint,
    // anchor resolves to the board's own sourceCardId, same counts as
    // the original spine-first acceptance test.
    expect(fakeBackendService.createCard).not.toHaveBeenCalled();
    expect(fakeBackendService.createCardsBatch).not.toHaveBeenCalled();
    expect(exploration.anchorCardId).toBe(ANCHOR_CARD_ID);
    expect(exploration.pendingSeedCount).toBe(2);
    expect(exploration.existingCount).toBe(1);
    expect(exploration.frontierCount).toBe(2);
    expect(exploration.unplayableCount).toBe(1);

    const finalBoard = store.boards.find(b => b.id === boardId)!;
    expect(finalBoard.currentNodeId).toBe(board.rootNodeId);
    expect(finalBoard.nodes[nodeIds.p9NodeId]).toBeDefined();
  });
});

/**
 * On-demand analysis (commission ledger row 881): the walk DRIVES the
 * engine for a visited position with no recorded analysis, rather than
 * treating the absence itself as a frontier. This block's fixture is
 * deliberately minimal (a fresh root-anchored board, `depth: 1, topK: 1`
 * — a single spine step, no carding) so each test isolates exactly one
 * on-demand outcome without the multi-branch bookkeeping the acceptance
 * fixture above needs for its own (unrelated) assertions.
 *
 * `analyzeActiveNode`'s single query in every test below targets the
 * board's ROOT (plyDepth 0, `turnNumber` 0 — no moves played yet), so
 * the synthetic `RawAnalysis` fixtures below all use `turnNumber: 0`.
 */
describe('useLearnPath.explore — on-demand analysis (commission row 881)', () => {
  function buildRootOnlyBoard() {
    const board = createInitialBoard();
    board.sourceCardId = ANCHOR_CARD_ID;
    seedAnchorKnownPosition(board, ANCHOR_CARD_ID);
    return board;
  }

  it('(a) requests analysis for an unanalyzed position and proceeds when the result lands', async () => {
    const board = buildRootOnlyBoard();
    addBoard(board);
    const boardId = board.id as BoardId;
    mockDedupFakes([]);

    // The fake is the engine: it updates the same merged-cache projection
    // as production, then emits the query-scoped final on a microtask. The
    // waiter subscribes synchronously after dispatch and before delivery.
    fakeAnalysisService.analyzeActiveNode.mockImplementation((viewContext, mode, visits) => {
      expect(viewContext.boardId).toBe(boardId);
      expect(mode).toBe('analyze');
      // Visit-count governance finding (module header): the on-demand
      // query uses the SAME profile setting every newly-minted card's
      // own `default_visits` is baked from — not the review session's
      // per-card override machinery (there's no card here yet to hold
      // one).
      expect(visits).toBe(store.profile.settings.minting.defaultVisits);
      const raw = rawWithMoves([{ move: 'D4', order: 0 }]);
      ledger.recordRaw(viewContext.rawKey, board.rootNodeId, raw);
      queueMicrotask(() => publishFakeQueryAnalysisPacket({
        queryId: FAKE_QUERY_ID,
        nodeId: board.rootNodeId,
        raw: { ...raw, isDuringSearch: false },
      }));
      return FAKE_QUERY_ID;
    });

    const { explore } = useLearnPath();
    const exploration = await explore({ boardId, depth: 1, topK: 1, yieldStep: microtaskYield });

    expect(fakeAnalysisService.analyzeActiveNode).toHaveBeenCalledTimes(1);
    // The engine query is released once the wait settles — no orphaned
    // query survives the walk step that issued it.
    expect(fakeAnalysisService.stopQuery).toHaveBeenCalledWith(FAKE_QUERY_ID);

    // The walk proceeded past the on-demand result: D4 is the spine
    // (rank 1), so no card, no frontier, no unplayable — the tree grew
    // by exactly the one move.
    expect(exploration.pendingSeedCount).toBe(0);
    expect(exploration.frontierCount).toBe(0);
    expect(exploration.unplayableCount).toBe(0);

    const finalBoard = store.boards.find(b => b.id === boardId)!;
    // Cursor restored to the anchor root; the D4 child persists.
    expect(finalBoard.currentNodeId).toBe(board.rootNodeId);
    const d4NodeId = finalBoard.nodes[board.rootNodeId].children[0];
    expect(finalBoard.nodes[d4NodeId]).toBeDefined();
    expect(finalBoard.nodes[d4NodeId].move).toMatchObject({ type: 'place', x: 3, y: 3 });
  });

  it('(b) a genuine engine refusal at a position yields a frontier stop, not a mint', async () => {
    const board = buildRootOnlyBoard();
    addBoard(board);
    const boardId = board.id as BoardId;
    mockDedupFakes([]);

    // Global beforeEach default: analyzeActiveNode -> null (a
    // synchronous refusal). Explicit here for readability.
    fakeAnalysisService.analyzeActiveNode.mockImplementation(() => null);

    const { explore } = useLearnPath();
    const exploration = await explore({ boardId, depth: 1, topK: 1, yieldStep: microtaskYield });

    expect(fakeAnalysisService.analyzeActiveNode).toHaveBeenCalledTimes(1);
    // A refusal never mints a query to begin with — nothing to release.
    expect(fakeAnalysisService.stopQuery).not.toHaveBeenCalled();

    expect(exploration.frontierCount).toBe(1);
    expect(exploration.pendingSeedCount).toBe(0);
    expect(fakeBackendService.createCard).not.toHaveBeenCalled();
    expect(fakeBackendService.createCardsBatch).not.toHaveBeenCalled();

    // The reworded locale string names the true cause — "the engine
    // refused" — never "no recorded analysis" (that framing implied a
    // gap the walk itself created, which row 881 closes).
    expect((en as Record<string, string>)['learnPath.explore.frontiers']).toMatch(/engine refused/i);
  });

  it('(c) refuses to start when the engine is not connected, before any tree mutation', async () => {
    const board = buildRootOnlyBoard();
    addBoard(board);
    const boardId = board.id as BoardId;
    const boardSnapshotBefore = { ...board };
    mockDedupFakes([]);

    store.engine.status = 'disconnected';

    const { explore } = useLearnPath();
    await expect(explore({ boardId, depth: 1, topK: 1, yieldStep: microtaskYield }))
      .rejects.toThrow(LearnPathPreconditionError);

    // No tree mutation, no anchor resolution, no engine query.
    expect(fakeBackendService.createCard).not.toHaveBeenCalled();
    expect(fakeAnalysisService.analyzeActiveNode).not.toHaveBeenCalled();
    const finalBoard = store.boards.find(b => b.id === boardId)!;
    expect(finalBoard.currentNodeId).toBe(boardSnapshotBefore.currentNodeId);
    expect(Object.keys(finalBoard.nodes)).toEqual(Object.keys(boardSnapshotBefore.nodes));
  });

  it('(d) cancellation (board close) mid-query aborts cleanly — no orphaned query, no spurious frontier', async () => {
    const board = buildRootOnlyBoard();
    addBoard(board);
    const boardId = board.id as BoardId;
    mockDedupFakes([]);

    // Simulates the user closing the board WHILE the on-demand query is
    // in flight: the fake never answers (no ledger write), and instead
    // closes the board synchronously from inside the query call —
    // exactly the moment a real close could land between the query
    // firing and its response. `closeBoard` runs the
    // `learn-path:abort-query` teardown handler registered by
    // `useLearnPath.ts`, which aborts the walk's AbortController; by
    // the time `waitForAnalysis` constructs its Promise (immediately
    // after this mock returns), the signal is already aborted, so it
    // rejects deterministically without any timer or watcher ever
    // firing.
    fakeAnalysisService.analyzeActiveNode.mockImplementation(() => {
      closeBoard(boardId);
      return FAKE_QUERY_ID;
    });

    const { explore } = useLearnPath();
    // Must not throw and must not hang.
    const exploration = await explore({ boardId, depth: 1, topK: 1, yieldStep: microtaskYield });

    // The in-flight query is still released even though the wait was
    // aborted rather than settled — no orphaned query against the
    // engine.
    expect(fakeAnalysisService.stopQuery).toHaveBeenCalledWith(FAKE_QUERY_ID);

    // An abort is NOT a frontier — the walk stopped because the board
    // is gone, not because the engine refused.
    expect(exploration.frontierCount).toBe(0);
    expect(exploration.pendingSeedCount).toBe(0);

    expect(store.boards.find(b => b.id === boardId)).toBeUndefined();
  });

  it('(e) legacy behavior: every position pre-analyzed never touches the engine — byte-identical to the pre-881 walk', async () => {
    const board = buildRootOnlyBoard();
    addBoard(board);
    const boardId = board.id as BoardId;
    mockDedupFakes([]);

    // Every position the walk will visit already has recorded analysis
    // — this is the pre-881 world exactly. analyzeActiveNode must never
    // be reached.
    ledger.recordRaw(activeAnalysisKeys.value.rawKey, board.rootNodeId, rawWithMoves([
      { move: 'D4', order: 0 },
    ]));
    fakeAnalysisService.analyzeActiveNode.mockImplementation(() => {
      throw new Error('on-demand analysis must not fire when the position is already analyzed');
    });

    const { explore } = useLearnPath();
    const exploration = await explore({ boardId, depth: 1, topK: 1, yieldStep: microtaskYield });

    expect(fakeAnalysisService.analyzeActiveNode).not.toHaveBeenCalled();
    expect(exploration.pendingSeedCount).toBe(0);
    expect(exploration.frontierCount).toBe(0);
    expect(exploration.unplayableCount).toBe(0);

    const finalBoard = store.boards.find(b => b.id === boardId)!;
    const d4NodeId = finalBoard.nodes[board.rootNodeId].children[0];
    expect(finalBoard.nodes[d4NodeId]).toBeDefined();
    expect(finalBoard.currentNodeId).toBe(board.rootNodeId);
  });
});

/**
 * Tree-integrity repro (commission ledger row 911, defect #2 —
 * "VARIATIONS ARE ERADICATED"). `buildAnchorBoard()` above can't exercise
 * this: it pre-builds the WHOLE fixture tree up front, so every
 * `applyGoMove` the walk makes inside it lands on `logic.ts`'s
 * existing-child-reuse branch — which never shrinks `nodes` (the reused
 * child was already present in whatever stale snapshot a sibling write
 * spreads from). The defect only shows when the walk mints GENUINELY NEW
 * nodes across more than one candidate at the same node — exactly what a
 * live exploration into unexplored territory does.
 *
 * Fixture: a board with ONE pre-existing user variation off root
 * (unrelated to anything the engine will suggest — stands in for "the
 * user's own existing branches", which the commission's wording names
 * explicitly as a thing that must survive), then a two-level walk
 * (depth 2, topK 2) into entirely fresh coordinates. Root's ledger entry
 * is seeded directly (its NodeId is known); the deeper node's analysis
 * arrives via the same on-demand path exercised in the "on-demand
 * analysis" block above, since a freshly-minted child's NodeId can't be
 * predicted ahead of time.
 */
describe('useLearnPath.explore — tree integrity (commission row 911, "variations are eradicated")', () => {
  const D4 = { move: 'D4', x: 3, y: 3 };
  const Q16 = { move: 'Q16', x: 15, y: 15 };
  const C17 = { move: 'C17', x: 2, y: 16 };
  const P9 = { move: 'P9', x: 14, y: 8 };
  // The user's own pre-existing variation off root — disjoint from every
  // coordinate the engine will suggest below.
  const USER_VARIATION = { move: 'K10', x: 9, y: 9 };

  function findChildByMove(nodes: BoardState['nodes'], parentId: NodeId, x: number, y: number): NodeId {
    const parent = nodes[parentId];
    const found = parent.children.find(id => {
      const m = nodes[id]?.move;
      return m?.type === 'place' && m.x === x && m.y === y;
    });
    if (!found) throw new Error(`no child of ${parentId} at (${x},${y}) — nodes: ${JSON.stringify(Object.keys(nodes))}`);
    return found;
  }

  it('grows a dense tree: nothing explored, and no pre-existing variation, is ever deleted', async () => {
    const base = createInitialBoard();
    base.sourceCardId = ANCHOR_CARD_ID;
    // The user's own pre-existing branch, played BEFORE explore() ever
    // runs — must still be there afterward, byte-for-byte.
    const board = applyGoMove(base, USER_VARIATION.x, USER_VARIATION.y)!;
    board.currentNodeId = board.rootNodeId; // cursor back at root — explore starts from root
    seedAnchorKnownPosition(board, ANCHOR_CARD_ID);
    addBoard(board);
    const boardId = board.id as BoardId;
    const userVariationNodeId = board.nodes[board.rootNodeId].children[0];

    mockDedupFakes([]);

    // Root: seeded directly — its NodeId (the board's own rootNodeId) is
    // known ahead of time.
    ledger.recordRaw(activeAnalysisKeys.value.rawKey, board.rootNodeId, rawWithMoves([
      { move: D4.move, order: 0 }, // spine
      { move: Q16.move, order: 1 }, // deviation
    ]));

    // D4's own analysis arrives on demand (its NodeId isn't known until
    // the walk mints it) — identified by which move led to the node
    // currently being analyzed. Q16 gets an empty response (a frontier;
    // this test only needs D4's subtree to exercise the multi-candidate
    // sibling-overwrite shape).
    fakeAnalysisService.analyzeActiveNode.mockImplementation((viewContext) => {
      const live = store.boards.find(b => b.id === viewContext.boardId)!;
      const node = live.nodes[live.currentNodeId];
      const atMove = node.move && node.move.type === 'place' ? { x: node.move.x, y: node.move.y } : null;
      // The raw packet's turnNumber must equal countRealMoves' result
      // (both D4's and Q16's positions are one real move from root: turn 1),
      // or the query/node/turn-scoped waiter will not settle.
      const raw = atMove && atMove.x === D4.x && atMove.y === D4.y
        ? rawWithMoves([{ move: C17.move, order: 0 }, { move: P9.move, order: 1 }])
        : rawWithMoves([]); // Q16 (and anything else): frontier, no further growth.
      raw.turnNumber = 1;
      ledger.recordRaw(viewContext.rawKey, live.currentNodeId, raw);
      queueMicrotask(() => publishFakeQueryAnalysisPacket({
        queryId: FAKE_QUERY_ID,
        nodeId: live.currentNodeId,
        raw: { ...raw, isDuringSearch: false },
      }));
      return FAKE_QUERY_ID;
    });

    const { explore } = useLearnPath();
    const exploration = await explore({ boardId, depth: 2, topK: 2, yieldStep: microtaskYield });

    const finalBoard = store.boards.find(b => b.id === boardId)!;

    // The user's pre-existing variation survives untouched.
    expect(finalBoard.nodes[userVariationNodeId]).toBeDefined();
    expect(finalBoard.nodes[userVariationNodeId].move).toMatchObject({ x: USER_VARIATION.x, y: USER_VARIATION.y });

    // Every explored node survives: D4 (spine), Q16 (deviation, sibling
    // of D4 at root), and D4's own C17 (spine) / P9 (deviation) children.
    // Prior to the fix, Q16's write (the SECOND candidate processed at
    // root) replaced the board's entire `nodes` map with a snapshot
    // spread from root's STALE pre-walk state — deleting D4's whole
    // subtree (D4, C17, P9) even though it had just been grown live.
    const d4NodeId = findChildByMove(finalBoard.nodes, finalBoard.rootNodeId, D4.x, D4.y);
    const q16NodeId = findChildByMove(finalBoard.nodes, finalBoard.rootNodeId, Q16.x, Q16.y);
    const c17NodeId = findChildByMove(finalBoard.nodes, d4NodeId, C17.x, C17.y);
    const p9NodeId = findChildByMove(finalBoard.nodes, d4NodeId, P9.x, P9.y);
    expect(finalBoard.nodes[d4NodeId]).toBeDefined();
    expect(finalBoard.nodes[q16NodeId]).toBeDefined();
    expect(finalBoard.nodes[c17NodeId]).toBeDefined();
    expect(finalBoard.nodes[p9NodeId]).toBeDefined();

    // Root has exactly its three children (user variation, D4, Q16) —
    // "dense", not sparse/deleted.
    expect(finalBoard.nodes[finalBoard.rootNodeId].children).toHaveLength(3);
    expect(finalBoard.nodes[d4NodeId].children).toHaveLength(2);

    // Sanity: the exploration did find the deviations it claims to.
    expect(exploration.pendingSeedCount).toBe(2); // Q16, P9

    // Defect #1 corollary ("you can't check out the variations"): every
    // surviving explored node must still be navigable via the SAME
    // click-to-navigate path App.vue's `handleNodeSelect` uses
    // (`mutateBoard` + `navigateTo`) — this was unreachable before the
    // fix for any node a later sibling's write had already deleted.
    for (const target of [userVariationNodeId, d4NodeId, q16NodeId, c17NodeId, p9NodeId]) {
      expect(() => mutateBoard(boardId, draft => navigateTo(draft, target))).not.toThrow();
      expect(store.boards.find(b => b.id === boardId)!.currentNodeId).toBe(target);
    }
  });
});

/**
 * Fresh-context review MEDIUM finding, fixed (commission's "also in
 * scope"): `rawKey` used to be captured once at `explore()`'s start;
 * `analysisService.analyzeActiveNode` derives its own key from LIVE
 * settings at the moment it fires. A mid-walk model change used to strand
 * the SECOND on-demand wait on the stale key the fake never writes under
 * — this test drives exactly that sequence and pins that the walk still
 * proceeds instead of riding the 30s timeout.
 */
describe('useLearnPath.explore — rawKey re-derived per query (fresh-context review MEDIUM)', () => {
  it('a model change between two on-demand queries does not strand the second wait on a stale key', async () => {
    const board = createInitialBoard();
    board.sourceCardId = ANCHOR_CARD_ID;
    seedAnchorKnownPosition(board, ANCHOR_CARD_ID);
    addBoard(board);
    const boardId = board.id as BoardId;
    mockDedupFakes([]);
    store.engine.selectedModel = 'model-a';

    let queryCount = 0;
    // The fake IS the engine: it records under the raw key carried by
    // the context supplied to this particular query. That mirrors the
    // production response ledger write and pins that each step's query
    // and wait agree even after a selected-model change.
    fakeAnalysisService.analyzeActiveNode.mockImplementation((viewContext) => {
      queryCount++;
      const live = store.boards.find(b => b.id === viewContext.boardId)!;
      // `waitForAnalysis` matches on `(nodeId, turnNumber)` — the root
      // query is 0 real moves in (turnNumber 0, `rawWithMoves`'s
      // default); the second query is at D4, one real move in.
      const raw = queryCount === 1
        ? rawWithMoves([{ move: 'D4', order: 0 }]) // root: single spine step
        : { ...rawWithMoves([]), turnNumber: 1 }; // D4's own position: frontier, ends the walk
      ledger.recordRaw(viewContext.rawKey, live.currentNodeId, raw);
      queueMicrotask(() => publishFakeQueryAnalysisPacket({
        queryId: FAKE_QUERY_ID,
        nodeId: live.currentNodeId,
        raw: { ...raw, isDuringSearch: false },
      }));
      return FAKE_QUERY_ID;
    });

    // Mid-walk settings change: fires between the root query settling
    // (which grows the D4 child and yields) and the D4-position query
    // being issued — the exact window the review named.
    const yieldStep = async () => {
      if (queryCount === 1) store.engine.selectedModel = 'model-b';
      await Promise.resolve();
    };

    const { explore } = useLearnPath();
    const exploration = await explore({ boardId, depth: 2, topK: 1, yieldStep });

    // Both queries fired and both were released — neither stranded on a
    // timeout (a timeout still resolves `walk()`, but only after riding
    // the real `KATAGO_ANALYSIS_TIMEOUT_MS` clock, which this test does
    // not fake — a hang here would time out the test itself).
    expect(queryCount).toBe(2);
    expect(fakeAnalysisService.stopQuery).toHaveBeenCalledTimes(2);

    // D4's position resolved as a genuine frontier (the engine answered
    // with no candidates), not a stale-key timeout being misreported as
    // a refusal at the WRONG node — the tree still grew past root.
    expect(exploration.frontierCount).toBe(1);
    const finalBoard = store.boards.find(b => b.id === boardId)!;
    const d4NodeId = finalBoard.nodes[board.rootNodeId].children[0];
    expect(finalBoard.nodes[d4NodeId]).toBeDefined();
  });
});
