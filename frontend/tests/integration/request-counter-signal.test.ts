/**
 * tests/integration/request-counter-signal.test.ts
 *
 * Tier-3 behavior witnesses for the request-counter factory and its existing
 * module adapters. The contract includes Vue's runtime readonly proxy and
 * reactive watch delivery, not merely arithmetic over an integer.
 *
 * License: Public Domain (The Unlicense)
 */

import { describe, expect, it, vi } from 'vitest';
import { isReadonly, nextTick, watch } from 'vue';
import {
  mintDialogRequestCount,
  requestMintDialog,
} from '../../src/composables/useMintDialogSignal';
import {
  passRequestCount,
  requestPass,
} from '../../src/composables/board/usePassSignal';
import { createRequestCounterSignal } from '../../src/lib/request-counter-signal';

describe('createRequestCounterSignal', () => {
  it('creates independent reactive counters with runtime-readonly views', async () => {
    const first = createRequestCounterSignal();
    const second = createRequestCounterSignal();

    expect(first.count.value).toBe(0);
    expect(second.count.value).toBe(0);
    expect(first.count).not.toBe(second.count);
    expect(isReadonly(first.count)).toBe(true);
    expect(isReadonly(second.count)).toBe(true);

    const readonlyWarning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      expect(Reflect.set(first.count, 'value', 99)).toBe(false);
      expect(readonlyWarning).toHaveBeenCalledOnce();
      expect(readonlyWarning).toHaveBeenCalledWith(
        '[Vue warn] Set operation on key "value" failed: target is readonly.',
        expect.any(Object),
      );
    } finally {
      readonlyWarning.mockRestore();
    }
    expect(first.count.value).toBe(0);
    expect(second.count.value).toBe(0);

    const observed: number[] = [];
    const stop = watch(first.count, (value) => observed.push(value));

    try {
      first.increment();
      await nextTick();
      second.increment();
      await nextTick();
      first.increment();
      await nextTick();

      expect(first.count.value).toBe(2);
      expect(second.count.value).toBe(1);
      expect(observed).toEqual([1, 2]);
    } finally {
      stop();
    }
  });
});

describe('request-counter module adapters', () => {
  it('preserves independent readonly, observable mint and pass signals', async () => {
    expect(mintDialogRequestCount).not.toBe(passRequestCount);
    expect(isReadonly(mintDialogRequestCount)).toBe(true);
    expect(isReadonly(passRequestCount)).toBe(true);

    const mintBefore = mintDialogRequestCount.value;
    const passBefore = passRequestCount.value;
    const mintObserved: number[] = [];
    const passObserved: number[] = [];
    const stopMint = watch(mintDialogRequestCount, (value) => mintObserved.push(value));
    const stopPass = watch(passRequestCount, (value) => passObserved.push(value));

    try {
      requestMintDialog();
      await nextTick();
      expect(mintDialogRequestCount.value).toBe(mintBefore + 1);
      expect(passRequestCount.value).toBe(passBefore);

      requestPass();
      await nextTick();
      expect(mintDialogRequestCount.value).toBe(mintBefore + 1);
      expect(passRequestCount.value).toBe(passBefore + 1);
      expect(mintObserved).toEqual([mintBefore + 1]);
      expect(passObserved).toEqual([passBefore + 1]);
    } finally {
      stopMint();
      stopPass();
    }
  });
});
