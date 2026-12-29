// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { allocateNodeId } from '../../../src/engine/node-id';
import { loadSgf } from '../../../src/engine/sgf-loader';
import { applyGoMove, applyPass } from '../../../src/logic';
import { createInitialBoard } from '../../../src/store/board-factory';
import type { NodeId } from '../../../src/types';

describe('session-wide NodeId allocation', () => {
  it('allocates unique root and node identities across boards and 10k allocations', () => {
    const firstBoard = createInitialBoard();
    const secondBoard = createInitialBoard();
    expect(firstBoard.rootNodeId).not.toBe(secondBoard.rootNodeId);

    const ids = new Set<string>([firstBoard.rootNodeId, secondBoard.rootNodeId]);
    for (let index = 0; index < 10_000; index += 1) {
      const id = allocateNodeId(index % 17 === 0 ? 'root' : 'node');
      expect(ids.has(id)).toBe(false);
      ids.add(id);
    }
    expect(ids.size).toBe(10_002);
    expect([...ids].every(id => !id.includes('|') && !id.includes(':'))).toBe(true);
  });

  it('skips an existing key instead of returning it', () => {
    const candidates: string[] = [];
    const id = allocateNodeId('node', candidate => {
      candidates.push(candidate);
      return candidates.length === 1;
    });
    expect(candidates).toHaveLength(2);
    expect(candidates[0]).not.toBe(id);
    expect(candidates[1]).toBe(id);
  });

  it('uses the same allocator across SGF, initial-board, and interactive creation paths', () => {
    const initial = createInitialBoard();
    const otherInitial = createInitialBoard();
    const afterMove = applyGoMove(initial, 0, 0);
    expect(afterMove).not.toBeNull();
    if (afterMove === null) throw new Error('Expected the legal move to create a node.');

    const afterPass = applyPass(afterMove);
    const loaded = loadSgf([{
      data: {
        FF: ['4'],
        GM: ['1'],
        SZ: ['9'],
        KM: ['6.5'],
        PL: ['B'],
      },
      children: [{ data: { B: ['aa'] }, children: [] }],
    }]);

    const producedIds: NodeId[] = [
      initial.rootNodeId,
      otherInitial.rootNodeId,
      afterMove.currentNodeId,
      afterPass.currentNodeId,
      ...Object.values(loaded.nodes).map(node => node.id),
    ];
    expect(afterMove.currentNodeId).not.toBe(initial.rootNodeId);
    expect(afterPass.currentNodeId).not.toBe(afterMove.currentNodeId);
    expect(new Set(producedIds).size).toBe(producedIds.length);
    expect(producedIds.every(id => !id.includes('|') && !id.includes(':'))).toBe(true);
  });

  it('preserves a 9,303-node SGF graph when the legacy random source is constant', () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    try {
      const children = Array.from({ length: 9_302 }, () => ({
        data: { B: ['aa'] },
        children: [],
      }));
      const loaded = loadSgf([{
        data: {
          FF: ['4'],
          GM: ['1'],
          SZ: ['9'],
          KM: ['6.5'],
          PL: ['B'],
        },
        children,
      }]);

      const root = loaded.nodes[loaded.rootNodeId];
      if (!root) throw new Error('The loaded SGF omitted its root node.');
      expect(root.children).toHaveLength(9_302);
      expect(new Set(root.children).size).toBe(9_302);
      expect(Object.keys(loaded.nodes)).toHaveLength(9_303);
    } finally {
      random.mockRestore();
    }
  });
});
