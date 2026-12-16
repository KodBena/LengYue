/**
 * src/composables/review/useReviewSession.ts
 * Orchestrates the Spaced Repetition (Ebisu) Sparring flow.
 * Now fully multi-tenant, projecting state from the GlobalStore.
 * License: Public Domain (The Unlicense)
 */

import { errorToMessage } from '../../lib/error-message';
import { computed, reactive, toRaw, type Ref } from 'vue';
import { STANDARD_REVIEW_MODE } from '../../types';
import { parseReviewSessionMode } from '../../types/cards';
import type {
  ReviewCard,
  CardId,
  ReviewFeedback,
  ReviewPersistence,
  PersistedReviewPersistence,
  ReviewRuntimeStatus,
  ReviewSessionMode,
  ReviewSubmission,
  BoardId,
  BoardState,
  NodeId,
  ReviewStatus,
  RawAnalysis,
  StoneColor,
} from '../../types';

/**
 * Returns true when the review session is in a transient state where
 * board interaction (click-to-play or paste-PV) would race the SR
 * lifecycle: LOADING positions the board from the card SGF; ANALYZING
 * reads the just-played position to compute the per-move grade.
 * Mutating the board tree in either state would corrupt the analysis
 * anchor or the grade read. Used by App.vue's handleBoardMove and
 * handlePastePv to gate both entry points with the same predicate.
 *
 * ADR-0011 Rule 4: the predicate quantifies over the class (the
 * ReviewStatus type) rather than being an inline copy at each call
 * site — a new entry point that should be blocked needs to add a
 * call, not another copy of the LOADING/ANALYZING literals.
 */
export function isReviewTransientState(status: ReviewStatus): boolean {
  return status === 'LOADING' || status === 'ANALYZING';
}
import { store, addBoard, mutateBoard, updateBoardState, mutateReviewSession, pushSystemMessage } from '../../store';
import {
  registerBoardCloseHandler,
  registerWorkspaceResetHandler,
} from '../../store/teardown-registry';
import { i18n } from '../../i18n';
import { backendService } from '../../services/backend-service';
import { analysisService } from '../../services/analysis-service';
import { ledger } from '../../state/analysis-ledger';
import { deriveBoardAnalysisViewContext } from '../../state/analysis-config';
import {
  captureCardRecordSnapshot,
  getCardRecord,
  isCardRecordSnapshotCurrent,
  isWorkspaceGenerationCurrent,
  updateCardReviewStateIfWorkspaceCurrent,
  withCardRecordMutation,
  type CanonicalReviewQueue,
} from '../../state/card-records';
import { waitForAnalysis, AnalysisWaitError } from '../analysis/wait-for-analysis';
import { hydrateCardRecord } from '../cards/card-record-hydration';
import { blindModePrefs } from './blind-mode-prefs';
import { KATAGO_ANALYSIS_TIMEOUT_MS } from '../../lib/timing';
import { lerpVisits, visitsLerpParams } from '../../state/visits-lerp';
import {
  transition as transitionNncacheContext,
  endSession as endNncacheSession,
  cardCacheContext,
  parentSourceOf,
} from '../../services/nncache-session';

import { beginReviewAction } from './review-domain-adapter';
import { goReviewAdapter, type GoReviewAttemptContext, type GoReviewDomainAdapter } from './go-review-adapter';

/**
 * Absolute fallback used when a card somehow arrives without a
 * `defaultVisits` value AND the user hasn't set an override. Should
 * be rare in practice — all cards minted through the current flow
 * carry a default_visits from the minting modal.
 */
const ABSOLUTE_FALLBACK_VISITS = 1000;

// The ID fences a completed-score response from a later card load or
// a newly-started session on the same board. Only equality matters.
let nextReviewAttemptId = 0;

function mintReviewAttemptId(after = 0): number {
  nextReviewAttemptId = Math.max(nextReviewAttemptId, after) + 1;
  return nextReviewAttemptId;
}

function fisherYatesShuffle<T>(items: readonly T[]): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

type OperationResult<T> =
  | { readonly kind: 'success'; readonly value: T }
  | { readonly kind: 'failure'; readonly error: unknown };

async function captureOperation<T>(
  operation: () => Promise<T>,
): Promise<OperationResult<T>> {
  try {
    return { kind: 'success', value: await operation() };
  } catch (error) {
    return { kind: 'failure', error };
  }
}

/**
 * Per-board in-flight analysis-wait controllers.
 *
 * Module-scope rather than per-composable-instance: the composable
 * is instantiated once per App.vue setup, so a module-scope Map
 * matches the runtime reality of "one canonical registry across
 * the app." Module-scoping is also what lets `closeBoard` and
 * `resetWorkspace` reach in to abort entries — the abort
 * affordance is exposed via `abortBoardReview` and `abortAllReviews`
 * below.
 *
 * Keyed by BoardId rather than using a single controller because
 * the composable serves all boards (boardIdRef.value changes as
 * the user switches tabs). A single-slot controller would let
 * loadCard on board B abort an in-flight wait on board A,
 * silently wedging A in ANALYZING. The per-board map keeps each
 * board's cancellation scope isolated.
 *
 * Lifetime: an entry is added when processUserMove starts a wait,
 * and deleted when the wait settles (success, timeout, or abort).
 * loadCard aborts and deletes an entry as part of transitioning
 * into a new card. closeBoard and resetWorkspace abort entries
 * for the boards they're tearing down — without that, the
 * AbortController would persist until the 30s timeout fires, at
 * which point the timeout branch would surface a "KataGo did not
 * respond" toast for a closed board AND resurrect the just-deleted
 * `store.session.reviews[boardId]` row via `mutateReviewSession`'s
 * lazy initialization. Resource-ownership audit O5 / O11.
 */
const pendingAnalysisAborts = new Map<BoardId, AbortController>();

/**
 * Runtime-only transitions. The persisted ReviewSessionData type cannot
 * express an in-flight load or analysis; those states live here and are
 * projected only while the matching attempt still owns the board row.
 */
interface ReviewRuntimeTransition {
  readonly status: ReviewRuntimeStatus;
  readonly attemptId: number;
}

const reviewRuntimeTransitions = reactive(new Map<BoardId, ReviewRuntimeTransition>());
const reviewRuntimePersistence = reactive(new Map<BoardId, number>());

function clearReviewRuntimeTransition(boardId: BoardId, attemptId?: number): void {
  const current = reviewRuntimeTransitions.get(boardId);
  if (!current || (attemptId !== undefined && current.attemptId !== attemptId)) return;
  reviewRuntimeTransitions.delete(boardId);
}

function clearReviewRuntimePersistence(boardId: BoardId, attemptId?: number): void {
  const current = reviewRuntimePersistence.get(boardId);
  if (current === undefined || (attemptId !== undefined && current !== attemptId)) return;
  reviewRuntimePersistence.delete(boardId);
}

/**
 * Deck-repeat arc (`.claude/dispatch-reports/deck-repeat-design.md`,
 * option (a)): a per-board, per-visit snapshot registry that lets
 * `goBack`/`goForward`/`jumpTo` restore a card the user has already
 * visited this session WITHOUT re-parsing its SGF — a re-parse mints
 * fresh non-deterministic NodeIds (`engine/sgf-loader.ts`'s `uuid()`),
 * which would silently sever the analysis-ledger keying (design doc
 * §1b) and degrade the feature into "restart the card" (design doc
 * §2c). `CardVisitSnapshot.board` is instead a plain-value JSON
 * round-trip clone of the live `BoardState`, which preserves every
 * NodeId string verbatim.
 *
 * Module-scope, board-keyed — same idiom as `pendingAnalysisAborts`
 * above (one canonical registry across the app, reachable from
 * `closeBoard`/`resetWorkspace` via the teardown registry below).
 * Keyed by queue INDEX, not CardId: the queue can in principle repeat
 * a card, and index is already the session's own "which slot am I on"
 * identity (`ReviewSessionData.currentIndex`).
 *
 * Lifetime: a board's inner map is populated by `captureSlot` (called
 * from `loadCard`'s capture-at-entry and from `goBack`/`goForward`/
 * `jumpTo` before they swap the board out) and consumed by
 * `restoreSlot`. It is cleared per-board by `endSession` (a session
 * ending drops its retained visits — the deck-repeat design doc's
 * "Memory growth / ownership call": bounded by deck length, not
 * unbounded across sessions) and by the two teardown handlers
 * registered below (board close / workspace reset — resource-
 * ownership checklist item 1: this is new external state keyed by
 * BoardId).
 */
const visitSnapshots = new Map<BoardId, Map<number, CardVisitSnapshot>>();

