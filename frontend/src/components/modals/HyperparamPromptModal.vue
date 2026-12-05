<script setup lang="ts">
/**
 * src/components/modals/HyperparamPromptModal.vue
 * Bind-time prompt for a deck's hyperparameter harness. The caller
 * invokes `open(decls)` and awaits a `Record<name, value>` or
 * `null` on cancel. Per-field validation gates the submit button —
 * values must satisfy the declaration's type, range (numbers), and
 * options (enum / constrained string).
 *
 * The shared lifecycle owns the accepted declarations and one resolver;
 * field parsing and validation remain this modal's domain-specific concern.
 *
 * License: Public Domain (The Unlicense).
 */
import { ref, computed, watch } from 'vue';
import type { HyperparamDecl } from '../../types';
import { useModalKeyboard } from '../../composables/useModalKeyboard';
import { createPromiseModalLifecycle } from '../../lib/promise-modal-lifecycle';

export type HyperparamValues = Record<string, number | string>;

const lifecycle = createPromiseModalLifecycle<HyperparamDecl[], HyperparamValues | null>();
const isOpen = computed(() => lifecycle.state.value.status === 'pending');
const declarations = computed<HyperparamDecl[]>(() => {
  const state = lifecycle.state.value;
  return state.status === 'pending' ? state.input : [];
});
const modalContentRef = ref<HTMLElement | null>(null);
// Per-name raw input strings; numbers are parsed at submit time so
// the user can type freely. Seeded only after an open is accepted.
const inputs = ref<Record<string, string>>({});

watch(
  lifecycle.state,
  (state) => {
    if (state.status !== 'pending') return;
    const seeded: Record<string, string> = {};
    for (const declaration of state.input) {
      seeded[declaration.name] = String(declaration.default);
    }
    inputs.value = seeded;
  },
  { flush: 'sync' },
);

defineExpose({
  open(decls: HyperparamDecl[]): Promise<HyperparamValues | null> {
    return lifecycle.open(decls);
  },
});

function fieldError(decl: HyperparamDecl, raw: string): string | null {
  if (decl.type === 'number') {
    if (raw.trim() === '') return 'required';
    const n = Number(raw);
    if (!Number.isFinite(n)) return 'not a number';
    if (decl.range) {
      const [lo, hi] = decl.range;
      if (Number.isFinite(lo) && n < lo) return `below ${lo}`;
      if (Number.isFinite(hi) && n > hi) return `above ${hi}`;
    }
    return null;
  }
  if (decl.type === 'enum') {
    if (!decl.options.includes(raw)) return 'not in options';
    return null;
  }
  // 'string': options is an optional constraint; empty string allowed.
  if (decl.options && decl.options.length > 0 && !decl.options.includes(raw)) {
    return 'not in options';
  }
  return null;
}

const allValid = computed(() =>
  declarations.value.every(decl => fieldError(decl, inputs.value[decl.name] ?? '') === null),
);

function labelFor(decl: HyperparamDecl): string {
  return decl.label ?? decl.name;
}

function submit(): void {
  if (!allValid.value) return;
  if (lifecycle.state.value.status !== 'pending') return;

  const values: HyperparamValues = {};
  for (const declaration of declarations.value) {
    const raw = inputs.value[declaration.name] ?? '';
    values[declaration.name] = declaration.type === 'number' ? Number(raw) : raw;
  }
  lifecycle.settle(values);
}

function cancel(): void {
  lifecycle.settle(null);
}

// Escape → same close path as the Cancel button (ADR-0019 S5);
// focus trap + initial focus + focus restoration — shared mechanism.
useModalKeyboard(modalContentRef, isOpen, cancel);
</script>

