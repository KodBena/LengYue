/**
 * src/composables/review/go-review-adapter.ts
 *
 * Concrete Go/KataGo implementation of the generic review-action
 * contract plus the optional game-tree navigation capability. This
 * is the default for LengYue's store-backed review session.
 *
 * License: Public Domain (The Unlicense)
 */

// @ts-ignore
import sgf from '@sabaki/sgf';
import type {
  BoardState,
  NodeId,
  RawAnalysis,
  RootToCurrentPath,
  RootedPath,
} from '../../types';
import { loadSgf } from '../../engine/sgf-loader';
import { getPath, navigateTo as navigateGoBoard } from '../../engine/navigator';
import { getActiveVariationPath } from '../../engine/util';
import { scorePerMoveDelta, type EnrichmentAccessor, type PerMoveDeltaResult } from '../../engine/analysis/review-scoring';
import { applyGoMove, applyPass as applyGoPass } from '../../logic';
import { gtpToBoard } from '../board/use-move-suggestions';
import type {
  ReviewDomainAdapter,
  ReviewDomainNavigationAdapter,
} from './review-domain-adapter';

export interface GoMoveInput {
  readonly x: number;
  readonly y: number;
}

export type GoReviewAction =
  | { readonly kind: 'move'; readonly input: GoMoveInput }
  | { readonly kind: 'pass' };

export interface GoReviewAttemptContext {
  readonly startingNodeId: NodeId;
  readonly startingMoveIndex: number;
}

export type GoReviewDomainAdapter = ReviewDomainAdapter<
  BoardState,
  GoReviewAction,
  GoReviewAttemptContext,
  RawAnalysis,
  EnrichmentAccessor,
  PerMoveDeltaResult
> & ReviewDomainNavigationAdapter<BoardState, NodeId> & {
  currentNodeId(state: BoardState): NodeId;
  getPathToNode(state: BoardState, nodeId: NodeId): RootToCurrentPath;
  getActivePath(state: BoardState): RootedPath;
};

export const goReviewAdapter: GoReviewDomainAdapter = {
  loadContent(canonicalContent) {
    return loadSgf(sgf.parse(canonicalContent));
  },

  beginAttempt(state) {
    const startingNodeId = state.currentNodeId;
    return {
      startingNodeId,
      startingMoveIndex: getPath(state.nodes, startingNodeId).length - 1,
    };
  },

  applyAction(state, action) {
    switch (action.kind) {
      case 'move':
        return applyGoMove(state, action.input.x, action.input.y);
      case 'pass':
        return applyGoPass(state);
    }
  },

  scoreAttempt(state, attempt, getEnrichment) {
    const moveNodeId = state.currentNodeId;
    const path = getPath(state.nodes, moveNodeId);
    return scorePerMoveDelta(
      state.nodes,
      path,
      attempt.startingMoveIndex + 1,
      moveNodeId,
      getEnrichment,
    );
  },

  bestFollowThroughAction(packet) {
    const bestMoveInfo = packet.moveInfos?.find(move => move.order === 0);
    if (!bestMoveInfo) return null;
    const input = gtpToBoard(bestMoveInfo.move);
    return input === null ? null : { kind: 'move', input };
  },

  currentNodeId(state) {
    return state.currentNodeId;
  },

  getPathToNode(state, nodeId) {
    return getPath(state.nodes, nodeId);
  },

  getActivePath(state) {
    return getActiveVariationPath(state);
  },

  positionBeforeMove(state, startingNodeId, moveIndex) {
    if (!Number.isInteger(moveIndex) || moveIndex < 1) return null;
    const path = getActiveVariationPath(state);
    const startIndex = path.indexOf(startingNodeId);
    if (startIndex < 0) return null;
    const targetIndex = startIndex + 2 * (moveIndex - 1);
    if (targetIndex < 0 || targetIndex >= path.length) return null;
    return path[targetIndex] ?? null;
  },

  navigateTo(state, nodeId) {
    navigateGoBoard(state, nodeId);
  },
};
