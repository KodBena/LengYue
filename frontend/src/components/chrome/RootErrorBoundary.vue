<script setup lang="ts">
/**
 * src/components/chrome/RootErrorBoundary.vue
 * Catches errors propagating from descendant components — render,
 * watcher, lifecycle, event handler, and setup errors — surfaces them
 * via the system log per ADR-0002, and displays a fallback UI with a
 * reload button so the user is not left staring at a white screen.
 *
 * Wraps App.vue's root content in a single boundary at the top of
 * the component tree. Vue 3's `onErrorCaptured` returns false to stop
 * propagation; the global `app.config.errorHandler` in main.ts is the
 * last-resort backstop for errors that don't propagate through this
 * boundary (App.vue's own setup, mount-time errors).
 *
 * Closes auditor-notes.md item #5.
 *
 * License: Public Domain (The Unlicense).
 */
import { errorToMessage } from '../../lib/error-message';
import { ref, onErrorCaptured } from 'vue';
import { useI18n } from 'vue-i18n';
import { pushSystemMessage } from '../../store';

const { t } = useI18n();
const error = ref<Error | null>(null);

onErrorCaptured((err, _instance, info) => {
  console.error('[RootErrorBoundary] Caught error:', err, info);

  const msg = errorToMessage(err);
  // pushSystemMessage is mutating store state; if it itself throws
  // (e.g., a future regression in store wiring), don't recurse — log
  // and proceed.
  try {
    pushSystemMessage('error', t('errors.unhandledUi', { msg }));
  } catch (pushErr) {
    console.error('[RootErrorBoundary] pushSystemMessage failed:', pushErr);
  }

  error.value = err instanceof Error ? err : new Error(msg);

  // Stop propagation. The global errorHandler in main.ts handles
  // anything that escapes this boundary (App.vue setup, mount).
  return false;
});

function reload(): void {
  location.reload();
}
</script>

<template>
  <slot v-if="!error" />
  <div v-else class="reb-overlay">
    <div class="reb-panel">
      <h2 class="reb-title">{{ $t('errors.boundary.title') }}</h2>
      <p class="reb-text">{{ $t('errors.boundary.body') }}</p>
      <pre v-if="error.message" class="reb-message">{{ error.message }}</pre>
      <button @click="reload" class="reb-reload">{{ $t('errors.boundary.reload') }}</button>
    </div>
  </div>
</template>

<style scoped>
.reb-overlay {
  position: fixed; inset: 0;
  background: rgba(0, 0, 0, 0.85);
  display: flex; align-items: center; justify-content: center;
  z-index: var(--z-overlay);
  font-family: var(--font-sans);
}
.reb-panel {
  background: var(--surface-2); border: 1px solid var(--state-attention); border-radius: var(--radius-default);
  width: min(560px, 92vw); padding: var(--space-loose);
  color: var(--text-0);
}
/* theme-exception: .reb-title and .reb-message use lightened-attention
   variants (#ff7070, #ff8888) — not in the substrate. The error
   panel's distinct urgency-but-readable text colors aren't covered
   by the saturated --state-attention anchor. */
.reb-title { margin: 0 0 var(--space-medium); font-size: var(--text-heading); color: #ff7070; }
.reb-text { margin: 0 0 var(--space-medium); font-size: var(--text-emphasis); color: var(--text-0); line-height: 1.5; }
.reb-message {
  background: var(--surface-0); border: 1px solid var(--border-1); border-radius: var(--radius-default);
  padding: var(--space-medium) var(--space-medium); font-family: var(--font-mono); font-size: var(--text-emphasis);
  color: #ff8888; white-space: pre-wrap; word-break: break-word;
  max-height: 180px; overflow: auto; margin: 0 0 18px;
}
/* theme-exception: .reb-reload:hover #5bc0ff is the same lightened-
   accent variant as MintCardModal's btn-submit hover. */
/* wC-contrast (F9 class, MOVE-95-chip pattern): --surface-1 text on an
   --accent-primary fill measures ~1.84:1 in the default cluster theme.
   --text-on-accent is the token minted for text directly on an accent
   fill (theme.css, ledger rows 1018/1144). */
.reb-reload {
  background: var(--accent-primary); border: none; color: var(--text-on-accent); font-weight: bold;
  padding: 8px 18px; border-radius: var(--radius-default); cursor: pointer; font-size: var(--text-emphasis);
}
.reb-reload:hover { background: #5bc0ff; }
</style>
