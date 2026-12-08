/**
 * src/composables/cards/useMintCardModalForm.ts
 *
 * Owns the editable form lifecycle and its field commands. Draft admission is
 * explicit: editing may become submitting only through the numeric validator,
 * and dismissal is unavailable while a validated submission owns the session.
 *
 * License: Public Domain (The Unlicense)
 */

import { computed, onScopeDispose, reactive, ref, shallowRef } from 'vue';
import { appendMintTag } from './mint-card-tags';
import {
  validateMintCardNumbers,
  type MintCardFormSession,
  type MintCardModalState,
  type MintNumericField,
  type MintNumericFieldError,
  type MintValidatedNumbers,
} from './mint-card-form';
import { INTERACTION_DISMISS_DELAY_MS } from '../../lib/timing';

export type MintFormBeginSubmission =
  | { readonly kind: 'unavailable' }
  | { readonly kind: 'invalid'; readonly errors: readonly MintNumericFieldError[] }
  | {
      readonly kind: 'ready';
      readonly form: MintCardFormSession;
      readonly numbers: MintValidatedNumbers;
    };

export function useMintCardModalForm() {
  const state = shallowRef<MintCardModalState>({ kind: 'closed' });
  const dynamicQueryPreference = ref(false);
  const isOpen = computed(() => state.value.kind !== 'closed');
  const isSubmitting = computed(() => state.value.kind === 'submitting');
  const form = computed<MintCardFormSession | null>(() => {
    const current = state.value;
    return current.kind === 'closed' ? null : current.form;
  });

  let suggestionsHideTimer: ReturnType<typeof window.setTimeout> | null = null;

  function editingForm(): MintCardFormSession | null {
    const current = state.value;
    return current.kind === 'editing' ? current.form : null;
  }

  function clearSuggestionsHideTimer(): void {
    if (suggestionsHideTimer !== null) {
      window.clearTimeout(suggestionsHideTimer);
      suggestionsHideTimer = null;
    }
  }

  function startEditing(session: MintCardFormSession): void {
    if (state.value.kind === 'submitting') {
      throw new Error('MintCardModal cannot replace a form while a batch is submitting.');
    }
    clearSuggestionsHideTimer();
    session.dynamicQueryMode = dynamicQueryPreference.value;
    state.value = { kind: 'editing', form: reactive(session) };
  }

  function dismiss(): boolean {
    if (state.value.kind === 'submitting') return false;
    if (state.value.kind === 'closed') return true;
    clearSuggestionsHideTimer();
    state.value = { kind: 'closed' };
    return true;
  }

  function beginSubmission(): MintFormBeginSubmission {
    const current = editingForm();
    if (current === null) return { kind: 'unavailable' };

    clearSuggestionsHideTimer();
    if (current.tagInput.trim().length > 0) addTag(current.tagInput);
    current.suggestionsOpen = false;

    const validation = validateMintCardNumbers(current.draft);
    current.draft.validationErrors = validation.kind === 'invalid' ? validation.errors : [];
    if (validation.kind === 'invalid') {
      return { kind: 'invalid', errors: validation.errors };
    }

    state.value = { kind: 'submitting', form: current };
    return { kind: 'ready', form: current, numbers: validation.value };
  }

  function completeSubmission(session: MintCardFormSession): boolean {
    const current = state.value;
    if (current.kind !== 'submitting' || current.form !== session) return false;
    clearSuggestionsHideTimer();
    state.value = { kind: 'closed' };
    return true;
  }

  function restoreAfterFailure(session: MintCardFormSession): void {
    const current = state.value;
    if (current.kind === 'submitting' && current.form === session) {
      state.value = { kind: 'editing', form: session };
    }
  }

  function updateNumericField(field: MintNumericField, value: string): void {
    const current = editingForm();
    if (current === null) return;

    current.draft[field] = value;
    if (current.draft.validationErrors.length > 0) {
      const validation = validateMintCardNumbers(current.draft);
      current.draft.validationErrors = validation.kind === 'invalid' ? validation.errors : [];
    }
  }

  function updatePaletteChoice(choice: MintCardFormSession['paletteChoice']): void {
    const current = editingForm();
    if (current !== null) current.paletteChoice = choice;
  }

  function setTagInput(value: string): void {
    const current = editingForm();
    if (current !== null) current.tagInput = value;
  }

  function addTag(rawTag: string): void {
    const current = editingForm();
    if (current === null) return;

    current.draft.tags = [...appendMintTag(
      current.draft.tags,
      rawTag,
      current.dynamicQueryMode,
    )];
    current.tagInput = '';
    current.suggestionsOpen = false;
  }

  function removeTag(index: number): void {
    const current = editingForm();
    if (current === null) return;
    if (index < 0 || index >= current.draft.tags.length) return;
    current.draft.tags.splice(index, 1);
  }

  function handleTagKeydown(event: KeyboardEvent): void {
    const current = editingForm();
    if (current === null) return;

    if (event.key === 'Enter') {
      event.preventDefault();
      addTag(current.tagInput);
    } else if (event.key === 'Backspace' && current.tagInput === '' && current.draft.tags.length > 0) {
      current.draft.tags.pop();
    } else if (event.key === 'Escape') {
      if (current.suggestionsOpen) {
        event.stopPropagation();
        current.suggestionsOpen = false;
      }
    } else {
      current.suggestionsOpen = true;
    }
  }

  function showTagSuggestions(): void {
    const current = editingForm();
    if (current !== null) current.suggestionsOpen = true;
  }

  function hideTagSuggestionsDelayed(): void {
    clearSuggestionsHideTimer();
    suggestionsHideTimer = window.setTimeout(() => {
      const current = editingForm();
      if (current !== null) current.suggestionsOpen = false;
      suggestionsHideTimer = null;
    }, INTERACTION_DISMISS_DELAY_MS);
  }

  function toggleDynamicQueryMode(): void {
    const current = editingForm();
    if (current === null) return;
    current.dynamicQueryMode = !current.dynamicQueryMode;
    dynamicQueryPreference.value = current.dynamicQueryMode;
  }

  onScopeDispose(clearSuggestionsHideTimer);

  return {
    state,
    form,
    isOpen,
    isSubmitting,
    startEditing,
    dismiss,
    beginSubmission,
    completeSubmission,
    restoreAfterFailure,
    updateNumericField,
    updatePaletteChoice,
    setTagInput,
    addTag,
    removeTag,
    handleTagKeydown,
    showTagSuggestions,
    hideTagSuggestionsDelayed,
    toggleDynamicQueryMode,
  };
}
