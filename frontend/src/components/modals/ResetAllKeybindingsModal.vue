<script setup lang="ts">
/**
 * src/components/modals/ResetAllKeybindingsModal.vue
 *
 * Destructive-confirm modal for the "Reset all to defaults" action
 * in the Keybindings sub-tab (Phase 4 of keybindings-plan.md).
 * Its shared lifecycle owns exactly one pending confirmation.
 *
 * License: Public Domain (The Unlicense)
 */
import { computed } from 'vue';
import ModalShell from './ModalShell.vue';
import type { ModalClosePolicy } from './modal-shell-policy';
import { createPromiseModalLifecycle } from '../../lib/promise-modal-lifecycle';

const lifecycle = createPromiseModalLifecycle<void, boolean>();
const isOpen = computed(() => lifecycle.state.value.status === 'pending');

defineExpose({
  open(): Promise<boolean> {
    return lifecycle.open(undefined);
  },
});

function handle(confirmed: boolean): void {
  lifecycle.settle(confirmed);
}

const modalClosePolicy: ModalClosePolicy = { kind: 'footer-button' };
</script>

<template>
<ModalShell
  :open="isOpen"
  :accessible-name="{ kind: 'title', id: 'reset-all-keybindings-title' }"
  :close-policy="modalClosePolicy"
  @dismiss="handle(false)"
  size="standard"
  placement="local"
>
  <template #title>{{ $t('keybindings.resetAll.title') }}</template>

<style scoped>
.btn-cancel {
  background: transparent;
  border: 1px solid var(--border-3);
  color: var(--text-0);
  padding: var(--space-default) var(--space-medium);
  border-radius: var(--radius-default);
  cursor: pointer;
}
.btn-destructive {
  background: transparent;
  border: 1px solid var(--state-attention);
  color: var(--state-attention);
  padding: var(--space-default) var(--space-medium);
  border-radius: var(--radius-default);
  cursor: pointer;
}
.btn-destructive:hover {
  background: var(--state-attention);
  color: var(--surface-1);
}
</style>
  <template #default>
    <p>{{ $t('keybindings.resetAll.body') }}</p>
  </template>
  <template #footer>
    <button class="btn-cancel" @click="handle(false)">{{ $t('keybindings.button.cancel') }}</button>
    <button class="btn-destructive" @click="handle(true)">{{ $t('keybindings.resetAll.confirm') }}</button>
  </template>
</ModalShell>
</template>

<style scoped>
/* magic-literal: 420px modal width — design decision shared with
   ConfirmLoadModal.vue and MintCardModal.vue (same value); narrow
   enough to feel focused on non-tiny screens, wide enough for the
   destructive-confirm body text. */
.btn-cancel { background: transparent; border: 1px solid var(--border-3); color: var(--text-0); padding: var(--space-default) var(--space-medium); border-radius: var(--radius-default); cursor: pointer; }
.btn-destructive { background: transparent; border: 1px solid var(--state-attention); color: var(--state-attention); padding: var(--space-default) var(--space-medium); border-radius: var(--radius-default); cursor: pointer; }
.btn-destructive:hover { background: var(--state-attention); color: var(--surface-1); }
</style>
