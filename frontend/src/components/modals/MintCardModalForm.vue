<script setup lang="ts">
/**
 * src/components/modals/MintCardModalForm.vue
 *
 * Card-mint form presentation: lineage and duplicate status, validated
 * numeric controls, palette choice, domain preparation slot, and tag field.
 * State transitions and card-creation policy are supplied by the controller.
 *
 * License: Public Domain (The Unlicense)
 */
import {
  mintPaletteOptionValue,
  type MintCardFormSession,
  type MintNumericField,
  type MintNumericFieldDescriptor,
} from '../../composables/cards/mint-card-form';
import type { AnalysisPalette } from '../../types/analysis-env';
import type { CardId } from '../../types';
import type { DuplicateCheckStatus } from '../../composables/review/useMinting';
import type { RegisterMintBatchPreparation } from '../../composables/cards/mint-batch-preparation';

const props = defineProps<{
  form: MintCardFormSession;
  mintCount: number;
  isSingleCard: boolean;
  singleCardParentId: CardId | undefined;
  duplicateCheckStatus: DuplicateCheckStatus;
  duplicateCardId: CardId | null;
  palettes: readonly AnalysisPalette[];
  numericFields: readonly MintNumericFieldDescriptor[];
  tagSuggestions: readonly string[];
  isSubmitting: boolean;
  registerBeforeSubmit: RegisterMintBatchPreparation;
}>();

const emit = defineEmits<{
  (event: 'submit'): void;
  (event: 'update-numeric-field', field: MintNumericField, value: string): void;
  (event: 'update-palette-choice', value: string): void;
  (event: 'tag-input-change', value: string): void;
  (event: 'tag-keydown', value: KeyboardEvent): void;
  (event: 'tag-focus'): void;
  (event: 'tag-blur'): void;
  (event: 'toggle-dynamic-query'): void;
  (event: 'select-tag-suggestion', value: string): void;
  (event: 'remove-tag', index: number): void;
}>();

defineSlots<{
  komiCalibration(props: { registerBeforeSubmit: RegisterMintBatchPreparation }): unknown;
}>();

function hasFieldError(field: MintNumericField): boolean {
  return props.form.draft.validationErrors.some(error => error.field === field);
}

function updateNumericField(field: MintNumericField, event: Event): void {
  const input = event.currentTarget;
  if (!(input instanceof HTMLInputElement)) {
    throw new TypeError('MintCardModalForm expected an input event from a numeric field.');
  }
  emit('update-numeric-field', field, input.value);
}

function updatePaletteChoice(event: Event): void {
  const select = event.currentTarget;
  if (!(select instanceof HTMLSelectElement)) {
    throw new TypeError('MintCardModalForm expected a change event from its palette selector.');
  }
  emit('update-palette-choice', select.value);
}

function updateTagInput(event: Event): void {
  const input = event.currentTarget;
  if (!(input instanceof HTMLInputElement)) {
    throw new TypeError('MintCardModalForm expected an input event from its tag field.');
  }
  emit('tag-input-change', input.value);
}
</script>

