/**
 * src/composables/review/review-domain-adapter.ts
 *
 * Domain port for review-session operations that interpret and mutate
 * the reviewed content. The session state machine owns queue policy,
 * lifecycle and analysis orchestration; this contract owns the
 * domain-specific meaning of loading content, applying an attempted
 * action, navigating its structure, and grading the resulting move.
 *
 * The board/state, node-id, input, path, analysis-packet, enrichment,
 * and score-result types are all caller-selected. A non-Go adopter is
 * not required to pretend its state is BoardState or its move input is
 * a Go coordinate.
 *
 * License: Public Domain (The Unlicense)
 */

export interface ReviewDomainAdapter<
  TBoardState,
  TNodeId extends PropertyKey,
  TMoveInput,
  TPath extends readonly TNodeId[],
  TActivePath extends readonly TNodeId[],
  TAnalysisPacket,
  TEnrichment,
  TScoreResult,
> {
  loadCardIntoBoard(canonicalContent: string): TBoardState;
  currentNodeId(state: TBoardState): TNodeId;
  getPathToNode(state: TBoardState, nodeId: TNodeId): TPath;
  getActivePath(state: TBoardState): TActivePath;
  positionBeforeMove(state: TBoardState, startingNodeId: TNodeId, moveIndex: number): TNodeId | null;
  applyMove(state: TBoardState, move: TMoveInput): TBoardState | null;
  applyPass(state: TBoardState): TBoardState;
  navigateTo(state: TBoardState, nodeId: TNodeId): void;
  scorePerMoveDelta(
    state: TBoardState,
    path: TPath,
    moveIndex: number,
    moveNodeId: TNodeId,
    getEnrichment: (nodeId: TNodeId) => TEnrichment | null,
  ): TScoreResult;
  bestFollowThroughMove(packet: TAnalysisPacket): TMoveInput | null;
}
