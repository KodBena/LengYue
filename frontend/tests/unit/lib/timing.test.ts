/**
 * tests/unit/lib/timing.test.ts
 *
 * Pins the required functional monotonic clock boundary and its typed
 * deadline/delta arithmetic independently from the optional User Timing
 * diagnostic boundary.
 *
 * License: Public Domain (The Unlicense)
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  monotonicNow,
  monotonicDeadlineAfter,
  monotonicElapsedMilliseconds,
  MONOTONIC_TIME_ORIGIN,
} from '../../../src/lib/timing';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('functional monotonic clock boundary', () => {
  it('exposes the clock zero as a named branded origin instant', () => {
    expect(MONOTONIC_TIME_ORIGIN).toBe(0);
  });

  it('returns a finite instant from the required host clock', () => {
    vi.stubGlobal('performance', { now: () => 17.25 });

    expect(monotonicNow()).toBe(17.25);
  });

  it('propagates host clock failures rather than degrading to an absent value', () => {
    const failure = new Error('required functional clock failed');
    vi.stubGlobal('performance', {
      now(): never {
        throw failure;
      },
    });

    expect(() => monotonicNow()).toThrow(failure);
  });

  it('keeps derived deadlines and elapsed values on the same monotonic time origin', () => {
    let reading = 100;
    vi.stubGlobal('performance', { now: () => reading });

    const startedAt = monotonicNow();
    const dueAt = monotonicDeadlineAfter(startedAt, 25);
    reading = 112.5;
    const observedAt = monotonicNow();

    expect(monotonicElapsedMilliseconds(startedAt, observedAt)).toBe(12.5);
    expect(monotonicElapsedMilliseconds(observedAt, dueAt)).toBe(12.5);
  });
});
