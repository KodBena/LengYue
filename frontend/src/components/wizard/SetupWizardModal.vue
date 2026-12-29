<!--
  src/components/wizard/SetupWizardModal.vue
  License: Public Domain (The Unlicense)
-->
<script setup lang="ts">
/**
 * First-run setup wizard shell (ledger slug swz-setup-wizard,
 * commission row 723). Orchestrates the step machine
 * (`useSetupWizard.ts`) and mounts one step component per
 * `WizardStepId`; owns no domain logic itself — every step writes
 * its own store cell directly (ADR-0012).
 *
 * Genre convention (ADR-0019): numbered step indicator, Back / Skip /
 * Next footer, a distinct Finish on the last step. Escape and the
 * backdrop/× call `cancel()`, NOT `finish()` (commission rows
 * 1404/1407/1464/1468) — dismissing the wizard at any point is still
 * "skipping the rest" and still marks the profile onboarded so it
 * doesn't reappear on the next load (that part is unchanged), but it
 * must NOT commit a staged-but-not-reviewed SGF import to the
 * backend; only the last step's own Next/Finish button — the genuine
 * "I'm done" affordance — calls `finish()` and thereby commits it.
 * See `useSetupWizard.ts`'s header for the full irreversible-effect
 * rationale. `ModalShell` supplies focus-trap / initial-focus / focus-restoration, backdrop, and scroll policy.
 *
 * The Finish step alone also needs `wizard.visitedSteps` (audit M18,
 * ledger rows 1390/1397) to distinguish a value the user set from a
 * seeded default they never saw, and a staged-import count (commission
 * rows 1404/1407/1464/1468) so its recap doesn't claim an import
 * already happened. The SGF-import step alone needs
 * `wizard.importStaging` to drive its pick/drop UI. Both are passed
 * in conditionally by step id rather than to every step, since
 * they're single-step-only props the other steps don't declare.
 */
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import ModalShell from '../modals/ModalShell.vue';
import type { ModalClosePolicy } from '../modals/modal-shell-policy';
import { useSetupWizard, type WizardStepId } from '../../composables/useSetupWizard';
import WizardStepIndicator from './WizardStepIndicator.vue';
import WizardStepLocale from './steps/WizardStepLocale.vue';
import WizardStepTheme from './steps/WizardStepTheme.vue';
import WizardStepEngineUri from './steps/WizardStepEngineUri.vue';
import WizardStepPalette from './steps/WizardStepPalette.vue';
import WizardStepDemoBoard from './steps/WizardStepDemoBoard.vue';
import WizardStepSgfImport from './steps/WizardStepSgfImport.vue';
import WizardStepFinish from './steps/WizardStepFinish.vue';

const { t } = useI18n();
const wizard = useSetupWizard();
const modalClosePolicy: ModalClosePolicy = { kind: 'header-button', label: t('wizard.button.close') };

const STEP_COMPONENTS: Record<WizardStepId, unknown> = {
  locale: WizardStepLocale,
  theme: WizardStepTheme,
  engineUri: WizardStepEngineUri,
  palette: WizardStepPalette,
  demoBoard: WizardStepDemoBoard,
  sgfImport: WizardStepSgfImport,
  finish: WizardStepFinish,
};

const currentStepComponent = computed(() => STEP_COMPONENTS[wizard.stepId.value]);

</script>

<template>
<ModalShell :open="true" :accessible-name="{ kind: 'title', id: 'setup-wizard-title' }"
  :close-policy="modalClosePolicy" @dismiss="wizard.cancel()" size="wide" presentation="wizard">
  <template #title>{{ $t(`wizard.step.${wizard.stepId.value}.title`) }}</template>
  <template #pre-body>
    <WizardStepIndicator :current-index="wizard.stepIndex.value" @jump="wizard.goTo" />
  </template>
  <template #default>
    <component
      :is="currentStepComponent"
      v-bind="
        wizard.stepId.value === 'finish'
          ? { visitedSteps: wizard.visitedSteps.value, stagedImportCount: wizard.importStaging.view.value.totalFiles }
          : wizard.stepId.value === 'sgfImport'
            ? { staging: wizard.importStaging }
            : {}
      "
    />
  </template>
  <template #footer>
    <button type="button" class="btn btn-secondary" :disabled="wizard.isFirstStep.value || wizard.isFinishing.value" @click="wizard.back()">
      {{ $t('wizard.button.back') }}
    </button>
    <div class="footer-spacer"></div>
    <button v-if="!wizard.isLastStep.value" type="button" class="btn btn-secondary" :disabled="wizard.isFinishing.value" @click="wizard.skip()">
      {{ $t('wizard.button.skip') }}
    </button>
    <button type="button" class="btn btn-primary" :disabled="wizard.isFinishing.value" @click="wizard.next()">
      {{ wizard.isLastStep.value ? $t('wizard.button.finish') : $t('wizard.button.next') }}
    </button>
  </template>
</ModalShell>
</template>


<style scoped>
.footer-spacer { flex: 1; }
.btn {
  padding: var(--space-default) var(--space-medium); font-size: var(--text-emphasis); font-family: inherit;
  border: 1px solid transparent; border-radius: var(--radius-default); cursor: pointer;
}
.btn:disabled { cursor: not-allowed; opacity: var(--alpha-disabled); }
.btn-secondary { background: var(--surface-0); border-color: var(--border-2); color: var(--text-0); }
.btn-primary { background: var(--surface-0); border-color: var(--border-2); color: var(--text-0); font-weight: bold; }
</style>

