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
import { computed } from 'vue';
import {
  currentDialogRequest,
  settleConfirm,
  type DialogRequestId,
} from '../../composables/useAppDialogs';
import ModalShell from './ModalShell.vue';
import type { ModalAccessibleName, ModalClosePolicy } from './modal-shell-policy';

const request = computed(() => {
  const active = currentDialogRequest.value;
  return active?.kind === 'confirm' ? active : null;
});
const isOpen = computed(() => request.value !== null);
const accessibleName = computed<ModalAccessibleName>(() =>
  request.value?.title
    ? { kind: 'title', id: 'app-confirm-title' }
    : { kind: 'label', text: request.value?.message ?? '' },
);
const FOOTER_CLOSE: ModalClosePolicy = { kind: 'footer-button' };
const PRIMARY_ACTION_ONLY: ModalClosePolicy = { kind: 'primary-action-only' };
const closePolicy = computed<ModalClosePolicy>(() =>
  request.value?.cancelLabel === null ? PRIMARY_ACTION_ONLY : FOOTER_CLOSE,
);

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

</script>

<template>
<ModalShell :open="isOpen" :accessible-name="accessibleName" :close-policy="closePolicy" @dismiss="cancelActive">
  <template v-if="request?.title" #title>{{ request.title }}</template>
  <template #default><p>{{ request?.message }}</p></template>
  <template #footer>
    <button v-if="request && request.cancelLabel !== null" type="button" class="btn btn-secondary" @click="cancel(request.id)">{{ request.cancelLabel }}</button>
    <button v-if="request" type="button" class="btn" :class="request.danger ? 'btn-danger' : 'btn-primary'" @click="accept(request.id)">{{ request.confirmLabel }}</button>
  </template>
</ModalShell>
</template>


<style scoped>
.modal-body p { margin: 0; white-space: pre-line; }
.btn {
  padding: var(--space-default) var(--space-medium); font-size: var(--text-emphasis); font-family: inherit;
  border: 1px solid transparent; border-radius: var(--radius-default); cursor: pointer;
}
.btn-secondary { background: var(--surface-0); border-color: var(--border-2); color: var(--text-0); }
.btn-primary { background: var(--surface-0); border-color: var(--border-2); color: var(--text-0); font-weight: bold; }
.btn-danger { background: var(--surface-0); border-color: var(--state-error); color: var(--state-error); font-weight: bold; }
</style>

