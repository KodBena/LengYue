// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { allocateNodeId } from '../../../src/engine/node-id';

describe('session-wide NodeId allocation', () => {
  it('allocates unique root and node identities across boards and 10k nodes', () => {
    const ids = new Set<string>();
    for (let index = 0; index < 10_000; index += 1) {
      const kind = index % 17 === 0 ? 'root' : 'node';
      const id = allocateNodeId(kind);
      expect(ids.has(id)).toBe(false);
      ids.add(id);
    }
    expect(ids.size).toBe(10_000);
    expect([...ids].some(id => id.startsWith('root-'))).toBe(true);
    expect([...ids].some(id => id.startsWith('node-'))).toBe(true);
    expect([...ids].every(id => !id.includes('|') && !id.includes(':'))).toBe(true);
  });

  it('skips an existing key instead of returning it', () => {
    let calls = 0;
    const id = allocateNodeId('node', () => {
      calls += 1;
      return calls === 1;
    });
    expect(calls).toBe(2);
    expect(id.startsWith('node-')).toBe(true);
  });
});
