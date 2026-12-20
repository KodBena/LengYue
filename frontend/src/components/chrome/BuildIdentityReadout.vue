<!--
  src/components/chrome/BuildIdentityReadout.vue
  Production-visible build provenance readout inside System Diagnostics.
  Displays the exact Vite-captured branch/ref, full commit, and frontend
  source-tree state; unavailable and detached builds remain explicit.
  License: Public Domain (The Unlicense)
-->
<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { BUILD_IDENTITY } from '../../config/build-identity';

const { t } = useI18n();

const branchValue = computed(() => {
  switch (BUILD_IDENTITY.kind) {
    case 'branch':
      return BUILD_IDENTITY.branch;
    case 'detached':
      return t('systemLog.buildIdentity.detached');
    case 'unavailable':
      return t('systemLog.buildIdentity.unavailable');
    default: {
      const exhaustive: never = BUILD_IDENTITY;
      return exhaustive;
    }
  }
});

const commitValue = computed(() =>
  BUILD_IDENTITY.kind === 'unavailable'
    ? t('systemLog.buildIdentity.unavailable')
    : BUILD_IDENTITY.commit,
);

const workingTreeValue = computed(() => {
  if (BUILD_IDENTITY.kind === 'unavailable') {
    return t('systemLog.buildIdentity.unavailable');
  }
  return t(
    BUILD_IDENTITY.workingTree === 'clean'
      ? 'systemLog.buildIdentity.clean'
      : 'systemLog.buildIdentity.dirty',
  );
});
</script>

<template>
  <section class="build-identity" :aria-label="t('systemLog.buildIdentity.title')">
    <div class="build-title">{{ t('systemLog.buildIdentity.title') }}</div>
    <dl class="build-fields">
      <div class="build-field">
        <dt>{{ t('systemLog.buildIdentity.branch') }}</dt>
        <dd class="build-value">{{ branchValue }}</dd>
      </div>
      <div class="build-field">
        <dt>{{ t('systemLog.buildIdentity.commit') }}</dt>
        <dd class="build-value">{{ commitValue }}</dd>
      </div>
      <div class="build-field">
        <dt>{{ t('systemLog.buildIdentity.source') }}</dt>
        <dd class="build-value">{{ workingTreeValue }}</dd>
      </div>
    </dl>
  </section>
</template>

<style scoped>
.build-identity {
  display: flex;
  flex-direction: column;
  gap: var(--space-tight);
  padding: var(--space-tight) var(--space-medium);
  border-bottom: 1px solid var(--surface-3);
  background: var(--surface-0);
}

.build-title {
  color: var(--text-0);
  font-size: var(--text-tiny);
  font-weight: bold;
  letter-spacing: var(--tracking-default);
  text-transform: uppercase;
}

.build-fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
  gap: var(--space-tight) var(--space-medium);
  margin: 0;
}

.build-field {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: baseline;
  gap: var(--space-tight);
  min-width: 0;
}

.build-field dt {
  color: var(--border-3);
  font-size: var(--text-tiny);
  white-space: nowrap;
}

.build-value {
  min-width: 0;
  margin: 0;
  color: var(--text-0);
  font-family: var(--font-mono);
  font-size: var(--text-tiny);
  overflow-wrap: anywhere;
}
</style>