<template>
  <form id="mint-card-modal-form" class="mint-card-form" novalidate @submit.prevent="emit('submit')">
    <div class="lineage-region">
      <div v-if="!props.isSingleCard" class="lineage-box branch">
        <span class="lineage-icon">🗂️</span>
        <div class="lineage-text">
          <strong>{{ $t('mint.batch.title') }}</strong>
          <span>{{ $t('mint.batch.summary', { n: props.mintCount }) }}</span>
        </div>
      </div>

      <div v-else class="lineage-box" :class="props.singleCardParentId ? 'branch' : 'root'">
        <span class="lineage-icon">{{ props.singleCardParentId ? '↳' : '🌱' }}</span>
        <div class="lineage-text">
          <strong>{{ props.singleCardParentId ? $t('mint.lineage.branch') : $t('mint.lineage.root') }}</strong>
          <span v-if="props.singleCardParentId">{{ $t('mint.lineage.derivedFrom', { id: props.singleCardParentId }) }}</span>
          <span v-else>{{ $t('mint.lineage.newOrigin') }}</span>
        </div>
      </div>
    </div>

    <div v-if="props.isSingleCard && props.duplicateCheckStatus === 'checking'" class="duplicate-notice duplicate-checking">
      {{ $t('mint.duplicateCheck.checking') }}
    </div>
    <div v-else-if="props.isSingleCard && props.duplicateCardId !== null" class="duplicate-notice duplicate-warning">
      {{ $t('mint.duplicateCheck.warning', { id: props.duplicateCardId }) }}
    </div>

    <p
      v-if="props.form.draft.validationErrors.length > 0"
      id="mint-numeric-validation"
      class="validation-message"
      role="alert"
    >{{ $t('mint.validation.correctFields') }}</p>

    <div class="form-grid">
      <template v-for="field in props.numericFields" :key="field.field">
        <label
          :for="'mint-' + field.field"
          :title="field.hintKey ? $t(field.hintKey) : undefined"
        >{{ $t(field.labelKey) }}</label>
        <input
          :id="'mint-' + field.field"
          type="number"
          required
          class="dark-input"
          :value="props.form.draft[field.field]"
          :min="field.min"
          :max="field.max"
          :step="field.step"
          :disabled="props.isSubmitting"
          :aria-invalid="hasFieldError(field.field) ? 'true' : 'false'"
          :aria-describedby="props.form.draft.validationErrors.length > 0 ? 'mint-numeric-validation' : undefined"
          :title="field.hintKey ? $t(field.hintKey) : undefined"
          @input="updateNumericField(field.field, $event)"
        />
      </template>

      <label for="mint-analysis-palette">{{ $t('mint.field.analysisPalette') }}</label>
      <select
        id="mint-analysis-palette"
        class="dark-select"
        :value="mintPaletteOptionValue(props.form.paletteChoice)"
        :disabled="props.isSubmitting"
        @change="updatePaletteChoice"
      >
        <option value="active">{{ $t('mint.palette.activeOption') }}</option>
        <option v-for="palette in props.palettes" :key="palette.id" :value="palette.id">{{ palette.name }}</option>
      </select>

      <slot name="komiCalibration" :register-before-submit="props.registerBeforeSubmit" />
    </div>

    <div class="form-group tag-form-group">
      <div class="tag-label-row">
        <label class="tag-label">{{ $t('mint.field.tags') }}</label>
        <button
          type="button"
          class="tag-mode-toggle"
          :class="{ active: props.form.dynamicQueryMode }"
          :aria-pressed="props.form.dynamicQueryMode"
          :disabled="props.isSubmitting"
          @click="emit('toggle-dynamic-query')"
        >{{ $t('mint.tags.dynamicToggle') }}</button>
      </div>

      <div class="tag-input-wrapper">
        <div class="tag-badges">
          <span v-for="(tag, index) in props.form.draft.tags" :key="tag" class="tag-badge">
            {{ tag }}
            <button
              type="button"
              class="tag-remove"
              :disabled="props.isSubmitting"
              @click="emit('remove-tag', index)"
            >×</button>
          </span>
        </div>

        <input
          type="text"
          class="tag-input"
          :value="props.form.tagInput"
          :disabled="props.isSubmitting"
          :placeholder="props.form.dynamicQueryMode ? $t('mint.tags.placeholderDynamic') : $t('mint.tags.placeholder')"
          @input="updateTagInput"
          @keydown="emit('tag-keydown', $event)"
          @focus="emit('tag-focus')"
          @blur="emit('tag-blur')"
        />

        <ul v-if="props.form.suggestionsOpen && props.tagSuggestions.length > 0" class="suggestions-list">
          <li
            v-for="suggestion in props.tagSuggestions"
            :key="suggestion"
            @mousedown.prevent="emit('select-tag-suggestion', suggestion)"
          >{{ suggestion }}</li>
        </ul>
      </div>
      <p class="hint">{{ props.form.dynamicQueryMode ? $t('mint.tags.hintDynamic') : $t('mint.tags.hint') }}</p>
    </div>
  </form>
</template>

