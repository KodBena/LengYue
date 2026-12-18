/**
 * tests/unit/composables/analysis/useAnalysisDeltaSubscriber.test.ts
 *
 * Typed pair resolution and reactive invalidation for analysis subscribers.
 *
 * License: Public Domain (The Unlicense)
 */
import { effectScope, nextTick, ref, watchEffect } from 'vue';
import { describe, expect, it } from 'vitest';
import {
  resolveAnalysisDeltaPair,
  useAnalysisDeltaSubscriber,
  type AnalysisDeltaRead,
} from '../../../../src/composables/analysis/useAnalysisDeltaSubscriber';
import type { RawKey } from '../../../../src/types/ids';

// Test-only brand mints: unique fixture literals stand in for factory-issued RawKeys.
const keyA = 'raw-a' as RawKey;
const keyB = 'raw-b' as RawKey;

describe('resolveAnalysisDeltaPair', () => {
  it('returns values only when both reads are available under the same raw key', () => {
    const read = (rawKey: RawKey, value: number): AnalysisDeltaRead<number, 'missing'> => ({
      kind: 'available', rawKey, value,
    });
    expect(resolveAnalysisDeltaPair(read(keyA, 4), read(keyA, 2))).toEqual({
      kind: 'available', current: 4, reference: 2,
    });
  });

  it('refuses cross-context comparisons', () => {
    const current: AnalysisDeltaRead<number, 'missing'> = {
      kind: 'available', rawKey: keyA, value: 4,
    };
    const reference: AnalysisDeltaRead<number, 'missing'> = {
      kind: 'available', rawKey: keyB, value: 2,
    };
    expect(resolveAnalysisDeltaPair(current, reference)).toEqual({
      kind: 'unavailable', reason: 'incompatible-analysis-context',
    });
  });

  it('preserves explicit unavailability reasons', () => {
    const missing: AnalysisDeltaRead<number, 'reference-not-selected'> = {
      kind: 'unavailable', reason: 'reference-not-selected',
    };
    const value: AnalysisDeltaRead<number, 'reference-not-selected'> = {
      kind: 'available', rawKey: keyA, value: 1,
    };
    expect(resolveAnalysisDeltaPair(value, missing)).toEqual({
      kind: 'unavailable', reason: 'reference-not-selected',
    });
  });
});

describe('useAnalysisDeltaSubscriber', () => {
  it('reacts when either source read changes without retaining old values', async () => {
    const scope = effectScope();
    const current = ref(3);
    const reference = ref(1);
    const key = ref(keyA);
    let result: ReturnType<typeof resolveAnalysisDeltaPair<number, 'missing'>> | undefined;
    scope.run(() => {
      const pair = useAnalysisDeltaSubscriber(
        () => ({ kind: 'available', rawKey: key.value, value: current.value }),
        () => ({ kind: 'available', rawKey: key.value, value: reference.value }),
      );
      // The consumer effect is the subscription witness; a direct one-off
      // read would not observe later ledger-source changes.
      watchEffect(() => { result = pair.value; });
      current.value = 5;
    });
    await nextTick();
    expect(result).toEqual({ kind: 'available', current: 5, reference: 1 });
    reference.value = 2;
    await nextTick();
    expect(result).toEqual({ kind: 'available', current: 5, reference: 2 });
    scope.stop();
  });
});
