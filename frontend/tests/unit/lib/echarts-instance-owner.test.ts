/**
 * tests/unit/lib/echarts-instance-owner.test.ts
 *
 * Contract witnesses for the compound ECharts + ResizeObserver resource.
 *
 * License: Public Domain (The Unlicense)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createEChartsInstanceOwner,
  disposeEChartsInstanceState,
  EChartsInstanceOwnerDisposedError,
  readEChartsInstance,
} from '../../../src/lib/echarts-instance-owner';
import type * as echarts from 'echarts';

interface FakeChart {
  resize: ReturnType<typeof vi.fn>;
  dispose: ReturnType<typeof vi.fn>;
}

class ControlledResizeObserver {
  static instances: ControlledResizeObserver[] = [];
  static observeFailure: unknown = undefined;
  static synchronousDelivery = false;
  readonly observed: Element[] = [];
  disconnectCalls = 0;

  constructor(private readonly callback: ResizeObserverCallback) {
    ControlledResizeObserver.instances.push(this);
  }

  observe(target: Element): void {
    if (ControlledResizeObserver.observeFailure !== undefined) {
      throw ControlledResizeObserver.observeFailure;
    }
    this.observed.push(target);
    if (ControlledResizeObserver.synchronousDelivery) this.deliver(target);
  }

  unobserve(_target: Element): void {}

  disconnect(): void {
    this.disconnectCalls += 1;
  }

  deliver(target: Element): void {
    // The owner reads only ResizeObserverEntry.target; geometry is irrelevant here.
    this.callback([{ target } as ResizeObserverEntry], this as unknown as ResizeObserver);
  }
}

let previousResizeObserver: PropertyDescriptor | undefined;

function element(): HTMLElement {
  // The owner stores Element identity only; these tests do not read layout.
  return {} as unknown as HTMLElement;
}

function chart(): FakeChart {
  return { resize: vi.fn(), dispose: vi.fn() };
}

function installResizeObserver(): void {
  previousResizeObserver = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');
  Object.defineProperty(globalThis, 'ResizeObserver', {
    configurable: true,
    writable: true,
    value: ControlledResizeObserver,
  });
}

function restoreResizeObserver(): void {
  if (previousResizeObserver === undefined) Reflect.deleteProperty(globalThis, 'ResizeObserver');
  else Object.defineProperty(globalThis, 'ResizeObserver', previousResizeObserver);
  previousResizeObserver = undefined;
}

beforeEach(() => {
  ControlledResizeObserver.instances = [];
  ControlledResizeObserver.observeFailure = undefined;
  ControlledResizeObserver.synchronousDelivery = false;
  installResizeObserver();
});

afterEach(restoreResizeObserver);

describe('createEChartsInstanceOwner', () => {
  it('initializes before observing, owns resize delivery, and releases both resources once', () => {
    const host = element();
    const instance = chart();
    const acquisition = createEChartsInstanceOwner({
      element: host,
      initialize: () => instance as unknown as echarts.ECharts, // Fake implements only the owner-used methods.
    });

    expect(acquisition.kind).toBe('initialized');
    if (acquisition.kind !== 'initialized') throw new Error('Expected initialized acquisition');
    expect(acquisition.owner.element).toBe(host);
    expect(acquisition.owner.instance).toBe(instance);
    expect(ControlledResizeObserver.instances[0].observed).toEqual([host]);

    ControlledResizeObserver.instances[0].deliver(host);
    expect(instance.resize).toHaveBeenCalledTimes(1);

    acquisition.owner.dispose();
    acquisition.owner.dispose();
    expect(ControlledResizeObserver.instances[0].disconnectCalls).toBe(1);
    expect(instance.dispose).toHaveBeenCalledTimes(1);
    expect(() => acquisition.owner.instance).toThrow(EChartsInstanceOwnerDisposedError);

    ControlledResizeObserver.instances[0].deliver(host);
    expect(instance.resize).toHaveBeenCalledTimes(1);
  });

  it('refuses an unavailable observer before invoking the ECharts initializer', () => {
    Reflect.deleteProperty(globalThis, 'ResizeObserver');
    const initialize = vi.fn(() => chart() as unknown as echarts.ECharts);

    const acquisition = createEChartsInstanceOwner({ element: element(), initialize });

    expect(acquisition).toEqual({
      kind: 'unsupported',
      reason: 'resize-observer-unavailable',
    });
    expect(initialize).not.toHaveBeenCalled();
  });

  it('releases the acquired observer when ECharts initialization throws', () => {
    const failure = new Error('echarts init failed');
    expect(() => createEChartsInstanceOwner({
      element: element(),
      initialize: () => { throw failure; },
    })).toThrow(failure);
    expect(ControlledResizeObserver.instances).toHaveLength(1);
    expect(ControlledResizeObserver.instances[0].disconnectCalls).toBe(1);
  });

  it('releases the chart and observer when target registration throws', () => {
    const failure = new Error('observe failed');
    const instance = chart();
    ControlledResizeObserver.observeFailure = failure;

    expect(() => createEChartsInstanceOwner({
      element: element(),
      initialize: () => instance as unknown as echarts.ECharts, // Fake implements only the owner-used methods.
    })).toThrow(failure);
    expect(instance.dispose).toHaveBeenCalledTimes(1);
    expect(ControlledResizeObserver.instances[0].disconnectCalls).toBe(1);
  });

  it('supports synchronous callback delivery from observe after instance initialization', () => {
    const host = element();
    const instance = chart();
    ControlledResizeObserver.synchronousDelivery = true;

    const acquisition = createEChartsInstanceOwner({
      element: host,
      initialize: () => instance as unknown as echarts.ECharts, // Fake implements only the owner-used methods.
    });

    expect(acquisition.kind).toBe('initialized');
    expect(instance.resize).toHaveBeenCalledTimes(1);
    if (acquisition.kind === 'initialized') acquisition.owner.dispose();
  });

  it('preserves caller resize eligibility and supports a fresh owner after disposal', () => {
    const host = element();
    const first = chart();
    const second = chart();
    let allowed = false;

    const firstAcquisition = createEChartsInstanceOwner({
      element: host,
      initialize: () => first as unknown as echarts.ECharts, // Fake implements only the owner-used methods.
      shouldResize: () => allowed,
    });
    expect(firstAcquisition.kind).toBe('initialized');
    ControlledResizeObserver.instances[0].deliver(host);
    expect(first.resize).not.toHaveBeenCalled();

    if (firstAcquisition.kind === 'initialized') firstAcquisition.owner.dispose();
    allowed = true;
    const secondAcquisition = createEChartsInstanceOwner({
      element: host,
      initialize: () => second as unknown as echarts.ECharts, // Fake implements only the owner-used methods.
    });
    expect(secondAcquisition.kind).toBe('initialized');
    if (secondAcquisition.kind !== 'initialized') throw new Error('Expected initialized acquisition');
    expect(readEChartsInstance(secondAcquisition)).toBe(second);
    ControlledResizeObserver.instances[1].deliver(host);
    expect(second.resize).toHaveBeenCalledTimes(1);

    const disposed = disposeEChartsInstanceState(secondAcquisition);
    expect(disposed.kind).toBe('disposed');
    expect(disposeEChartsInstanceState(disposed)).toBe(disposed);
    expect(second.dispose).toHaveBeenCalledTimes(1);
  });
});
