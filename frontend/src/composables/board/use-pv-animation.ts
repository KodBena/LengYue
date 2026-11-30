/**
 * src/composables/board/use-pv-animation.ts
 * Composable for animating a Principal Variation (PV) stone sequence.
 *
 * ── Rendering invariant ────────────────────────────────────────────────────
 * Every move in `pvMoves.value` is rendered as a circle in the DOM with
 * opacity driven by the `visible` reactive set. CSS `transition` is
 * banned (ledger row 1506, no carve-outs) — the opacity swap between 0
 * and 1 snaps instantly, so this composable's only job is to schedule
 * setVisible calls at the right moments for the chosen mode. The
 * previous implementation mixed slice-based reveal (sequential) with
 * opacity-based reveal (window) and gated a (since-purged) CSS
 * transition on mode === 'window', which left sequential and instant
 * modes snapping stones in/out without animation.
 *
 * The `display.pv-fade-ms` knob (`fadeDurationMs`) that used to pad
 * the window mode's fade-out timing and the stopPv-to-DOM-release
 * delay is removed (wiki2-pv-fade-knob): it existed to give the CSS
 * transition above time to interpolate, and became inert dead time
 * once that transition was purged. Window mode now flips a stone
 * invisible immediately at `windowDurationMs` past its fade-in, and
 * `stopPv` releases `pvMoves` synchronously — there is nothing left
 * to wait for.
 *
 * ── Modes ──────────────────────────────────────────────────────────────────
 *   'instant'    — all PV stones fade in together when startPv is called.
 *                  On real-time PV updates during pondering, stones whose
 *                  moveNumber survives into the new packet stay visible
 *                  without re-fading; new moveNumbers fade in.
 *
 *   'sequential' — stones fade in one by one, each at `stepDelayMs` after
 *                  the previous. No real-time update mid-hover (the
 *                  reveal would re-stagger every packet).
 *
 *   'window'     — sliding-window reveal: each stone fades in, holds for
 *                  `windowDurationMs`, fades out. With `cycle: true` the
 *                  pattern repeats. Note that with stepDelayMs <
 *                  windowDurationMs, multiple stones are visible
 *                  simultaneously by design (the "window" is
 *                  windowDurationMs wide, sliding across the line).
 *
 * ── Graceful exit ──────────────────────────────────────────────────────────
 * `stopPv` empties `visible` (the opacity swap to 0 is instant — no CSS
 * transition to wait for) and clears `pvMoves` synchronously so Vue
 * releases the DOM elements right away.
 *
 * License: Public Domain (The Unlicense)
 */

import { computed, onUnmounted, reactive, ref, shallowRef, watchEffect, type ComputedRef } from 'vue';
import { createPvAnimationScheduler, schedulePvWindow, type PausedPvAction } from './pv-animation-scheduler';
import { NEXT_TICK_DEFER_MS } from '../../lib/timing';
import type { PvVariationMove } from '../../engine/board-geometry';

// ─── Public types ─────────────────────────────────────────────────────────────

export type PvMode       = 'instant' | 'sequential' | 'window';
export type PvAnnotation = 'none' | 'from1' | 'fromCurrent';

/**
 * Loose construction-time shape — `mode` required, others optional.
 * Used as the prop type on `MoveSuggestions.vue` so a hand-constructed
 * config (e.g., a future review-mode override) can omit fields and let
 * defaults fill in.
 */
export interface PvConfig {
  mode: PvMode;
  stepDelayMs?: number;
  windowDurationMs?: number;
  cycle?: boolean;
  pvOpacity?: number;
  annotation?: PvAnnotation;
}

/**
 * Persisted shape — every field required. Stored at
 * `UISession.pvAnimation` and edited via the registry editor; aligned
 * with the registry default and the schemaVersion 9→10 backfill.
 */
export type PvAnimationSettings = Required<PvConfig>;

/**
 * A single move in a PV sequence, ready for rendering. Re-exported from
 * the engine layer (`board-geometry.ts::PvVariationMove`) rather than
 * declared here — `BoardSnapshot.pv` (the thumbnail-family field this
 * type also now serves) lives in `engine/`, below `composables/` in this
 * codebase's layering, so the shared shape must be engine-owned. Kept
 * under this module's own established name (`PvMove`) so every existing
 * call site (`MoveSuggestions.vue`, `use-move-suggestions.ts`, `App.vue`)
 * is untouched. Used as the displayed move number AND as the Vue v-for
 * key; stable across packet updates of the same PV line so element reuse
 * works for in-place position updates. */
