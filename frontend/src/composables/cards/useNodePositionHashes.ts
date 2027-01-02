/**
 * src/composables/cards/useNodePositionHashes.ts
 *
 * Fill orchestration over the node-position-hashes state module
 * (`src/state/node-position-hashes.ts`). Card-position-annotations
 * Stage B (see `.claude/dispatch-reports/card-position-annotations-design.md`,
 * §5 "Cost at 250+ nodes"). Mirrors `useKnownPositions.ts` /
 * `useThumbnailCache.ts`'s split from their sibling state modules:
 * the state module owns the reactive `NodeId -> ContentHash` payload
 * and its teardown; this composable owns the one effectful operation
 * that fills it.
 *
 * ── Viewport-driven, not eager whole-tree ─────────────────────────────────
 * The design's §5 explicitly rejects eagerly hashing every node in a
 * 250+-node tree (250+ concurrent requests, mostly for offscreen
 * nodes). `requestHashFill` is called from `TreeWidget`'s own `watch`
 * on its already-viewport-bounded `nodeList` (nodes actually laid out
 * — collapsed variations never appear there), so the node-id set this
 * composable ever sees is already bounded to what's rendered or about
 * to be, the same `ensureVisible`-gated set other expensive per-node
 * work in TreeWidget already uses.
 *
 * ── Debounced batching ─────────────────────────────────────────────────────
 * Fast tree expansion/scroll can call `requestHashFill` several times
 * in quick succession as `nodeList` churns. Requests coalesce into one
 * `hashPositionsBatch` round trip per 150ms window (ledger assumption
 * row 535 — the design names no numeric interval), deduplicated
 * against both the cache (already-hashed nodes) and the in-flight
 * pending set (already-requested-this-window nodes).
 *
 * ── Failure honesty (ADR-0002) ────────────────────────────────────────────
 * A failed batch leaves every unfilled node hash ABSENT — never a
 * stale or partial write — and surfaces one non-blocking
 * `pushSystemMessage` notice. Failed and unsent IDs remain owned by
 * the board's pending set and are retried by this composable with
 * capped exponential backoff (1s to 30s), independently of any future
 * `nodeList` recompute. New IDs arriving during backoff join the same
 * pending set without pulling the retry forward. The notice is
 * throttled to once per failure episode; a completely successful
 * flush resets both the notice throttle and retry delay. The throttle
 * and schedule are per-board — board A does not suppress or delay
 * board B's own fill.
 * Sticky retry: once a retry is scheduled, later `requestHashFill` calls
 * may add new IDs to `pending`, but do not accelerate, postpone, or
 * replace that retry's deadline. This deliberately differs from debounce,
 * whose deadline follows the latest burst of newly-visible IDs.
 *
 * ── Per-board scoping (review REJECT finding 1 repair) ────────────────────
 * `useNodePositionHashes()` is instantiated ONCE in `TreeWidget.vue`'s
 * `setup()`, and `TreeWidget` itself is long-lived across board-tab
 * switches (`App.vue` mounts it under `v-if="activeBoard"`, which stays
 * truthy across a switch). A single flat `pending`/`latestState` pair
 * therefore let a board switch inside the debounce window merge two
 * boards' NodeIds into one flush: `serializeActivePath` throws on a
 * NodeId absent from the OTHER board's `state.nodes`
 * (`.claude/dispatch-reports/card-position-highlight-stageB-review.md`,
 * finding 1 — witnessed via a fake-timer repro with two `BoardState`
 * objects). Because the throw happened before `hashPositionsBatch` was
 * even called, the whole flush failed — silently dropping highlights
 * for the CURRENTLY-VIEWED board too, not just the stale one.
 *
 * Fix: every piece of per-board fill state (pending IDs, schedule,
 * in-flight ownership, retry delay and failure-notice throttle) is
 * keyed by `BoardId` in `perBoard`, so
 * two boards requested within the same debounce window each get their
 * own independent timer and flush — a board switch can never merge
 * another board's NodeIds into the active board's batch call, and one
 * board's failure/notice does not touch another's.
 *
 * ── perBoard eviction (re-review REJECT, eviction gap) ────────────────────
 * `perBoard` is module-scope, not per-`useNodePositionHashes()`-call —
 * matching the "instantiated once, effectively app-lifetime" reality
 * described above, and required for the board-close handler below to
 * be registered exactly once (a handler registered inside the
 * composable body would re-register on every call, which the
 * board-completeness census — `teardown-registry-completeness.test.ts`
 * — would catch as a duplicate label, and which would multiply
 * pointlessly under repeated test-file instantiation).
 *
 * Without eviction, a board closed mid-debounce leaves its `setTimeout`
 * orphaned: `closeBoard` purges `node-position-hashes.ts`'s cache
 * synchronously (via `purgeBoardNodeHashes`, registered separately in
 * that module), but does nothing about THIS module's pending timer —
 * `closeBoard` does not clear `board.nodes`, only splices the board out
 * of `store.boards`, so the detached `BoardState` the orphaned timer's
 * closure holds is still intact when the timer fires later.
 * `serializeActivePath` and `hashPositionsBatch` both succeed against
 * it, and `cacheNodeHash` writes the result back into the shared cache
 * for a NodeId belonging to an already-closed, already-purged board —
 * resurrecting a stale entry after teardown
 * (`.claude/dispatch-reports/card-position-highlight-stageB-rereview.md`
 * §3). The board-close handler below cancels the pending timer AND
 * drops the `perBoard` entry; `flush`'s own post-await guard (see its
 * body) additionally discards an in-flight fetch's result if the board
 * closed while the fetch was outstanding — a `clearTimeout` alone
 * cannot reach a fetch already past the `await`.
 *
 * ── Chunked flush (ledger row 637) ────────────────────────────────────────
 * A single board's pending set can exceed the backend's per-request cap
 * (`config.POSITIONS_HASH_BATCH_MAX`, `backend/core/config.py:211` — 200
 * as of this writing): selecting a card loads a full game tree, and
 * `TreeWidget`'s viewport-bounded `nodeList` (see "Viewport-driven, not
 * eager whole-tree" above) can still exceed 200 nodes for a tall or wide
 * expanded region. Before this fix, `flush` sent every pending id in ONE
 * `hashPositionsBatch` call; over the cap, the backend 413s
 * (`backend/api/routes/positions.py:121`) and the WHOLE fill failed —
 * including the ids that were comfortably under the cap.
 *
 * `HASH_BATCH_MAX_ITEMS` mirrors `config.POSITIONS_HASH_BATCH_MAX`
 * (backend/core/config.py:211) — the two constants are NOT wired
 * together (no shared source across the frontend/backend boundary), so
 * a drift between them silently reopens the 413: raising the backend
 * cap without raising this one only wastes round trips (chunks stay
 * smaller than necessary, still correct); LOWERING the backend cap
 * without lowering this one reintroduces the exact bug this fix repairs
 * (a chunk sized to the old, larger cap 413s again). Keep them in sync
 * by hand when either changes.
 *
 * `flush` partitions `ids` into chunks of at most `HASH_BATCH_MAX_ITEMS`
 * and awaits each chunk's `hashPositionsBatch` call SEQUENTIALLY, not in
 * parallel — the 150ms debounce above already coalesces same-window
 * requests into one flush; firing every chunk of that flush concurrently
 * would still hammer the backend with N/200 simultaneous requests for a
 * single huge fill. Each chunk's results are cached as soon as that
 * chunk lands, so a failure partway through (see "Chunked partial-
 * failure semantics" below) never discards a chunk that already
 * succeeded.
 *
 * ── Chunked partial-failure semantics (ADR-0002) ───────────────────────────
 * A chunk that succeeds before a later chunk fails keeps its cached
 * results — they are correct, and discarding them on a later chunk's
 * failure would be dishonest in the other direction (silently throwing
 * away known-good data). The failure notice fires at most once per
 * episode. On the first failing chunk, the loop stops issuing further
 * chunks against the same unavailable backend. The failed chunk and
 * every unsent chunk are returned to the board's pending set; the
 * retry timer is owned here, not by an incidental `nodeList`
 * recompute. Cached IDs are filtered before each retry, so the retry
 * covers only the gap the earlier chunks did not fill.
 */

