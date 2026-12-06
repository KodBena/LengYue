/**
 * src/lib/echarts-instance-owner.ts
 *
 * Owns one ECharts instance with the single-target ResizeObserver
 * subscription that resizes it. Renderer choice, option work, and resize
 * eligibility remain caller-supplied policy.
 *
 * Domain band (ADR-0003): B1 resource-lifecycle mechanism; no domain or
 * presentation semantics are embedded here.
 *
 * License: Public Domain (The Unlicense)
 */
import type * as echarts from 'echarts';
import {
  createSingleTargetResizeObserver,
  type SingleTargetResizeObserverOwner,
} from './resize-observer-owner';

export interface EChartsInstanceOwner {
  readonly kind: 'initialized';
  readonly element: HTMLElement;
  readonly instance: echarts.ECharts;
  dispose(): void;
}

export type EChartsInstanceAcquisition =
  | { readonly kind: 'initialized'; readonly owner: EChartsInstanceOwner }
  | { readonly kind: 'unsupported'; readonly reason: 'resize-observer-unavailable' };

export type EChartsInstanceState =
  | { readonly kind: 'uninitialized' }
  | EChartsInstanceAcquisition
  | { readonly kind: 'disposed' };

export interface EChartsInstanceOptions {
  readonly element: HTMLElement;
  /** Caller chooses the ECharts theme and renderer. Runs only if observer capability exists. */
  readonly initialize: () => echarts.ECharts;
  /** Caller-owned resize eligibility; defaults to every delivered observation. */
  readonly shouldResize?: (element: HTMLElement) => boolean;
}

export class EChartsInstanceOwnerDisposedError extends Error {
  readonly code = 'ECHARTS_INSTANCE_OWNER_DISPOSED';

  constructor() {
    super('A disposed ECharts instance owner cannot expose its chart instance');
    this.name = 'EChartsInstanceOwnerDisposedError';
  }
}

function releaseResources(
  observer: SingleTargetResizeObserverOwner,
  instance: echarts.ECharts | undefined,
): unknown[] {
  const failures: unknown[] = [];
  try {
    observer.dispose();
  } catch (error) {
    failures.push(error);
  }
  if (instance !== undefined) {
    try {
      instance.dispose();
    } catch (error) {
      failures.push(error);
    }
  }
  return failures;
}

function throwWithCleanupFailures(failure: unknown, cleanupFailures: unknown[]): never {
  if (cleanupFailures.length === 0) throw failure;
  throw new AggregateError(
    [failure, ...cleanupFailures],
    'ECharts acquisition failed and resource cleanup also failed',
  );
}

/**
 * Acquires observer capability before creating the chart. The target is
 * registered only after initialize() succeeds, so a synchronous callback
 * from observe() already has a valid instance. Failures release every
 * resource acquired by this factory before escaping.
 */
export function createEChartsInstanceOwner(
  options: EChartsInstanceOptions,
): EChartsInstanceAcquisition {
  let instance: echarts.ECharts | undefined;
  const observerAcquisition = createSingleTargetResizeObserver(() => {
    if (instance === undefined) {
      throw new Error('ResizeObserver delivered before ECharts initialization completed');
    }
    if (options.shouldResize?.(options.element) ?? true) instance.resize();
  });

  if (observerAcquisition.kind === 'unsupported') {
    return { kind: 'unsupported', reason: 'resize-observer-unavailable' };
  }

  const observer = observerAcquisition.owner;
  try {
    instance = options.initialize();
    observer.setTarget(options.element);
  } catch (failure) {
    throwWithCleanupFailures(failure, releaseResources(observer, instance));
  }

  if (instance === undefined) {
    const failure = new Error('ECharts initializer returned without an instance');
    throwWithCleanupFailures(failure, releaseResources(observer, instance));
  }
  const initializedInstance = instance;
  let disposed = false;

  const owner: EChartsInstanceOwner = {
    kind: 'initialized',
    element: options.element,
    get instance() {
      if (disposed) throw new EChartsInstanceOwnerDisposedError();
      return initializedInstance;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      const failures = releaseResources(observer, initializedInstance);
      if (failures.length === 1) throw failures[0];
      if (failures.length > 1) {
        throw new AggregateError(failures, 'ECharts instance owner could not release every resource');
      }
    },
  };
  return { kind: 'initialized', owner };
}

const DISPOSED_STATE = Object.freeze({ kind: 'disposed' as const });

/** Returns an instance only for the initialized lifecycle variant. */
export function readEChartsInstance(state: EChartsInstanceState): echarts.ECharts | undefined {
  return state.kind === 'initialized' ? state.owner.instance : undefined;
}

/** Releases an initialized owner and transitions the caller's slot to terminal disposal. */
export function disposeEChartsInstanceState(state: EChartsInstanceState): EChartsInstanceState {
  if (state.kind === 'initialized') state.owner.dispose();
  return DISPOSED_STATE;
}
