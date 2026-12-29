/**
 * frontend/src/engine/node-id.ts
 *
 * The sole production allocator for game-tree NodeIds.
 *
 * NodeIds are keys in process-wide stores, not merely keys in one BoardState.
 * One runtime namespace plus one monotonic sequence therefore prevents
 * collisions across boards and across independent graph-construction paths.
 * The optional occupancy predicate also protects a caller's graph when it
 * retains externally supplied or legacy identities.
 *
 * The string brand is introduced here only, after the value has been minted
 * and checked. NodeId remains opaque to consumers; the kind prefix is
 * diagnostic, not a parsing contract.
 *
 * License: Public Domain (The Unlicense)
 */

import { generateUUID } from '../lib/utils';
import type { NodeId } from '../types';

export type NodeIdKind = 'root' | 'node';

// UUID v4 contains 122 random bits in a 128-bit value. Base-36 encodes
// the complete value in 25 characters (36^25 > 2^128), without reducing
// the namespace or its collision resistance.
const NODE_ID_NAMESPACE_RADIX = 36;
const NODE_ID_NAMESPACE_WIDTH = 25;
const sessionNamespace = BigInt(
  '0x' + generateUUID().replace(/-/gu, ''),
).toString(NODE_ID_NAMESPACE_RADIX).padStart(NODE_ID_NAMESPACE_WIDTH, '0');
let nextOrdinal = 0;

/**
 * Mint a NodeId that is unique across this frontend runtime.
 *
 * The monotonic counter is shared by every caller, allocator site, and board.
 * Exhaustion fails closed rather than wrapping into an already-used identity.
 * An occupancy predicate may be supplied at graph mutation boundaries where
 * legacy or externally supplied keys are being retained.
 */
export function allocateNodeId(
  kind: NodeIdKind,
  isOccupied: (candidate: string) => boolean = () => false,
): NodeId {
  while (Number.isSafeInteger(nextOrdinal)) {
    // The one-character kind marker is diagnostic only. The compact namespace
    // is a lossless encoding of the same UUID value; the ordinal remains
    // monotonic and shared by every graph-construction path.
    const kindPrefix = kind === 'root' ? 'r' : 'n';
    const candidate = `${kindPrefix}-${sessionNamespace}-${nextOrdinal.toString(NODE_ID_NAMESPACE_RADIX)}`;
    nextOrdinal += 1;
    if (isOccupied(candidate)) continue;
    // The only production NodeId brand mint: this value is allocator-owned,
    // monotonic within the session namespace, and checked against the caller's
    // existing graph before it can be returned.
    return candidate as NodeId;
  }
  throw new RangeError('NodeId session sequence exhausted its safe integer domain.');
}
