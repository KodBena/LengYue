/**
 * src/composables/cards/useCardTreeData.ts
 *
 * Per-board projection over the card-tree exploration state held in
 * `board-card-trees.ts`. Forests and CardId membership are per-board;
 * card values come from the workspace-scoped canonical owner in
 * `state/card-records.ts`.
 *
 * Two consumption-mode entry points — `loadBrowse` (single tree, no
 * active set; the Roots-tab UX) and `runPipeline` (deck pipeline →
 * resolve roots → fetch trees; the Decks-tab UX) — mirror the two
 * spec consumption modes. `runPipeline` returns the matched cards
 * so its caller can hand them to `useReviewSession.startSession`
 * without a second backend round-trip. It publishes records through the
 * canonical owner and stores only identities in the board's slot.
 * Lazy `requestCard` uses the shared canonical hydration boundary.
 *
 * Effects: yes — calls `backendService` over the network. The
 * composable itself is a thin projection; effects mutate the
 * board's slot in `board-card-trees.ts`. Switching the input ref
 * to a different `BoardId` swaps the projected content atomically.
 *
 * License: Public Domain (The Unlicense)
 */

import { errorToMessage } from '../../lib/error-message';
import { computed, type ComputedRef, type Ref } from 'vue';
import type {
  BoardId,
  CardId,
  CardLineageNode,
  CardLineageTree,
  CardPublicId,
  CardSet,
  ForestStat,
  ResolveRootsResult,
  ReviewCard,
  RootGroup,
  CardTreeExpandKey,
} from '../../types';
import { CardTreeOverflowError } from '../../types';
import { backendService } from '../../services/backend-service';
import {
  store,
  pushSystemMessage,
  toggleCardTreeManualExpand,
  setCardTreeManualExpand,
} from '../../store';
import { i18n } from '../../i18n';
import { substitute } from '../../lib/dsl-harness';
import {
  getOrCreateBoardCardTree,
  getBoardCardTree,
} from './board-card-trees';
import { cardExpandKeyFor, bucketIdFor } from './useCardTreeProjection';
import {
  captureCardRecordSnapshot,
  getCardRecord,
  getCardRecords,
  publishFetchedCard,
} from '../../state/card-records';
import { recordKnownPosition } from '../../state/known-positions';
import { hydrateCardRecord, hydrateCardRecords } from './card-record-hydration';

export interface CardTreeData {
  // Render inputs for `CardTreeWidget`. These are computeds projecting
  // the active board's slot; they swap atomically when boardIdRef
  // changes.
  forest: ComputedRef<CardLineageTree[]>;
  activeSet: ComputedRef<ReadonlySet<CardId>>;
  cards: ComputedRef<ReadonlyMap<CardId, ReviewCard>>;
  // Browse-leak-fix (ledger rows 417/423): keyed by CardPublicId (the
  // root's public_id), not the raw CardId this Map used to key on.
  forestStats: ComputedRef<ReadonlyMap<CardPublicId, ForestStat>>;
  // Lifecycle flags.
  isLoading: ComputedRef<boolean>;
  error: ComputedRef<string | null>;
  // Consumption-mode entry points and a hydration callback. Each
  // operates on the active board's slot at call time.
  loadBrowse: (rootCardId: CardPublicId) => Promise<void>;
  // Multi-root browse mode — fetches each root's lineage tree in
  // parallel and combines them into the slot's forest. Used by the
  // Forest Directory navigator's game-node selection path (see
  // `MULTI_ROOT_DISPLAY_CAP` for the caller-side cap policy). No
  // active set / hydrated cards (browse semantics, not pipeline);
  // per-root fetch failures surface via `pushSystemMessage` per
  // ADR-0002, mirroring `populateSlotFromMatched`'s pattern.
  loadBrowseForest: (rootCardIds: CardPublicId[]) => Promise<void>;
  // Clear the slot's browse state (forest, error, isLoading) without
  // a fetch. Called when the navigator's selection is null — drops
  // the right pane to its empty state cleanly.
  clearBrowse: () => void;
  runPipeline: (
    deck: CardSet,
    contextIds: number[],
    hyperparameterValues?: Record<string, number | string>,
    gameSourceOrdinals?: number[],
  ) => Promise<ReviewCard[]>;
  setForestStats: (stats: ForestStat[]) => void;
  requestCard: (cardId: CardId) => Promise<void>;
  // Reactive read of the active board's persisted manual-expand
  // state. Source-of-truth lives at `store.session.ui.cardTreeNav`
  // (schema-version 45); this computed projects the persisted
  // array into a `ReadonlySet<string>` to satisfy the
  // `useCardTreeProjection` contract. Swaps atomically when
  // `boardIdRef` changes — board-tab switch reveals each board's
  // own exploration state.
  manualExpand: ComputedRef<ReadonlySet<CardTreeExpandKey>>;
  // Toggle a manual-expand key (stub-click or bucket-click) on the
  // active board's slot. Persists through SyncService; the widget's
  // reactive read of `manualExpand` re-fires. No-op when
  // `boardIdRef.value` is null.
  toggleManualExpand: (key: CardTreeExpandKey) => void;
  // Clear every manual-expand key that belongs to the given tree
  // in the active board's slot. Walks the underlying forest's
  // `CardLineageNode` structure to enumerate the candidate keys
  // (`String(cardId)` and `bucket:${cardId}` for every card under
  // the tree's root) and filters the persisted array. Other trees'
  // entries under the same board are preserved. No-op when the
  // board's slot is missing or the tree isn't currently in the
  // forest.
  clearManualExpandForTree: (rootCardId: CardPublicId) => void;
  // Re-hydrate the forest from a persisted CardId queue without re-running
  // the deck pipeline. Card records are fetched through the shared
  // revision-fenced hydration boundary so this path and App's root review
  // lifecycle cannot race duplicate GETs or overwrite newer metadata.
  seedFromQueue: (queue: readonly CardId[]) => Promise<void>;
}

