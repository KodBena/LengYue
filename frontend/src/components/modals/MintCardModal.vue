<script setup lang="ts">
/**
 * src/components/modals/MintCardModal.vue
 *
 * Dialog composition for batch flashcard minting. ModalShell owns shared
 * presentation; the form child owns markup; useMintCardModal owns the typed
 * form lifecycle and card-creation orchestration.
 *
 * License: Public Domain (The Unlicense)
 */
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import ModalShell from './ModalShell.vue';
import MintCardModalForm from './MintCardModalForm.vue';
import type { ModalClosePolicy } from './modal-shell-policy';
import type { RegisterMintBatchPreparation } from '../../composables/cards/mint-batch-preparation';
import { useMintCardModal } from '../../composables/cards/useMintCardModal';

const { t } = useI18n();
const {
  form,
  isOpen,
  isSubmitting,
  isSingleCard,
  mintCount,
  singleCardParentId,
  palettes,
  tagSuggestions,
  numericFieldDescriptors,
  duplicateCheckStatus,
  duplicateCardId,
  registerBeforeSubmit,
  open,
  close,
  submit,
  updateNumericField,
  updatePaletteChoice,
  setTagInput,
  handleTagKeydown,
  showTagSuggestions,
  hideTagSuggestionsDelayed,
  toggleDynamicQueryMode,
  addTag,
  removeTag,
} = useMintCardModal();

const modalClosePolicy = computed<ModalClosePolicy>(() => ({
  kind: 'header-button',
  label: t('mint.button.cancel'),
  disabled: isSubmitting.value,
}));

defineSlots<{
  komiCalibration(props: { registerBeforeSubmit: RegisterMintBatchPreparation }): unknown;
}>();

defineExpose({ open });
</script>

<template>
  <ModalShell
    :open="isOpen"
    :accessible-name="{ kind: 'title', id: 'mint-card-title' }"
    :close-policy="modalClosePolicy"
    @dismiss="close"
  >
    <template #title>{{ $t('mint.title') }}</template>

    <MintCardModalForm
      v-if="form"
      :form="form"
      :mint-count="mintCount"
      :is-single-card="isSingleCard"
      :single-card-parent-id="singleCardParentId"
      :duplicate-check-status="duplicateCheckStatus"
      :duplicate-card-id="duplicateCardId"
      :palettes="palettes"
      :numeric-fields="numericFieldDescriptors"
      :tag-suggestions="tagSuggestions"
      :is-submitting="isSubmitting"
      :register-before-submit="registerBeforeSubmit"
      @submit="submit"
      @update-numeric-field="updateNumericField"
      @update-palette-choice="updatePaletteChoice"
      @tag-input-change="setTagInput"
      @tag-keydown="handleTagKeydown"
      @tag-focus="showTagSuggestions"
      @tag-blur="hideTagSuggestionsDelayed"
      @toggle-dynamic-query="toggleDynamicQueryMode"
      @select-tag-suggestion="addTag"
      @remove-tag="removeTag"
    >
      <template #komiCalibration="slotProps">
        <slot name="komiCalibration" v-bind="slotProps" />
      </template>
    </MintCardModalForm>

    <template #footer>
      <button type="button" class="btn-cancel" :disabled="isSubmitting" @click="close">
        {{ $t('mint.button.cancel') }}
      </button>
      <button
        type="submit"
        form="mint-card-modal-form"
        class="btn-submit"
        :disabled="isSubmitting"
        @click.prevent="submit"
      >
        {{ isSubmitting ? $t('mint.button.minting') : $t('mint.button.mint') }}
      </button>
    </template>
  </ModalShell>
</template>

<style scoped>
.btn-cancel {
  background: transparent; border: 1px solid var(--border-3); color: var(--text-0);
  padding: var(--space-tight) var(--space-tight); border-radius: var(--radius-default); cursor: pointer;
}
.btn-cancel:disabled { opacity: var(--alpha-disabled); cursor: not-allowed; }
.btn-submit {
  background: var(--accent-primary); border: none; color: var(--text-on-accent); font-weight: bold;
  padding: var(--space-tight) var(--space-tight); border-radius: var(--radius-default); cursor: pointer;
}
.btn-submit:disabled { opacity: var(--alpha-disabled); cursor: not-allowed; }
</style>
