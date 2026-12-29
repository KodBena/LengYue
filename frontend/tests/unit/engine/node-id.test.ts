// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { allocateNodeId } from '../../../src/engine/node-id';
import { createInitialBoard } from '../../../src/store/board-factory';

describe('session-wide NodeId allocation', () => {
  it('allocates unique root and node identities across boards and 10k nodes', () => {
    const firstBoard = createInitialBoard();
    const secondBoard = createInitialBoard();
    expect(firstBoard.rootNodeId).not.toBe(secondBoard.rootNodeId);

    const ids = new Set<string>([firstBoard.rootNodeId, secondBoard.rootNodeId]);
    for (let index = 0; index < 10_000; index += 1) {
      const kind = index % 17 === 0 ? 'root' : 'node';
      const id = allocateNodeId(kind);
      expect(ids.has(id)).toBe(false);
      ids.add(id);
    }
    expect(ids.size).toBe(10_002);
    expect([...ids].some(id => id.startsWith('r-'))).toBe(true);
    expect([...ids].some(id => id.startsWith('n-'))).toBe(true);
    expect([...ids].every(id => !id.includes('|') && !id.includes(':'))).toBe(true);
  });

  it('uses a compact full-width namespace encoding rather than short random ids', () => {
    const id = allocateNodeId('node');
    expect(id).toMatch(/^n-[0-9a-z]{25}-[0-9a-z]+$/u);
    expect(id.length).toBeLessThan(35);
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
});