/**
 * The retained state for one already-visited queue slot. Fields are
 * exactly the design doc's enumerated set (§2a): a snapshot is only
 * ever taken at a SETTLED instant (`status` is narrowed to the two
 * non-transient values — see `captureSlot`), so `startingNodeId` is
 * always present by construction at capture time.
 */
interface CardVisitSnapshot {
  status: 'AWAITING_MOVE' | 'FINISHED';
  userMovesCount: number;
  userMoveScores: number[];
  visitsOverride: number | null;
  startingNodeId: NodeId;
  feedback: ReviewFeedback | null;
  persistence: PersistedReviewPersistence;
  reviewAttemptId: number;
  board: BoardState;
}

/** Get-or-create the per-board snapshot submap. */
function snapshotsFor(boardId: BoardId): Map<number, CardVisitSnapshot> {
  let m = visitSnapshots.get(boardId);
  if (!m) {
    m = new Map();
    visitSnapshots.set(boardId, m);
  }
  return m;
}

/**
 * Capture the board's CURRENTLY ACTIVE slot (`index`) into the
 * per-visit snapshot map, if — and only if — the slot is in a settled
 * state: AWAITING_MOVE (mid-attempt, not yet graded) or FINISHED
 * (graded). LOADING/ANALYZING are refused — a snapshot mid-flight
 * would capture a torn state (a board mutated ahead of its recorded
 * score, or an analysis wait about to resolve into a slot nothing
 * will read again); the outgoing card's unsettled progress is lost,
 * the same discard today's pre-existing LOADING/ANALYZING transition-
 * away already performs. IDLE / `index < 0` are no-ops (no active
 * slot to capture).
 *
 * Plain-value clone (`JSON.parse(JSON.stringify(toRaw(board)))`) —
 * the codebase's sanctioned deep-clone idiom for POJO-shaped reactive
 * state (`frontend/CLAUDE.md`'s "Vue/CSS footgun checklist":
 * `structuredClone` cannot clone a Vue reactive proxy). This preserves
 * every `NodeId` string value verbatim, which is the load-bearing
 * property the whole feature depends on (design doc §1b/§2a).
 */
function captureSlot(boardId: BoardId, index: number, status: ReviewStatus): void {
  if (index < 0) return;
  const review = store.session.reviews[boardId];
  if (!review) return;
  if (status !== 'AWAITING_MOVE' && status !== 'FINISHED') return;
  if (!review.startingNodeId) return;
  const board = store.boards.find(b => b.id === boardId);
  if (!board) return;
  snapshotsFor(boardId).set(index, {
    status,
    userMovesCount: review.userMovesCount,
    userMoveScores: [...review.userMoveScores],
    visitsOverride: review.visitsOverride,
    startingNodeId: review.startingNodeId,
    feedback: review.feedback ?? null,
    persistence: review.persistence ?? { kind: 'idle' },
    reviewAttemptId: review.reviewAttemptId ?? 0,
    // JSON.parse/stringify erases the type; `board` is a live BoardState
    // and the round-trip is lossless for its POJO shape (no Map/Set/
    // Date/functions — see the `structuredClone`-cannot-clone-reactive-
    // state footgun note in frontend/CLAUDE.md), so the result is
    // structurally still a BoardState.
    board: JSON.parse(JSON.stringify(toRaw(board))) as BoardState,
  });
}

/**
 * Install a retained snapshot as the board's live state and move the
 * session's `currentIndex` onto it.
 *
 * Re-clones `snap.board` on every install rather than installing the
 * snapshot's own object graph directly: the live board WILL be
 * mutated in place afterward by ordinary navigation (`mutateBoard` —
 * `rewindToStart`, the intermission-chart click-to-navigate — both
 * reachable even from the view-only REVIEWED state). Installing the
 * snapshot's own `nodes`/`stones`/`games` objects would alias them
 * into the reactive board; an in-place navigation write would then
 * silently corrupt the archived snapshot that the NEXT `goBack` to
 * this same index reads. Re-cloning keeps the map's copy immutable no
 * matter what the live board does after this call returns.
 *
 * A restored FINISHED snapshot re-enters as REVIEWED (view-only — see
 * `isReviewTransientState`'s sibling gate in `useBoardMoveRouting`,
 * which refuses board mutation in this state outright, and
 * `retryCard` below, the only path back into a gradeable state). A
 * restored AWAITING_MOVE snapshot resumes exactly as left — it never
 * graded, so continuing and eventually finishing it is today's
 * semantics, just resumed later.
 */
function restoreSlot(boardId: BoardId, index: number, snap: CardVisitSnapshot): void {
  const boardIdx = store.boards.findIndex(b => b.id === boardId);
  if (boardIdx === -1) return;
  const restoredBoard: BoardState = { ...JSON.parse(JSON.stringify(snap.board)), id: boardId };
  updateBoardState(boardIdx, restoredBoard);
  clearReviewRuntimeTransition(boardId);
  clearReviewRuntimePersistence(boardId);
  mutateReviewSession(boardId, draft => {
    draft.currentIndex = index;
    draft.userMovesCount = snap.userMovesCount;
    draft.userMoveScores = [...snap.userMoveScores];
    draft.visitsOverride = snap.visitsOverride;
    draft.startingNodeId = snap.startingNodeId;
    draft.feedback = snap.feedback;
    draft.persistence = snap.persistence;
    draft.reviewAttemptId = snap.reviewAttemptId;
    draft.status = snap.status === 'FINISHED' ? 'REVIEWED' : 'AWAITING_MOVE';
  });
}

/**
 * Test-only inspector — NOT part of the composable's UI-facing
 * surface. `visitSnapshots` itself is deliberately not exported (a
 * mutable Map handed to arbitrary importers would invite writes from
 * outside `captureSlot`/`restoreSlot`); this narrow accessor lets a
 * test read back a specific stored snapshot's `stones` record
 * directly, to assert the `restoreSlot` re-clone invariant — mutating
 * the LIVE board after a restore must never retroactively change what
 * is archived here — the same shape as `useNavigation.ts`'s
 * `_mainLineToggleMemoryKeyCountForBoard`. There is no UI-facing "what
 * does this archived visit currently look like" query to route
 * through instead. Returns a defensive shallow copy so the caller
 * cannot itself become a second write path into the stored entry.
 */
export function _visitSnapshotStonesForTesting(
  boardId: BoardId,
  index: number,
): Record<string, StoneColor> | null {
  const snap = visitSnapshots.get(boardId)?.get(index);
  return snap ? { ...snap.board.stones } : null;
}

/**
 * Abort the in-flight analysis-wait for `boardId`, if any. The
 * waitForAnalysis promise rejects with `AnalysisWaitError('aborted')`
 * which processUserMove's catch silent-returns on — no toast, no
 * reviews-row resurrection. Safe to call when no wait is in flight
 * (no-op).
 */
export function abortBoardReview(boardId: BoardId): void {
  const controller = pendingAnalysisAborts.get(boardId);
  if (controller) {
    controller.abort();
    pendingAnalysisAborts.delete(boardId);
  }
  clearReviewRuntimeTransition(boardId);
  clearReviewRuntimePersistence(boardId);
  // Blind-mode prefs: no explicit release here. The snapshot owner's
  // release is watcher-driven (blind-mode-prefs.ts): its exit
  // predicate reads the owner board's `store.session.reviews` row,
  // and closeBoard — this helper's only caller — deletes that row
  // via the BOARD_SCOPED_STORE_CELLS drain BEFORE invoking this
  // helper, so the snapshot is already released by the time this
  // runs. (The prior explicit release(boardId) call here was one of
  // the three hand-enumerated exit hooks PR #382's out-of-frame
  // audit found non-quantifying; the watcher replaces the set.)
}

/**
 * Abort every in-flight analysis-wait. Used by `resetWorkspace` on
 * identity flip so prior-identity timeouts can't fire 30s into the
 * new identity's session and pollute its `store.session.reviews`
 * with phantom rows keyed to the prior identity's BoardIds.
 */
export function abortAllReviews(): void {
  for (const controller of pendingAnalysisAborts.values()) {
    controller.abort();
  }
  pendingAnalysisAborts.clear();
  reviewRuntimeTransitions.clear();
  reviewRuntimePersistence.clear();
  // Identity flip / workspace reset: release the blind-mode pref
  // snapshot EXPLICITLY, not via the owner's exit watcher — the one
  // deliberately-kept manual release, justified by a real ordering
  // hazard. resetWorkspace calls this helper BEFORE replacing
  // `store.session`; left to the watcher, the release would fire
  // only at the replacement and restore the prior identity's pref
  // values into the NEW session's ui. The explicit releaseAll
  // restores into the outgoing session record, which the replacement
  // then discards wholesale — the identity-flip-correct order.
  // Idempotent against the watcher: the watcher observes a null
  // snapshot afterwards and no-ops.
  blindModePrefs.releaseAll();
}

