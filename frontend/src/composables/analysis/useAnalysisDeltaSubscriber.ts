/**
 * frontend/src/composables/analysis/useAnalysisDeltaSubscriber.ts
 *
 * Typed reactive pairing of two analysis reads. Each reader owns its ledger
 * subscription; this seam only enforces that both values belong to the same
 * RawKey before exposing them to a domain-specific delta projector.
 *
 * License: Public Domain (The Unlicense)
 */
import { computed, type ComputedRef } from 'vue';
import type { RawKey } from '../../types/ids';

export type AnalysisDeltaRead<T, TReason extends string> =
  | { readonly kind: 'available'; readonly rawKey: RawKey; readonly value: T }
  | { readonly kind: 'unavailable'; readonly reason: TReason };

export type AnalysisDeltaPair<T, TReason extends string> =
  | { readonly kind: 'available'; readonly current: T; readonly reference: T }
  | {
      readonly kind: 'unavailable';
      readonly reason: TReason | 'incompatible-analysis-context';
    };

/** Pure pair resolver: mismatched analysis identities are never compared. */
export function resolveAnalysisDeltaPair<T, TReason extends string>(
  current: AnalysisDeltaRead<T, TReason>,
  reference: AnalysisDeltaRead<T, TReason>,
): AnalysisDeltaPair<T, TReason> {
  if (current.kind === 'unavailable') {
    return { kind: 'unavailable', reason: current.reason };
  }
  if (reference.kind === 'unavailable') {
    return { kind: 'unavailable', reason: reference.reason };
  }
  if (current.rawKey !== reference.rawKey) {
    return { kind: 'unavailable', reason: 'incompatible-analysis-context' };
  }
  return {
    kind: 'available',
    current: current.value,
    reference: reference.value,
  };
}

/**
 * Reactive pair subscription. The callbacks are evaluated inside one computed
 * tracking scope, so changes to either ledger row, node address, or context key
 * invalidate the pair without an event bus or retained packet queue.
 */
export function useAnalysisDeltaSubscriber<T, TReason extends string>(
  readCurrent: () => AnalysisDeltaRead<T, TReason>,
  readReference: () => AnalysisDeltaRead<T, TReason>,
): ComputedRef<AnalysisDeltaPair<T, TReason>> {
  return computed(() => resolveAnalysisDeltaPair(readCurrent(), readReference()));
}