import { backendService } from '../../services/backend-service';
import { pushSystemMessage } from '../../services/system-message-sink';
import { serializeActivePath } from '../../engine/sgf-writer';
import { cacheNodeHash, hasCachedNodeHash } from '../../state/node-position-hashes';
import { registerBoardCloseHandler } from '../../store/teardown-registry';
import type { BoardId, BoardState, NodeId } from '../../types';
import { i18n } from '../../i18n';
import {
  measureTreeLayoutPhaseAsync,
  type TreeLayoutMeasurementObserver,
} from '../../engine/tree-layout-observer';
import { getTreeLayoutObserver } from '../perf/treeLayoutObserverRegistry';

const DEBOUNCE_MS = 150; // ledger assumption row 535
const INITIAL_RETRY_DELAY_MS = 1_000;
const MAX_RETRY_DELAY_MS = 30_000;

// Mirrors backend `config.POSITIONS_HASH_BATCH_MAX`
// (backend/core/config.py:211). See the file header's "Chunked flush"
// note for what drifting the two apart breaks (a 413 -> degraded
// highlight fill, never data corruption).
const HASH_BATCH_MAX_ITEMS = 200;

// PERF-INSTRUMENTATION: optional board-scoped measurement of the complete debounced hash-fill flush; production has no registered observer and the operation runs directly without clock reads.
const treeLayoutObserverLookup = import.meta.env.DEV
  ? (boardId: BoardId): TreeLayoutMeasurementObserver | undefined => getTreeLayoutObserver(boardId)
  : undefined;

