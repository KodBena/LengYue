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

import { computed, onUnmounted, reactive, ref, shallowRef, watchEffect } from 'vue';
import { createPvAnimationScheduler, schedulePvWindow, type PausedPvAction } from './pv-animation-scheduler';
import {
  createManualPvPreview,
  isManualPvMoveVisible,
  stepManualPvPreview,
  updateManualPvPreviewSource,
  type PvManualPreviewEntryPolicy,
  type PvPlaybackState,
  type PvPreviewDirection,
} from './pv-playback-state';
import { NEXT_TICK_DEFER_MS } from '../../lib/timing';
import type {
  PvAnimationController,
  PvAnimationSettings,
  PvConfig,
  PvMode,
  PvMove,
  PvStoneDisplay,
} from './pv-animation-types';
export type { PvPreviewDirection } from './pv-playback-state';
export type {
  PvAnimationController,
  PvAnnotation,
  PvAnimationSettings,
  PvConfig,
  PvMode,
  PvMove,
  PvStoneDisplay,
} from './pv-animation-types';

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

function manualPreviewEntryPolicy(mode: PvMode): PvManualPreviewEntryPolicy {
  switch (mode) {
    case 'instant':
      return { kind: 'rewind-to-start' };
    case 'sequential':
    case 'window':
      return { kind: 'preserve-current-frame' };
    default: {
      const unhandledMode: never = mode;
      return unhandledMode;
    }
  }
}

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
    if (playbackState.value.kind === 'disposed') return;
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
    if (playbackState.value.kind === 'disposed') return;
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
      playbackState.value = updateManualPvPreviewSource(
        priorManual,
        moves.length,
        visible.value,
        pausedActions,
      );
    }
  }

  function beginManualPreview(): void {
    if (playbackState.value.kind === 'disposed') return;
    if (pvMoves.value.length === 0 || playbackState.value.kind === 'manual') return;

    // Instant mode has already shown the entire line, so Shift-entry itself
    // rewinds to cursor zero. Staged modes preserve their exact current frame
    // until the first wheel step, including non-prefix frames in window mode.
    const pausedActions = pauseAtInitialFrame();
    playbackState.value = createManualPvPreview(
      pvMoves.value.map(move => move.moveNumber),
      visible.value,
      pausedActions,
      manualPreviewEntryPolicy(cfg.mode),
    );
  }

  function stepManualPreview(direction: PvPreviewDirection): void {
    const current = playbackState.value;
    if (current.kind !== 'manual') return;
    playbackState.value = stepManualPvPreview(current, direction, pvMoves.value.length);
  }

  function endManualPreview(): void {
    const current = playbackState.value;
    if (current.kind !== 'manual') return;
    playbackState.value = { kind: 'following' };
    scheduler.resume(current.pausedActions);
  }

  function stopPv(): void {
    if (playbackState.value.kind === 'disposed') return;
    scheduler.clear();
    playbackState.value = { kind: 'following' };
    // Opacity swap to 0 is instant (no CSS transition to wait for), so
    // both the visibility clear and the DOM release happen in the same
    // tick — nothing left to stage across.
    visible.value = new Set();
    pvMoves.value = [];
  }

  /**
   * Terminal owner-disposal transition. Unlike stopPv, this cannot be followed
   * by a manual-preview unmount hook resuming paused deadlines: the playback
   * state and scheduler both become permanently disposed.
   */
  function dispose(): void {
    if (playbackState.value.kind === 'disposed') return;
    playbackState.value = { kind: 'disposed' };
    scheduler.dispose();
    visible.value = new Set();
    pvMoves.value = [];
  }

  // ── Derived state ──────────────────────────────────────────────────────────

  const manualCursor = computed<number | null>(() =>
    playbackState.value.kind === 'manual' ? playbackState.value.display.cursor : null,
  );

  const displayStones = computed<PvStoneDisplay[]>(() => {
    const manual = playbackState.value;
    return pvMoves.value.map((move, index) => {
      const shown = manual.kind === 'manual'
        ? isManualPvMoveVisible(manual, move.moveNumber, index)
        : visible.value.has(move.moveNumber);
      return {
        ...move,
        opacity: (shown ? 1 : 0) * cfg.pvOpacity,
      };
    });
  });

  onUnmounted(dispose);

  return {
    startPv,
    stopPv,
    displayStones,
    cfg,
    manualCursor,
    beginManualPreview,
    stepManualPreview,
    endManualPreview,
    dispose,
  };
}