const EMPTY_FOREST: CardLineageTree[] = [];
const EMPTY_ACTIVE_SET: ReadonlySet<CardId> = new Set();
const EMPTY_CARDS: ReadonlyMap<CardId, ReviewCard> = new Map();
const EMPTY_FOREST_STATS: ReadonlyMap<CardPublicId, ForestStat> = new Map();
const EMPTY_MANUAL_EXPAND: ReadonlySet<CardTreeExpandKey> = new Set();

function sameCardQueue(left: readonly CardId[], right: readonly CardId[]): boolean {
  return left.length === right.length && left.every((cardId, index) => cardId === right[index]);
}

function isReviewQueueCurrent(boardId: BoardId, expected: readonly CardId[]): boolean {
  const current = store.session.reviews[boardId]?.queue;
  return current !== undefined && sameCardQueue(current, expected);
}

export function useCardTreeData(boardIdRef: Ref<BoardId | null>): CardTreeData {

  const forest = computed<CardLineageTree[]>(() => {
    const id = boardIdRef.value;
    return id ? (getBoardCardTree(id)?.forest ?? EMPTY_FOREST) : EMPTY_FOREST;
  });
  const activeSet = computed<ReadonlySet<CardId>>(() => {
    const id = boardIdRef.value;
    return id ? (getBoardCardTree(id)?.activeSet ?? EMPTY_ACTIVE_SET) : EMPTY_ACTIVE_SET;
  });
  const cards = computed<ReadonlyMap<CardId, ReviewCard>>(() => {
    const id = boardIdRef.value;
    const slot = id ? getBoardCardTree(id) : null;
    return slot ? getCardRecords(slot.cardIds) : EMPTY_CARDS;
  });
  const forestStats = computed<ReadonlyMap<CardPublicId, ForestStat>>(() => {
    const id = boardIdRef.value;
    return id ? (getBoardCardTree(id)?.forestStats ?? EMPTY_FOREST_STATS) : EMPTY_FOREST_STATS;
  });
  const isLoading = computed<boolean>(() => {
    const id = boardIdRef.value;
    return id ? (getBoardCardTree(id)?.isLoading ?? false) : false;
  });
  const error = computed<string | null>(() => {
    const id = boardIdRef.value;
    return id ? (getBoardCardTree(id)?.error ?? null) : null;
  });

  // Persisted manual-expand state for the active board. Reads
  // `store.session.ui.cardTreeNav[id]` (schema-version 45) and
  // projects the stored array into a Set for the projection. New
  // Set instance per dependency change is fine — the projection
  // composable's `computed` re-fires on `manualExpand.value`'s
  // identity change, and the Set's contents are derived from a
  // stable array.
  const manualExpand = computed<ReadonlySet<CardTreeExpandKey>>(() => {
    const id = boardIdRef.value;
    if (!id) return EMPTY_MANUAL_EXPAND;
    const slot = store.session.ui.cardTreeNav[id];
    return slot ? new Set(slot.manuallyExpanded) : EMPTY_MANUAL_EXPAND;
  });

  function toggleManualExpand(key: CardTreeExpandKey): void {
    const id = boardIdRef.value;
    if (!id) return;
    toggleCardTreeManualExpand(id, key);
  }

  function clearManualExpandForTree(rootCardId: CardPublicId): void {
    const id = boardIdRef.value;
    if (!id) return;
    const slot = getBoardCardTree(id);
    if (!slot) return;
    const tree = slot.forest.find(t => t.rootCardPublicId === rootCardId);
    if (!tree) return;
    // Build the set of keys this tree could contribute to the
    // persisted manual-expand array. The projection's two key
    // shapes (see `useCardTreeProjection`: `cardExpandKeyFor` and
    // `bucketIdFor`) are `String(cardId)` for stub-expanded card
    // nodes and `bucket:${parentCardId}` for cold-leaf bucket
    // expansion under that node — both forms cover every card in
    // the tree, so walking the tree once collects every key the
    // tree could contribute. Iterative walk (explicit stack)
    // rather than recursion so deep trees don't risk a stack
    // overflow on the largest forests.
    const treeKeys = new Set<CardTreeExpandKey>();
    const stack: CardLineageNode[] = [tree.tree];
    while (stack.length > 0) {
      const node = stack.pop()!;
      // Use the canonical factories rather than re-spelling the two key
      // shapes inline, so this set can't drift from `useCardTreeProjection`.
      treeKeys.add(cardExpandKeyFor(node.id));
      treeKeys.add(bucketIdFor(node.id));
      for (const c of node.children) stack.push(c);
    }
    const cur = store.session.ui.cardTreeNav[id];
    if (!cur || cur.manuallyExpanded.length === 0) return;
    const next = cur.manuallyExpanded.filter(k => !treeKeys.has(k));
    if (next.length === cur.manuallyExpanded.length) return;
    setCardTreeManualExpand(id, next);
  }

  function reset(boardId: BoardId): void {
    const slot = getOrCreateBoardCardTree(boardId);
    slot.forest = [];
    slot.activeSet = new Set();
    slot.cardIds = new Set();
    slot.error = null;
    // Drop ownership — an empty slot is owned by no producer. Each producer
    // re-stamps `source` when it repopulates (see `BoardCardTreeState.source`).
    slot.source = null;
    // Manual-expand state is deliberately NOT cleared here. Its
    // keys are CardId-based and stable across forest reloads: if
    // the new forest contains the same cards, the entries remain
    // meaningful and the user's exploration is restored; if some
    // cards are gone, the orphaned entries are harmless dead
    // weight (the projection simply doesn't match them). Clearing
    // would re-introduce the bug the persistence work was meant
    // to fix — `useForestBrowsePolicy`'s `immediate: true` watch
    // fires `loadBrowse` on every mount of ForestDirectory,
    // including the post-hydrate mount that restored the entries
    // in the first place. The user-facing escape hatch for
    // accumulated entries is the per-tree "Collapse all" button
    // on CardTreeWidget (`clearManualExpandForTree`).
  }

  function setForestStats(stats: ForestStat[]): void {
    const id = boardIdRef.value;
    if (!id) return;
    const slot = getOrCreateBoardCardTree(id);
    const m = new Map<CardPublicId, ForestStat>();
    for (const s of stats) m.set(s.rootCardPublicId, s);
    slot.forestStats = m;
  }

  async function loadBrowse(rootCardId: CardPublicId): Promise<void> {
    const id = boardIdRef.value;
    if (!id) return;
    const slot = getOrCreateBoardCardTree(id);
    slot.isLoading = true;
    reset(id);
    // Take browse ownership — see `BoardCardTreeState.source`. The slot now
    // holds navigator-selection content, which `clearBrowse` may clear.
    getOrCreateBoardCardTree(id).source = 'browse';
    try {
      const tree = await backendService.fetchTreeByRoot(rootCardId);
      // Re-resolve the slot (boardIdRef may have changed mid-fetch;
      // we always write into the slot the call started against).
      const target = getOrCreateBoardCardTree(id);
      target.forest = [tree];
    } catch (err) {
      const target = getOrCreateBoardCardTree(id);
      target.error = formatError(err);
    } finally {
      const target = getOrCreateBoardCardTree(id);
      target.isLoading = false;
    }
  }

  async function loadBrowseForest(rootCardIds: CardPublicId[]): Promise<void> {
    const id = boardIdRef.value;
    if (!id) return;
    const slot = getOrCreateBoardCardTree(id);
    slot.isLoading = true;
    reset(id);
    // Take browse ownership — see `BoardCardTreeState.source`.
    getOrCreateBoardCardTree(id).source = 'browse';
    try {
      // Same per-root failure-aggregation pattern as
      // populateSlotFromMatched — a 422 CardTreeOverflowError on
      // one root shouldn't blank the whole forest.
      const failed: { rootCardId: string; reason: string }[] = [];
      const trees = await Promise.all(
        rootCardIds.map(rcid =>
          backendService
            .fetchTreeByRoot(rcid)
            .catch(treeErr => {
              console.error('[useCardTreeData] tree-by-root failed for', rcid, treeErr);
              failed.push({
                // CardPublicId is already a string brand — no brand-strip
                // hop needed here (unlike the pre-browse-leak-fix CardId
                // erosion this comment used to document).
                rootCardId: rcid as unknown as string,
                reason: errorToMessage(treeErr),
              });
              return null;
            }),
        ),
      );
      const target = getOrCreateBoardCardTree(id);
      target.forest = trees.filter((t): t is CardLineageTree => t !== null);
      if (failed.length > 0) {
        const head = failed.slice(0, 3).map(f => `#${f.rootCardId}`).join(', ');
        const tail = failed.length > 3 ? i18n.global.t('lineage.failedTail', { n: failed.length - 3 }) : '';
        pushSystemMessage(
          'warning',
          i18n.global.t('lineage.fetchFailedBrowse', {
            count: failed.length,
            head,
            tail,
            reason: failed[0].reason,
          }),
        );
      }
    } catch (err) {
      const target = getOrCreateBoardCardTree(id);
      target.error = formatError(err);
    } finally {
      const target = getOrCreateBoardCardTree(id);
      target.isLoading = false;
    }
  }

  function clearBrowse(): void {
    const id = boardIdRef.value;
    if (!id) return;
    // Only browse-loaded content is browse-cleared. A slot a deck-pipeline or
    // review owns ('matched') must survive a null/absent navigator selection —
    // clearing it on every ForestDirectory remount is the
    // card-metadata-during-review / pipeline-preview-vanishes bug (the slot has
    // three producers and this is the one clearer). See
    // `frontend/docs/notes/board-scope.md`.
    const slot = getBoardCardTree(id);
    if (!slot || slot.source !== 'browse') return;
    reset(id);
  }

  /**
   * Runs the deck pipeline against `contextIds` and populates the
   * board's slot with the resulting forest, active set, and CardId
   * membership. Canonical card records are published once through
   * `state/card-records.ts`. Returns the matched ReviewCard[] so the caller
   * can hand them directly to `useReviewSession.startSession` without a
   * second round-trip — the cards-tab-merge arc collapses two backend calls
   * (pipeline + start-session) to one.
   *
   * `hyperparameterValues` resolves any `{ $param: name }` holes the
   * deck's pipeline carries (per the harness scaffolded in schema-
   * version 33). The caller is responsible for collecting them from
   * the user before calling — typically via the prompt modal. An
   * empty record is fine when the deck has no holes; an unresolved
   * hole throws `UnboundHoleError` via `substitute()` and surfaces
   * through the slot's `error`. The throw is the loud-failure
   * surface ADR-0002 calls for; silent skip would let a holey deck
   * reach the backend with `{ $param: ... }` literals.
   *
   * Returns `[]` if the pipeline produces no matches; the slot's
   * `error` is also set in that case so the UI can surface it.
   */
  async function runPipeline(
    deck: CardSet,
    contextIds: number[],
    hyperparameterValues: Record<string, number | string> = {},
    gameSourceOrdinals: number[] = [],
  ): Promise<ReviewCard[]> {
    const id = boardIdRef.value;
    if (!id) return [];
    const slot = getOrCreateBoardCardTree(id);
    slot.isLoading = true;
    reset(id);
    const snapshot = captureCardRecordSnapshot();
    try {
      const resolved = substitute(deck.pipeline, hyperparameterValues);
      // macro-public-id-tokens: gameSourceOrdinals threads through
      // unresolved — the backend resolves each ordinal to its
      // game_source's root card ids server-side, within tenancy.
      const matched: ReviewCard[] = await backendService.queryForest(
        contextIds, resolved, gameSourceOrdinals,
      );
      if (matched.length === 0) {
        const target = getBoardCardTree(id);
        if (target === slot) target.error = 'Pipeline returned no cards.';
        return [];
      }
      const canonical = matched.map(card => {
        const publication = publishFetchedCard(snapshot, card);
        if (publication.kind === 'workspace-reset') {
          throw new Error('Discarded deck result because the workspace changed while the pipeline was in flight.');
        }
        recordKnownPosition(snapshot.workspaceGeneration, publication.card.contentHash, publication.card.id);
        return publication.card;
      });
      await populateSlotFromMatched(id, canonical.map(card => card.id));
      return canonical;
    } catch (err) {
      const target = getBoardCardTree(id);
      if (target === slot) target.error = formatError(err);
      return [];
    } finally {
      const target = getBoardCardTree(id);
      if (target === slot) target.isLoading = false;
    }
  }

  /**
   * Re-hydrate the slot's forest from a persisted CardId queue, without
   * re-running the deck pipeline. Canonical records are hydrated through
   * the shared effect boundary; this function then fetches the forest
   * structure. The two payloads have separate lifetimes: the canonical
   * record owner is shared by all boards, while this slot retains only IDs.
   *
   * Idempotent for a populated forest. If the queue changes while an older
   * seed is pending, the older forest commit is refused and the latest queue
   * is seeded after the in-flight slot operation settles.
   */
  async function seedFromQueue(queue: readonly CardId[]): Promise<void> {
    const id = boardIdRef.value;
    if (!id || queue.length === 0) return;
    const existingSlot = getBoardCardTree(id);
    if (existingSlot && existingSlot.forest.length > 0) return;
    if (existingSlot && existingSlot.isLoading) return;
    const slot = getOrCreateBoardCardTree(id);
    slot.isLoading = true;
    slot.error = null;
    try {
      const hydration = await hydrateCardRecords(queue);
      if (hydration.kind === 'workspace-reset') return;
      if (!isReviewQueueCurrent(id, queue)) return;
      if (hydration.kind === 'failed') {
        throw new Error(
          `Unable to hydrate review card record(s): ${hydration.failures.map(({ cardId, error }) =>
            `#${cardId}: ${errorToMessage(error)}`,
          ).join('; ')}`,
        );
      }

      const absent = queue.filter(cardId => getCardRecord(cardId) === null);
      if (absent.length > 0) {
        throw new Error(`Review queue hydration left card record(s) missing: ${absent.join(', ')}.`);
      }
      await populateSlotFromMatched(id, queue, () => isReviewQueueCurrent(id, queue));
    } catch (err) {
      const target = getBoardCardTree(id);
      if (target === slot) target.error = formatError(err);
    } finally {
      const target = getBoardCardTree(id);
      if (target === slot) {
        target.isLoading = false;
        const latestQueue = store.session.reviews[id]?.queue ?? [];
        if (
          boardIdRef.value === id
          && latestQueue.length > 0
          && !sameCardQueue(latestQueue, queue)
        ) {
          void seedFromQueue(latestQueue);
        }
      }
    }
  }

  /**
   * Shared between `runPipeline` and `seedFromQueue`: given a
   * pre-fetched matched-card list, resolve roots, fetch trees, and
   * write into the slot. Per-root tree-fetch failures (typically a
   * 422 `CardTreeOverflowError` for trees exceeding the backend's
   * max-nodes cap) are surfaced via `pushSystemMessage` per
   * ADR-0002 — without it, the failures are silently dropped and
   * the user sees fewer trees than the active set's count would
   * suggest, with no diagnostic to explain why. Long-standing
   * pre-existing behaviour; this function makes the failure mode
   * audible.
   */
  async function populateSlotFromMatched(
    id: BoardId,
    matchedIds: readonly CardId[],
    isStillRelevant: () => boolean = () => true,
  ): Promise<void> {
    const slotAtStart = getBoardCardTree(id);
    if (!slotAtStart) return;
    const grouped: ResolveRootsResult = await backendService.resolveRoots([...matchedIds]);
    if (grouped.unmatchedCardIds.length > 0) {
      console.warn(
        '[useCardTreeData] resolve-roots reported unmatched ids:',
        grouped.unmatchedCardIds,
      );
    }
    const failed: { rootCardId: string; reason: string }[] = [];
    const trees = await Promise.all(
      grouped.roots.map((g: RootGroup) =>
        backendService
          .fetchTreeByRoot(g.rootCardPublicId)
          .catch(treeErr => {
            // Per ADR-0002, surface the per-root failure to the user.
            // Aggregating across failures (rather than one toast per
            // root) keeps the system-log noise bounded for the
            // common "deck spans many trees of which N are too large"
            // case.
            console.error(
              '[useCardTreeData] tree-by-root failed for',
              g.rootCardPublicId,
              treeErr,
            );
            failed.push({
              // CardPublicId is already a string brand.
              rootCardId: g.rootCardPublicId as unknown as string,
              reason: errorToMessage(treeErr),
            });
            return null;
          }),
      ),
    );
    const target = getBoardCardTree(id);
    if (target !== slotAtStart || !isStillRelevant()) return;
    target.forest = trees.filter((t): t is CardLineageTree => t !== null);
    target.activeSet = new Set(matchedIds);
    target.cardIds = new Set(matchedIds);
    // Pipeline / review content — NOT browse-clearable. This seam serves both
    // runPipeline and seedFromQueue, so a single 'matched' stamp covers the
    // review and pipeline-preview cases. See `BoardCardTreeState.source`.
    target.source = 'matched';
    if (failed.length > 0) {
      const head = failed.slice(0, 3).map(f => `#${f.rootCardId}`).join(', ');
      const tail = failed.length > 3 ? i18n.global.t('lineage.failedTail', { n: failed.length - 3 }) : '';
      pushSystemMessage(
        'warning',
        i18n.global.t('lineage.fetchFailedDeck', {
          count: failed.length,
          head,
          tail,
          reason: failed[0].reason,
        }),
      );
    }
  }

  async function requestCard(cardId: CardId): Promise<void> {
    const id = boardIdRef.value;
    if (!id) return;
    const slot = getOrCreateBoardCardTree(id);
    if (slot.cardIds.has(cardId)) return;
    try {
      const hydration = await hydrateCardRecord(cardId);
      if (hydration.kind === 'workspace-reset') return;
      const target = getBoardCardTree(id);
      if (target === slot) target.cardIds = new Set([...target.cardIds, cardId]);
    } catch (err) {
      console.error('[useCardTreeData] fetchCard failed for', cardId, err);
    }
  }

  return {
    forest,
    activeSet,
    cards,
    forestStats,
    isLoading,
    error,
    loadBrowse,
    loadBrowseForest,
    clearBrowse,
    runPipeline,
    setForestStats,
    requestCard,
    seedFromQueue,
    manualExpand,
    toggleManualExpand,
    clearManualExpandForTree,
  };
}

function formatError(err: unknown): string {
  if (err instanceof CardTreeOverflowError) {
    return `Tree exceeds the size cap (${err.actualSize} > ${err.maxNodes}). Narrow the query.`;
  }
  return errorToMessage(err);
}
