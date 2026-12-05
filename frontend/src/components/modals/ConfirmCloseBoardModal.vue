<script setup lang="ts">
/**
 * src/components/modals/ConfirmCloseBoardModal.vue
 * Confirm-before-destroy guard for board close (ADR-0019 audit S6 / C10 —
 * closing a board was previously irreversible and unconfirmed: one click
 * on a 16x16 corner button destroyed the board's tree with no undo).
 *
 * SidebarWidget.vue opens this only when the board being closed holds
 * more than its root node (the same cheap "has moves" dirtiness signal
 * `useDirtyBoardGuard.ts` already uses for the load-over-board guard) —
 * a freshly-created blank board closes immediately with no prompt, since
 * there is nothing to lose. See `useCloseBoardGuard.ts` for the policy
 * and its rationale.
 *
 * The shared lifecycle owns the accepted board name and its one resolver.
 * A second open while pending is rejected without replacing the first.
 *
 * SidebarWidget can also mount inside BoardRailPopoverTrigger's translated
 * popover. Its transform establishes a fixed-position containing block, so
 * this modal declares body placement through ModalShell.
 *
 * License: Public Domain (The Unlicense).
 */
import { computed } from 'vue';
import ModalShell from './ModalShell.vue';
import type { ModalClosePolicy } from './modal-shell-policy';
import { createPromiseModalLifecycle } from '../../lib/promise-modal-lifecycle';

const lifecycle = createPromiseModalLifecycle<string, boolean>();
const isOpen = computed(() => lifecycle.state.value.status === 'pending');
const boardName = computed(() => {
  const state = lifecycle.state.value;
  return state.status === 'pending' ? state.input : '';
});

defineExpose({
  open(name: string): Promise<boolean> {
    return lifecycle.open(name);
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
  :accessible-name="{ kind: 'title', id: 'confirm-close-board-title' }"
  :close-policy="modalClosePolicy"
  @dismiss="handle(false)"
  size="standard"
  placement="body"
>
  <template #title>{{ $t('confirmCloseBoard.title') }}</template>

<style scoped>
.btn-cancel {
  background: transparent;
  border: 1px solid var(--border-3);
  color: var(--text-0);
  padding: var(--space-default) var(--space-medium);
  border-radius: var(--radius-default);
  cursor: pointer;
}
.btn-close {
  background: transparent;
  border: 1px solid var(--state-attention);
  color: var(--state-attention);
  padding: var(--space-default) var(--space-medium);
  border-radius: var(--radius-default);
  cursor: pointer;
}
</style>
  <template #default>
    <p>{{ $t('confirmCloseBoard.body', { name: boardName }) }}</p>
  </template>
  <template #footer>
    <button class="btn-cancel" @click="handle(false)">{{ $t('confirmCloseBoard.button.cancel') }}</button>
    <button class="btn-close" @click="handle(true)">{{ $t('confirmCloseBoard.button.close') }}</button>
  </template>
</ModalShell>
</template>

<style scoped>
.btn-cancel { background: transparent; border: 1px solid var(--border-3); color: var(--text-0); padding: var(--space-default) var(--space-medium); border-radius: var(--radius-default); cursor: pointer; }
.btn-close { background: transparent; border: 1px solid var(--state-attention); color: var(--state-attention); padding: var(--space-default) var(--space-medium); border-radius: var(--radius-default); cursor: pointer; }
</style>
