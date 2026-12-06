/**
 * tests/unit/charts/base-chart-api.test.ts
 *
 * Pins BaseChart's public component API across responsibility extraction:
 * prop names/defaults, emitted event names, and the compatibility export for
 * the shared cross-instance legend preference.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import BaseChart, { globalLegendState as componentLegendState } from '../../../src/components/charts/BaseChart.vue';
import { globalLegendState } from '../../../src/state/base-chart-legend-state';

describe('BaseChart public component API', () => {
  it('preserves every existing prop and the omitted-active default', () => {
    const props = BaseChart.props as Record<string, { default?: unknown }>;
    expect(Object.keys(props).sort()).toEqual([
      'active',
      'activeIndexAccessor',
      'formatXAxis',
      'formatXTooltip',
      'normalize',
      'reservedHeight',
      'reservedWidth',
      'series',
      'title',
      'tooltipFormatter',
      'zoomRange',
    ]);
    expect(props.active).toMatchObject({ default: true });
  });

  it('preserves the two interaction events', () => {
    expect(BaseChart.emits).toEqual(['index-click', 'index-hover']);
  });

  it('preserves the module-scoped shared legend-state export', () => {
    expect(componentLegendState).toBe(globalLegendState);
  });
});
