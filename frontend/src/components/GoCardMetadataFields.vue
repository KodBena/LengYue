<!--
  src/components/GoCardMetadataFields.vue

  Go/KataGo-specific metadata fields extracted from the shared card
  panel. The shared panel knows only tags and suspension; the Go
  consumer supplies this component through its domain-fields slot.

  Owns Go-specific local edit state, validation, grading-parameter
  patch construction, and the destructive reset-prior confirmation.

  License: Public Domain (The Unlicense)
-->
<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { ReviewCard, CardMetadataPatch } from '../types';
import { useAppDialogs } from '../composables/useAppDialogs';

type GoCardMetadataPatch = Pick<
  CardMetadataPatch,
  'numMoves' | 'gradingParameterData' | 'resetPrior'
>;

const props = defineProps<{
  card: ReviewCard;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  (e: 'patch', patch: GoCardMetadataPatch): void;
}>();

const { t } = useI18n();
const dialogs = useAppDialogs();

// Local edit state mirrors the current Go card. A card transition or
// post-save echo resets uncommitted edits and the destructive opt-in.
const localNumMoves = ref(props.card.numMoves);
const localGamma = ref(props.card.gamma);
const localDefaultVisits = ref(props.card.defaultVisits);
const resetPriorOnSave = ref(false);

watch(() => props.card, card => {
  localNumMoves.value = card.numMoves;
  localGamma.value = card.gamma;
  localDefaultVisits.value = card.defaultVisits;
  resetPriorOnSave.value = false;
});

const numMovesDirty = computed(
  () => localNumMoves.value !== props.card.numMoves,
);

function commitNumMoves(): void {
  if (!numMovesDirty.value) {
    resetPriorOnSave.value = false;
    return;
  }
  if (!Number.isInteger(localNumMoves.value) || localNumMoves.value <= 0) {
    localNumMoves.value = props.card.numMoves;
    return;
  }
  const patch: GoCardMetadataPatch = {
    numMoves: localNumMoves.value,
    ...(resetPriorOnSave.value ? { resetPrior: true } : {}),
  };
  emit('patch', patch);
  resetPriorOnSave.value = false;
}

function commitGamma(): void {
  if (localGamma.value === props.card.gamma) return;
  if (!(localGamma.value > 0 && localGamma.value < 1)) {
    localGamma.value = props.card.gamma;
    return;
  }
  emit('patch', { gradingParameterData: { gamma: localGamma.value } });
}

function commitDefaultVisits(): void {
  if (localDefaultVisits.value === props.card.defaultVisits) return;
  if (!Number.isInteger(localDefaultVisits.value) || localDefaultVisits.value <= 0) {
    localDefaultVisits.value = props.card.defaultVisits;
    return;
  }
  emit('patch', { gradingParameterData: { default_visits: localDefaultVisits.value } });
}

async function resetPriorStandalone(): Promise<void> {
  const ok = await dialogs.confirm({
    message: t('cardMetadata.resetPriorStandaloneConfirm'),
    danger: true,
  });
  if (!ok) return;
  emit('patch', { resetPrior: true });
}
</script>

<template>
  <div class="go-card-metadata-fields">
    <!-- Num moves ─────────────────────────────────────── -->
    <div class="field">
      <label>{{ $t('cardMetadata.numMovesLabel') }}</label>
      <input
        v-model.number="localNumMoves"
        type="number"
        min="1"
        step="1"
        class="num-input"
        :disabled="disabled"
        @blur="commitNumMoves"
        @keydown.enter="commitNumMoves"
      />
    </div>
    <div v-if="numMovesDirty" class="reset-prompt">
      <label>
        <input
          v-model="resetPriorOnSave"
          type="checkbox"
          :disabled="disabled"
        />
        <span class="reset-prompt-text">
          {{ $t('cardMetadata.resetPriorInlinePrompt') }}
        </span>
      </label>
      <p class="hint">{{ $t('cardMetadata.resetPriorInlineHint') }}</p>
    </div>

    <!-- Gamma (M21): plain domain name; γ notation remains in title. -->
    <div class="field">
      <label :title="$t('cardMetadata.gammaHint')">{{ $t('cardMetadata.gammaLabel') }}</label>
      <input
        v-model.number="localGamma"
        type="number"
        min="0.01"
        max="0.99"
        step="0.01"
        class="num-input"
        :disabled="disabled"
        :title="$t('cardMetadata.gammaHint')"
        @blur="commitGamma"
        @keydown.enter="commitGamma"
      />
    </div>

    <!-- Default visits ───────────────────────────────── -->
    <div class="field">
      <label>{{ $t('cardMetadata.defaultVisitsLabel') }}</label>
      <input
        v-model.number="localDefaultVisits"
        type="number"
        min="1"
        step="50"
        class="num-input"
        :disabled="disabled"
        @blur="commitDefaultVisits"
        @keydown.enter="commitDefaultVisits"
      />
    </div>

    <!-- Analysis config (read-only marker) ───────────── -->
    <div
      class="field readonly-field"
      :title="$t('cardMetadata.analysisConfigTooltip')"
    >
      <label>{{ $t('cardMetadata.analysisConfigLabel') }}</label>
      <span class="readonly-value">
        {{ $t('cardMetadata.analysisConfigDeferred') }}
      </span>
    </div>

    <!-- Standalone reset_prior ──────────────────────── -->
    <div class="actions">
      <button
        class="action-btn reset-btn"
        :disabled="disabled"
        :title="$t('cardMetadata.resetPriorStandaloneTooltip')"
        @click="resetPriorStandalone"
      >
        {{ $t('cardMetadata.resetPriorStandalone') }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.go-card-metadata-fields {
  display: flex;
  flex-direction: column;
  gap: var(--space-tight);
}
.field {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-tight);
}
.field label {
  color: var(--text-0);
  font-size: var(--text-emphasis);
  text-transform: uppercase;
  letter-spacing: var(--tracking-default);
  flex-shrink: 0;
}
.num-input {
  width: 80px;
  background: transparent;
  border: 1px solid var(--border-3);
  color: var(--text-0);
  padding: var(--space-tight);
  border-radius: var(--radius-default);
  text-align: right;
  font-family: inherit;
}
.num-input:focus { border-color: var(--accent-primary); outline: none; }
.reset-prompt {
  margin-top: calc(-1 * var(--space-tight));
  margin-left: var(--space-tight);
  padding: var(--space-tight);
  background: var(--surface-2);
  border-left: 2px solid var(--state-attention);
  border-radius: 0 var(--radius-default) var(--radius-default) 0;
}
.reset-prompt label {
  display: flex;
  align-items: center;
  gap: var(--space-tight);
  color: var(--text-0);
  text-transform: none;
  letter-spacing: normal;
  font-weight: normal;
  font-size: var(--text-body);
  cursor: pointer;
}
.reset-prompt-text { font-weight: normal; }
.hint { margin: var(--space-tight) 0 0 0; font-size: var(--text-tiny); color: var(--text-0); }
.readonly-field { color: var(--text-0); cursor: help; }
.readonly-value { color: var(--text-0); font-style: italic; }
.actions {
  display: flex;
  justify-content: flex-end;
  margin-top: var(--space-tight);
}
.action-btn {
  background: transparent;
  border: 1px solid var(--border-3);
  color: var(--text-0);
  padding: var(--space-tight) var(--space-tight);
  border-radius: var(--radius-default);
  cursor: pointer;
  font-family: inherit;
  font-size: var(--text-body);
}
.action-btn:hover { color: var(--state-attention); border-color: var(--state-attention); }
.action-btn:disabled { opacity: 0.5; cursor: not-allowed; }
</style>
