// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { allocateNodeId } from '../../../src/engine/node-id';
import { NodeIndexRegistry } from '../../../src/engine/node-id-index-experiment';

describe('experimental runtime NodeIndex registry (#746)', () => {
  it('assigns dense indices and round-trips identities across board allocations', () => {
    const registry = new NodeIndexRegistry();
    const firstBoardRoot = allocateNodeId('root');
    const secondBoardRoot = allocateNodeId('root');
    const firstMove = allocateNodeId('node');

    const firstIndex = registry.register(firstBoardRoot);
    const secondIndex = registry.register(secondBoardRoot);
    const moveIndex = registry.register(firstMove);

    expect(firstIndex).toBe(0);
    expect(secondIndex).toBe(1);
    expect(moveIndex).toBe(2);
    expect(registry.size).toBe(3);
    expect(registry.requireIndex(firstBoardRoot)).toBe(firstIndex);
    expect(registry.requireIndex(secondBoardRoot)).toBe(secondIndex);
    expect(registry.requireNodeId(firstIndex)).toBe(firstBoardRoot);
    expect(registry.requireNodeId(secondIndex)).toBe(secondBoardRoot);
    expect(registry.requireNodeId(moveIndex)).toBe(firstMove);
  });

  it('returns the original index when an identity is registered repeatedly', () => {
    const registry = new NodeIndexRegistry();
    const nodeId = allocateNodeId('node');

    const first = registry.register(nodeId);
    const second = registry.register(nodeId);

    expect(second).toBe(first);
    expect(registry.size).toBe(1);
  });

  it('refuses identities and indices outside its namespace', () => {
    const registry = new NodeIndexRegistry();
    const registered = allocateNodeId('node');
    const unregistered = allocateNodeId('node');
    const index = registry.register(registered);

    expect(() => registry.requireIndex(unregistered)).toThrow(/not registered/u);
    expect(() => registry.requireNodeId(1 as never)).toThrow(/not registered/u);
    expect(() => registry.requireNodeId(-1 as never)).toThrow(/non-negative safe integer/u);
    expect(() => registry.requireNodeId(Number.NaN as never)).toThrow(/non-negative safe integer/u);
    expect(registry.requireNodeId(index)).toBe(registered);
  });

  it('does not make indices portable across registry instances', () => {
    const firstRegistry = new NodeIndexRegistry();
    const secondRegistry = new NodeIndexRegistry();
    const first = allocateNodeId('node');
    const second = allocateNodeId('node');

    const firstIndex = firstRegistry.register(first);
    const secondIndex = secondRegistry.register(second);

    // Dense indices intentionally overlap; the owning registry is part of
    // the handle's meaning and must not be discarded at a boundary.
    expect(firstIndex).toBe(secondIndex);
    expect(firstRegistry.requireNodeId(firstIndex)).toBe(first);
    expect(secondRegistry.requireNodeId(secondIndex)).toBe(second);
  });
});
