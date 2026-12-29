/**
 * Typed outcome policy for the Issue #734 evidence campaign.
 *
 * A failed child capture is evidence about that task, not an orchestration
 * exception. The campaign policy decides whether independent tasks continue.
 *
 * License: Public Domain (The Unlicense)
 */

export type CampaignTaskOutcome =
  | { readonly kind: 'succeeded'; readonly taskId: string }
  | { readonly kind: 'failed'; readonly taskId: string; readonly reason: string }
  | {
      readonly kind: 'infrastructure-failure';
      readonly taskId: string;
      readonly reason: string;
    };

export type CampaignTaskFailure = Extract<
  CampaignTaskOutcome,
  { readonly kind: 'failed' | 'infrastructure-failure' }
>;

export type CampaignFailurePolicy = 'continue' | 'fail-fast';

export type CampaignSummary =
  | { readonly kind: 'completed'; readonly taskCount: number }
  | {
      readonly kind: 'failed';
      readonly failureKind: 'child-task-failures' | 'campaign-infrastructure-failure';
      readonly taskCount: number;
      readonly failedTaskIds: readonly string[];
      readonly failures: readonly CampaignTaskFailure[];
    };

export function assertCampaignTaskOutcome(
  value: unknown,
): asserts value is CampaignTaskOutcome {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('kind' in value) ||
    !('taskId' in value) ||
    typeof value.taskId !== 'string' ||
    value.taskId.length === 0
  ) {
    throw new TypeError('Campaign task outcome must have a non-empty taskId and a valid discriminator.');
  }
  if (value.kind === 'succeeded') return;
  if (
    (value.kind === 'failed' || value.kind === 'infrastructure-failure') &&
    'reason' in value &&
    typeof value.reason === 'string' &&
    value.reason.length > 0
  ) return;
  throw new TypeError('Campaign task outcome must be succeeded, failed, or infrastructure-failure with a non-empty reason.');
}

export function shouldContinueCampaign(
  outcome: CampaignTaskOutcome,
  policy: CampaignFailurePolicy,
): boolean {
  assertCampaignTaskOutcome(outcome);
  if (policy !== 'continue' && policy !== 'fail-fast') {
    throw new TypeError('Campaign failure policy must be continue or fail-fast.');
  }
  return outcome.kind === 'succeeded' ||
    (outcome.kind === 'failed' && policy === 'continue');
}

export function summarizeCampaignOutcomes(
  outcomes: readonly CampaignTaskOutcome[],
): CampaignSummary {
  if (!Array.isArray(outcomes)) {
    throw new TypeError('Campaign outcomes must be an array.');
  }
  for (const outcome of outcomes) assertCampaignTaskOutcome(outcome);
  const failures = outcomes.flatMap(outcome =>
    outcome.kind === 'succeeded' ? [] : [outcome],
  );
  const hasInfrastructureFailure = failures.some(
    failure => failure.kind === 'infrastructure-failure',
  );
  return failures.length === 0
    ? { kind: 'completed', taskCount: outcomes.length }
    : {
        kind: 'failed',
        failureKind: hasInfrastructureFailure
          ? 'campaign-infrastructure-failure'
          : 'child-task-failures',
        taskCount: outcomes.length,
        failedTaskIds: failures.map(failure => failure.taskId),
        failures,
      };
}
