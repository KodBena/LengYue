<script setup lang="ts">
/**
 * src/components/modals/MintCardTagsField.vue
 *
 * Presentation for the mint form's tag chips, entry field, and suggestions.
 * Normalization, dynamic-query policy, keyboard commands, and timer ownership
 * remain with the card-mint form controller.
 *
 * License: Public Domain (The Unlicense)
 */
const props = defineProps<{
  tags: readonly string[];
  tagInput: string;
  dynamicQueryMode: boolean;
  suggestionsOpen: boolean;
  suggestions: readonly string[];
  disabled: boolean;
}>();

const emit = defineEmits<{
  (event: 'tag-input-change', value: string): void;
  (event: 'tag-keydown', value: KeyboardEvent): void;
  (event: 'tag-focus'): void;
  (event: 'tag-blur'): void;
  (event: 'toggle-dynamic-query'): void;
  (event: 'select-suggestion', value: string): void;
  (event: 'remove-tag', index: number): void;
}>();

function updateTagInput(event: Event): void {
  const input = event.currentTarget;
  if (!(input instanceof HTMLInputElement)) {
    throw new TypeError('MintCardTagsField expected an input event from its tag field.');
  }
  emit('tag-input-change', input.value);
}
</script>

<template>
  <div class="form-group" style="margin-top: var(--space-tight);">
    <div class="tag-label-row">
      <label class="tag-label">{{ $t('mint.field.tags') }}</label>
      <button
        type="button"
        class="tag-mode-toggle"
        :class="{ active: props.dynamicQueryMode }"
        :aria-pressed="props.dynamicQueryMode"
        :disabled="props.disabled"
        @click="emit('toggle-dynamic-query')"
      >{{ $t('mint.tags.dynamicToggle') }}</button>
    </div>

    <div class="tag-input-wrapper">
      <div class="tag-badges">
        <span v-for="(tag, index) in props.tags" :key="tag" class="tag-badge">
          {{ tag }}
          <button
            type="button"
            class="tag-remove"
            :disabled="props.disabled"
            @click="emit('remove-tag', index)"
          >×</button>
        </span>
      </div>

      <input
        type="text"
        class="tag-input"
        :value="props.tagInput"
        :disabled="props.disabled"
        :placeholder="props.dynamicQueryMode ? $t('mint.tags.placeholderDynamic') : $t('mint.tags.placeholder')"
        @input="updateTagInput"
        @keydown="emit('tag-keydown', $event)"
        @focus="emit('tag-focus')"
        @blur="emit('tag-blur')"
      />

      <ul v-if="props.suggestionsOpen && props.suggestions.length > 0" class="suggestions-list">
        <li
          v-for="suggestion in props.suggestions"
          :key="suggestion"
          @mousedown.prevent="emit('select-suggestion', suggestion)"
        >{{ suggestion }}</li>
      </ul>
    </div>
    <p class="hint">{{ props.dynamicQueryMode ? $t('mint.tags.hintDynamic') : $t('mint.tags.hint') }}</p>
  </div>
</template>

<style scoped>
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