// ── Teardown registration (ADR-0012 dependency inversion) ────────────────────
// The store no longer imports these abort helpers to drive its cleanup (that
// store → composable out-edge was part of the import cycle Tranche D broke);
// this module registers them. Both are order-independent of the other teardown
// handlers — except that abortBoardReview relies on closeBoard having ALREADY
// deleted the board's `store.session.reviews` row (via the inline
// BOARD_SCOPED_STORE_CELLS drain, which runs before the close handlers) so the
// blind-mode snapshot's exit watcher has fired; that inline-before-handlers
// ordering is preserved in closeBoard. (Audit O5 / O11.)
registerBoardCloseHandler({
  label: 'review:abort',
  // Fires AbortController.abort() on the board's pending review-analysis wait,
  // if any. Without it a mid-review close lets the 30s timeout fire later,
  // surfacing a phantom "KataGo did not respond" toast and resurrecting the
  // just-deleted reviews row via the catch-block's lazy mutateReviewSession.
  run: (boardId) => abortBoardReview(boardId),
});
registerWorkspaceResetHandler({
  label: 'review:abort-all',
  // Aborts every in-flight review-analysis wait on identity flip so a
  // prior-identity timeout can't fire 30s into the new identity's session and
  // pollute its `store.session.reviews` with phantom rows. Also releases the
  // blind-mode pref snapshot explicitly (see abortAllReviews' body for the
  // ordering hazard that justifies the explicit release).
  run: () => abortAllReviews(),
});
registerBoardCloseHandler({
  label: 'review:visit-snapshots',
  // Drops the closing board's entire per-visit snapshot map
  // (goBack/goForward retained-attempt state — see the visitSnapshots
  // block comment above). Each entry holds a full BoardState clone
  // plus a per-move score array; without this the board-keyed outer
  // Map would retain every visited card's clone forever after the tab
  // closes. Order-independent: the clone is a self-contained
  // plain-value copy, not a live subscription, so it carries no
  // engine-stop/ledger-purge ordering dependency.
  run: (boardId) => { visitSnapshots.delete(boardId); },
});
registerWorkspaceResetHandler({
  label: 'review:visit-snapshots-clear-all',
  // Identity flip: drop every board's per-visit snapshot map. Same
  // resource as the close handler above, workspace-wide.
  run: () => { visitSnapshots.clear(); },
});

