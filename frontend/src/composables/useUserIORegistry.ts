/**
 * src/composables/useUserIORegistry.ts
 * Registry-driven keyboard dispatcher.
 *
 * Reads `KEYBINDINGS_REGISTRY` from
 * `src/composables/keybindings-catalog.ts` (resolution and
 * normalisation helpers from the substrate at
 * `src/lib/keybindings.ts`) and dispatches keydown events to the
 * matching action's handler.
 * The map from key string to action is built reactively by
 * resolving each action's `effectiveKey(action, overrides)`
 * against `store.profile.settings.keybindings` — so a user
 * rebinding (Phase 4 UI) immediately reflects without a remount.
 *
 * Per-action `dispatchMode` decides immediate-vs-coalesced firing
 * (rAF coalesce for navigation, synchronous for toggles — same
 * posture perf Fix #1 introduced and the now-removed hardcoded
 * `COALESCED_NAV_KEYS` set tracked) — but ONLY for OS auto-repeat
 * (`KeyboardEvent.repeat`); a coalesced-mode action's discrete
 * (non-repeat) keydowns always fire synchronously, same as
 * 'immediate' mode. See the `handleKeyDown` body for the 2026-08-10
 * G25/G26/G27 fix this split closes: rAF-coalescing every keydown of
 * a coalesced action (not just its auto-repeat stream) silently
 * dropped discrete presses and could let a stale pending action fire
 * after a later, unrelated keypress had already mutated state.
 * Per-action `enabledWhen` —
 * a catalog-supplied predicate (active-board / engine-connected /
 * always today) — gates dispatch, replacing the prior global
 * `if (!activeBoard.value) return`
 * early-return. `preventDefault` fires for any registry-bound
 * key regardless of `enabledWhen` so a key the SPA owns doesn't
 * silently fall through to the browser default when its action
 * happens to be currently disabled (e.g., Space when the engine
 * is disconnected stays "claimed" — the page doesn't scroll).
 *
 * Letter-key normalisation: lookup keys are lowercased so a
 * default binding to `m` matches both `m` (no shift) and `M`
 * (shift held). The registry's `defaultKey` strings are already
 * lowercase; the lookup-side `.toLowerCase()` handles the
 * shift-variant `event.key`.
 *
 * Phase 2 of the keybindings arc (per the archived plan,
 * `docs/archive/notes/design/keybindings-plan.md`); all five plan
 * phases have shipped. The 2026-06-10 substrate/catalog split
 * moved the registry itself to the catalog module — this
 * dispatcher is unchanged in behaviour.
 *
 * License: Public Domain (The Unlicense)
 */

import { computed, onMounted, onUnmounted } from 'vue';
import { store } from '../store';
import {
  effectiveKey,
  normalizeKey,
  type KeybindingActionDecl,
} from '../lib/keybindings';
import { KEYBINDINGS_REGISTRY } from './keybindings-catalog';
import { captureMode } from '../lib/keybindings-capture';
import { anyModalOpen } from './useModalKeyboard';
import {
  recordKeybindingEventClaim,
  recordKeybindingHandlerInvocation,
} from './perf/issue-734/keybinding-dispatch-observation';

