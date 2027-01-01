/** @vitest-environment jsdom */
/**
 * Regression witnesses for source-aware, bounded scenario readiness.
 * License: Public Domain (The Unlicense)
 */
import { computed, ref } from 'vue';
import { describe, expect, it } from 'vitest';
import {
  domReadiness,
  reactiveReadiness,
  scenarioWaitBudget,
  waitForScenarioReadiness,
  type ScenarioReadinessCondition,
} from '../../../src/composables/perf/scenarioReadiness';

// A bare predicate has no declared wake-up source and is not a valid wait condition.
// @ts-expect-error callback-only conditions are intentionally unrepresentable
const callbackOnlyCondition: ScenarioReadinessCondition = () => true;
void callbackOnlyCondition;

describe('performance scenario readiness', () => {
  it('wakes when the declared reactive signal becomes true', async () => {
    const state = ref(false);
    const pending = waitForScenarioReadiness(
      reactiveReadiness(
        computed(() => state.value),
        scenarioWaitBudget('reactive test signal', 250),
      ),
    );

    state.value = true;

    await expect(pending).resolves.toBeUndefined();
  });

  it('wakes when a DOM mutation makes the observed predicate true', async () => {
    const root = document.createElement('div');
    document.body.append(root);
    const pending = waitForScenarioReadiness(
      domReadiness(
        root,
        () => root.querySelector('[data-tree-node-id="root"]') !== null,
        scenarioWaitBudget('rendered tree root', 250),
      ),
    );

    const node = document.createElement('div');
    node.dataset.treeNodeId = 'root';
    root.append(node);

    await expect(pending).resolves.toBeUndefined();
    root.remove();
  });

  it('resolves immediately when the condition is already satisfied', async () => {
    const root = document.createElement('div');
    root.dataset.ready = 'true';

    await expect(
      waitForScenarioReadiness(
        domReadiness(
          root,
          () => root.dataset.ready === 'true',
          scenarioWaitBudget('already-rendered root', 250),
        ),
      ),
    ).resolves.toBeUndefined();
  });

  it('rejects with the declared description when the condition misses its deadline', async () => {
    const root = document.createElement('div');

    await expect(
      waitForScenarioReadiness(
        domReadiness(
          root,
          () => root.querySelector('[data-tree-node-id="missing"]') !== null,
          scenarioWaitBudget('missing tree root', 25),
        ),
      ),
    ).rejects.toThrow('Timed out waiting for missing tree root after 25 ms.');
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])(
    'refuses an invalid wait budget: %s',
    invalid => {
      expect(() => scenarioWaitBudget('invalid budget', invalid)).toThrow(
        'Scenario readiness timeout must be a positive safe integer in milliseconds.',
      );
    },
  );

  it('refuses an empty wait description', () => {
    expect(() => scenarioWaitBudget(' ', 100)).toThrow(
      'Scenario readiness description must not be empty.',
    );
  });
});
