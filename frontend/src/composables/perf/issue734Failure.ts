/**
 * src/composables/perf/issue734Failure.ts
 *
 * Typed failure boundary shared by the #734 workload, its in-SPA status
 * control, and the Node capture drivers. Invariant failures retain the exact
 * workload evidence that made the sample inadmissible.
 *
 * License: Public Domain (The Unlicense)
 */
import { errorToMessage } from '../../lib/error-message';

export type Issue734ScenarioName =
  | 'keyboard-autorepeat'
  | 'tree-expand-collapse';

export type Issue734FailureKind =
  | 'harness-unavailable'
  | 'workload-invariant'
  | 'scenario-execution'
  | 'capture-setup'
  | 'capture-finalization'
  | 'isolation-audit'
  | 'profile-export';

export interface Issue734FailurePayload {
  readonly schemaVersion: 1;
  readonly scenario: Issue734ScenarioName;
  readonly kind: Issue734FailureKind;
  readonly message: string;
  readonly errorName: string;
  readonly witness: Readonly<Record<string, unknown>> | null;
}

/** A workload invariant refusal with its machine-readable evidence. */
export class Issue734ScenarioError extends Error {
  readonly scenario: Issue734ScenarioName;
  readonly kind = 'workload-invariant' as const;
  readonly witness: Readonly<Record<string, unknown>>;

  constructor(
    scenario: Issue734ScenarioName,
    message: string,
    witness: Readonly<Record<string, unknown>>,
  ) {
    super(message);
    this.name = 'Issue734ScenarioError';
    this.scenario = scenario;
    this.witness = witness;
  }
}

export function createIssue734Failure(
  scenario: Issue734ScenarioName,
  kind: Issue734FailureKind,
  message: string,
  errorName = 'Error',
  witness: Readonly<Record<string, unknown>> | null = null,
): Issue734FailurePayload {
  return {
    schemaVersion: 1,
    scenario,
    kind,
    message,
    errorName,
    witness,
  };
}

/** Translate any thrown value into the closed, JSON-serializable failure contract. */
export function serializeIssue734ScenarioFailure(
  scenario: Issue734ScenarioName,
  error: unknown,
): Issue734FailurePayload {
  if (error instanceof Issue734ScenarioError) {
    if (error.scenario !== scenario) {
      throw new Error(
        `Issue-734 failure belongs to "${error.scenario}", not "${scenario}".`,
      );
    }
    return createIssue734Failure(
      scenario,
      error.kind,
      error.message,
      error.name,
      error.witness,
    );
  }
  return createIssue734Failure(
    scenario,
    'scenario-execution',
    errorToMessage(error),
    error instanceof Error ? error.name : 'NonErrorThrown',
  );
}
