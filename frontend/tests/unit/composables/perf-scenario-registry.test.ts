/**
 * Scenario catalogue contract for the development performance harness.
 * License: Public Domain (The Unlicense).
 */
import { describe, expect, it } from 'vitest';
import { listScenarios } from '../../../src/composables/perf/scenarios';

describe('performance scenario registry', () => {
  it('advertises the real-SPA tree navigation workload from the registry', () => {
    expect(listScenarios()).toContain('tree-filter-layout-navigation');
  });
});
