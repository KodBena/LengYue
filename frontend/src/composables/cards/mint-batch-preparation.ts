/**
 * src/composables/cards/mint-batch-preparation.ts
 *
 * Typed preparation capability for work that must transform the
 * completed batch payload before the one atomic mint request. The
 * modal owns batch construction and submission; a domain component
 * registers the preparation step through its named slot.
 *
 * The context is the existing batch-mint core result, not a second
 * hand-authored copy of the batch wire shape (ADR-0012 P1/P8).
 *
 * License: Public Domain (The Unlicense)
 */

import type { BoardId } from '../../types';
import type { BuildBatchMintPayloadResult } from './batch-mint-core';

export interface MintBatchPreparationContext {
  readonly boardId: BoardId;
  readonly batch: BuildBatchMintPayloadResult;
}

/** One asynchronous preparation capability, run before batch submission. */
export type MintBatchPreparationPort = (
  context: MintBatchPreparationContext,
) => Promise<void>;

/** Registration contract exposed by MintCardModal's named slot. */
export type RegisterMintBatchPreparation = (
  prepare: MintBatchPreparationPort | null,
) => void;
