/**
 * tests/integration/keyboard-tree-interaction.test.ts
 *
 * Regression witness for #739: the keyboard scenario must keep its cursor
 * observer alive until the registry's final rAF-coalesced handler has run.
 * The test drives the real SGF fixture, scenario context, keybinding
 * dispatcher, navigation and cursor observer; only the fixture HTTP read is
 * local synthetic input.
 *
 * License: Public Domain (The Unlicense)
 */
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { defineComponent } from 'vue';
import { mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useUserIORegistry } from '../../src/composables/useUserIORegistry';
import { runScenario } from '../../src/composables/perf/scenarioContext';
import { createKeyboardAutorepeatScenario } from '../../src/composables/perf/keyboardTreeInteraction';
import { resetWorkspace } from '../../src/store';
import { resetFakeAnalysisService } from '../fakes/analysis-service';

vi.mock('../../src/services/analysis-service', async () => {
  const { fakeAnalysisService } = await import('../fakes/analysis-service');
  return { analysisService: fakeAnalysisService };
});

const Harness = defineComponent({
  setup() {
    useUserIORegistry();
    return () => null;
  },
});

let wrapper: VueWrapper | null = null;

interface KeyboardSampleEvidence {
  readonly deliveredKeydownCount: number;
  readonly claimedKeydownCount: number;
  readonly registryClaimedEventIndices: readonly number[];
  readonly browserDefaultPreventedCount: number;
  readonly navigationHandlerInvocationCount: number;
  readonly cursorTransitionCount: number;
  readonly coalescedKeydownCount: number;
  readonly coalescingRatio: number;
  readonly navigationEventIndices: readonly number[];
  readonly actualNavigationSteps: number;
  readonly resultingCursorPathIndices: readonly number[];
  readonly processedCursorIndices: readonly (number | null)[];
}

interface KeyboardSummaryEvidence {
  readonly measured: readonly KeyboardSampleEvidence[];
}

function isKeyboardSummaryEvidence(value: unknown): value is KeyboardSummaryEvidence {
  if (typeof value !== 'object' || value === null || !('measured' in value)) return false;
  const measured: unknown = value.measured;
  if (!Array.isArray(measured)) return false;
  return measured.every(sample =>
    typeof sample === 'object' &&
    sample !== null &&
    'deliveredKeydownCount' in sample &&
    typeof sample.deliveredKeydownCount === 'number' &&
    'claimedKeydownCount' in sample &&
    typeof sample.claimedKeydownCount === 'number' &&
    'registryClaimedEventIndices' in sample &&
    Array.isArray(sample.registryClaimedEventIndices) &&
    'browserDefaultPreventedCount' in sample &&
    typeof sample.browserDefaultPreventedCount === 'number' &&
    'navigationHandlerInvocationCount' in sample &&
    typeof sample.navigationHandlerInvocationCount === 'number' &&
    'cursorTransitionCount' in sample &&
    typeof sample.cursorTransitionCount === 'number' &&
    'coalescedKeydownCount' in sample &&
    typeof sample.coalescedKeydownCount === 'number' &&
    'coalescingRatio' in sample &&
    typeof sample.coalescingRatio === 'number' &&
    'navigationEventIndices' in sample &&
    Array.isArray(sample.navigationEventIndices) &&
    'actualNavigationSteps' in sample &&
    typeof sample.actualNavigationSteps === 'number' &&
    'resultingCursorPathIndices' in sample &&
    Array.isArray(sample.resultingCursorPathIndices) &&
    'processedCursorIndices' in sample &&
    Array.isArray(sample.processedCursorIndices),
  );
}

describe('#739 keyboard observer lifetime and independent workload evidence', () => {
  beforeEach(() => {
    resetWorkspace();
    resetFakeAnalysisService();
    wrapper = mount(Harness);
  });

  afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    resetWorkspace();
  });

  it('observes the final deferred navigation and distinguishes keydowns, commands, and cursor transitions', async () => {
    const fixture = await readFile(
      resolve(process.cwd(), 'public/performance/sgf-load/fixtures/shared/variation-rich.sgf'),
      'utf8',
    );
    vi.stubGlobal('fetch', vi.fn(async () => new Response(fixture, { status: 200 })));
    const consoleInfo = vi.spyOn(console, 'info').mockImplementation(() => {});

    await runScenario(createKeyboardAutorepeatScenario({
      keyboardRepeats: 4,
      keyboardInitialDelayMs: 1,
      keyboardRepeatHz: 62,
      warmups: 0,
      repetitions: 5,
    }));

    const summaryCall = consoleInfo.mock.calls.find(
      call => call[0] === '[perf:#734] keyboard-autorepeat',
    );
    const summaryValue: unknown = summaryCall?.[1];
    if (!isKeyboardSummaryEvidence(summaryValue)) {
      throw new Error('keyboard scenario did not emit its typed evidence summary');
    }
    expect(summaryValue.measured).toHaveLength(5);

    for (const sample of summaryValue.measured) {
      expect(sample.deliveredKeydownCount).toBe(5);
      expect(sample.claimedKeydownCount).toBe(sample.deliveredKeydownCount);
      expect(sample.registryClaimedEventIndices).toEqual([0, 1, 2, 3, 4]);
      expect(sample.browserDefaultPreventedCount).toBe(sample.claimedKeydownCount);
      expect(sample.navigationHandlerInvocationCount).toBe(sample.cursorTransitionCount);
      expect(sample.cursorTransitionCount).toBe(sample.actualNavigationSteps);
      expect(sample.navigationEventIndices).toHaveLength(
        sample.navigationHandlerInvocationCount,
      );
      expect(sample.navigationEventIndices.every((index, position) =>
        index >= 0 &&
        index < sample.deliveredKeydownCount &&
        sample.registryClaimedEventIndices.includes(index) &&
        (position === 0 || index > (sample.navigationEventIndices[position - 1] ?? -1)),
      )).toBe(true);
      expect(sample.processedCursorIndices).toEqual(
        Array.from({ length: sample.cursorTransitionCount }, (_unused, index) => index + 1),
      );
      expect(sample.resultingCursorPathIndices).toEqual(
        Array.from({ length: sample.cursorTransitionCount + 1 }, (_unused, index) => index),
      );
      expect(sample.coalescedKeydownCount).toBe(
        sample.claimedKeydownCount - sample.navigationHandlerInvocationCount,
      );
      expect(sample.coalescingRatio).toBeGreaterThanOrEqual(0);
      expect(sample.coalescingRatio).toBeLessThanOrEqual(1);
    }
  });
});
