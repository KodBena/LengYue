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
import ModalShell from './ModalShell.vue';
import type { ModalAccessibleName, ModalClosePolicy } from './modal-shell-policy';

const { t } = useI18n();

const inputRef = ref<HTMLInputElement | null>(null);
const value = ref('');

const request = computed(() => {
  const active = currentDialogRequest.value;
  return active?.kind === 'prompt' ? active : null;
});
const isOpen = computed(() => request.value !== null);
const accessibleName = computed<ModalAccessibleName>(() =>
  request.value?.title
    ? { kind: 'title', id: 'app-prompt-title' }
    : { kind: 'label', text: request.value?.message || t('dialogs.prompt.defaultLabel') },
);
const closePolicy: ModalClosePolicy = { kind: 'footer-button' };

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

</script>

<template>
<ModalShell :open="isOpen" :accessible-name="accessibleName" :close-policy="closePolicy" @dismiss="cancelActive">
  <template v-if="request?.title" #title>{{ request.title }}</template>
  <template #default>
    <div class="prompt-fields">
      <label :for="INPUT_ID" class="prompt-label">{{ inputLabel }}</label>
      <input :id="INPUT_ID" ref="inputRef" v-model="value" type="text" class="dark-input"
        :placeholder="request?.placeholder" @keydown.enter="request && submit(request.id)" />
    </div>
  </template>
  <template #footer>
    <button v-if="request" type="button" class="btn btn-secondary" @click="cancel(request.id)">{{ request.cancelLabel }}</button>
    <button v-if="request" type="button" class="btn btn-primary" @click="submit(request.id)">{{ request.confirmLabel }}</button>
  </template>
</ModalShell>
</template>


<style scoped>
.prompt-fields { display: flex; flex-direction: column; gap: var(--space-default); }
.prompt-label { display: block; margin: 0; }
.dark-input {
  background: var(--surface-0); border: 1px solid var(--border-2); color: var(--text-0);
  padding: var(--space-default); border-radius: var(--radius-default);
  font-family: inherit; font-size: var(--text-emphasis); width: 100%; outline: none;
}
.dark-input:focus { border-color: var(--accent-primary); }
.btn {
  padding: var(--space-default) var(--space-medium); font-size: var(--text-emphasis); font-family: inherit;
  border: 1px solid transparent; border-radius: var(--radius-default); cursor: pointer;
}
.btn-secondary { background: var(--surface-0); border-color: var(--border-2); color: var(--text-0); }
.btn-primary { background: var(--surface-0); border-color: var(--border-2); color: var(--text-0); font-weight: bold; }
</style>