export type PvMove = PvVariationMove;

/** A PvMove augmented with a resolved opacity in [0, 1] for the current frame. */
export interface PvStoneDisplay extends PvMove {
  opacity: number;
}

/** The typed owner-facing contract for PV playback and manual preview. */
export interface PvAnimationController {
  readonly startPv: (moves: PvMove[]) => void;
  readonly stopPv: () => void;
  readonly displayStones: ComputedRef<PvStoneDisplay[]>;
  readonly cfg: Readonly<PvAnimationSettings>;
  readonly manualCursor: ComputedRef<number | null>;
  readonly beginManualPreview: () => void;
  readonly stepManualPreview: (direction: PvPreviewDirection) => void;
  readonly endManualPreview: () => void;
}

/** One linear step through the currently previewed PV. */
export type PvPreviewDirection = -1 | 1;

interface FollowingPvAnimation {
  readonly kind: 'following';
}

interface ManualPvPreview {
  readonly kind: 'manual';
  /** Number of PV moves currently shown (a prefix length in [0, moves.length]). */
  readonly cursor: number;
  /** Exact frame captured on entry; window mode need not be a PV prefix. */
  readonly visibleAtStart: ReadonlySet<number>;
  /** False until the first wheel step, so entry itself never changes the frame. */
  readonly stepped: boolean;
  /** Remaining animation deadlines, captured when manual navigation began. */
  readonly pausedActions: readonly PausedPvAction[];
}

type PvPlaybackState = FollowingPvAnimation | ManualPvPreview;

// ─── Defaults ─────────────────────────────────────────────────────────────────
//
// Shared with `defaults.ts::defaultSessionUI.pvAnimation` and the
// migration 9→10 backfill. Three sources of truth that must agree;
// updates must land in lockstep.
export const PV_DEFAULTS: PvAnimationSettings = {
  mode: 'instant',
  stepDelayMs: 350,
  windowDurationMs: 600,
  cycle: false,
  pvOpacity: 1,
  annotation: 'from1',
};

// ─── Composable ───────────────────────────────────────────────────────────────

/**
 * `getConfig` is a getter (not a static value) so changes to the
 * underlying source — typically `props.pvConfig` reading from
 * `UISession.pvAnimation` — propagate live without remounting the
 * component. The returned `cfg` is a reactive object: consumers read
 * `cfg.mode`, `cfg.windowDurationMs`, etc. directly, and Vue tracks
 * dependencies through the proxy. Previously the composable accepted
 * a static `PvConfig` and snapshotted it once at call time, which
 * meant a registry change required closing/re-opening the board for
 * the new mode to take effect.
 */
