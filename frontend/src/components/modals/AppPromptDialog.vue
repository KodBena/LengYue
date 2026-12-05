<script setup lang="ts">
/**
 * src/components/modals/AppPromptDialog.vue
 * Sanctioned in-app replacement for window.prompt (ADR-0019 S14).
 * Mounted once at App.vue; renders the active prompt in useAppDialogs'
 * application-wide FIFO. The request id binds rendered actions to the
 * request whose prompt/input they were created for.
 *
 * License: Public Domain (The Unlicense)
 */
import { computed, nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  currentDialogRequest,
  settlePrompt,
  type DialogRequestId,
} from '../../composables/useAppDialogs';
import { useModalKeyboard } from '../../composables/useModalKeyboard';

const { t } = useI18n();

const modalContentRef = ref<HTMLElement | null>(null);
const inputRef = ref<HTMLInputElement | null>(null);
const value = ref('');

const request = computed(() => {
  const active = currentDialogRequest.value;
  return active?.kind === 'prompt' ? active : null;
});
const isOpen = computed(() => request.value !== null);

// Provide a real programmatic name for every prompt input (ADR-0019 C20).
const INPUT_ID = 'app-prompt-input';
const inputLabel = computed(() =>
  request.value?.message || request.value?.title || t('dialogs.prompt.defaultLabel'),
);

// Seed once when this request becomes active, never on an ordinary render.
watch(request, (active) => {
  if (active === null) return;
  value.value = active.defaultValue;
  void nextTick(() => inputRef.value?.select());
});

function submit(requestId: DialogRequestId): void {
  settlePrompt(requestId, value.value);
}
function cancel(requestId: DialogRequestId): void {
  settlePrompt(requestId, null);
}
function cancelActive(): void {
  const active = request.value;
  if (active !== null) cancel(active.id);
}

useModalKeyboard(modalContentRef, isOpen, cancelActive);
</script>

<template>
  <div v-if="request" class="modal-backdrop" @mousedown.self="cancel(request.id)">
    <div
      ref="modalContentRef"
      class="modal-content"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="request.title ? 'app-prompt-title' : undefined"
      :aria-label="request.title ? undefined : request.message"
      tabindex="-1"
    >
      <div v-if="request.title" class="modal-header">
        <h2 id="app-prompt-title">{{ request.title }}</h2>
      </div>
      <div class="modal-body">
        <label :for="INPUT_ID" class="prompt-label">{{ inputLabel }}</label>
        <input
          :id="INPUT_ID"
          ref="inputRef"
          v-model="value"
          type="text"
          class="dark-input"
          :placeholder="request.placeholder"
          @keydown.enter="submit(request.id)"
        />
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-secondary" @click="cancel(request.id)">{{ request.cancelLabel }}</button>
        <button type="button" class="btn btn-primary" @click="submit(request.id)">{{ request.confirmLabel }}</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.modal-backdrop {
  position: fixed; inset: 0; z-index: var(--z-modal);
  /* NO backdrop tint — commissioner ruling (see SetupWizardModal.vue). */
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
.modal-body { padding: var(--space-medium); color: var(--text-0); font-size: var(--text-emphasis); display: flex; flex-direction: column; gap: var(--space-default); }
.prompt-label { display: block; margin: 0; }
.dark-input {
  background: var(--surface-0); border: 1px solid var(--border-2); color: var(--text-0);
  padding: var(--space-default); border-radius: var(--radius-default);
  font-family: inherit; font-size: var(--text-emphasis); width: 100%; outline: none;
}
.dark-input:focus { border-color: var(--accent-primary); }
.modal-footer {
  display: flex; justify-content: flex-end; gap: var(--space-default); padding: var(--space-medium);
  border-top: 1px solid var(--surface-3);
}
.btn {
  padding: var(--space-default) var(--space-medium); font-size: var(--text-emphasis); font-family: inherit;
  border: 1px solid transparent; border-radius: var(--radius-default); cursor: pointer;
}
.btn-secondary { background: var(--surface-0); border-color: var(--border-2); color: var(--text-0); }
/* wC-contrast (F9): label text is --text-0, not accent-primary — 2.08:1 in the default cluster theme. */
.btn-primary { background: var(--surface-0); border-color: var(--border-2); color: var(--text-0); font-weight: bold; }
</style>
