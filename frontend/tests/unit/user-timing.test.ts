import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  tryUserTimingMark,
  tryUserTimingMeasure,
  tryUserTimingNow,
} from '../../src/utils/user-timing';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('User Timing capability boundary', () => {
  it('records a mark with detail and preserves the host receiver', () => {
    const calls: unknown[][] = [];
    const host = {
      mark(this: object, ...args: unknown[]): void {
        calls.push([this, ...args]);
      },
    };
    vi.stubGlobal('performance', host);

    expect(tryUserTimingMark('popover:open', { cycle: 3 })).toEqual({ kind: 'recorded' });
    expect(calls).toEqual([[host, 'popover:open', { detail: { cycle: 3 } }]]);
  });

  it('reports an absent mark capability without throwing', () => {
    vi.stubGlobal('performance', { now: () => 4 });

    expect(tryUserTimingMark('popover:start')).toEqual({ kind: 'unavailable' });
  });

  it('reports a throwing mark implementation without propagating it', () => {
    vi.stubGlobal('performance', {
      mark(): never {
        throw new Error('host timing implementation failed');
      },
    });

    expect(tryUserTimingMark('popover:start')).toEqual({ kind: 'failed' });
  });

  it('records a measure between named marks', () => {
    const calls: unknown[][] = [];
    const host = {
      measure(this: object, ...args: unknown[]): void {
        calls.push([this, ...args]);
      },
    };
    vi.stubGlobal('performance', host);

    expect(tryUserTimingMeasure({
      kind: 'between-marks',
      name: 'scenario:tree',
      startMark: 'scenario:tree:start',
      endMark: 'scenario:tree:end',
    })).toEqual({ kind: 'recorded' });
    expect(calls).toEqual([[
      host,
      'scenario:tree',
      'scenario:tree:start',
      'scenario:tree:end',
    ]]);
  });

  it('records a measure from a finite start timestamp', () => {
    const calls: unknown[][] = [];
    const host = {
      measure(this: object, ...args: unknown[]): void {
        calls.push([this, ...args]);
      },
    };
    vi.stubGlobal('performance', host);

    expect(tryUserTimingMeasure({
      kind: 'since-start-time',
      name: 'rb3:handler',
      startTime: 12.5,
    })).toEqual({ kind: 'recorded' });
    expect(calls).toEqual([[host, 'rb3:handler', { start: 12.5 }]]);
  });

  it('does not dispatch a non-finite start timestamp', () => {
    const calls: unknown[][] = [];
    vi.stubGlobal('performance', {
      measure(...args: unknown[]): void {
        calls.push(args);
      },
    });

    expect(tryUserTimingMeasure({
      kind: 'since-start-time',
      name: 'rb3:handler',
      startTime: Number.NaN,
    })).toEqual({ kind: 'failed' });
    expect(calls).toEqual([]);
  });

  it('returns an optional finite timestamp from the host clock', () => {
    vi.stubGlobal('performance', { now: () => 17.25 });

    expect(tryUserTimingNow()).toBe(17.25);
  });

  it('returns undefined when the host clock is unavailable or invalid', () => {
    vi.stubGlobal('performance', { now: () => Number.POSITIVE_INFINITY });

    expect(tryUserTimingNow()).toBeUndefined();
  });
});
