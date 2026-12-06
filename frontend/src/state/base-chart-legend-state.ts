/**
 * frontend/src/state/base-chart-legend-state.ts
 *
 * Module-scoped, cross-instance legend visibility preference shared by
 * BaseChart and panels that overlay data derived from a hidden series.
 *
 * License: Public Domain (The Unlicense)
 */
import { reactive } from 'vue';

/**
 * Keyed by series name. Missing / true means visible; false means hidden.
 * Reactive because MergedDeltaPanel's derived mistake markers follow the
 * corresponding Black Delta / White Delta legend selection.
 */
export const globalLegendState: Record<string, boolean> = reactive({});
