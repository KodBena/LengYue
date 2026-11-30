/**
 * src/composables/board/use-pv-manual-navigation.ts
 *
 * Browser-input adapter for manual PV navigation. The PV animation owner
 * carries the playback snapshot and cursor; this module owns only the
 * Shift-key lifecycle and the wheel-event boundary. A wheel event is
 * consumed only while a hovered PV is in manual mode, so ordinary board
 * scrolling keeps its existing navigation semantics.
 *
 * License: Public Domain (The Unlicense)
 */
import { onUnmounted, type Ref } from 'vue';
import type { PvAnimationController, PvPreviewDirection } from './use-pv-animation';

export type PvManualPreviewController = Pick<
  PvAnimationController,
  'manualCursor' | 'beginManualPreview' | 'stepManualPreview' | 'endManualPreview'
>;

export interface PvManualNavigation {
  onHoverStart(shiftHeld: boolean): void;
  onHoverEnd(): void;
  onWheel(event: WheelEvent): void;
}

export function usePvManualNavigation(
  isHovering: Readonly<Ref<boolean>>,
  controller: PvManualPreviewController,
): PvManualNavigation {
  let listening = false;

  function onShiftDown(event: KeyboardEvent): void {
    if (event.key !== 'Shift' || event.repeat || !isHovering.value) return;
    controller.beginManualPreview();
  }

  function onShiftUp(event: KeyboardEvent): void {
    // Two physical Shift keys can be held together. Keep the session active
    // until the browser reports that neither modifier remains pressed.
    if (event.key === 'Shift' && !event.shiftKey) controller.endManualPreview();
  }

  function onWindowBlur(): void {
    controller.endManualPreview();
  }

  function attachKeyboardListeners(): void {
    if (listening) return;
    window.addEventListener('keydown', onShiftDown);
    window.addEventListener('keyup', onShiftUp);
    window.addEventListener('blur', onWindowBlur);
    listening = true;
  }

  function detachKeyboardListeners(): void {
    if (!listening) return;
    window.removeEventListener('keydown', onShiftDown);
    window.removeEventListener('keyup', onShiftUp);
    window.removeEventListener('blur', onWindowBlur);
    listening = false;
  }

  function onHoverStart(shiftHeld: boolean): void {
    attachKeyboardListeners();
    // keydown may have happened before the pointer entered the suggestion.
    if (shiftHeld) controller.beginManualPreview();
  }

  function onHoverEnd(): void {
    detachKeyboardListeners();
    controller.endManualPreview();
  }

  function onWheel(event: WheelEvent): void {
    if (controller.manualCursor.value === null) return;

    // A missed keyup must not strand manual mode or steal a normal board
    // scroll: reconcile against the wheel event's own modifier state.
    if (!event.shiftKey) {
      controller.endManualPreview();
      return;
    }
    if (event.deltaY === 0) return;

    event.preventDefault();
    event.stopPropagation();
    // Natural wheel direction: upward rewinds; downward advances. With an
    // instant PV the cursor begins at the end, so only rewind can move it.
    const direction: PvPreviewDirection = event.deltaY > 0 ? 1 : -1;
    controller.stepManualPreview(direction);
  }

  onUnmounted(onHoverEnd);

  return { onHoverStart, onHoverEnd, onWheel };
}
