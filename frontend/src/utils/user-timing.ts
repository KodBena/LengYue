/**
 * src/utils/user-timing.ts
 *
 * Optional, best-effort User Timing boundary for diagnostic instrumentation.
 * User Timing is observability, never application state or control flow: a
 * host that lacks mark/measure/now, or whose implementation rejects a call,
 * must not make the measured operation fail.
 *
 * The boundary checks the runtime capability at each call (VM/jsdom contexts
 * can expose a partial Performance object), preserves the receiver when
 * invoking host methods, and reports unavailable / failed emissions as
 * explicit outcomes. It does not replace or emulate the browser's timeline:
 * supported browsers receive the original User Timing calls and payloads.
 *
 * License: Public Domain (The Unlicense)
 */

import type { DiagnosticTimestamp } from '../lib/timing';

export type UserTimingResult =
  | { readonly kind: 'recorded' }
  | { readonly kind: 'unavailable' }
  | { readonly kind: 'failed' };

export type UserTimingMeasureRequest =
  | {
      readonly kind: 'between-marks';
      readonly name: string;
      readonly startMark: string;
      readonly endMark: string;
    }
  | {
      readonly kind: 'since-start-time';
      readonly name: string;
      readonly startTime: DiagnosticTimestamp;
    };

type UserTimingMethodName = 'mark' | 'measure' | 'now';

type UserTimingMethodAccess =
  | {
      readonly kind: 'available';
      invoke(...args: unknown[]): unknown;
    }
  | { readonly kind: 'unavailable' }
  | { readonly kind: 'failed' };

function resolveUserTimingMethod(name: UserTimingMethodName): UserTimingMethodAccess {
  try {
    const target: unknown = Reflect.get(globalThis, 'performance');
    if (typeof target !== 'object' || target === null) {
      return { kind: 'unavailable' };
    }

    const method: unknown = Reflect.get(target, name);
    if (typeof method !== 'function') {
      return { kind: 'unavailable' };
    }

    return {
      kind: 'available',
      invoke: (...args: unknown[]) => Reflect.apply(method, target, args),
    };
  } catch {
    // Exotic host getters/proxies are also outside this optional capability.
    return { kind: 'failed' };
  }
}

function invokeUserTimingMethod(
  name: Exclude<UserTimingMethodName, 'now'>,
  args: readonly unknown[],
): UserTimingResult {
  const access = resolveUserTimingMethod(name);
  if (access.kind !== 'available') return access;

  try {
    access.invoke(...args);
    return { kind: 'recorded' };
  } catch {
    // A diagnostic marker must never turn a control-path operation into failure.
    return { kind: 'failed' };
  }
}

// PERF-INSTRUMENTATION: optional User Timing mark boundary; diagnostic failure must never escape into a control path.
/** Emit a User Timing mark when the host supports it; never throws. */
export function tryUserTimingMark(name: string, detail?: unknown): UserTimingResult {
  return invokeUserTimingMethod(
    'mark',
    detail === undefined ? [name] : [name, { detail }],
  );
}

// PERF-INSTRUMENTATION: optional User Timing measure boundary; diagnostic failure must never escape into a control path.
/** Emit a measure between marks or from a captured start timestamp; never throws. */
export function tryUserTimingMeasure(request: UserTimingMeasureRequest): UserTimingResult {
  if (request.kind === 'between-marks') {
    return invokeUserTimingMethod(
      'measure',
      [request.name, request.startMark, request.endMark],
    );
  }
  if (!Number.isFinite(request.startTime)) {
    return { kind: 'failed' };
  }
  return invokeUserTimingMethod(
    'measure',
    [request.name, { start: request.startTime }],
  );
}

// PERF-INSTRUMENTATION: optional monotonic-clock boundary for measured paths; unavailable/failed clocks remain non-fatal.
/** Read the host's monotonic clock for an optional measurement; undefined means unavailable/failed. */
export function tryUserTimingNow(): DiagnosticTimestamp | undefined {
  const access = resolveUserTimingMethod('now');
  if (access.kind !== 'available') return undefined;

  try {
    const value = access.invoke();
    if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
    // The finite-value check proves the host result before this diagnostic-only mint.
    return value as DiagnosticTimestamp;
  } catch {
    return undefined;
  }
}