export function useUserIORegistry() {
  // Reactive key→action map. Recomputes when `store.profile.settings.keybindings`
  // changes (user rebinding via the Phase 4 editor); the registry
  // itself is module-static so its iteration is stable.
  //
  // Conflict resolution: first-wins by `KEYBINDINGS_REGISTRY`
  // registration order. The `validateKeybindingsRegistry`
  // call in `useAppBootstrap` already rejects default-key
  // conflicts at ship time; user-set conflicts are surfaced by
  // the Phase 4 editor before they're persisted.
  const keyToAction = computed(() => {
    const overrides = store.profile.settings.keybindings;
    const map = new Map<string, KeybindingActionDecl>();
    for (const action of KEYBINDINGS_REGISTRY) {
      const key = effectiveKey(action, overrides);
      if (key === null) continue;
      const normalized = normalizeKey(key);
      if (!map.has(normalized)) map.set(normalized, action);
    }
    return map;
  });

  // rAF coalesce state for repeat keydowns of coalesced actions.
  // The pending KeyboardEvent is retained only in DEV builds for the opt-in
  // observer; production keeps the original action-only pending payload.
  let rafId: number | null = null;
  let pendingAction: KeybindingActionDecl | null = null;
  let pendingEvent: KeyboardEvent | null = null;

  const handleKeyDown = (e: KeyboardEvent) => {
    // Capture-mode guard: when a KeybindingRow is mid-edit
    // (waiting for the user to press a key to bind), suppress
    // dispatch entirely. The row's own keydown listener records
    // the press; firing the action that key currently maps to
    // would both record the binding AND fire the old action,
    // which is the wrong UX. preventDefault is also intentionally
    // skipped — the row's handler owns the event during capture.
    // See `src/lib/keybindings-capture.ts` for the flag's
    // lifecycle.
    if (captureMode.value !== null) return;

    // Modal guard: while any modal wired through useModalKeyboard is
    // open, its own controls are the only thing the keyboard should
    // reach. Without this, a registry-bound key pressed while focus
    // sits on a modal's own <button> (not covered by the form-control
    // guard below) would fire the underlying page's action beneath
    // the modal (ADR-0019 audit, S5). useModalKeyboard.ts owns the
    // Escape/Tab handling for the modal itself; this is the other
    // half of the same seam.
    if (anyModalOpen.value) return;

    // Workspace-load guard (ADR-0019 audit S1 review, nit 1): App.vue's
    // render gate withholds the board/tree/control-panel surfaces while
    // `store.workspaceLoadState.kind !== 'loaded'`, but this listener is
    // global (`window`) and independent of the render tree — the
    // per-action `enabledWhen` predicates (`activeBoardExists` /
    // `engineConnected`) are satisfied by the store's DEFAULT board
    // during the loading window, so nav/display-toggle hotkeys and
    // especially the Space ponder-toggle (a real `analysisService`
    // WebSocket query, not just a store write) could still fire against
    // a workspace about to be replaced wholesale by hydrate(). Composed
    // as the second sibling early-return, after the modal guard above
    // (per this composable's own prior anticipation note): no modal can
    // legitimately be open during the load gate today, since every
    // modal-opening trigger lives inside App.vue's gated toolbar, but
    // ordering them defensively — modal first — costs nothing and holds
    // even if that invariant is ever relaxed.
    if (store.workspaceLoadState.kind !== 'loaded') return;

    // Context Guard: ignore hardware events when user is typing.
    //
    // The form-control branches (HTMLInputElement, HTMLTextAreaElement,
    // HTMLSelectElement) cover native widgets that own their own
    // keystrokes. The contenteditable branch covers rich-text editing
    // surfaces — most importantly CodeMirror 6's `.cm-content` div used
    // by PaletteEditor and CardSetEditor, which the textarea check
    // misses because the editable surface is a contenteditable div.
    // `HTMLElement.isContentEditable` already accounts for inheritance,
    // so a single check on `e.target` covers any nested element inside
    // an editable region.
    const target = e.target;
    if (target instanceof HTMLInputElement) return;
    if (target instanceof HTMLTextAreaElement) return;
    if (target instanceof HTMLSelectElement) return;
    if (target instanceof HTMLElement && target.isContentEditable) return;

    const action = keyToAction.value.get(normalizeKey(e.key));
    if (action === undefined) return;

    // preventDefault for any registry-bound key — fires even when
    // the action's enabledWhen currently returns false so the
    // SPA stays the authority over claimed keys (e.g., Space
    // stays claimed when engine disconnected; page doesn't
    // scroll). The browser's default-action gate runs before the
    // event-loop returns to us, so this MUST be synchronous and
    // MUST precede any rAF schedule.
    e.preventDefault();
    if (import.meta.env.DEV) {
      recordKeybindingEventClaim(action.id, e.key, e.repeat, e);
    }

    if (!action.enabledWhen()) return;

    // Root-cause fix (2026-08-10, G25/G26/G27 diagnosis —
    // `.claude/dispatch-reports/geo-a-input-build.md`): coalescing
    // must key off OS AUTO-REPEAT (`e.repeat`), never off "this
    // action's dispatchMode is coalesced". The prior rule coalesced
    // every keydown of a coalesced-mode action — including two
    // ordinary, discrete taps — via a single latest-wins pending
    // slot. That conflates two different questions: "the user is
    // holding this key down for continuous fast-navigation" (repeat
    // events, where dropping intermediate frames toward the latest
    // position is exactly the desired "fast-forward" behaviour) vs
    // "the user pressed this key N separate times" (discrete
    // keydowns, each `repeat: false`, where every press is a
    // distinct intent and NONE may be silently dropped — the primary
    // review-loop gesture, G25's "1,2,2,3,3" sequence). It also let a
    // still-pending coalesced action from an EARLIER keypress fire
    // AFTER a LATER, unrelated immediate-mode keypress (e.g. Pass)
    // had already mutated the board — an ordering hazard with no
    // guard, matching the mechanism the G26 diagnosis names for the
    // move-5-to-mainline-tip jump. Gating on `e.repeat` closes the
    // hazard structurally for DISCRETE presses; a pending rAF from a
    // genuinely held key is not cancelled by a later immediate press
    // (its late fire is a harmless re-dispatch of the same held
    // action — witnessed as a no-op in the interleaving test, not
    // proven never to fire). For discrete input:
    // every discrete press (repeat: false) fires synchronously and
    // immediately, in dispatch order, exactly like an 'immediate'-
    // mode action — "one keypress, one move" — while a genuinely
    // held key (repeat: true) still rAF-coalesces so heavy downstream
    // work can't back-pressure the input queue (perf Fix #1's
    // original intent, preserved for the case it actually targets).
    if (action.dispatchMode === 'coalesced' && e.repeat) {
      pendingAction = action;
      if (import.meta.env.DEV) pendingEvent = e;
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const act = pendingAction;
        pendingAction = null;
        rafId = null;
        // The schedule-time `enabledWhen` check above remains the gate.
        // Report only when a handler is actually invoked: events replaced in
        // the latest-wins slot are delivered and claimed, but not commands.
        if (import.meta.env.DEV) {
          const sourceEvent = pendingEvent;
          pendingEvent = null;
          if (act !== null && sourceEvent !== null) {
            recordKeybindingHandlerInvocation(
              act.id,
              sourceEvent.key,
              sourceEvent.repeat,
              act.dispatchMode,
              sourceEvent,
            );
          }
        }
        if (act !== null) act.handler();
      });
    } else {
      if (import.meta.env.DEV) {
        recordKeybindingHandlerInvocation(
          action.id,
          e.key,
          e.repeat,
          action.dispatchMode,
          e,
        );
      }
      action.handler();
    }
  };

  onMounted(() => window.addEventListener('keydown', handleKeyDown));
  onUnmounted(() => {
    window.removeEventListener('keydown', handleKeyDown);
    // Drop any pending coalesced action queued by the last
    // keydown — a rAF callback firing after listener removal
    // would execute against teardown state. Pair with the
    // `requestAnimationFrame` schedule in the handler above.
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
      pendingAction = null;
      if (import.meta.env.DEV) pendingEvent = null;
    }
  });
}