export function useReviewSession(
  boardIdRef: Ref<BoardId | null>,
  adapter: GoReviewDomainAdapter = goReviewAdapter,
) {
  // ── Safe Projections ──
  const reviewData = computed(() => {
    const id = boardIdRef.value;
    return id ? store.session.reviews[id] : null;
  });

  const state = computed<ReviewStatus>(() => {
    const id = boardIdRef.value;
    const review = reviewData.value;
    if (!id || !review) return 'IDLE';
    const transition = reviewRuntimeTransitions.get(id);
    return transition?.attemptId === review.reviewAttemptId
      ? transition.status
      : review.status;
  });
  const queue = computed<CardId[]>(() => reviewData.value?.queue ?? []);
  const currentIndex = computed(() => reviewData.value?.currentIndex ?? -1);
  const userMovesCount = computed(() => reviewData.value?.userMovesCount ?? 0);
  const userMoveScores = computed(() => reviewData.value?.userMoveScores ?? []);
  const reviewMode = computed<ReviewSessionMode>(
    () => parseReviewSessionMode(reviewData.value?.reviewMode),
  );
  const feedback = computed<ReviewFeedback | null>(
    () => reviewData.value?.feedback ?? null,
  );
  const loadFailure = computed(() => reviewData.value?.loadFailure ?? null);
  const persistence = computed<ReviewPersistence>(() => {
    const id = boardIdRef.value;
    const review = reviewData.value;
    if (!id || !review) return { kind: 'idle' };
    if (reviewRuntimePersistence.get(id) === review.reviewAttemptId) {
      return { kind: 'pending' };
    }
    return review.persistence ?? { kind: 'idle' };
  });
  const grindRound = computed(() => reviewData.value?.grindRound ?? 1);
  const willStartGrindRound = computed(() =>
    reviewMode.value.kind === 'grind'
    && currentIndex.value >= 0
    && currentIndex.value + 1 >= queue.value.length
    && (reviewData.value?.grindPendingCardIds?.length ?? 0) > 0,
  );
  // The active card's position in ITS OWN tree — `loadCard` sets this to
  // the SGF's fast-forwarded leaf (below) and `endSession` resets it to
  // `null`; `rewindToStart` already navigates back to it. Exposed here
  // (same synchronous-projection shape as `state`/`currentIndex` above)
  // so `App.vue` can feed it to `TreeWidget` as the "review start" marker
  // source (ledger row 524's build) — zero-I/O, reactive to a card
  // loading/unloading in this session the same way `state` already is.
  const startingNodeId = computed(() => reviewData.value?.startingNodeId ?? null);

  const currentCard = computed(() => {
    const cardId = queue.value[currentIndex.value];
    return cardId === undefined ? null : getCardRecord(cardId);
  });

  // Module-scope `pendingAnalysisAborts` (declared at file top) is
  // the per-board in-flight analysis-wait registry; see its block
  // comment at the top of this file for the lifecycle contract and
  // the closeBoard / resetWorkspace integration shape.

  /**
   * Derived value — the maxVisits count that WILL be used on the next
   * submitted move. Resolution order (most specific to least):
   *   1. Per-card sticky override set by the user via setVisitsOverride.
   *   2. The current card's defaultVisits (from mint time).
   *   3. ABSOLUTE_FALLBACK_VISITS (safety net; should never fire in
   *      practice for a correctly-minted card).
   *
   * This is what the UI binds to for the visits input, and what
   * processUserMove passes to analysisService. Keeping resolution in
   * one place means the UI and the engine call cannot disagree about
   * which value is "active" — they read the same computed.
   */
  const effectiveVisits = computed<number>(() =>
    reviewData.value?.visitsOverride
      ?? currentCard.value?.defaultVisits
      ?? ABSOLUTE_FALLBACK_VISITS
  );

  /**
   * Set the per-card sticky visits override. Persists through every
   * subsequent move within the same card (bang-bang semantics); reset
   * to null automatically on loadCard when a new card becomes active.
   *
   * Invalid inputs (non-finite, <1) are silently refused so the UI
   * can pipe values through without its own validation layer. The
   * input's client-side `min="1"` handles the common case.
   */
  function setVisitsOverride(value: number): void {
    const bId = boardIdRef.value;
    if (!bId) return;
    if (!Number.isFinite(value) || value < 1) return;
    const clean = Math.round(value);
    mutateReviewSession(bId, draft => { draft.visitsOverride = clean; });
  }

  /**
   * Starts a new Sparring Session against a pre-fetched queue of
   * cards. The caller is responsible for running the deck pipeline
   * (typically via `useCardTreeData.runPipeline`) and handing the
   * canonical identities from the sole card-record owner. A queue
   * cannot carry an independent ReviewCard snapshot that diverges from
   * the record the session itself will use.
   *
   * If the queue is empty, the session goes straight to IDLE without
   * spinning up state. The caller should surface that through its own
   * queue-generation result where appropriate.
   */
  async function startSession(
    canonicalQueue: CanonicalReviewQueue,
    sessionMode: ReviewSessionMode = STANDARD_REVIEW_MODE,
  ) {
    const bId = boardIdRef.value;
    if (!bId) return;

    const { cardIds } = canonicalQueue;
    if (!isWorkspaceGenerationCurrent(canonicalQueue.workspaceGeneration)) return;

    const queueCards = cardIds
      .map(cardId => getCardRecord(cardId))
      .filter((card): card is ReviewCard => card !== null);

    // Re-check the generation after filtering: the canonical owner may have
    // been reset between the first check and the synchronous projection.
    if (!isWorkspaceGenerationCurrent(canonicalQueue.workspaceGeneration)) return;
    if (queueCards.length !== cardIds.length) {
      throw new Error('Review queue lost canonical card ownership before session start.');
    }

    const filtered = queueCards.filter(card => !card.suspended);
    const dropped = queueCards.length - filtered.length;

    if (filtered.length === 0) {
      if (canonicalQueue.cardIds.length > 0) {
        pushSystemMessage('warning', i18n.global.t('review.session.allSuspended', {
          n: canonicalQueue.cardIds.length,
        }));
      }
      visitSnapshots.delete(bId);
      clearReviewRuntimeTransition(bId);
      clearReviewRuntimePersistence(bId);
      mutateReviewSession(bId, draft => {
        draft.status = 'IDLE';
        draft.queue = [];
        draft.currentIndex = -1;
        draft.startingNodeId = null;
        draft.userMovesCount = 0;
        draft.userMoveScores = [];
        draft.visitsOverride = null;
        draft.reviewMode = sessionMode;
        draft.feedback = null;
        draft.persistence = { kind: 'idle' };
        draft.visitedQueueIndices = [];
        draft.loadFailure = null;
        draft.grindReviewedCardIds = [];
        draft.grindPendingCardIds = [];
        draft.grindRound = 1;
        draft.reviewAttemptId = 0;
      });
      return;
    }

    if (dropped > 0) {
      pushSystemMessage('info', i18n.global.t('review.session.someSuspended', {
        dropped,
        total: canonicalQueue.cardIds.length,
      }));
    }

    visitSnapshots.delete(bId);
    clearReviewRuntimeTransition(bId);
    clearReviewRuntimePersistence(bId);
    mutateReviewSession(bId, draft => {
      // IDLE is the settled persisted state. loadCard owns the runtime-only
      // LOADING projection while it hydrates and parses the first record.
      draft.status = 'IDLE';
      draft.queue = filtered.map(card => card.id);
      draft.currentIndex = -1;
      draft.startingNodeId = null;
      draft.userMovesCount = 0;
      draft.userMoveScores = [];
      draft.visitsOverride = null;
      draft.reviewMode = sessionMode;
      draft.feedback = null;
      draft.persistence = { kind: 'idle' };
      draft.visitedQueueIndices = [];
      draft.loadFailure = null;
      draft.grindReviewedCardIds = [];
      draft.grindPendingCardIds = [];
      draft.grindRound = 1;
      draft.reviewAttemptId = 0;
    });

    await loadCard(0);
  }

  /**
   * Begin loading a target queue slot. This operation is intentionally not
   * used for cache restoration: it creates a fresh attempt and replaces the
   * board only after the canonical content has been validated and parsed.
   */
  async function loadCard(
    index: number,
    options: { readonly allowPreviouslyVisited?: boolean } = {},
  ): Promise<boolean> {
    const bId = boardIdRef.value;
    if (!bId) return false;

    const cardId = queue.value[index];
    if (cardId === undefined) return false;

    const previousReview = store.session.reviews[bId];
    if (
      !options.allowPreviouslyVisited
      && previousReview?.visitedQueueIndices.includes(index)
      && !snapshotsFor(bId).has(index)
    ) {
      return false;
    }

    const outgoingStatus = state.value;
    const outgoingRuntimeStatus: ReviewRuntimeStatus | null =
      outgoingStatus === 'FINISHED' ? 'FINISHED' : null;
    const attemptId = mintReviewAttemptId(previousReview?.reviewAttemptId ?? 0);

    // Preserve the outgoing slot before any asynchronous boundary. The
    // current board and settled persisted status remain untouched until the
    // target record is ready and its domain content has parsed.
    captureSlot(bId, currentIndex.value, state.value);

    pendingAnalysisAborts.get(bId)?.abort();
    pendingAnalysisAborts.delete(bId);

    mutateReviewSession(bId, draft => {
      draft.reviewAttemptId = attemptId;
      draft.loadFailure = null;
    });
    reviewRuntimeTransitions.set(bId, { status: 'LOADING', attemptId });

    const isCurrentAttempt = (): boolean => {
      const current = store.session.reviews[bId];
      return boardIdRef.value === bId
        && current?.reviewAttemptId === attemptId
        && current.queue[index] === cardId;
    };

    const failCurrentLoad = (kind: 'hydration' | 'invalid-content', error: unknown): void => {
      if (isCurrentAttempt()) {
        const detail = errorToMessage(error);
        mutateReviewSession(bId, draft => {
          if (draft.reviewAttemptId !== attemptId) return;
          draft.loadFailure = { kind, index, cardId, detail };
        });
        pushSystemMessage(
          'error',
          kind === 'hydration'
            ? i18n.global.t('review.session.cardHydrationFailed', { detail })
            : i18n.global.t('sgf.loadFailed', { detail }),
        );
      }
      if (isCurrentAttempt() && outgoingRuntimeStatus !== null) {
        reviewRuntimeTransitions.set(bId, { status: outgoingRuntimeStatus, attemptId });
      } else {
        clearReviewRuntimeTransition(bId, attemptId);
      }
    };

    let card = getCardRecord(cardId);
    if (!card) {
      try {
        const hydration = await hydrateCardRecord(cardId);
        if (hydration.kind === 'workspace-reset' || !isCurrentAttempt()) {
          clearReviewRuntimeTransition(bId, attemptId);
          return false;
        }
        card = getCardRecord(cardId);
        if (!card) {
          throw new Error(`Card ${cardId} hydration completed without a canonical record.`);
        }
      } catch (error) {
        failCurrentLoad('hydration', error);
        return false;
      }
    }

    if (!card || !isCurrentAttempt()) {
      clearReviewRuntimeTransition(bId, attemptId);
      return false;
    }

    let parsedBoard: BoardState;
    let targetLeafId: NodeId;
    try {
      parsedBoard = adapter.loadContent(card.canonicalContent);
      parsedBoard.sourceCardId = card.id;
      const path = adapter.getActivePath(parsedBoard);
      const leaf = path[path.length - 1];
      if (!leaf) throw new Error(`Card ${cardId} has no navigable root position.`);
      targetLeafId = leaf;
    } catch (error) {
      failCurrentLoad('invalid-content', error);
      return false;
    }

    if (!isCurrentAttempt()) {
      clearReviewRuntimeTransition(bId, attemptId);
      return false;
    }

    const existingIdx = store.boards.findIndex(board => board.id === bId);
    if (existingIdx !== -1) {
      parsedBoard.id = bId;
      updateBoardState(existingIdx, parsedBoard);
    } else {
      addBoard(parsedBoard);
    }
    mutateBoard(bId, draft => { adapter.navigateTo(draft, targetLeafId); });

    mutateReviewSession(bId, draft => {
      if (draft.reviewAttemptId !== attemptId || draft.queue[index] !== cardId) return;
      draft.currentIndex = index;
      draft.userMovesCount = 0;
      draft.userMoveScores = [];
      draft.visitsOverride = null;
      draft.feedback = null;
      draft.persistence = { kind: 'idle' };
      draft.startingNodeId = targetLeafId;
      draft.loadFailure = null;
      draft.visitedQueueIndices = [...new Set([...draft.visitedQueueIndices, index])].sort((a, b) => a - b);
      draft.status = 'AWAITING_MOVE';
    });
    clearReviewRuntimeTransition(bId, attemptId);

    blindModePrefs.capture(bId);
    blindModePrefs.write('showMoveSuggestions', false);
    blindModePrefs.write('treeExpanded', false);

    void transitionNncacheContext(cardCacheContext(card.id), parentSourceOf(card.parentId));
    return true;
  }

  /**
   * Resume the initial slot only when a persisted queue has no current
   * position and no runtime load is active (the v80→v81 reload shape).
   */
  async function resumeInitialCardLoad(): Promise<boolean> {
    const bId = boardIdRef.value;
    const review = bId ? store.session.reviews[bId] : undefined;
    if (
      !bId || !review || review.queue.length === 0 || review.currentIndex !== -1
      || review.status !== 'IDLE' || review.loadFailure !== null || state.value !== 'IDLE'
    ) return false;
    return loadCard(0);
  }

  /** Restore only the missing canonical dependency; never replace the board or create an attempt. */
  async function retryCurrentCardHydration(): Promise<boolean> {
    const bId = boardIdRef.value;
    const index = currentIndex.value;
    const cardId = queue.value[index];
    const review = bId ? store.session.reviews[bId] : undefined;
    if (!bId || !review || index < 0 || cardId === undefined) return false;
    const attemptId = review.reviewAttemptId;
    const isCurrentRestore = (): boolean => {
      const latest = store.session.reviews[bId];
      return boardIdRef.value === bId && latest?.reviewAttemptId === attemptId
        && latest.currentIndex === index && latest.queue[index] === cardId;
    };
    if (getCardRecord(cardId)) {
      if (review.loadFailure?.kind === 'hydration' && review.loadFailure.index === index) {
        mutateReviewSession(bId, draft => { if (isCurrentRestore()) draft.loadFailure = null; });
      }
      return true;
    }

    try {
      const hydration = await hydrateCardRecord(cardId);
      if (hydration.kind === 'workspace-reset' || !isCurrentRestore()) return false;
      const restored = getCardRecord(cardId);
      if (!restored) return false;
      mutateReviewSession(bId, draft => { if (isCurrentRestore()) draft.loadFailure = null; });
      return true;
    } catch (error) {
      const detail = errorToMessage(error);
      if (!isCurrentRestore()) return false;
      mutateReviewSession(bId, draft => {
        if (isCurrentRestore()) draft.loadFailure = { kind: 'hydration', index, cardId, detail };
      });
      pushSystemMessage('error', i18n.global.t('review.session.cardHydrationFailed', { detail }));
      return false;
    }
  }

  async function retryFailedCardLoad(): Promise<boolean> {
    const failure = reviewData.value?.loadFailure;
    if (!failure) return false;
    if (failure.kind === 'hydration' && failure.index === currentIndex.value) {
      return retryCurrentCardHydration();
    }
    return loadCard(failure.index, {
      allowPreviouslyVisited: failure.index === currentIndex.value,
    });
  }

  function skipFailedCard(): void {
    const bId = boardIdRef.value;
    const failure = reviewData.value?.loadFailure;
    if (!bId || !failure) return;
    const nextIndex = failure.index + 1;
    mutateReviewSession(bId, draft => { draft.loadFailure = null; });
    if (nextIndex < queue.value.length) {
      void loadCard(nextIndex);
    } else {
      endSession();
    }
  }

  async function processUserMove(x: number, y: number) {
    const bId = boardIdRef.value;
    if (!bId) return;

    const board = store.boards.find(b => b.id === bId);
    if (!board) return;

    const transition = beginReviewAction(board, { kind: 'move', input: { x, y } }, adapter);
    if (transition === null) return;

    await processUserTurn(bId, transition.state, transition.attempt);
  }

  /**
   * Pass counterpart to `processUserMove`. The action kind is supplied
   * to the same typed transition boundary, so it shares the identical
   * analysis/scoring lifecycle without a second orchestration path.
   */
  async function processUserPass() {
    const bId = boardIdRef.value;
    if (!bId) return;

    const board = store.boards.find(b => b.id === bId);
    if (!board) return;

    const transition = beginReviewAction(board, { kind: 'pass' }, adapter);
    if (transition === null) return;

    await processUserTurn(bId, transition.state, transition.attempt);
  }

  /**
   * Both public action entry points use the same domain-neutral
   * review transition: capture an opaque attempt context, then apply
   * a typed action. Everything after the transition (analysis wait,
   * scoring, optional follow-through, and session advancement) has
   * one orchestration path.
   */
  async function processUserTurn(
    bId: BoardId,
    nextBoard: BoardState,
    attempt: GoReviewAttemptContext,
  ) {
    const s_0_id = attempt.startingNodeId;
    const s_0_idx = attempt.startingMoveIndex;
    const viewContext = deriveBoardAnalysisViewContext(bId);
    if (viewContext.kind !== 'ready') {
      pushSystemMessage('error', viewContext.reason);
      return;
    }
    const keys = {
      rawKey: viewContext.rawKey,
      enrichedKey: viewContext.enrichedKey,
    };

    const reviewAttemptId = store.session.reviews[bId]?.reviewAttemptId;
    if (reviewAttemptId === undefined) return;

    updateBoardState(store.activeBoardIndex, nextBoard);
    mutateReviewSession(bId, draft => {
      // The persisted row records an interrupted attempt while the engine
      // query is outstanding. ANALYZING is runtime-only.
      draft.status = 'INTERRUPTED';
      draft.userMovesCount++;
    });
    reviewRuntimeTransitions.set(bId, { status: 'ANALYZING', attemptId: reviewAttemptId });

    const s_1_id = adapter.currentNodeId(nextBoard);
    const s_1_idx = s_0_idx + 1;

    // The validated descriptor is the one authority for the query identity
    // and is also what board-scoped readers resolve from the current queue
    // card. It preserves the raw-key/palette independence invariant while
    // keeping card-recorded engine overrides in the raw bucket.
    // Single source of truth for the visits count — effectiveVisits
    // encapsulates the override-vs-default precedence. See the
    // computed's docstring for the resolution order.
    //
    // The session-ephemeral a/b LERP override (wiki wanted-feature 3,
    // ledger rows 503/504) is applied HERE — this is the ONE seam
    // where a card's specific visit count feeds analysis-query
    // construction (ADR-0012: one home for the transform, never one
    // per call site). Rejected alternative sites: inside the
    // `effectiveVisits` computed above (would also transform the
    // number `ReviewSessionPanel.vue`'s "Max visits (this card)"
    // input displays/edits, entangling the session-wide LERP with the
    // pre-existing per-card sticky override and double-applying on
    // re-edit); inside `analysisService.analyzeRange`/
    // `analysis-service.ts` generally (would also transform ponder /
    // one-shot analyze visit counts, which are not "a card's specific
    // visit count" — out of this feature's scope). Defaults
    // (a=1, b=0) make `lerpVisits` byte-identical to `effectiveVisits`
    // (regression lock; see `state/visits-lerp.ts`'s unit tests).
    // Seam for the wiki's noted future per-request-overrides feature:
    // that feature would compose as a further transform stage at this
    // same call site — no machinery for it is pre-built here.
    const visits = lerpVisits(effectiveVisits.value, visitsLerpParams.value);

    // Root→current (of `nextBoard`, whose cursor is the just-played
    // s_1): the analyzed range ends at s_1 and the engine's move list
    // must stop there. The prior `getActiveVariationPath(nextBoard)`
    // coincided with this in the common case (a fresh user move makes
    // s_1 the leaf) but would have included pre-existing forward
    // variation past s_1 when `applyGoMove` dedups into an existing
    // child — the same root→leaf-vs-root→current confusion class as
    // the match postmortem's Bug B, here latent rather than biting.
    const newPath = adapter.getPathToNode(nextBoard, s_1_id);
    // Two trailing booleans documented at the call site:
    //   forReview=true: visit count is load-bearing for grading
    //     (delta read against the card's defaultVisits), so
    //     adaptive_reevaluate's deeper-pass visit-count inflation
    //     must NOT engage on this query. Independent of whether
    //     the card carries a recorded analysis_config — legacy
    //     cards (configOverride undefined) are still review
    //     sessions and need the same protection.
    //   isRealtime=false: no `reportDuringSearchEvery` on the wire
    //     so the proxy doesn't emit during-search packets the
    //     review session never reads (waitForAnalysis filters on
    //     isDuringSearch=false; the intermediate packets just
    //     churn the ledger).
    // Capture the queryId so the post-wait cleanup can release the
    // analysis-service entry explicitly. The implicit
    // `stopBoardAnalysis`-at-the-head pattern that previously did
    // this cleanup was removed when range / ponder / replay became
    // coexistable on the same board (per
    // `docs/notes/per-board-multi-query-model-plan.md`'s
    // "Review-session audit"). All three terminal branches below
    // (success, timeout, abort) call `analysisService.stopQuery`
    // before transitioning so a leftover `activeQueries` entry can
    // never accumulate across moves, and so the timeout branch
    // actively terminates the hung query on the proxy side rather
    // than letting it consume KataGo compute indefinitely.
    const reviewQueryId = analysisService.analyzeRange(
      viewContext,
      newPath,
      s_0_idx,
      s_1_idx,
      visits,
      true,
      false,
    );

    // The wedge (adjudication: `.claude/dispatch-reports/
    // ruleset-default-wedge-fix.md`). `analyzeRange` refuses query
    // construction synchronously in a few cases (the engine
    // disconnected between the click and this call; pre-fix-1, an
    // unresolved ruleset) and returns null BEFORE any query reaches
    // the wire. The prior shape fell straight through into the
    // Promise.all wait below, keyed to `s_0_id`/`s_1_id` on a query
    // that was never issued — no packet for it can ever arrive, so
    // the wait sat wedged until KATAGO_ANALYSIS_TIMEOUT_MS elapsed,
    // at which point the timeout branch dropped the session to IDLE.
    // IDLE has no path back to the SAME attempted move: by that point
    // the board had already advanced to `nextBoard` (s_1) and
    // `userMovesCount` had already been incremented (both above), so
    // even after the refusal's cause cleared, the user's next click
    // would be scored as a DIFFERENT move against the card rather
    // than a retry of the one that was refused — a dead end (C8).
    // Recover immediately instead of waiting on a query that will
    // never settle: undo the board advance and the move-count
    // increment, and drop back to AWAITING_MOVE at s_0, so clicking
    // the SAME point again re-drives this exact `processUserMove`
    // call once conditions clear.
    if (reviewQueryId === null) {
      mutateBoard(bId, draft => { adapter.navigateTo(draft, s_0_id); });
      mutateReviewSession(bId, draft => {
        draft.userMovesCount = Math.max(0, draft.userMovesCount - 1);
        draft.status = 'AWAITING_MOVE';
      });
      clearReviewRuntimeTransition(bId, reviewAttemptId);
      pushSystemMessage('warning', i18n.global.t('review.queryRefused'));
      return;
    }

    // Set up a fresh abort controller for this wait. loadCard will
    // trigger it if the user transitions cards while we're waiting.
    // A previous controller for the same board (shouldn't exist in
    // a well-behaved state machine, but defensive) is aborted first.
    pendingAnalysisAborts.get(bId)?.abort();
    const controller = new AbortController();
    pendingAnalysisAborts.set(bId, controller);

    let s_1_packet: RawAnalysis;
    try {
      // Wait for BOTH s_0 and s_1 final raw packets from this exact
      // `reviewQueryId`. The proxy attaches
      // the per-move delta to whichever packet on the analyzed range
      // it chose — most often the s_0 packet (the position the move
      // was played FROM, since the delta_fn references `x[0]` = the
      // pre-move state). KataGo can emit the s_1 final packet before
      // s_0 under cache hits and parallel-search races; if we only
      // awaited s_1, the enrichment path-scan below would miss a delta
      // that's about to land on s_0. Promise.all rejects on the first
      // failure (timeout / abort), preserving the existing catch
      // handling. The fuzzing harness in `tests/e2e/` reproducibly
      // surfaces this race when only s_1 is awaited. Completion is scoped
      // by `reviewQueryId` plus each target `NodeId`/turn; `rawKey` remains
      // the cache identity, not a correlation token. The raw final packet is
      // the existence/settle anchor and carries `moveInfos` for the best-move
      // follow-through below; the
      // per-move delta is read from the enrichment store. Both halves are
      // recorded in the same `onAnalysisUpdate` tick, so the enrichment is
      // present once the raw final has settled.
      const waitOpts = {
        queryId: reviewQueryId,
        timeoutMs: KATAGO_ANALYSIS_TIMEOUT_MS,
        signal: controller.signal,
      };
      const [, s1] = await Promise.all([
        waitForAnalysis({ ...waitOpts, nodeId: s_0_id, turnNumber: s_0_idx }),
        waitForAnalysis({ ...waitOpts, nodeId: s_1_id, turnNumber: s_1_idx }),
      ]);
      s_1_packet = s1;
    } catch (err) {
      // Clean up our map entry only if the slot is still ours (a
      // later processUserMove or loadCard may have replaced it).
      if (pendingAnalysisAborts.get(bId) === controller) {
        pendingAnalysisAborts.delete(bId);
      }

      // Release the analysis-service entry. In the timeout branch
      // this terminates the hung query on the proxy side; in the
      // abort branch the wait was cancelled by the next
      // loadCard/endSession/closeBoard and the query is now stale.
      // `stopQuery` is idempotent on an already-released queryId
      // (defensive against the rare case where closeBoard / disconnect
      // raced the wait and already released the entry via the bulk
      // path).
      if (reviewQueryId !== null) {
        analysisService.stopQuery(reviewQueryId);
      }

      if (err instanceof AnalysisWaitError) {
        if (err.reason === 'timeout') {
          pushSystemMessage(
            'warning',
            i18n.global.t('review.kataGoTimeout', { seconds: KATAGO_ANALYSIS_TIMEOUT_MS / 1000 }),
          );
          mutateReviewSession(bId, draft => { draft.status = 'INTERRUPTED'; });
        }
        // For 'aborted': token-checked cleanup cannot erase a newer transition.
        clearReviewRuntimeTransition(bId, reviewAttemptId);
        return;
      }
      clearReviewRuntimeTransition(bId, reviewAttemptId);
      throw err; // unexpected — propagate
    }

    // Analysis is settled. Persisted state remains INTERRUPTED until scoring
    // returns the attempt to AWAITING_MOVE or completes the card.
    clearReviewRuntimeTransition(bId, reviewAttemptId);
    if (store.session.reviews[bId]?.reviewAttemptId !== reviewAttemptId) return;

    // Success path. Drop the map entry before continuing, again
    // guarded against a later replacement having overwritten us.
    if (pendingAnalysisAborts.get(bId) === controller) {
      pendingAnalysisAborts.delete(bId);
    }

    // Release the analysis-service entry on success too. Both
    // `waitForAnalysis` promises resolved on `isDuringSearch=false`
    // packets, so the proxy has finished emitting for this query;
    // the `terminate` wire packet `stopQuery` sends is a no-op on
    // the proxy side but releases the SPA-side bookkeeping
    // (`activeQueries`, `activeSubscriptions`, `restartCallbacks`,
    // `boardToQueries`, telemetry).
    if (reviewQueryId !== null) {
      analysisService.stopQuery(reviewQueryId);
    }

    // Per-move delta scoring is the named engine seam (ADR-0003:
    // "the orchestration is portable; the scoring extraction is
    // not") — `scorePerMoveDelta` in `engine/analysis/review-scoring.ts`
    // owns the per-colour indexing and the load-bearing
    // s_1-fast-path-then-path-scan lookup order. The enrichment read
    // is passed as an accessor so the engine band stays
    // services-clean: the ledger import (and the `enrichedKey`
    // binding) stays on this side of the seam.
    const scored = adapter.scoreAttempt(
      nextBoard,
      attempt,
      nodeId => ledger.getEnrichment(keys.enrichedKey, nodeId),
    );

    if (scored.kind === 'missing') {
      // Structured loud failure from the scoring seam — a missing
      // per-move delta is a wire-boundary contract failure, never a
      // default score (ADR-0002 rationale at the `missing` branch in
      // review-scoring.ts). Surface, cancel the session, and let the
      // user investigate before any score is persisted.
      pushSystemMessage(
        'warning',
        i18n.global.t('review.missingPerMoveDelta', {
          color: scored.color,
          index: scored.perColorIndex,
        }),
      );
      mutateReviewSession(bId, draft => { draft.status = 'INTERRUPTED'; });
      return;
    }

    mutateReviewSession(bId, draft => { draft.userMoveScores.push(scored.delta); });

    if (userMovesCount.value < currentCard.value!.numMoves) {
      // Same defensive moveInfos guard as use-move-suggestions.ts: the
      // wire type declares moveInfos required but the proxy can deliver
      // packets where it is absent. Skip best-move follow-through if so.
      const followThrough = adapter.bestFollowThroughAction(s_1_packet);
      if (followThrough) {
        const engineBoard = adapter.applyAction(store.boards.find(b => b.id === bId)!, followThrough);
        if (engineBoard) updateBoardState(store.activeBoardIndex, engineBoard);
      }
      mutateReviewSession(bId, draft => { draft.status = 'AWAITING_MOVE'; });
    } else {
      await finishCard();
    }
  }

  function ownsFinishedAttempt(
    bId: BoardId,
    index: number,
    cardId: ReviewCard['id'],
    attemptId: number,
  ): boolean {
    const review = store.session.reviews[bId];
    return review !== undefined
      && review.reviewAttemptId === attemptId
      && review.status === 'REVIEWED'
      && review.currentIndex === index
      && review.queue[index] === cardId;
  }

  async function finishCard() {
    const bId = boardIdRef.value;
    if (!bId) return;

    const card = currentCard.value;
    const reviewAtFinish = store.session.reviews[bId];
    if (!card || !reviewAtFinish) return;

    const index = reviewAtFinish.currentIndex;
    const attemptId = reviewAtFinish.reviewAttemptId;
    const scores = [...reviewAtFinish.userMoveScores];
    const mode = parseReviewSessionMode(reviewAtFinish.reviewMode);
    const alreadySubmitted = (reviewAtFinish.grindReviewedCardIds ?? []).includes(card.id);
    const shouldSubmitReview = mode.kind === 'standard' || !alreadySubmitted;

    mutateReviewSession(bId, draft => {
      // Persist a settled, view-only outcome. Pending is a runtime projection,
      // never a value written into the synchronised session row.
      draft.status = 'REVIEWED';
      draft.feedback = null;
      draft.persistence = {
        kind: 'failed',
        detail: 'The application stopped before the review submission outcome was confirmed.',
      };
      // Mark before the outbound request: even an ambiguous network failure
      // must not cause a primed grind attempt to submit a second Ebisu update.
      if (mode.kind === 'grind' && shouldSubmitReview
          && !draft.grindReviewedCardIds.includes(card.id)) {
        draft.grindReviewedCardIds.push(card.id);
      }
    });

    reviewRuntimeTransitions.set(bId, { status: 'FINISHED', attemptId });
    reviewRuntimePersistence.set(bId, attemptId);

    // Intermission reveal — deliberate pedagogy, maintainer-approved
    // 2026-06-10 (history-lessons audit §7.3): suggestions become
    // visible after the blind attempt. The pref owner restores the
    // user's pre-review state when the session ends.
    blindModePrefs.write('showMoveSuggestions', true);
    blindModePrefs.restoreKeys(['treeExpanded']);

    // The whole per-card attempt holds one write lease, including a
    // score-only fallback. A metadata PATCH cannot slip between a failed
    // submit and scoreReview and change gamma/num_moves for the same attempt.
    // The first/standard review returns the exact aggregate consumed by
    // Ebisu in the same response; later grind attempts remain score-only.
    const cardMutation = await withCardRecordMutation(
      card.id,
      async () => {
        const snapshot = captureCardRecordSnapshot([card.id]);
        let persistence: OperationResult<ReviewSubmission | null>;
        if (shouldSubmitReview) {
          persistence = await captureOperation(async () => {
            const submission = await backendService.submitReview(card, scores);
            updateCardReviewStateIfWorkspaceCurrent(
              snapshot,
              card.id,
              submission.reviewState,
            );
            return submission;
          });
        } else {
          persistence = { kind: 'success', value: null };
        }

        // A failed request may have outlived an identity change. Do not send
        // the score-only fallback with the new identity's credentials and
        // the prior workspace's CardId. The outer lease returns workspace-reset.
        if (!isCardRecordSnapshotCurrent(snapshot)) {
          const staleWorkspaceScore: OperationResult<ReviewFeedback> = {
            kind: 'failure',
            error: new Error('Review attempt belongs to a workspace that is no longer active.'),
          };
          return {
            persistenceResult: persistence,
            scoreResult: staleWorkspaceScore,
          };
        }

        // If the mutating request failed, use the pure endpoint as a
        // read-only fallback; never repeat an ambiguous submit on a
        // primed grind encounter. Keep it under the same lease so its
        // grading inputs cannot change between the two requests.
        const score: OperationResult<ReviewFeedback> =
          persistence.kind === 'success' && persistence.value !== null
            ? { kind: 'success', value: persistence.value.feedback }
            : await captureOperation(
                () => backendService.scoreReview(card.id, scores),
              );
        return { persistenceResult: persistence, scoreResult: score };
      },
    );
    if (cardMutation.kind === 'workspace-reset') {
      clearReviewRuntimeTransition(bId, attemptId);
      clearReviewRuntimePersistence(bId, attemptId);
      return;
    }
    const { persistenceResult, scoreResult } = cardMutation.value;

    // A user may end the session or load another card while these requests
    // are in flight. The attempt ID prevents a stale response from reviving
    // or overwriting the newer per-board review state.
    if (!ownsFinishedAttempt(bId, index, card.id, attemptId)) return;

    const errors: string[] = [];
    if (scoreResult.kind === 'failure') {
      errors.push(`score: ${errorToMessage(scoreResult.error)}`);
    }
    if (persistenceResult.kind === 'failure') {
      errors.push(`Ebisu update: ${errorToMessage(persistenceResult.error)}`);
    }

    mutateReviewSession(bId, draft => {
      if (scoreResult.kind === 'success') {
        draft.feedback = scoreResult.value;
      }

      if (mode.kind === 'grind') {
        const pending = new Set(draft.grindPendingCardIds);
        if (scoreResult.kind === 'failure'
            || scoreResult.value.visitRatio < mode.threshold) {
          pending.add(card.id);
        } else {
          pending.delete(card.id);
        }
        draft.grindPendingCardIds = [...pending];
      }

      draft.persistence = errors.length === 0
        ? { kind: 'complete' }
        : { kind: 'failed', detail: errors.join('; ') };
    });

    if (errors.length > 0) {
      pushSystemMessage(
        'error',
        i18n.global.t('review.session.reviewOperationFailed', {
          detail: errors.join('; '),
        }),
      );
    }

    clearReviewRuntimePersistence(bId, attemptId);

    const current = store.session.reviews[bId];
    if (current?.reviewAttemptId === attemptId && current.startingNodeId) {
      const startId = current.startingNodeId;
      mutateBoard(bId, draft => adapter.navigateTo(draft, startId));
    }
  }

  function nextCard(): void {
    const bId = boardIdRef.value;
    if (!bId) return;
    if (persistence.value.kind === 'pending' || state.value === 'LOADING') return;
    if (reviewData.value?.loadFailure) return;

    const mode = reviewMode.value;
    const activeCard = currentCard.value;
    const attemptWasFinished = state.value === 'FINISHED' || state.value === 'REVIEWED';
    if (mode.kind === 'grind' && activeCard && !attemptWasFinished) {
      // Skipping is not threshold success. Preserve the card for the next
      // round even when the user leaves before completing this attempt.
      mutateReviewSession(bId, draft => {
        const pending = new Set(draft.grindPendingCardIds);
        pending.add(activeCard.id);
        draft.grindPendingCardIds = [...pending];
      });
    }

    if (currentIndex.value + 1 < queue.value.length) {
      goForward();
      return;
    }

    const review = store.session.reviews[bId];
    const pendingIds = new Set(review?.grindPendingCardIds ?? []);
    if (mode.kind === 'grind' && pendingIds.size > 0 && review) {
      const nextQueue = review.queue.filter(cardId => pendingIds.has(cardId));
      const foundIds = new Set(nextQueue);
      const missingIds = [...pendingIds].filter(cardId => !foundIds.has(cardId));
      if (missingIds.length > 0) {
        pushSystemMessage(
          'error',
          `Grind queue invariant violated: pending card id(s) no longer exist in the queue: ${missingIds.join(', ')}.`,
        );
        return;
      }

      // Each round is a fresh attempt over only the cards that failed the
      // previous round. Drop retained board snapshots so the next round
      // cannot restore a primed attempt instead of loading a clean card.
      visitSnapshots.delete(bId);
      mutateReviewSession(bId, draft => {
        draft.queue = fisherYatesShuffle(nextQueue);
        draft.currentIndex = -1;
        draft.startingNodeId = null;
        draft.status = 'IDLE';
        draft.userMovesCount = 0;
        draft.userMoveScores = [];
        draft.visitsOverride = null;
        draft.feedback = null;
        draft.persistence = { kind: 'idle' };
        draft.visitedQueueIndices = [];
        draft.loadFailure = null;
        draft.grindPendingCardIds = [];
        draft.grindRound += 1;
      });
      void loadCard(0);
      return;
    }

    endSession();
  }

  /**
   * True when a lower queue slot exists to navigate back to.
   * Convenience for the UI (`ReviewSessionPanel`'s back button
   * `:disabled` binding) so the index arithmetic lives in one place.
   */
  const canGoBack = computed(() => {
    const targetIndex = currentIndex.value - 1;
    const boardId = boardIdRef.value;
    return persistence.value.kind !== 'pending'
      && state.value !== 'LOADING'
      && targetIndex >= 0
      && (boardId !== null && snapshotsFor(boardId).has(targetIndex)
        || !(reviewData.value?.visitedQueueIndices ?? []).includes(targetIndex));
  });

  /**
   * True when a higher queue slot exists to navigate forward to
   * (whether previously visited or not — `goForward` falls through to
   * a fresh `loadCard` for an unvisited slot, same as `nextCard`).
   */
  const canGoForward = computed(() => {
    const targetIndex = currentIndex.value + 1;
    const boardId = boardIdRef.value;
    return persistence.value.kind !== 'pending'
      && state.value !== 'LOADING'
      && currentIndex.value >= 0
      && targetIndex < queue.value.length
      && (boardId !== null && snapshotsFor(boardId).has(targetIndex)
        || !(reviewData.value?.visitedQueueIndices ?? []).includes(targetIndex));
  });

  /**
   * Navigate to the previous queue slot, restoring its retained
   * per-visit snapshot when one exists (design doc §2a's programmatic
   * interface). Snapshots the OUTGOING slot first — same pre-
   * transition abort as `loadCard` performs, since a mid-ANALYZING
   * outgoing slot isn't snapshottable (see `captureSlot`).
   *
   * Returns false (no-op) when already at the first slot or no board
   * is active. The "no snapshot for the target" branch is a defensive
   * fallback only: every index below `currentIndex` should already
   * carry one from `loadCard`'s own capture-at-entry.
   */
  function goBack(): boolean {
    const bId = boardIdRef.value;
    if (!bId || persistence.value.kind === 'pending' || state.value === 'LOADING') return false;
    const idx = currentIndex.value;
    if (idx <= 0) return false;
    const targetIndex = idx - 1;

    pendingAnalysisAborts.get(bId)?.abort();
    pendingAnalysisAborts.delete(bId);
    captureSlot(bId, idx, state.value);

    const snap = snapshotsFor(bId).get(targetIndex);
    if (snap) {
      restoreSlot(bId, targetIndex, snap);
    } else if (!(store.session.reviews[bId]?.visitedQueueIndices ?? []).includes(targetIndex)) {
      void loadCard(targetIndex);
    } else {
      return false;
    }
    return true;
  }

  /**
   * Navigate to the next queue slot — restoring a retained snapshot
   * when the slot was already visited this session, or falling
   * through to a fresh `loadCard` when it wasn't (the same shape
   * `nextCard` already uses for the never-visited case). See `goBack`
   * for the shared pre-transition abort/capture shape.
   */
  function goForward(): boolean {
    const bId = boardIdRef.value;
    if (!bId || persistence.value.kind === 'pending' || state.value === 'LOADING') return false;
    const idx = currentIndex.value;
    if (idx < 0 || idx + 1 >= queue.value.length) return false;
    const targetIndex = idx + 1;

    pendingAnalysisAborts.get(bId)?.abort();
    pendingAnalysisAborts.delete(bId);
    captureSlot(bId, idx, state.value);

    const snap = snapshotsFor(bId).get(targetIndex);
    if (snap) {
      restoreSlot(bId, targetIndex, snap);
    } else if (!(store.session.reviews[bId]?.visitedQueueIndices ?? []).includes(targetIndex)) {
      void loadCard(targetIndex);
    } else {
      return false;
    }
    return true;
  }

  /**
   * Navigate directly to an arbitrary queue slot — the general form
   * `goBack`/`goForward` specialise (design doc §2a's declared
   * interface). Not currently wired to any UI affordance; kept for
   * interface completeness and as the natural hook for a future
   * clickable card-counter or queue list.
   */
  function jumpTo(index: number): boolean {
    const bId = boardIdRef.value;
    if (!bId || persistence.value.kind === 'pending' || state.value === 'LOADING') return false;
    if (index < 0 || index >= queue.value.length) return false;
    const idx = currentIndex.value;
    if (index === idx) return true;

    pendingAnalysisAborts.get(bId)?.abort();
    pendingAnalysisAborts.delete(bId);
    captureSlot(bId, idx, state.value);

    const snap = snapshotsFor(bId).get(index);
    if (snap) {
      restoreSlot(bId, index, snap);
    } else if (!(store.session.reviews[bId]?.visitedQueueIndices ?? []).includes(index)) {
      void loadCard(index);
    } else {
      return false;
    }
    return true;
  }

  /**
   * Discard the restored (REVIEWED) snapshot for the current slot and
   * re-enter it fresh via `loadCard` — a genuine second attempt,
   * graded once like any first attempt. This is the ONLY path back
   * into a gradeable state from REVIEWED (design doc §3's second
   * load-bearing property): `useBoardMoveRouting` refuses board
   * mutation outright while REVIEWED, so without this explicit action
   * a restored FINISHED snapshot has no way back to `finishCard` —
   * which is what makes `submitReview`'s missing idempotency guard
   * (design doc §1d) structurally unreachable twice for the same
   * attempt.
   *
   * No-op outside REVIEWED (defensive — the UI only shows Retry in
   * that state). The caller (ReviewSessionPanel) is responsible for
   * confirming the re-grade with the user before invoking this, per
   * the codebase's `window.confirm` destructive-action convention.
   */
  function retryCard(): void {
    const bId = boardIdRef.value;
    if (!bId) return;
    if (state.value !== 'REVIEWED') return;
    const idx = currentIndex.value;
    snapshotsFor(bId).delete(idx);
    void loadCard(idx, { allowPreviouslyVisited: true });
  }

  /**
   * Stop the current review session and reset the per-board state
   * to a clean IDLE shape (empty queue, no current card, scores
   * cleared). Aborts any in-flight analysis-wait so the 30s
   * timeout can't fire later and resurrect the just-cleared row
   * via mutateReviewSession's lazy-init path.
   *
   * Used by:
   *   - The "End Session" button in `ReviewSessionPanel.vue`
   *     (visible during all non-IDLE states).
   *   - `nextCard()` past the end of the queue, replacing the
   *     prior IDLE-only-status + alert behaviour.
   *
   * Per-card review scores are submitted via `submitReview` at
   * each `finishCard` call, so ending mid-session loses only the
   * current card's in-flight scores (the moves the user has made
   * but hasn't yet completed the card on). Cards already finished
   * during the session are not affected.
   *
   * Safe to call at any time; idempotent on an already-IDLE board.
   */
  function endSession() {
    const bId = boardIdRef.value;
    if (!bId) return;

    // Cancel any in-flight analysis-wait for this board. The wait
    // promise rejects with AnalysisWaitError('aborted') which
    // processUserMove's catch silent-returns on. Same shape as
    // loadCard's pre-transition cleanup.
    pendingAnalysisAborts.get(bId)?.abort();
    pendingAnalysisAborts.delete(bId);
    clearReviewRuntimeTransition(bId);
    clearReviewRuntimePersistence(bId);

    // Deck-repeat arc: a session ending drops its retained per-visit
    // snapshots (design doc "Memory growth / ownership call" — bounded
    // by deck length within a session, not unbounded across sessions).
    // The board-close / workspace-reset teardown handlers registered
    // above cover the other two exits (tab closed, identity flip); this
    // is the third — a normal session end while the board stays open.
    visitSnapshots.delete(bId);

    // NN-cache-context (ratified feature): session end detaches —
    // dump {what:'both'} then detach WITHOUT discarding (distinct from
    // the user's explicit-uncheck discard). Fire-and-forget, same
    // disposition as the rest of this synchronous teardown; a refusal
    // surfaces its own system message from the driver.
    void endNncacheSession();

    // The status→IDLE write below is also the blind-mode release:
    // the pref owner's exit watcher fires on it synchronously
    // (blind-mode-prefs.ts) and every key the session flipped
    // (loadCard's blind writes, finishCard's reveal) returns to the
    // user's pre-review value — these are persisted prefs, so the
    // old unconditional force-true clobbered an off preference and
    // the clobber survived reloads (history-lessons audit §3.7
    // leg (ii)). A manual mid-review toggle updated the snapshot, so
    // the restore lands on the user's latest choice.
    mutateReviewSession(bId, draft => {
      draft.status = 'IDLE';
      draft.queue = [];
      draft.currentIndex = -1;
      draft.startingNodeId = null;
      draft.userMovesCount = 0;
      draft.userMoveScores = [];
      draft.visitsOverride = null;
      draft.reviewMode = STANDARD_REVIEW_MODE;
      draft.feedback = null;
      draft.persistence = { kind: 'idle' };
      draft.visitedQueueIndices = [];
      draft.loadFailure = null;
      draft.grindReviewedCardIds = [];
      draft.grindPendingCardIds = [];
      draft.grindRound = 1;
      draft.reviewAttemptId = 0;
    });
  }

  /**
   * Navigate to the position the user faced when making the k-th move
   * (1-indexed) of the current card. The domain adapter owns how a
   * review move maps onto its structural path.
   */
  function navigateToMoveIndex(moveIndex: number): void {
    const bId = boardIdRef.value;
    if (!bId) return;
    const startId = reviewData.value?.startingNodeId;
    if (!startId) return;
    const board = store.boards.find(candidate => candidate.id === bId);
    if (!board) return;

    const targetNodeId = adapter.positionBeforeMove(board, startId, moveIndex);
    if (targetNodeId === null) return;
    mutateBoard(bId, draft => adapter.navigateTo(draft, targetNodeId));
  }

  function rewindToStart() {
    const bId = boardIdRef.value;
    const startId = reviewData.value?.startingNodeId;
    if (bId && startId) {
      mutateBoard(bId, draft => {
        adapter.navigateTo(draft, startId);
      });
    }
  }

  return {
    state,
    queue,
    currentCard,
    reviewMode,
    feedback,
    persistence,
    grindRound,
    willStartGrindRound,
    currentIndex,
    startingNodeId,
    startSession,
    nextCard,
    goBack,
    goForward,
    jumpTo,
    retryCard,
    retryCurrentCardHydration,
    resumeInitialCardLoad,
    loadFailure,
    retryFailedCardLoad,
    skipFailedCard,
    canGoBack,
    canGoForward,
    rewindToStart,
    navigateToMoveIndex,
    processUserMove,
    processUserPass,
    userMovesCount,
    userMoveScores,
    effectiveVisits,
    setVisitsOverride,
    endSession,
  };
}
