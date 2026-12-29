/**
 * frontend/tests/helpers/node-id.ts
 *
 * Test-only adapter for deterministic graph fixtures. Production code must
 * obtain fresh NodeIds from the session-wide allocator in src/engine/node-id.
 *
 * License: Public Domain (The Unlicense)
 */

import type { NodeId } from '../../src/types';

export function nodeIdForTest(value: string): NodeId {
  return value as NodeId;
}
