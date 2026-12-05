/**
 * src/lib/resize-observer-owner.ts contract witnesses.
 * License: Public Domain (The Unlicense)
 */
import { effectScope, onScopeDispose } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createMultiTargetResizeObserver,
  createSingleTargetResizeObserver,
  requireMultiTargetResizeObserver,
  requireSingleTargetResizeObserver,
  ResizeObserverOwnerDisposedError,
  ResizeObserverUnavailableError,
} from '../../../../src/lib/resize-observer-owner';

class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  readonly observed = new Set<Element>();
  deliverSynchronouslyOnObserve = false;
  readonly observeCalls: Element[] = [];
  readonly unobserveCalls: Element[] = [];
  disconnectCalls = 0;

  constructor(readonly callback: ResizeObserverCallback) {
    FakeResizeObserver.instances.push(this);
  }

  observe(target: Element): void {
    this.observeCalls.push(target);
    this.observed.add(target);
    if (this.deliverSynchronouslyOnObserve) this.deliver([target]);
  }

  unobserve(target: Element): void {
    this.unobserveCalls.push(target);
    this.observed.delete(target);
  }

  disconnect(): void {
    this.disconnectCalls += 1;
    this.observed.clear();
  }

  deliver(targets: readonly Element[]): void {
    const entries = targets.map((target) => ({ target } as ResizeObserverEntry)); // the fake supplies only target identity; no other entry field is consumed
    this.callback(entries, this as unknown as ResizeObserver); // model the native callback's observer argument with this controllable fake
  }
}

const targetA = {} as Element; // identity-only stand-in; the owner never calls DOM methods on a target
const targetB = {} as Element; // second identity-only stand-in for the replacement and multi-target witnesses
const targetC = {} as Element; // third identity-only stand-in for filtered multi-target delivery

afterEach(() => {
  vi.unstubAllGlobals();
  FakeResizeObserver.instances = [];
});

describe('ResizeObserver owner contract', () => {
  it('single-target owner replaces and clears exactly one target', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const callback: ResizeObserverCallback = vi.fn();
    const acquired = createSingleTargetResizeObserver(callback);
    expect(acquired.kind).toBe('available');
    if (acquired.kind !== 'available') throw new Error('ResizeObserver unexpectedly unavailable');

    const owner = acquired.owner;
    expect(owner.cardinality).toBe('single-target');
    owner.setTarget(targetA);
    owner.setTarget(targetA);
    expect(FakeResizeObserver.instances[0]?.observeCalls).toEqual([targetA]);

    owner.setTarget(targetB);
    expect(FakeResizeObserver.instances[0]?.unobserveCalls).toEqual([targetA]);
    expect(FakeResizeObserver.instances[0]?.observed).toEqual(new Set([targetB]));

    owner.setTarget(null);
    expect(FakeResizeObserver.instances[0]?.unobserveCalls).toEqual([targetA, targetB]);
    expect(FakeResizeObserver.instances[0]?.observed.size).toBe(0);
    owner.dispose();
  });

  it('multi-target owner adds/removes independently and forwards only owned entries', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const delivered: Element[][] = [];
    const callback: ResizeObserverCallback = (entries) => {
      delivered.push(entries.map((entry) => entry.target));
    };
    const owner = requireMultiTargetResizeObserver(callback);
    expect(owner.cardinality).toBe('multi-target');

    owner.observe(targetA);
    owner.observe(targetA);
    owner.observe(targetB);
    expect(FakeResizeObserver.instances).toHaveLength(1);
    expect(FakeResizeObserver.instances[0]?.observeCalls).toEqual([targetA, targetB]);

    const native = FakeResizeObserver.instances[0];
    if (!native) throw new Error('native fake was not constructed');
    native.deliver([targetA, targetB]);
    expect(delivered).toEqual([[targetA, targetB]]);

    owner.unobserve(targetA);
    native.deliver([targetA, targetB, targetC]);
    expect(delivered).toEqual([[targetA, targetB], [targetB]]);
    expect(native.unobserveCalls).toEqual([targetA]);
    owner.dispose();
  });

  it('claims target ownership before a synchronous native observe callback', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const delivered: Element[][] = [];
    const owner = requireMultiTargetResizeObserver((entries) => {
      delivered.push(entries.map((entry) => entry.target));
    });
    const native = FakeResizeObserver.instances[0];
    if (!native) throw new Error('native fake was not constructed');
    native.deliverSynchronouslyOnObserve = true;

    owner.observe(targetA);
    expect(delivered).toEqual([[targetA]]);
    owner.dispose();
  });

  it('disposal is idempotent and all registration mutations are refused afterward', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const single = requireSingleTargetResizeObserver(vi.fn());
    single.setTarget(targetA);
    const native = FakeResizeObserver.instances[0];
    if (!native) throw new Error('native fake was not constructed');

    single.dispose();
    single.dispose();
    expect(native.disconnectCalls).toBe(1);
    expect(native.observed.size).toBe(0);
    expect(() => single.setTarget(targetB)).toThrow(ResizeObserverOwnerDisposedError);

    const multi = requireMultiTargetResizeObserver(vi.fn());
    multi.observe(targetA);
    multi.dispose();
    expect(() => multi.observe(targetB)).toThrow(ResizeObserverOwnerDisposedError);
    expect(() => multi.unobserve(targetA)).toThrow(ResizeObserverOwnerDisposedError);
    expect(FakeResizeObserver.instances[1]?.disconnectCalls).toBe(1);
  });

  it('suppresses queued callback delivery for a removed target and after disposal', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const delivered: Element[][] = [];
    const owner = requireMultiTargetResizeObserver((entries) => {
      delivered.push(entries.map((entry) => entry.target));
    });
    owner.observe(targetA);
    const native = FakeResizeObserver.instances[0];
    if (!native) throw new Error('native fake was not constructed');

    owner.unobserve(targetA);
    native.deliver([targetA]);
    expect(delivered).toEqual([]);

    owner.observe(targetB);
    owner.dispose();
    native.deliver([targetB]);
    expect(delivered).toEqual([]);
  });

  it('releases its native observer when the owning Vue scope stops', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const scope = effectScope();
    scope.run(() => {
      const owner = requireSingleTargetResizeObserver(vi.fn());
      owner.setTarget(targetA);
      onScopeDispose(() => owner.dispose());
    });

    scope.stop();
    scope.stop();
    expect(FakeResizeObserver.instances[0]?.disconnectCalls).toBe(1);
  });

  it('represents unsupported capability and required acquisition refuses it', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    expect(createSingleTargetResizeObserver(vi.fn())).toEqual({ kind: 'unsupported' });
    expect(createMultiTargetResizeObserver(vi.fn())).toEqual({ kind: 'unsupported' });
    expect(() => requireSingleTargetResizeObserver(vi.fn())).toThrow(ResizeObserverUnavailableError);
    expect(() => requireMultiTargetResizeObserver(vi.fn())).toThrow(ResizeObserverUnavailableError);

    vi.stubGlobal('ResizeObserver', null);
    expect(createSingleTargetResizeObserver(vi.fn())).toEqual({ kind: 'unsupported' });
  });
});
