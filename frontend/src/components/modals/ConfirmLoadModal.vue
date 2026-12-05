<script setup lang="ts">
/**
 * src/components/modals/ConfirmLoadModal.vue
 * Modal dialog presented when the user attempts to load a card while
 * the active board has non-trivial state. Resolves to a structured
 * { action, remember } pair; the caller is responsible for honoring
 * the remember flag (typically by persisting `action` as the user's
 * default for the next dirty-board encounter).
 *
 * The shared lifecycle owns the pending request and clears its resolver on
 * every settlement. The local remember flag resets only after an accepted open.
 *
 * License: Public Domain (The Unlicense).
 */
import { computed, ref, watch } from 'vue';
import { useModalKeyboard } from '../../composables/useModalKeyboard';
import type { LoadBoardConfirmationResult } from '../../lib/ports/board-confirmation';
import { createPromiseModalLifecycle } from '../../lib/promise-modal-lifecycle';

export type LoadResult = LoadBoardConfirmationResult;
type LoadAction = LoadBoardConfirmationResult['action'];

const lifecycle = createPromiseModalLifecycle<void, LoadResult>();
const isOpen = computed(() => lifecycle.state.value.status === 'pending');
const remember = ref(false);
const modalContentRef = ref<HTMLElement | null>(null);

watch(
  lifecycle.state,
  (state) => {
    if (state.status === 'pending') remember.value = false;
  },
  { flush: 'sync' },
);

defineExpose({
  open(): Promise<LoadResult> {
    return lifecycle.open(undefined);
  },
});

function handle(action: LoadAction): void {
  lifecycle.settle({
    action,
    remember: remember.value && action !== 'cancel',
  });
}

// Escape → same close path as the Cancel button (ADR-0019 S5);
// focus trap + initial focus + focus restoration — shared mechanism.
useModalKeyboard(modalContentRef, isOpen, () => handle('cancel'));
</script>

<template>
  <div v-if="isOpen" class="modal-backdrop" @mousedown.self="handle('cancel')">
    <div ref="modalContentRef" class="modal-content" role="dialog" aria-modal="true" aria-labelledby="confirm-load-title" tabindex="-1">
      <div class="modal-header">
        <h2 id="confirm-load-title">{{ $t('confirmLoad.title') }}</h2>
      </div>
      <div class="modal-body">
        <p>{{ $t('confirmLoad.body') }}</p>

        <div class="checkbox-row">
          <input type="checkbox" id="remember-cb" v-model="remember" />
          <label for="remember-cb">{{ $t('confirmLoad.rememberLabel') }}</label>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn-cancel" @click="handle('cancel')">{{ $t('confirmLoad.button.cancel') }}</button>
        <button class="btn-overwrite" @click="handle('overwrite')">{{ $t('confirmLoad.button.overwrite') }}</button>
        <button class="btn-submit" @click="handle('new')">{{ $t('confirmLoad.button.openInNewTab') }}</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.modal-backdrop {
  position: fixed; top: 0; left: 0; width: 100vw; height: 100vh;
  background: rgba(0, 0, 0, 0.7);
  display: flex; align-items: center; justify-content: center; z-index: var(--z-modal);
}
/* magic-literal: 420px modal width — design decision shared with
   MintCardModal.vue (same value); narrow enough to feel focused on
   non-tiny screens, wide enough for typical form content. LoginModal
   uses 360px for its narrower auth form. Modal-width substrate not
   pursued — 3 sites at 2 distinct values is a thin cluster. */
.modal-content {
  background: var(--surface-0); border: 1px solid var(--border-2); border-radius: var(--radius-default);
  width: 420px;
  display: flex; flex-direction: column; font-family: var(--font-sans);
}
.modal-header { padding: var(--space-medium) var(--space-medium); border-bottom: 1px solid var(--surface-3); background: var(--surface-2); }
.modal-header h2 { margin: 0; font-size: var(--text-heading); color: var(--text-0); text-transform: uppercase; }
.modal-body { padding: var(--space-medium); color: var(--text-0); font-size: var(--text-emphasis); }
.checkbox-row { margin-top: var(--space-medium); display: flex; align-items: center; gap: var(--space-default); }
.checkbox-row label { cursor: pointer; color: var(--text-0); }
.modal-footer {
  display: flex; justify-content: flex-end; gap: var(--space-medium); padding: var(--space-medium) var(--space-medium);
  border-top: 1px solid var(--surface-3); background: var(--surface-2);
}
.btn-cancel { background: transparent; border: 1px solid var(--border-3); color: var(--text-0); padding: var(--space-default) var(--space-medium); border-radius: var(--radius-default); cursor: pointer; }
.btn-overwrite { background: transparent; border: 1px solid var(--state-attention); color: var(--state-attention); padding: var(--space-default) var(--space-medium); border-radius: var(--radius-default); cursor: pointer; }
/* wC-contrast (F9 class, MOVE-95-chip pattern): --surface-1 text on
   an --accent-primary fill measures ~1.84:1 in the default cluster
   theme. --text-on-accent is the token minted for text directly on
   an accent fill (theme.css, ledger rows 1018/1144). */
.btn-submit { background: var(--accent-primary); border: none; color: var(--text-on-accent); font-weight: bold; padding: var(--space-default) var(--space-medium); border-radius: var(--radius-default); cursor: pointer; }
</style>
