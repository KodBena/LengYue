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

export interface ScenarioWaitBudget {
  readonly description: string;
  readonly timeoutMs: number;
  readonly [scenarioWaitBudgetBrand]: true;
}

export interface ReactiveScenarioReadiness {
  readonly kind: 'reactive';
  readonly signal: Readonly<Ref<boolean>>;
  readonly budget: ScenarioWaitBudget;
}

export interface DomScenarioReadiness {
  readonly kind: 'dom';
  readonly root: Node;
  readonly isReady: () => boolean;
  readonly budget: ScenarioWaitBudget;
}

export type ScenarioReadinessCondition =
  | ReactiveScenarioReadiness
  | DomScenarioReadiness;

/** Construct a finite, positive, safe-integer wait budget at the boundary. */
export function scenarioWaitBudget(
  description: string,
  timeoutMs: number,
): ScenarioWaitBudget {
  if (description.trim().length === 0) {
    throw new Error('Scenario readiness description must not be empty.');
  }
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) {
    throw new Error('Scenario readiness timeout must be a positive safe integer in milliseconds.');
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
  return Object.freeze({ kind: 'reactive', signal, budget });
}

/** DOM mutations under root are the explicit wake-up source for this condition. */
export function domReadiness(
  root: Node,
  isReady: () => boolean,
  budget: ScenarioWaitBudget,
): DomScenarioReadiness {
  return Object.freeze({ kind: 'dom', root, isReady, budget });
}

function evaluate(condition: ScenarioReadinessCondition): boolean {
  return condition.kind === 'reactive'
    ? condition.signal.value
    : condition.isReady();
}

/**
 * Wait until a declared readiness condition is true.
 *
 * Reactive conditions subscribe to the supplied Ref. DOM conditions observe
 * child, attribute, and subtree mutations under their supplied root. Every
 * wait has a validated finite budget and rejects loudly when it expires.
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
