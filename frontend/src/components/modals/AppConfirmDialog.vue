<script setup lang="ts">
/**
 * src/components/modals/AppConfirmDialog.vue
 * Sanctioned in-app replacement for window.confirm / window.alert
 * (ADR-0019 audit S14). Mounted once at App.vue; renders the active
 * request from useAppDialogs' application-wide FIFO.
 *
 * Every action carries the id from the rendered request. This prevents a
 * delayed/double event from an old dialog from settling its successor.
 *
 * License: Public Domain (The Unlicense)
 */
import { computed, ref } from 'vue';
import {
  currentDialogRequest,
  settleConfirm,
  type DialogRequestId,
} from '../../composables/useAppDialogs';
import { useModalKeyboard } from '../../composables/useModalKeyboard';

const modalContentRef = ref<HTMLElement | null>(null);

const request = computed(() => {
  const active = currentDialogRequest.value;
  return active?.kind === 'confirm' ? active : null;
});
const isOpen = computed(() => request.value !== null);

function accept(requestId: DialogRequestId): void {
  settleConfirm(requestId, true);
}
function cancel(requestId: DialogRequestId): void {
  settleConfirm(requestId, false);
}
function cancelActive(): void {
  const active = request.value;
  if (active !== null) cancel(active.id);
}

// Escape resolves only the request currently being presented. Template
// pointer/keyboard actions are separately correlated to their rendered id.
useModalKeyboard(modalContentRef, isOpen, cancelActive);
</script>

<template>
  <div v-if="request" class="modal-backdrop" @mousedown.self="cancel(request.id)">
    <div
      ref="modalContentRef"
      class="modal-content"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="request.title ? 'app-confirm-title' : undefined"
      :aria-label="request.title ? undefined : request.message"
      tabindex="-1"
    >
      <div v-if="request.title" class="modal-header">
        <h2 id="app-confirm-title">{{ request.title }}</h2>
      </div>
      <div class="modal-body">
        <p>{{ request.message }}</p>
      </div>
      <div class="modal-footer">
        <button v-if="request.cancelLabel !== null" type="button" class="btn btn-secondary" @click="cancel(request.id)">
          {{ request.cancelLabel }}
        </button>
        <button
          type="button"
          class="btn"
          :class="request.danger ? 'btn-danger' : 'btn-primary'"
          @click="accept(request.id)"
        >{{ request.confirmLabel }}</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.modal-backdrop {
  position: fixed; inset: 0; z-index: var(--z-modal);
  /* NO backdrop tint — commissioner ruling (see SetupWizardModal.vue):
     diffuse transparent overlays are banned at ANY opacity. The
     element remains only as the centering/click-capture container. */
  background: transparent;
  display: flex; align-items: center; justify-content: center;
}
.modal-content {
  background: var(--surface-0); border: 1px solid var(--border-2); border-radius: var(--radius-default);
  width: 420px; max-width: 92vw;
  display: flex; flex-direction: column; font-family: var(--font-sans);
}
.modal-header { padding: var(--space-medium) var(--space-medium); border-bottom: 1px solid var(--surface-3); }
.modal-header h2 { margin: 0; font-size: var(--text-heading); color: var(--text-0); }
.modal-body { padding: var(--space-medium); color: var(--text-0); font-size: var(--text-emphasis); }
.modal-body p { margin: 0; white-space: pre-line; }
.modal-footer {
  display: flex; justify-content: flex-end; gap: var(--space-default); padding: var(--space-medium);
  border-top: 1px solid var(--surface-3);
}
/* Standard SPA button shape — same tokens as SetupWizardModal.vue's .btn/.btn-primary/.btn-secondary. */
.btn {
  padding: var(--space-default) var(--space-medium); font-size: var(--text-emphasis); font-family: inherit;
  border: 1px solid transparent; border-radius: var(--radius-default); cursor: pointer;
}
.btn-secondary { background: var(--surface-0); border-color: var(--border-2); color: var(--text-0); }
/* wC-contrast (F9): label text is --text-0, not accent-primary — 2.08:1 in the default cluster theme. */
.btn-primary { background: var(--surface-0); border-color: var(--border-2); color: var(--text-0); font-weight: bold; }
.btn-danger { background: var(--surface-0); border-color: var(--state-error); color: var(--state-error); font-weight: bold; }
</style>
