/**
 * tests/unit/state/reference-analysis-buffer.test.ts
 *
 * The reference buffer owns a reactive node identity, never an analysis packet.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import {
  clearReferenceNode,
  selectedReferenceNode,
  setReferenceNode,
} from '../../../src/state/reference-analysis-buffer';
import type { BoardId, NodeId } from '../../../src/types/ids';
import { runBoardCloseHandlers, runWorkspaceResetHandlers } from '../../../src/store/teardown-registry';

// Test-only brand mints: these values identify only the isolated teardown fixture.
const boardId = 'board-616' as BoardId;
const nodeId = 'node-616' as NodeId;
const otherBoardId = 'board-616-other' as BoardId;

describe('reference-analysis-buffer', () => {
  it('replaces its node identity reactively', () => {
    clearReferenceNode();
    expect(selectedReferenceNode.value).toBeNull();
    setReferenceNode({ boardId, nodeId });
    expect(selectedReferenceNode.value).toEqual({ boardId, nodeId });
  });

  it('stores no packet payload and clears explicitly', () => {
    setReferenceNode({ boardId, nodeId });
    expect(Object.keys(selectedReferenceNode.value ?? {}).sort()).toEqual(['boardId', 'nodeId']);
    clearReferenceNode();
    expect(selectedReferenceNode.value).toBeNull();
  });

  it('retains the reference when an unrelated board closes', () => {
    setReferenceNode({ boardId, nodeId });
    runBoardCloseHandlers(otherBoardId, []);
    expect(selectedReferenceNode.value).toEqual({ boardId, nodeId });
    clearReferenceNode();
  });

  it('clears the reference when its source board closes', () => {
    setReferenceNode({ boardId, nodeId });
    runBoardCloseHandlers(boardId, []);
    expect(selectedReferenceNode.value).toBeNull();
  });

  it('clears the reference when workspace identity resets', () => {
    setReferenceNode({ boardId, nodeId });
    runWorkspaceResetHandlers();
    expect(selectedReferenceNode.value).toBeNull();
  });
});
