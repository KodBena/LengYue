<script setup lang="ts">
/**
 * src/components/modals/ModalShell.vue
 *
 * The single structural and interaction owner for application dialogs:
 * transparent backdrop, dialog semantics, title/close affordance, scroll
 * region, footer boundary, focus/keyboard registration, and Teleport policy.
 * Domain content, validation, button outcomes, and promise ownership stay
 * with the calling component.
 *
 * The wizard presentation preserves its documented header/step/body/footer
 * order. Body is the only scrolling region for every presentation.
 *
 * License: Public Domain (The Unlicense)
 */
import { computed, ref, useSlots, watch } from 'vue';
import { useModalKeyboard } from '../../composables/useModalKeyboard';
import type {
  ModalAccessibleName,
  ModalClosePolicy,
  ModalPlacement,
  ModalPresentation,
  ModalSize,
} from './modal-shell-policy';

const props = withDefaults(defineProps<{
  open: boolean;
  accessibleName: ModalAccessibleName;
  closePolicy: ModalClosePolicy;
  size?: ModalSize;
  placement?: ModalPlacement;
  presentation?: ModalPresentation;
}>(), {
  size: 'standard',
  placement: 'local',
  presentation: 'dialog',
});

type BackdropPointerGesture =
  | { readonly kind: 'idle' }
  | { readonly kind: 'pressed-on-backdrop'; readonly pointerId: number };

const backdropPointerGesture = ref<BackdropPointerGesture>({ kind: 'idle' });

const slots = useSlots();

if (!slots.footer) {
  throw new Error('ModalShell requires a footer slot; every dialog must declare its action region.');
}

const emit = defineEmits<{
  (event: 'dismiss'): void;
}>();

const dialogRef = ref<HTMLElement | null>(null);

function dismiss(): void {
  backdropPointerGesture.value = { kind: 'idle' };
  emit('dismiss');
}

function beginBackdropPointer(event: PointerEvent): void {
  if (
    event.target !== event.currentTarget ||
    !event.isPrimary ||
    event.button !== 0
  ) {
    return;
  }
  backdropPointerGesture.value = {
    kind: 'pressed-on-backdrop',
    pointerId: event.pointerId,
  };
}

function finishBackdropPointer(event: PointerEvent): void {
  const gesture = backdropPointerGesture.value;
  if (gesture.kind !== 'pressed-on-backdrop' || gesture.pointerId !== event.pointerId) return;

  backdropPointerGesture.value = { kind: 'idle' };
  // Pointer capture (notably for touch) may retarget pointerup to the
  // original backdrop. Hit-test the physical release point to distinguish
  // a release over the dialog from one that actually ends on empty backdrop.
  const releaseTarget = document.elementFromPoint?.(event.clientX, event.clientY) ?? event.target;
  if (releaseTarget === event.currentTarget) dismiss();
}

function cancelBackdropPointer(event: PointerEvent): void {
  const gesture = backdropPointerGesture.value;
  if (gesture.kind === 'pressed-on-backdrop' && gesture.pointerId === event.pointerId) {
    backdropPointerGesture.value = { kind: 'idle' };
  }
}

watch(() => props.open, (open) => {
  if (!open) backdropPointerGesture.value = { kind: 'idle' };
});

const stackPosition = useModalKeyboard(
  dialogRef,
  computed(() => props.open),
  dismiss,
);
</script>

<template>
  <Teleport to="body" :disabled="props.placement === 'local'">
    <div
      v-if="props.open"
      class="modal-backdrop"
      :style="{ '--modal-stack-index': stackPosition.kind === 'active' ? stackPosition.index : 0 }"
      @pointerdown.self="beginBackdropPointer"
      @pointerup="finishBackdropPointer"
      @pointercancel="cancelBackdropPointer"
    >
      <section
        ref="dialogRef"
        class="modal-content"
        :class="[
          `modal-content--${props.size}`,
          { 'wizard-card': props.presentation === 'wizard' },
        ]"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="props.accessibleName.kind === 'title' ? props.accessibleName.id : undefined"
        :aria-label="props.accessibleName.kind === 'label' ? props.accessibleName.text : undefined"
        tabindex="-1"
      >
        <header
          v-if="props.accessibleName.kind === 'title' || props.closePolicy.kind === 'header-button'"
          class="modal-header"
          :class="{ 'wizard-header': props.presentation === 'wizard' }"
        >
          <h2
            v-if="props.accessibleName.kind === 'title'"
            :id="props.accessibleName.id"
            class="modal-title"
            :class="{ 'wizard-title': props.presentation === 'wizard' }"
          ><slot name="title" /></h2>
          <button
            v-if="props.closePolicy.kind === 'header-button'"
            type="button"
            class="close-btn"
            :aria-label="props.closePolicy.label"
            :title="props.closePolicy.label"
            :disabled="props.closePolicy.disabled"
            @click="dismiss"
          >×</button>
        </header>

        <slot name="pre-body" />

        <div
          class="modal-body"
          :class="{ 'wizard-body': props.presentation === 'wizard' }"
          data-modal-scroll-owner="dialog-body"
        >
          <slot />
        </div>

        <footer
          v-if="$slots.footer"
          class="modal-footer"
          :class="{ 'wizard-footer': props.presentation === 'wizard' }"
        >
          <slot name="footer" />
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: calc(var(--z-modal) + var(--modal-stack-index, 0));
  /* Commissioner ruling, commission row 748: no diffuse backdrop tint at
     any opacity. This transparent surface exists for centering and capture. */
  background: transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  padding: var(--space-medium);
}

.modal-content {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  max-width: 92vw;
  max-height: 88vh;
  max-height: 88dvh;
  overflow: hidden;
  box-sizing: border-box;
  background: var(--surface-0);
  border: 1px solid var(--border-2);
  border-radius: var(--radius-default);
  font-family: var(--font-sans);
}

.modal-content--compact { width: 360px; }
.modal-content--standard { width: 420px; }
.modal-content--wide { width: 640px; }

.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex: none;
  gap: var(--space-medium);
  padding: var(--space-medium);
  border-bottom: 1px solid var(--surface-3);
  background: var(--surface-2);
}

.modal-title {
  min-width: 0;
  margin: 0;
  color: var(--text-0);
  font-size: var(--text-heading);
  font-weight: 600;
}

.close-btn {
  flex: none;
  min-width: 24px;
  min-height: 24px;
  padding: 0 var(--space-tight);
  border: 0;
  background: transparent;
  color: var(--text-disabled);
  font-size: var(--text-heading);
  line-height: 1;
  cursor: pointer;
}
.close-btn:disabled { cursor: not-allowed; opacity: var(--alpha-disabled); }

.modal-body {
  display: block;
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: var(--space-medium);
  color: var(--text-0);
  font-size: var(--text-emphasis);
}

.modal-footer {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-default);
  padding: var(--space-medium);
  border-top: 1px solid var(--surface-3);
  background: var(--surface-2);
}

/* The wizard's multi-step navigation is a genuine presentation variant:
   its step indicator sits between the header and the one scrolling body,
   and its footer is navigation rather than a dialog action row. */
.wizard-card {
  gap: var(--space-medium);
}
.wizard-header {
  padding: var(--space-loose) var(--space-loose) 0;
  border-bottom: 0;
  background: transparent;
}
.wizard-title { font-weight: 400; }
.wizard-body { padding: 0 var(--space-loose); }
.wizard-footer {
  justify-content: initial;
  gap: var(--space-default);
  padding: 0 var(--space-loose) var(--space-loose);
  border-top: 0;
  background: transparent;
}
</style>
