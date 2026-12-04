/**
 * src/composables/review/review-domain-adapter.ts
 *
 * Domain-neutral review-action contract. It deliberately does not
 * require a tree, node identifier, move index, or game-board shape:
 * the adopter supplies its own state, user action, attempt context,
 * analysis packet, enrichment lookup, and score result.
 *
 * Structural navigation is a separate capability because a
 * non-game knowledge domain has no obligation to model a variation
 * tree merely to use the review-action protocol.
 *
 * License: Public Domain (The Unlicense)
 */

export interface ReviewDomainAdapter<
  TState,
  TAction,
  TAttemptContext,
  TAnalysisPacket,
  TEnrichmentLookup,
  TScoreResult,
> {
  /** Translate one card's canonical content into the domain's state. */
  loadContent(canonicalContent: string): TState;

  /** Capture all domain-specific context needed to grade one attempt. */
  beginAttempt(state: TState): TAttemptContext;

  /** Apply one domain action; null means that action is not admissible. */
  applyAction(state: TState, action: TAction): TState | null;

  /** Grade the resulting state using the opaque attempt and enrichment context. */
  scoreAttempt(
    state: TState,
    attempt: TAttemptContext,
    enrichment: TEnrichmentLookup,
  ): TScoreResult;

  /** Derive an optional automated follow-through action from the analysis result. */
  bestFollowThroughAction(packet: TAnalysisPacket): TAction | null;
}

export interface ReviewDomainNavigationAdapter<TState, TPosition> {
  /** Resolve the position a user faced before the indexed review action, if present. */
  positionBeforeMove(
    state: TState,
    startingPosition: TPosition,
    moveIndex: number,
  ): TPosition | null;

  /** Move the domain cursor to an existing position. */
  navigateTo(state: TState, position: TPosition): void;
}

export interface ReviewActionTransition<TState, TAttemptContext> {
  readonly state: TState;
  readonly attempt: TAttemptContext;
}

/**
 * Domain-neutral first half of a review action. It captures the
 * domain context before mutation, then applies the action. Scoring
 * intentionally remains a separate step because some domains must
 * await an analysis/enrichment boundary before the result is final.
 */
export function beginReviewAction<
  TState,
  TAction,
  TAttemptContext,
  TAnalysisPacket,
  TEnrichmentLookup,
  TScoreResult,
>(
  state: TState,
  action: TAction,
  adapter: ReviewDomainAdapter<
    TState,
    TAction,
    TAttemptContext,
    TAnalysisPacket,
    TEnrichmentLookup,
    TScoreResult
  >,
): ReviewActionTransition<TState, TAttemptContext> | null {
  const attempt = adapter.beginAttempt(state);
  const nextState = adapter.applyAction(state, action);
  return nextState === null ? null : { state: nextState, attempt };
}