<template>
  <!-- Rider (commissioner live finding, screenshot
       5f94_cards_occluded_modal.png): this modal used to mount
       in-place, deep inside ForestDirectory's own LYT leaf subtree
       (`.forest-container` > `.forest-cq-wrapper` > the LytNode leaf
       cell chain) — unlike every sibling modal (MintCardModal,
       LearnPathModal, ConfirmLoadModal, …), which all mount directly
       off App.vue's own template root, right under `#main-area`. The
       `.modal-backdrop` below is `position: fixed`, which is SUPPOSED
       to size/center against the viewport regardless of DOM depth —
       but a `position: fixed` element's containing block silently
       becomes its nearest ancestor that establishes one (`transform`,
       `filter`, `contain: paint/layout/strict/content`, `will-change`
       naming one of those, …), and the live-witnessed symptom (a
       ~420px `.modal-content` rendering pinned to the control panel's
       own box, partially past the true viewport's right edge) is
       exactly that failure mode. Rather than chase which specific
       ancestor in this deep, LYT-grid-nested subtree quietly
       qualifies (a fragile thing to pin down and easy to reintroduce
       the next time an ancestor gains one of those properties for an
       unrelated reason), `<Teleport to="body">` gives this modal the
       SAME guarantee every sibling modal gets implicitly from being
       mounted near the true document root: its backdrop is always a
       DIRECT CHILD of `<body>`, so `position: fixed` always resolves
       against the real viewport no matter how deep the *trigger*
       (ForestDirectory, now reachable from the relocated Cards
       toolbar entry — see App.vue) is nested. See
       `tests/integration/HyperparamPromptModal-teleport.test.ts` for
       the regression coverage. -->
  <Teleport to="body">
    <div v-if="isOpen" class="modal-backdrop" @mousedown.self="cancel">
      <div ref="modalContentRef" class="modal-content" role="dialog" aria-modal="true" aria-labelledby="harness-prompt-title" tabindex="-1">
        <div class="modal-header">
          <h2 id="harness-prompt-title">{{ $t('harnessPrompt.title') }}</h2>
        </div>
        <div class="modal-body">
          <p class="lede">{{ $t('harnessPrompt.lede') }}</p>
          <div v-for="d in declarations" :key="d.name" class="field-row">
            <!-- S9 (component-shoddiness audit, 2026-08-21): the raw wire
                 symbol (`deck_size`) used to render permanently beside its
                 human label — clutter for a dialog whose whole point is to
                 present the deck's declared hyperparameters in plain
                 language. It's still discoverable (a technical user who
                 wants the exact symbol for a pipeline script can hover),
                 just not shouting alongside the label it duplicates in
                 spirit. -->
            <label :for="`hpv-${d.name}`" :title="d.name">
              <span class="field-label">{{ labelFor(d) }}</span>
            </label>
            <select
              v-if="d.type === 'enum'"
              :id="`hpv-${d.name}`"
              class="dark-input"
              v-model="inputs[d.name]"
            >
              <option v-for="opt in d.options" :key="opt" :value="opt">{{ opt }}</option>
            </select>
            <input
              v-else
              :id="`hpv-${d.name}`"
              type="text"
              class="dark-input"
              :class="{ 'invalid': fieldError(d, inputs[d.name] ?? '') !== null }"
              v-model="inputs[d.name]"
            />
            <span v-if="fieldError(d, inputs[d.name] ?? '')" class="field-error">
              {{ fieldError(d, inputs[d.name] ?? '') }}
            </span>
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn-cancel" @click="cancel">{{ $t('harnessPrompt.button.cancel') }}</button>
          <button class="btn-submit" :disabled="!allValid" @click="submit">
            {{ $t('harnessPrompt.button.run') }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.modal-backdrop {
  position: fixed; top: 0; left: 0; width: 100vw; height: 100vh;
  background: rgba(0, 0, 0, 0.7);
  display: flex; align-items: center; justify-content: center; z-index: var(--z-modal);
}
/* 420px modal width — design decision shared with the other modals; see
   ConfirmLoadModal.vue for the rationale. */
.modal-content {
  background: var(--surface-0); border: 1px solid var(--border-2); border-radius: var(--radius-default);
  width: 420px;
  display: flex; flex-direction: column; font-family: var(--font-sans);
}
.modal-header { padding: var(--space-medium) var(--space-medium); border-bottom: 1px solid var(--surface-3); background: var(--surface-2); }
.modal-header h2 { margin: 0; font-size: var(--text-heading); color: var(--text-0); text-transform: uppercase; }
.modal-body { padding: var(--space-medium); color: var(--text-0); font-size: var(--text-emphasis); display: flex; flex-direction: column; gap: var(--space-default); }
.lede { margin: 0 0 var(--space-default); color: var(--text-0); font-size: var(--text-body); }
.field-row { display: flex; flex-direction: column; gap: var(--space-tight); }
.field-row label { display: flex; justify-content: space-between; align-items: baseline; gap: var(--space-default); }
.field-label { color: var(--text-0); font-size: var(--text-emphasis); }
.dark-input {
  background: var(--surface-0); border: 1px solid var(--border-2); color: var(--text-0);
  padding: var(--space-default); border-radius: var(--radius-default);
  font-family: var(--font-mono); font-size: var(--text-emphasis); width: 100%; outline: none;
}
.dark-input:focus { border-color: var(--accent-primary); }
.dark-input.invalid { border-color: var(--state-error); }
.field-error { color: var(--state-error); font-size: var(--text-tiny); }
.modal-footer {
  display: flex; justify-content: flex-end; gap: var(--space-medium); padding: var(--space-medium) var(--space-medium);
  border-top: 1px solid var(--surface-3); background: var(--surface-2);
}
.btn-cancel { background: transparent; border: 1px solid var(--border-3); color: var(--text-0); padding: var(--space-default) var(--space-medium); border-radius: var(--radius-default); cursor: pointer; }
/* wC-contrast (F9 class, MOVE-95-chip pattern): --surface-1 text on
   an --accent-primary fill measures ~1.84:1 in the default cluster
   theme. --text-on-accent is the token minted for text directly on
   an accent fill (theme.css, ledger rows 1018/1144). */
.btn-submit { background: var(--accent-primary); border: none; color: var(--text-on-accent); font-weight: bold; padding: var(--space-default) var(--space-medium); border-radius: var(--radius-default); cursor: pointer; }
.btn-submit:disabled { opacity: 0.5; cursor: not-allowed; }
</style>
