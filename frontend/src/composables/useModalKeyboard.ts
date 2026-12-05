/**
 * src/composables/useModalKeyboard.ts
 *
 * Shared keyboard/focus owner for modal dialogs. Every active instance is
 * registered in one ordered stack: only the top modal consumes Escape and
 * Tab, and closing a nested modal restores focus to its opener in the
 * underlying modal. The stack index also supplies visual stacking order.
 *
 * Global keybinding dispatch is suppressed while the stack is non-empty.
 * Focusable-element enumeration is attribute-based because jsdom performs no
 * layout; layout-derived visibility checks would erase every candidate in
 * the test environment.
 *
 * License: Public Domain (The Unlicense)
 */

import { computed, nextTick, onUnmounted, ref, watch, type ComputedRef, type Ref } from 'vue';
import { overlayContract } from '../state/overlay-contract';

const modalStack: Ref<readonly symbol[]> = ref([]);
export const anyModalOpen: ComputedRef<boolean> = computed(() => modalStack.value.length > 0);

export type ModalStackPosition =
  | { readonly kind: 'inactive' }
  | { readonly kind: 'active'; readonly index: number };

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), ' +
  'input:not([disabled]), select:not([disabled]), ' +
  '[tabindex]:not([tabindex="-1"])';

export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
}

/**
 * Register one modal's focus and keyboard contract.
 *
 * The returned position is a discriminated active/inactive state. Only the last
 * registered modal owns keyboard input; lower stack entries remain mounted
 * but cannot close or move focus through an upper dialog.
 */
export function useModalKeyboard(
  container: Ref<HTMLElement | null>,
  isOpen: Ref<boolean> | ComputedRef<boolean>,
  onClose: () => void,
  dismissal?: { outsideClick?: boolean; explicitCloseControl?: boolean },
): ComputedRef<ModalStackPosition> {
  const token = Symbol('modal');
  const stackPosition = computed<ModalStackPosition>(() => {
    const index = modalStack.value.indexOf(token);
    return index === -1
      ? { kind: 'inactive' }
      : { kind: 'active', index };
  });
  let opener: HTMLElement | null = null;
  let registered = false;

  overlayContract({
    kind: 'modal',
    open: false,
    dismissal: {
      escape: true,
      outsideClick: dismissal?.outsideClick ?? true,
      explicitCloseControl: dismissal?.explicitCloseControl ?? true,
    },
    focusTrap: true,
    restoreFocusTo: () => (document.activeElement instanceof HTMLElement ? document.activeElement : null),
  });

  function isTop(): boolean {
    return registered && stackPosition.value.kind === 'active' && stackPosition.value.index === modalStack.value.length - 1;
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (!isTop()) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;

    const root = container.value;
    if (root === null) return;

    const focusables = getFocusableElements(root);
    event.preventDefault();
    if (focusables.length === 0) return;

    const activeElement = document.activeElement;
    const currentIndex = activeElement instanceof HTMLElement
      ? focusables.indexOf(activeElement)
      : -1;
    const nextIndex = event.shiftKey
      ? currentIndex <= 0 ? focusables.length - 1 : currentIndex - 1
      : currentIndex === -1 || currentIndex === focusables.length - 1
        ? 0
        : currentIndex + 1;
    focusables[nextIndex].focus();
  }

  function activate(): void {
    if (registered) return;

    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    modalStack.value = [...modalStack.value, token];
    registered = true;
    window.addEventListener('keydown', handleKeydown);

    void nextTick(() => {
      if (!isTop()) return;
      const root = container.value;
      if (root === null) return;
      const focusables = getFocusableElements(root);
      (focusables[0] ?? root).focus();
    });
  }

  function deactivate(): void {
    if (!registered) return;

    const wasTop = isTop();
    registered = false;
    window.removeEventListener('keydown', handleKeydown);
    modalStack.value = modalStack.value.filter((entry) => entry !== token);

    // A lower modal closing under an active child must not steal focus from
    // that child. The child's own close restores focus to its own opener.
    if (wasTop && opener !== null && document.contains(opener)) {
      opener.focus();
    }
    opener = null;
  }

  watch(
    () => isOpen.value,
    (open) => {
      if (open) activate();
      else deactivate();
    },
    { immediate: true },
  );

  onUnmounted(deactivate);
  return stackPosition;
}
