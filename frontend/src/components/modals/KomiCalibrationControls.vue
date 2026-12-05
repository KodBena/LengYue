<!--
  src/components/modals/KomiCalibrationControls.vue

  Go/KataGo mint-time calibration controls. Owns the opt-in state,
  visits input, per-card calibration loop, and calibration-specific
  error attribution. Registers its preparation capability with
  MintCardModal through the named slot; the modal knows only the
  typed batch-preparation port, not calibration policy.

  Calibration is run sequentially for every batch card, using that
  card's own node id, before the one atomic POST /cards/batch call.
  A failure aborts preparation and therefore prevents the batch
  request from being sent.

  License: Public Domain (The Unlicense)
-->
<script setup lang="ts">
import { errorToMessage } from '../../lib/error-message';
import { computed, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { pushSystemMessage, store } from '../../store';
import { useMinting } from '../../composables/review/useMinting';
import type {
  MintBatchPreparationContext,
  RegisterMintBatchPreparation,
} from '../../composables/cards/mint-batch-preparation';

const props = defineProps<{
  registerBeforeSubmit: RegisterMintBatchPreparation;
}>();

const { t } = useI18n();
const { calibrateKomiOnDraft } = useMinting();

const engineConnected = computed(() => store.engine.status === 'connected');
const calibrateKomi = ref(false);
const calibrationVisits = ref<number>(store.profile.settings.engine.katago.calibrationVisits);

async function prepareBatch({ boardId, batch }: MintBatchPreparationContext): Promise<void> {
  if (!calibrateKomi.value || !engineConnected.value) return;

  let clampedCount = 0;
  try {
    for (let i = 0; i < batch.cards.length; i++) {
      const result = await calibrateKomiOnDraft(
        boardId,
        batch.cards[i],
        calibrationVisits.value,
        batch.nodeOrder[i],
      );
      if (result.clamped) clampedCount++;
    }
  } catch (error) {
    // Calibration owns this failure class. Rethrow so the modal keeps
    // its existing generic failed-submit alert and leaves selection intact.
    pushSystemMessage('error', t('mint.komiCalibration.failed', { err: errorToMessage(error) }));
    throw error;
  }

  pushSystemMessage(
    'info',
    clampedCount > 0
      ? t('mint.komiCalibration.setBatchClamped', { n: batch.cards.length, clamped: clampedCount })
      : t('mint.komiCalibration.setBatch', { n: batch.cards.length }),
  );
}

props.registerBeforeSubmit(prepareBatch);
onUnmounted(() => props.registerBeforeSubmit(null));
</script>

<template>
  <template v-if="engineConnected">
    <label class="calibration-label">{{ $t('mint.field.calibrateKomi') }}</label>
    <label class="checkbox-cell">
      <input type="checkbox" v-model="calibrateKomi" class="calibrate-checkbox" />
      <span class="hint">{{ $t('mint.komiCalibration.hint') }}</span>
    </label>

    <label class="calibration-label">{{ $t('mint.field.calibrationVisits') }}</label>
    <input
      type="number"
      v-model.number="calibrationVisits"
      min="1"
      step="100"
      class="dark-input"
      :disabled="!calibrateKomi"
    />
  </template>
</template>

<style scoped>
/* Slot content participates in MintCardModal's .form-grid track;
   labels remain styled here because scoped parent styles do not
   reach the component's internal label elements. */
.calibration-label {
  font-size: var(--text-emphasis);
  color: var(--text-0);
  text-transform: uppercase;
}
.dark-input {
  background: var(--surface-0);
  border: 1px solid var(--border-2);
  color: var(--text-0);
  padding: var(--space-tight);
  border-radius: var(--radius-default);
  font-family: var(--font-mono);
  font-size: var(--text-emphasis);
  width: 100%;
  outline: none;
}
.dark-input:focus { border-color: var(--accent-primary); }
.dark-input:disabled { opacity: var(--alpha-disabled); cursor: not-allowed; }
.checkbox-cell {
  display: flex;
  align-items: center;
  gap: var(--space-tight);
  text-transform: none;
}
.calibrate-checkbox { accent-color: var(--accent-primary); cursor: pointer; }
.hint { font-size: var(--text-body); color: var(--text-0); margin: var(--space-tight) 0 0 0; }
</style>
