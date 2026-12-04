/**
 * src/composables/review/go-review-adapter.ts
 *
 * Concrete Go/KataGo implementation of ReviewDomainAdapter. This is
 * the default for the existing LengYue store-backed review session;
 * another domain supplies a different adapter without importing the
 * Go parser, rules engine, SGF navigator or KataGo packet vocabulary.
 *
 * License: Public Domain (The Unlicense)
 */

// @ts-ignore
import sgf from '@sabaki/sgf';
import type {
  BoardState,
  Enrichment,
  NodeId,
  RawAnalysis,
  RootToCurrentPath,
  RootedPath,
} from '../../types';
import { loadSgf } from '../../engine/sgf-loader';
import { getPath, navigateTo as navigateGoBoard } from '../../engine/navigator';
import { getActiveVariationPath } from '../../engine/util';
import { scorePerMoveDelta, type PerMoveDeltaResult } from '../../engine/analysis/review-scoring';
import { applyGoMove, applyPass } from '../../logic';
import { gtpToBoard } from '../board/use-move-suggestions';
import type { ReviewDomainAdapter } from './review-domain-adapter';

export interface GoMoveInput {
  readonly x: number;
  readonly y: number;
}

export type GoReviewDomainAdapter = ReviewDomainAdapter<
  BoardState,
  NodeId,
  GoMoveInput,
  RootToCurrentPath,
  RootedPath,
  RawAnalysis,
  Enrichment,
  PerMoveDeltaResult
>;

export const goReviewAdapter: GoReviewDomainAdapter = {
  loadCardIntoBoard(canonicalContent) {
    return loadSgf(sgf.parse(canonicalContent));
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
  applyMove(state, move) {
    return applyGoMove(state, move.x, move.y);
  },
  applyPass(state) {
    return applyPass(state);
  },
  navigateTo(state, nodeId) {
    navigateGoBoard(state, nodeId);
  },
  scorePerMoveDelta(state, path, moveIndex, moveNodeId, getEnrichment) {
    return scorePerMoveDelta(state.nodes, path, moveIndex, moveNodeId, getEnrichment);
  },
  bestFollowThroughMove(packet) {
    const bestMoveInfo = packet.moveInfos?.find(move => move.order === 0);
    return bestMoveInfo ? gtpToBoard(bestMoveInfo.move) : null;
  },
};
