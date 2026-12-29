/**
 * tests/integration/useOwnershipProjection-independent-markers.test.ts
 *
 * Proves that the current ownership marker channel remains available while
 * the continuous facet selects a comparison, and when comparison evidence
 * is unavailable. Uses the real board-analysis context and AnalysisLedger.
 *
 * License: Public Domain (The Unlicense)
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { withSetup } from './with-setup';
import { addBoard, resetWorkspace, store } from '../../src/store';
import { createInitialBoard } from '../../src/store/board-factory';
import { nodeIdForTest } from '../helpers/node-id';
import { useOwnershipProjection } from '../../src/composables/board/useOwnershipProjection';
import { projectCurrentOwnershipMarkers } from '../../src/composables/board/ownership-display-projection';
import {
  clearReferenceNode,
  setReferenceNode,
} from '../../src/state/reference-analysis-buffer';
import { ledger } from '../../src/state/analysis-ledger';
import { getBoardSize } from '../../src/engine/util';
import { readyBoardAnalysisViewContext } from '../fakes/analysis-view-context';
import type { BoardId, NodeId, RawAnalysis } from '../../src/types';

function rawWithOwnership(ownership: readonly number[]): RawAnalysis {
  return {
    id: 'ownership-projection-fixture',
    turnNumber: 0,
    isDuringSearch: false,
    moveInfos: [],
    rootInfo: {
      winrate: 0.5,
      scoreLead: 0,
      visits: 100,
      currentPlayer: 'B',
    },
    ownership,
  };
}

function addAnalyzedBoard(value: number): {
  readonly boardId: BoardId;
  readonly rootNodeId: NodeId;
  readonly rawKey: ReturnType<typeof readyBoardAnalysisViewContext>['rawKey'];
  readonly ownership: readonly number[];
} {
  const board = createInitialBoard();
  addBoard(board);
  const storedBoard = store.boards.find(candidate => candidate.id === board.id);
  if (!storedBoard) throw new Error('The board fixture was not added to the store.');

  const context = readyBoardAnalysisViewContext(storedBoard.id);
  const ownership = Array.from(
    { length: getBoardSize(storedBoard) ** 2 },
    () => value,
  );
  ledger.recordRaw(
    context.rawKey,
    storedBoard.rootNodeId,
    rawWithOwnership(ownership),
  );
  return {
    boardId: storedBoard.id,
    rootNodeId: storedBoard.rootNodeId,
    rawKey: context.rawKey,
    ownership,
  };
}

function setOwnershipLayers(layers: {
  readonly continuous: boolean;
  readonly dots: boolean;
  readonly liveness: boolean;
}): void {
  store.session.ui.overlayLayers.ownership.continuous = layers.continuous;
  store.session.ui.overlayLayers.ownership.dots = layers.dots;
  store.session.ui.overlayLayers.ownership.liveness = layers.liveness;
}

beforeEach(() => {
  resetWorkspace();
  ledger.purgeAll();
  clearReferenceNode();
  store.session.ui.ownershipScope = 'reference';
  setOwnershipLayers({ continuous: true, dots: true, liveness: true });
});

afterEach(() => {
  clearReferenceNode();
  resetWorkspace();
});

describe('useOwnershipProjection — independent marker channel', () => {
  it('retains current ownership markers while the continuous facet is a real reference delta', () => {
    const current = addAnalyzedBoard(0.8);
    const reference = addAnalyzedBoard(-0.5);
    expect(current.rawKey).toBe(reference.rawKey);

    setReferenceNode({
      boardId: reference.boardId,
      nodeId: reference.rootNodeId,
    });

    const currentBoard = store.boards.find(board => board.id === current.boardId);
    if (!currentBoard) throw new Error('The current board fixture disappeared.');
    const currentContext = readyBoardAnalysisViewContext(current.boardId);
    const projection = withSetup(() => useOwnershipProjection(
      () => current.boardId,
      () => currentBoard.currentNodeId,
      () => currentBoard.nodes,
      () => currentContext,
    ));

    expect(projection.value.currentOwnership.kind).toBe('available');
    expect(projection.value.continuousFacet.kind).toBe('delta');
    if (
      projection.value.currentOwnership.kind !== 'available'
      || projection.value.continuousFacet.kind !== 'delta'
    ) {
      throw new Error('Expected independent current ownership and reference-delta channels.');
    }

    expect(projection.value.currentOwnership.cells).toHaveLength(current.ownership.length);
    expect(projection.value.currentOwnership.cells.every(cell => cell.value === 0.8)).toBe(true);
    expect(projection.value.continuousFacet.cells).toHaveLength(current.ownership.length);
    expect(projection.value.continuousFacet.cells.every(cell => cell.value === 0.65)).toBe(true);

    const markerCells = projectCurrentOwnershipMarkers(projection.value);
    expect(markerCells).toBe(projection.value.currentOwnership.cells);
    expect(markerCells.every(cell => cell.value === 0.8)).toBe(true);
  });

  it('retains current ownership markers when the selected reference node is unavailable', () => {
    const current = addAnalyzedBoard(0.75);
    setReferenceNode({
      boardId: current.boardId,
      nodeId: nodeIdForTest('missing-reference-node'),
    });

    const currentBoard = store.boards.find(board => board.id === current.boardId);
    if (!currentBoard) throw new Error('The current board fixture disappeared.');
    const currentContext = readyBoardAnalysisViewContext(current.boardId);
    const projection = withSetup(() => useOwnershipProjection(
      () => current.boardId,
      () => currentBoard.currentNodeId,
      () => currentBoard.nodes,
      () => currentContext,
    ));

    expect(projection.value.currentOwnership.kind).toBe('available');
    expect(projection.value.continuousFacet).toEqual({
      kind: 'unavailable',
      reason: 'reference-node-unavailable',
    });
    const markerCells = projectCurrentOwnershipMarkers(projection.value);
    expect(markerCells).toHaveLength(current.ownership.length);
    expect(markerCells.every(cell => cell.value === 0.75)).toBe(true);
  });
});