type ScheduledFlush =
  | { readonly kind: 'idle' }
  | {
      readonly kind: 'debounce' | 'retry';
      readonly handle: ReturnType<typeof setTimeout>;
    };

interface PerBoardFillState {
  readonly pending: Set<NodeId>;
  scheduled: ScheduledFlush;
  isFlushing: boolean;
  retryDelayMs: number;
  notifiedThisEpisode: boolean;
}

export interface NodePositionHashFillHandle {
  /**
   * Request hashes for `nodeIds` against `state` (the board they
   * belong to). Already-cached and already-pending ids are filtered
   * out before scheduling; a no-op call (everything already known)
   * schedules nothing. Safe to call on every `nodeList` recompute —
   * the debounce + dedup make repeated calls cheap. A scheduled retry
   * is retained across recomputes; this composable owns the retry
   * lifecycle and backoff. Scoped internally by `state.id` — calls for
   * different boards never interfere with
   * each other, even from the same composable instance within the
   * same debounce window (see the file header's "Per-board scoping").
   */
  requestHashFill: (nodeIds: readonly NodeId[], state: BoardState) => void;
}

// Module-scope — see the file header's "perBoard eviction" note: shared
// across every `useNodePositionHashes()` call so the board-close handler
// below can be registered exactly once, at module init.
const perBoard = new Map<BoardId, PerBoardFillState>();

function stateFor(boardId: BoardId): PerBoardFillState {
  let s = perBoard.get(boardId);
  if (!s) {
    s = {
      pending: new Set<NodeId>(),
      scheduled: { kind: 'idle' },
      isFlushing: false,
      retryDelayMs: INITIAL_RETRY_DELAY_MS,
      notifiedThisEpisode: false,
    };
    perBoard.set(boardId, s);
  }
  return s;
}

function clearScheduledFlush(s: PerBoardFillState): void {
  if (s.scheduled.kind !== 'idle') {
    clearTimeout(s.scheduled.handle);
    s.scheduled = { kind: 'idle' };
  }
}

function scheduleFlush(
  state: BoardState,
  s: PerBoardFillState,
  kind: 'debounce' | 'retry',
  delayMs: number,
): void {
  if (perBoard.get(state.id) !== s || s.isFlushing || s.pending.size === 0) return;
  clearScheduledFlush(s);
  const handle = setTimeout(() => {
    if (perBoard.get(state.id) !== s) return;
    s.scheduled = { kind: 'idle' };
    void flush(state, s);
  }, delayMs);
  s.scheduled = { kind, handle };
}

function requestHashFill(nodeIds: readonly NodeId[], state: BoardState): void {
  const s = stateFor(state.id);
  let scheduledAny = false;
  for (const id of nodeIds) {
    if (hasCachedNodeHash(id) || s.pending.has(id)) continue;
    s.pending.add(id);
    scheduledAny = true;
  }
  if (!scheduledAny || s.isFlushing || s.scheduled.kind === 'retry') return;

  // New work joins an existing retry without resetting its backoff. A
  // debounce, on the other hand, follows the latest burst of visible IDs.
  scheduleFlush(state, s, 'debounce', DEBOUNCE_MS);
}

// Splits `ids` into consecutive chunks of at most `HASH_BATCH_MAX_ITEMS`
// each — pure partitioning, no I/O. `ids.length === 0` yields `[]`, not
// `[[]]` (callers never see a spurious empty chunk).
function partitionIntoChunks(ids: readonly NodeId[]): NodeId[][] {
  const chunks: NodeId[][] = [];
  for (let i = 0; i < ids.length; i += HASH_BATCH_MAX_ITEMS) {
    chunks.push(ids.slice(i, i + HASH_BATCH_MAX_ITEMS));
  }
  return chunks;
}

