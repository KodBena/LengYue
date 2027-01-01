/**
 * Typed readiness conditions for development performance scenarios.
 *
 * A readiness condition owns both the facts being observed and the mechanism
 * that can announce a change to those facts. Callback-only predicates are
 * deliberately not part of this contract.
 *
 * License: Public Domain (The Unlicense)
 */
import { watch, type Ref } from 'vue';

const scenarioWaitBudgetBrand: unique symbol = Symbol('scenario-wait-budget');
const scenarioReadinessConditionBrand: unique symbol = Symbol('scenario-readiness-condition');
const MAX_SCENARIO_WAIT_MS = 2_147_483_647;

export interface ScenarioWaitBudget {
  readonly description: string;
  readonly timeoutMs: number;
  readonly [scenarioWaitBudgetBrand]: true;
}

export interface ReactiveScenarioReadiness {
  readonly [scenarioReadinessConditionBrand]: true;
  readonly kind: 'reactive';
  readonly signal: Readonly<Ref<boolean>>;
  readonly budget: ScenarioWaitBudget;
}

export interface DomAttributeScenarioReadiness {
  readonly [scenarioReadinessConditionBrand]: true;
  readonly kind: 'dom-attribute';
  readonly root: Node & ParentNode;
  readonly selector: string;
  readonly attribute: string;
  readonly expectedValue: string;
  readonly budget: ScenarioWaitBudget;
}

export type ScenarioReadinessCondition =
  | ReactiveScenarioReadiness
  | DomAttributeScenarioReadiness;

/** Construct a finite, positive, safe-integer wait budget at the boundary. */
export function scenarioWaitBudget(
  description: string,
  timeoutMs: number,
): ScenarioWaitBudget {
  if (description.trim().length === 0) {
    throw new Error('Scenario readiness description must not be empty.');
  }
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > MAX_SCENARIO_WAIT_MS) {
    throw new Error(
      'Scenario readiness timeout must be an integer from 1 through ' +
      MAX_SCENARIO_WAIT_MS + ' milliseconds.',
    );
  }
  return Object.freeze({
    description,
    timeoutMs,
    [scenarioWaitBudgetBrand]: true as const,
  });
}

/** A Vue-reactive signal is the explicit wake-up source for this condition. */
export function reactiveReadiness(
  signal: Readonly<Ref<boolean>>,
  budget: ScenarioWaitBudget,
): ReactiveScenarioReadiness {
  return Object.freeze({
    kind: 'reactive',
    signal,
    budget,
    [scenarioReadinessConditionBrand]: true as const,
  });
}

/**
 * DOM mutations under root are the explicit wake-up source. The readiness
 * predicate is a selector/attribute comparison owned by this module, so it
 * cannot silently read from a different state domain.
 */
export function domAttributeReadiness(
  root: Node & ParentNode,
  selector: string,
  attribute: string,
  expectedValue: string,
  budget: ScenarioWaitBudget,
): DomAttributeScenarioReadiness {
  if (selector.trim().length === 0 || attribute.trim().length === 0) {
    throw new Error('DOM readiness selector and attribute must not be empty.');
  }
  try {
    root.querySelector(selector);
  } catch {
    throw new Error('DOM readiness selector is invalid.');
  }
  return Object.freeze({
    kind: 'dom-attribute',
    root,
    selector,
    attribute,
    expectedValue,
    budget,
    [scenarioReadinessConditionBrand]: true as const,
  });
}

function evaluate(condition: ScenarioReadinessCondition): boolean {
  if (condition.kind === 'reactive') return condition.signal.value;
  return [...condition.root.querySelectorAll(condition.selector)].some(
    element => element.getAttribute(condition.attribute) === condition.expectedValue,
  );
}

/**
 * Wait until a declared readiness condition is true.
 *
 * Reactive conditions subscribe to the supplied Ref. DOM conditions observe
 * child, attribute, and subtree mutations under their supplied root. The module
 * evaluates the declared selector/attribute match. Every wait has a validated
 * finite budget and rejects loudly when it expires.
 */
export function waitForScenarioReadiness(
  condition: ScenarioReadinessCondition,
): Promise<void> {
  let initiallyReady: boolean;
  try {
    initiallyReady = evaluate(condition);
  } catch (error) {
    return Promise.reject(error);
  }
  if (initiallyReady) return Promise.resolve();

  return new Promise<void>((resolve, reject) => {
    let settled = false;
    let cancelSource: () => void = () => undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;

    const finish = (outcome: { readonly kind: 'ready' } | { readonly kind: 'failed'; readonly error: unknown }): void => {
      if (settled) return;
      settled = true;
      if (timeout !== undefined) clearTimeout(timeout);
      try {
        cancelSource();
      } catch (cleanupError) {
        if (outcome.kind === 'ready') {
          reject(cleanupError);
          return;
        }
      }
      if (outcome.kind === 'ready') resolve();
      else reject(outcome.error);
    };

    const check = (): void => {
      try {
        if (evaluate(condition)) finish({ kind: 'ready' });
      } catch (error) {
        finish({ kind: 'failed', error });
      }
    };

    timeout = setTimeout(
      () => finish({
        kind: 'failed',
        error: new Error(
          'Timed out waiting for ' + condition.budget.description +
          ' after ' + condition.budget.timeoutMs + ' ms.',
        ),
      }),
      condition.budget.timeoutMs,
    );

    try {
      if (condition.kind === 'reactive') {
        cancelSource = watch(condition.signal, check, { flush: 'sync' });
      } else {
        const observer = new MutationObserver(check);
        observer.observe(condition.root, {
          attributes: true,
          childList: true,
          subtree: true,
        });
        cancelSource = () => observer.disconnect();
      }
      // Close the check→subscribe race for both source kinds.
      check();
    } catch (error) {
      finish({ kind: 'failed', error });
    }
  });
}
