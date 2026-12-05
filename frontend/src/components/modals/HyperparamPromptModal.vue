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
import ModalShell from './ModalShell.vue';
import type { ModalClosePolicy } from './modal-shell-policy';
import { createPromiseModalLifecycle } from '../../lib/promise-modal-lifecycle';

export type HyperparamValues = Record<string, number | string>;

const lifecycle = createPromiseModalLifecycle<HyperparamDecl[], HyperparamValues | null>();
const isOpen = computed(() => lifecycle.state.value.status === 'pending');
const declarations = computed<HyperparamDecl[]>(() => {
  const state = lifecycle.state.value;
  return state.status === 'pending' ? state.input : [];
});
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

const modalClosePolicy: ModalClosePolicy = { kind: 'footer-button' };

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


</script>

<template>
<!--
  Body Teleport is required here by the live-witnessed containing-block
  defect: ForestDirectory mounts this modal several levels inside the
  LYT leaf tree, whose ancestors can establish a fixed-position containing
  block. The regression witness is HyperparamPromptModal-teleport.test.ts.
-->
<ModalShell :open="isOpen" :accessible-name="{ kind: 'title', id: 'harness-prompt-title' }"
  :close-policy="modalClosePolicy" @dismiss="cancel" placement="body">
  <template #title>{{ $t('harnessPrompt.title') }}</template>
  <template #default>
    <div class="hyperparameter-fields">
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
  </template>
  <template #footer>
    <button class="btn-cancel" @click="cancel">{{ $t('harnessPrompt.button.cancel') }}</button>
              <button class="btn-submit" :disabled="!allValid" @click="submit">
                {{ $t('harnessPrompt.button.run') }}
              </button>
  </template>
</ModalShell>
</template>

<style scoped>
/* 420px modal width — design decision shared with the other modals; see
   ConfirmLoadModal.vue for the rationale. */
.hyperparameter-fields { display: flex; flex-direction: column; gap: var(--space-default); }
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
.btn-cancel { background: transparent; border: 1px solid var(--border-3); color: var(--text-0); padding: var(--space-default) var(--space-medium); border-radius: var(--radius-default); cursor: pointer; }
/* wC-contrast (F9 class, MOVE-95-chip pattern): --surface-1 text on
   an --accent-primary fill measures ~1.84:1 in the default cluster
   theme. --text-on-accent is the token minted for text directly on
   an accent fill (theme.css, ledger rows 1018/1144). */
.btn-submit { background: var(--accent-primary); border: none; color: var(--text-on-accent); font-weight: bold; padding: var(--space-default) var(--space-medium); border-radius: var(--radius-default); cursor: pointer; }
.btn-submit:disabled { opacity: 0.5; cursor: not-allowed; }
</style>
