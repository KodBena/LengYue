/**
 * Experimental integer-indexed NodeId representation for #746.
 *
 * A NodeIndex is dense and runtime-local. It is not a replacement for the
 * canonical NodeId: callers must retain the registry that owns the index and
 * translate through it at persistence / external identity boundaries.
 *
 * One registry instance must be shared across every board and every consumer
 * in a frontend runtime. Its indices are never reused; keeping an old index
 * from aliasing a later node is more important than reclaiming holes. The
 * registry's retained-memory cost is part of the #746 comparison.
 *
 * This module is an experiment only. Production NodeId and BoardState types
 * remain unchanged until the evidence supports an explicit migration.
 *
 * License: Public Domain (The Unlicense)
 */
import type { NodeId } from '../types';

declare const nodeIndexBrand: unique symbol;

/** Numeric handle valid only within the NodeIndexRegistry that minted it. */
export type NodeIndex = number & { readonly [nodeIndexBrand]: 'NodeIndex' };

export class NodeIndexRegistry {
  readonly #indexByNodeId = new Map<NodeId, NodeIndex>();
  readonly #nodeIdByIndex: NodeId[] = [];

  /**
   * Register a canonical NodeId exactly once and return its runtime index.
   * Re-registering the same identity returns the original index.
   */
  public register(nodeId: NodeId): NodeIndex {
    const existing = this.#indexByNodeId.get(nodeId);
    if (existing !== undefined) return existing;

    const rawIndex = this.#nodeIdByIndex.length;
    if (!Number.isSafeInteger(rawIndex)) {
      throw new RangeError('NodeIndex registry exhausted the safe integer domain.');
    }

    // The only NodeIndex mint: this registry owns the dense ordinal and its
    // reverse mapping is installed before the handle is returned.
    const index = rawIndex as NodeIndex;
    this.#indexByNodeId.set(nodeId, index);
    this.#nodeIdByIndex.push(nodeId);
    return index;
  }

  /** Resolve a previously registered NodeId; unknown identities fail closed. */
  public requireIndex(nodeId: NodeId): NodeIndex {
    const index = this.#indexByNodeId.get(nodeId);
    if (index === undefined) {
      throw new RangeError('NodeId is not registered in this NodeIndex namespace.');
    }
    return index;
  }

  /** Resolve a previously minted index; foreign, stale, and invalid values fail closed. */
  public requireNodeId(index: NodeIndex): NodeId {
    if (!Number.isSafeInteger(index) || index < 0) {
      throw new RangeError('NodeIndex must be a non-negative safe integer.');
    }
    const nodeId = this.#nodeIdByIndex[index];
    if (nodeId === undefined) {
      throw new RangeError('NodeIndex is not registered in this NodeIndex namespace.');
    }
    return nodeId;
  }

  public get size(): number {
    return this.#nodeIdByIndex.length;
  }
}