async function flush(state: BoardState, s: PerBoardFillState): Promise<void> {
  if (perBoard.get(state.id) !== s || s.isFlushing) return;
  s.isFlushing = true;

  let batchIds: NodeId[] = [];
  let failedIds: NodeId[] = [];
  let completed = false;
  let escapedError: { readonly value: unknown } | null = null;

  try {
    await measureTreeLayoutPhaseAsync(
      treeLayoutObserverLookup?.(state.id),
      'node-position-hash-fill',
      async () => {
        batchIds = [...s.pending];
        s.pending.clear();
        if (batchIds.length === 0) {
          completed = true;
          return;
        }

        // Chunks are awaited sequentially. Results from completed chunks
        // remain cached if a later chunk fails; only the failed chunk and
        // unsent tail become retry work.
        const chunks = partitionIntoChunks(batchIds);
        for (let chunkIndex = 0; chunkIndex < chunks.length; chunkIndex++) {
          if (perBoard.get(state.id) !== s) return;

          const chunk = chunks[chunkIndex];
          try {
            const rawContents = chunk.map(id => serializeActivePath(state, id));
            const hashes = await backendService.hashPositionsBatch(rawContents);
            if (perBoard.get(state.id) !== s) return;

            chunk.forEach((id, i) => cacheNodeHash(id, hashes[i]));
          } catch {
            if (perBoard.get(state.id) !== s) return;

            // Preserve the failed chunk and every chunk never dispatched.
            // Earlier chunks are already cached and are filtered below.
            failedIds = batchIds.slice(chunkIndex * HASH_BATCH_MAX_ITEMS);
            if (!s.notifiedThisEpisode) {
              s.notifiedThisEpisode = true;
              pushSystemMessage('warning', i18n.global.t('cards.knownPositionHashFillFailed'));
            }
            return;
          }
        }
        completed = true;
      },
    );
  } catch (error) {
    // The operation wrapper is normally transparent, but if its observer
    // fails before the callback runs (or outside a chunk), retain every
    // still-uncached ID before propagating the observer failure.
    escapedError = { value: error };
    if (perBoard.get(state.id) === s && !completed) {
      failedIds = [...batchIds, ...s.pending];
    }
  } finally {
    s.isFlushing = false;
    if (perBoard.get(state.id) === s) {
      for (const id of failedIds) {
        if (!hasCachedNodeHash(id)) s.pending.add(id);
      }

      const hasRetryWork = failedIds.some(id => !hasCachedNodeHash(id));
      if (hasRetryWork) {
        const delayMs = s.retryDelayMs;
        s.retryDelayMs = Math.min(s.retryDelayMs * 2, MAX_RETRY_DELAY_MS);
        scheduleFlush(state, s, 'retry', delayMs);
      } else {
        if (completed && batchIds.length > 0) {
          // A complete fill ends the failure episode; partial chunk
          // success alone does not reset the warning throttle.
          s.retryDelayMs = INITIAL_RETRY_DELAY_MS;
          s.notifiedThisEpisode = false;
        }
        if (s.pending.size > 0) {
          scheduleFlush(state, s, 'debounce', DEBOUNCE_MS);
        } else if (completed) {
          // Idle boards need no retained module state. A later request
          // starts a fresh episode with the initial retry delay.
          perBoard.delete(state.id);
        }
      }
    }
  }

  if (escapedError !== null) throw escapedError.value;
}

export function useNodePositionHashes(): NodePositionHashFillHandle {
  return { requestHashFill };
}

// Board-close teardown (re-review REJECT, eviction gap — see file header):
// cancel the closing board's pending debounce timer (a no-op `clearTimeout`
// if none is scheduled) and drop its `perBoard` entry, so neither an
// orphaned timer nor an in-flight fetch's resolution (guarded above, in
// `flush`) can write into `node-position-hashes.ts`'s cache for a board
// that no longer exists. DEFAULT band (order-independent of the ENGINE_STOP
// / LEDGER_PURGE bands — this only touches this module's own fill-state
// map, never the ledger or the analysis subscription), same as the sibling
// `node-position-hashes:purge-board` handler this map feeds.
registerBoardCloseHandler({
  label: 'node-position-hash-fill:cancel-pending',
  run: (boardId) => {
    const s = perBoard.get(boardId);
    if (s) clearScheduledFlush(s);
    perBoard.delete(boardId);
  },
});
