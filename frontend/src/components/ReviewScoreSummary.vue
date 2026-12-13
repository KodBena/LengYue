<!--
  src/components/ReviewScoreSummary.vue
  Displays the backend-owned per-attempt discounted aggregate. The
  numerator, effective maximum, and ratio are one returned value;
  the UI does not reproduce gamma discounting.
  License: Public Domain (The Unlicense)
-->
<script setup lang="ts">
import type { ReviewFeedback } from '../types/cards';

defineProps<{
  feedback: ReviewFeedback;
}>();
</script>

<template>
  <div class="review-score-summary">
    <strong>{{ $t('review.session.discountedScore') }}</strong>
    <span>
      {{ $t('review.session.discountedScoreValue', {
        ratio: (feedback.visitRatio * 100).toFixed(1),
        discounted: feedback.discounted.toFixed(2),
        nEff: feedback.nEff.toFixed(2),
      }) }}
    </span>
  </div>
</template>

<style scoped>
.review-score-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-tight);
  color: var(--text-0);
  font-size: var(--text-body);
  padding: var(--space-tight) 0;
}
</style>