export function usePvAnimation(getConfig: () => PvConfig | undefined = () => undefined): PvAnimationController {
  // Reactive cfg; mirrored from `getConfig()` over `PV_DEFAULTS`
  // every time the getter's reactive dependencies change. We use
  // `reactive` (not `computed`) so consumers can read fields directly
  // without `.value` — the existing template and script call sites
  // (`pvCfg.mode`, `pvCfg.windowDurationMs`, ...) keep working.
  const cfg: PvAnimationSettings = reactive({ ...PV_DEFAULTS });
  watchEffect(() => {
    Object.assign(cfg, PV_DEFAULTS, getConfig() ?? {});
  });

  // ── State ──────────────────────────────────────────────────────────────────

  const pvMoves = ref<PvMove[]>([]);
  // moveNumber → "should render at opacity 1"; the opacity swap between
  // 0 and 1 is instant (CSS `transition` is banned, ledger row 1506).
  const visible = ref<Set<number>>(new Set());
  const scheduler = createPvAnimationScheduler();
  const playbackState = shallowRef<PvPlaybackState>({ kind: 'following' });

  // ── Helpers ──────────────────────────────────────────────────────────────────

  function setVisible(moveNumber: number, value: boolean): void {
    const next = new Set(visible.value);
    if (value) next.add(moveNumber); else next.delete(moveNumber);
    visible.value = next;
  }

  function pauseAtInitialFrame(): PausedPvAction[] {
    const paused = scheduler.pause();
    const initialFrame = paused.filter(action => action.phase === 'initial-frame');
    initialFrame.forEach(action => action.action());
    return paused.filter(action => action.phase !== 'initial-frame');
  }

  // ── Public API ─────────────────────────────────────────────────────────────

  function startPv(moves: PvMove[]): void {
    const priorManual = playbackState.value.kind === 'manual'
      ? playbackState.value
      : null;
    scheduler.clear();
    playbackState.value = { kind: 'following' };

    if (moves.length === 0) {
      stopPv();
      return;
    }

    pvMoves.value = moves;

    // Prune visibility to moveNumbers still present in the new line. In
    // 'instant' mode, retained stones stay visible (no fade-flash on
    // ponder-update mid-hover); 'sequential' / 'window' resets to empty
    // because the staged reveal is the whole point.
    const present  = new Set(moves.map(m => m.moveNumber));
    const retained = new Set([...visible.value].filter(n => present.has(n)));

    visible.value = cfg.mode === 'instant' ? retained : new Set();

    switch (cfg.mode) {
      case 'instant':
        moves.forEach(m => {
          if (!retained.has(m.moveNumber)) {
            // Next-tick scheduler — defers visibility flip out of the
            // current synchronous batch so Vue's reactive tracking sees
            // the state change as a separate update cycle.
            scheduler.schedule(
              () => setVisible(m.moveNumber, true),
              NEXT_TICK_DEFER_MS,
              'initial-frame',
            );
          }
        });
        break;

      case 'sequential':
        moves.forEach((m, i) => {
          scheduler.schedule(
            () => setVisible(m.moveNumber, true),
            cfg.stepDelayMs * i + NEXT_TICK_DEFER_MS,
            i === 0 ? 'initial-frame' : 'timeline',
          );
        });
        break;

      case 'window':
        schedulePvWindow(
          scheduler,
          moves.map(move => move.moveNumber),
          cfg,
          setVisible,
        );
        break;
    }

    // A real-time packet can replace the source line while Shift is held.
    // Keep the manual cursor (clamped to the replacement line) and pause the
    // replacement animation from its start; releasing Shift resumes that new
    // line rather than reviving callbacks captured against the old PV.
    if (priorManual) {
      const pausedActions = pauseAtInitialFrame();
      playbackState.value = {
        kind: 'manual',
        cursor: Math.min(priorManual.cursor, moves.length),
        visibleAtStart: new Set(visible.value),
        stepped: priorManual.stepped,
        pausedActions,
      };
    }
  }

  function beginManualPreview(): void {
    if (pvMoves.value.length === 0 || playbackState.value.kind === 'manual') return;

    // The cursor is the prefix frontier of the furthest currently visible PV
    // move. Thus 'instant' naturally starts at moves.length; a partly revealed
    // sequential/window preview starts at its furthest currently shown move.
    const pausedActions = pauseAtInitialFrame();
    const cursor = pvMoves.value.reduce(
      (frontier, move, index) => visible.value.has(move.moveNumber) ? index + 1 : frontier,
      0,
    );
    playbackState.value = {
      kind: 'manual',
      cursor,
      visibleAtStart: new Set(visible.value),
      stepped: false,
      pausedActions,
    };
  }

  function stepManualPreview(direction: PvPreviewDirection): void {
    const current = playbackState.value;
    if (current.kind !== 'manual') return;
    playbackState.value = {
      ...current,
      cursor: Math.max(0, Math.min(pvMoves.value.length, current.cursor + direction)),
      stepped: true,
    };
  }

  function endManualPreview(): void {
    const current = playbackState.value;
    if (current.kind !== 'manual') return;
    playbackState.value = { kind: 'following' };
    scheduler.resume(current.pausedActions);
  }

  function stopPv(): void {
    scheduler.clear();
    playbackState.value = { kind: 'following' };
    // Opacity swap to 0 is instant (no CSS transition to wait for), so
    // both the visibility clear and the DOM release happen in the same
    // tick — nothing left to stage across.
    visible.value = new Set();
    pvMoves.value = [];
  }

  // ── Derived state ──────────────────────────────────────────────────────────

  const manualCursor = computed<number | null>(() =>
    playbackState.value.kind === 'manual' ? playbackState.value.cursor : null,
  );

  const displayStones = computed<PvStoneDisplay[]>(() => {
    const manual = playbackState.value;
    return pvMoves.value.map((move, index) => {
      const shown = manual.kind === 'manual'
        ? (manual.stepped ? index < manual.cursor : manual.visibleAtStart.has(move.moveNumber))
        : visible.value.has(move.moveNumber);
      return {
        ...move,
        opacity: (shown ? 1 : 0) * cfg.pvOpacity,
      };
    });
  });

  onUnmounted(scheduler.clear);

  return {
    startPv,
    stopPv,
    displayStones,
    cfg,
    manualCursor,
    beginManualPreview,
    stepManualPreview,
    endManualPreview,
  };
}