<style scoped>
.lineage-box {
  display: flex; align-items: center; gap: var(--space-tight); padding: var(--space-tight);
  border-radius: var(--radius-default); margin-bottom: var(--space-tight); border: 1px solid transparent;
}
.lineage-box.root { background: color-mix(in srgb, var(--state-success) 10%, transparent); border-color: color-mix(in srgb, var(--state-success) 30%, transparent); }
.lineage-box.branch { background: color-mix(in srgb, var(--accent-primary) 10%, transparent); border-color: color-mix(in srgb, var(--accent-primary) 30%, transparent); }
.lineage-icon { font-size: var(--text-heading); }
.lineage-text { display: flex; flex-direction: column; font-size: var(--text-emphasis); color: var(--text-0); }
.lineage-text strong { color: var(--text-0); font-size: var(--text-emphasis); text-transform: uppercase; }
.duplicate-notice {
  padding: var(--space-tight); border-radius: var(--radius-default); margin-bottom: var(--space-tight);
  border: 1px solid transparent; font-size: var(--text-emphasis);
}
.duplicate-checking { color: var(--text-0); background: color-mix(in srgb, var(--text-disabled) 8%, transparent); border-color: color-mix(in srgb, var(--text-disabled) 20%, transparent); }
.duplicate-warning { color: var(--text-0); background: color-mix(in srgb, var(--state-warning) 12%, transparent); border-color: color-mix(in srgb, var(--state-warning) 40%, transparent); }
.validation-message { margin: 0 0 var(--space-tight); color: var(--state-warning); font-size: var(--text-emphasis); }
.form-grid { display: grid; grid-template-columns: 110px 1fr; gap: var(--space-tight); align-items: center; }
.form-grid label { font-size: var(--text-emphasis); color: var(--text-0); text-transform: uppercase; }
.dark-input {
  background: var(--surface-0); border: 1px solid var(--border-2); color: var(--text-0); padding: var(--space-tight);
  border-radius: var(--radius-default); font-family: var(--font-mono); font-size: var(--text-emphasis); width: 100%; outline: none;
}
.dark-select {
  border: 1px solid var(--border-2); color: var(--text-0); padding: var(--space-tight);
  border-radius: var(--radius-default); font-family: var(--font-mono); font-size: var(--text-emphasis); width: 100%; outline: none;
}
.dark-input:focus, .dark-select:focus { border-color: var(--accent-primary); }
.dark-input:disabled, .dark-select:disabled { opacity: var(--alpha-disabled); cursor: not-allowed; }
.tag-form-group { margin-top: var(--space-tight); }
.tag-label-row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-tight); margin-bottom: var(--space-tight); }
.tag-label { font-size: var(--text-emphasis); color: var(--text-0); text-transform: uppercase; display: block; margin-bottom: 0; }
.tag-mode-toggle {
  background: var(--surface-0); border: 1px solid var(--border-2); border-radius: var(--radius-default);
  color: var(--text-0); font-size: var(--text-emphasis); padding: 2px var(--space-tight); cursor: pointer;
  text-transform: none;
}
.tag-mode-toggle:hover { border-color: var(--accent-primary); color: var(--text-0); }
.tag-mode-toggle.active { background: var(--border-1); border-color: var(--accent-primary); color: var(--text-0); }
.tag-mode-toggle:disabled, .tag-remove:disabled { opacity: var(--alpha-disabled); cursor: not-allowed; }
.tag-input-wrapper {
  background: var(--surface-0); border: 1px solid var(--border-2); border-radius: var(--radius-default);
  display: flex; flex-wrap: wrap; padding: var(--space-tight); gap: var(--space-tight); position: relative;
}
.tag-input-wrapper:focus-within { border-color: var(--accent-primary); }
.tag-badges { display: flex; flex-wrap: wrap; gap: var(--space-tight); }
.tag-badge {
  background: var(--border-1); color: var(--text-0); padding: 2px 6px; border-radius: var(--radius-default);
  font-size: var(--text-emphasis); font-family: var(--font-mono); display: flex; align-items: center; gap: var(--space-tight);
}
.tag-remove { background: none; border: none; color: var(--text-disabled); cursor: pointer; font-size: var(--text-emphasis); padding: 0; line-height: 1; }
.tag-remove:hover { color: var(--state-attention); }
.tag-input {
  background: transparent; border: none; color: var(--text-0); font-family: var(--font-mono);
  font-size: var(--text-emphasis); outline: none; flex: 1; min-width: 120px; padding: 2px;
}
.suggestions-list {
  position: absolute; top: 100%; left: 0; width: 100%; background: var(--surface-2);
  border: 1px solid var(--border-2); border-top: none; border-radius: 0 0 var(--radius-default) var(--radius-default);
  list-style: none; padding: 0; margin: 0; max-height: 150px; overflow-y: auto; z-index: var(--z-popover);
}
.suggestions-list li { padding: var(--space-tight) var(--space-tight); font-size: var(--text-emphasis); font-family: var(--font-mono); color: var(--text-0); cursor: pointer; }
.suggestions-list li:hover { background: var(--border-1); color: var(--text-0); }
.hint { font-size: var(--text-body); color: var(--text-0); margin: var(--space-tight) 0 0 0; }
</style>
