/** @vitest-environment jsdom */
/**
 * Regression witnesses for source-aware, bounded scenario readiness.
 * License: Public Domain (The Unlicense)
 */
import { computed, ref } from 'vue';
import { describe, expect, it } from 'vitest';
import {
  domAttributeReadiness,
  reactiveReadiness,
  scenarioWaitBudget,
  waitForScenarioReadiness,
  type ScenarioReadinessCondition,
} from '../../../src/composables/perf/scenarioReadiness';

// A bare predicate has no declared wake-up source and is not a valid wait condition.
// @ts-expect-error callback-only conditions are intentionally unrepresentable
const callbackOnlyCondition: ScenarioReadinessCondition = () => true;
void callbackOnlyCondition;

const unvalidatedBudget = scenarioWaitBudget('unvalidated DOM selector', 250);
// @ts-expect-error readiness variants must be minted by their validating constructors
const unvalidatedDomCondition: ScenarioReadinessCondition = {
  kind: 'dom-attribute',
  root: document.createElement('div'),
  selector: '[',
  attribute: 'data-tree-node-id',
  expectedValue: 'root',
  budget: unvalidatedBudget,
};
void unvalidatedDomCondition;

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

  it('wakes when a DOM mutation satisfies the declared attribute match', async () => {
    const root = document.createElement('div');
    document.body.append(root);
    const pending = waitForScenarioReadiness(
      domAttributeReadiness(
        root,
        '[data-tree-node-id]',
        'data-tree-node-id',
        'root',
        scenarioWaitBudget('rendered tree root', 250),
      ),
    );

    const node = document.createElement('div');
    node.dataset.treeNodeId = 'root';
    root.append(node);

    await expect(pending).resolves.toBeUndefined();
    root.remove();
  });

  it('wakes when an observed element receives the expected attribute', async () => {
    const root = document.createElement('div');
    const node = document.createElement('div');
    root.append(node);
    const pending = waitForScenarioReadiness(
      domAttributeReadiness(
        root,
        '[data-tree-node-id]',
        'data-tree-node-id',
        'root',
        scenarioWaitBudget('rendered tree root attribute', 250),
      ),
    );

    node.dataset.treeNodeId = 'root';

    await expect(pending).resolves.toBeUndefined();
  });

  it('resolves immediately when the condition is already satisfied', async () => {
    const root = document.createElement('div');
    const child = document.createElement('span');
    child.dataset.ready = 'true';
    root.append(child);

    await expect(
      waitForScenarioReadiness(
        domAttributeReadiness(
          root,
          '[data-ready]',
          'data-ready',
          'true',
          scenarioWaitBudget('already-rendered root', 250),
        ),
      ),
    ).resolves.toBeUndefined();
  });

  it('rejects with the declared description when the condition misses its deadline', async () => {
    const root = document.createElement('div');

    await expect(
      waitForScenarioReadiness(
        domAttributeReadiness(
          root,
          '[data-tree-node-id]',
          'data-tree-node-id',
          'missing',
          scenarioWaitBudget('missing tree root', 25),
        ),
      ),
    ).rejects.toThrow('Timed out waiting for missing tree root after 25 ms.');
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, 2_147_483_648, Number.MAX_SAFE_INTEGER])(
    'refuses an invalid wait budget: %s',
    invalid => {
      expect(() => scenarioWaitBudget('invalid budget', invalid)).toThrow(
        'Scenario readiness timeout must be an integer from 1 through 2147483647 milliseconds.',
      );
    },
  );

  it('refuses an empty wait description', () => {
    expect(() => scenarioWaitBudget(' ', 100)).toThrow(
      'Scenario readiness description must not be empty.',
    );
  });

  it('refuses an invalid DOM selector at condition construction', () => {
    const root = document.createElement('div');
    expect(() => domAttributeReadiness(
      root,
      '[',
      'data-tree-node-id',
      'root',
      scenarioWaitBudget('invalid selector', 100),
    )).toThrow('DOM readiness selector is invalid.');
  });

  it('refuses an empty DOM selector or attribute', () => {
    const root = document.createElement('div');
    expect(() => domAttributeReadiness(
      root,
      ' ',
      'data-tree-node-id',
      'root',
      scenarioWaitBudget('empty selector', 100),
    )).toThrow('DOM readiness selector and attribute must not be empty.');
  });
});
