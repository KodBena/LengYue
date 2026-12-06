<script lang="ts">
/**
 * src/components/charts/BaseChart.vue
 *
 * Thin public ECharts chart shell. The public prop/event contract is declared
 * in base-chart-contract.ts; per-instance runtime ownership and behavior live
 * in useBaseChart, while pure chart algorithms live beside this component.
 *
 * License: Public Domain (The Unlicense)
 */
export { globalLegendState } from '../../state/base-chart-legend-state';
</script>

<script setup lang="ts">
import { ref } from 'vue';
import { useBaseChart } from '../../composables/useBaseChart';
import type { BaseChartEmit, BaseChartProps } from './base-chart-contract';

const props = withDefaults(defineProps<BaseChartProps>(), {
  // Vue casts omitted boolean props to false; omission must keep an ordinary
  // BaseChart visible/active (ReviewSessionPanel does not pass this prop).
  active: true,
});
const emit = defineEmits<BaseChartEmit>();
const chartRef = ref<HTMLElement | null>(null);
useBaseChart(props, emit, chartRef);
</script>

<template>
  <div ref="chartRef" style="width: 100%; height: 100%;"></div>
</template>
