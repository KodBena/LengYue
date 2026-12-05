/**
 * src/lib/resize-observer-owner.ts
 *
 * Typed ownership boundary for native ResizeObserver resources. The owner
 * controls construction, target cardinality, callback eligibility, and
 * disposal; callers retain geometry interpretation, scheduling, and scope
 * cleanup.
 *
 * Domain band (ADR-0003): truly agnostic (B1). This module knows only DOM
 * Element identity and the browser ResizeObserver contract.
 *
 * License: Public Domain (The Unlicense)
 */

export type ResizeObserverAcquisition<Owner> =
  | { readonly kind: 'available'; readonly owner: Owner }
  | { readonly kind: 'unsupported' };

/** A single-target owner. Passing null to setTarget releases its target. */
export interface SingleTargetResizeObserverOwner {
  readonly cardinality: 'single-target';
  setTarget(target: Element | null): void;
  dispose(): void;
}

/** A multi-target owner. Each target is registered and removed explicitly. */
export interface MultiTargetResizeObserverOwner {
  readonly cardinality: 'multi-target';
  observe(target: Element): void;
  unobserve(target: Element): void;
  dispose(): void;
}

/** Raised when a caller requires ResizeObserver but the host does not provide it. */
export class ResizeObserverUnavailableError extends Error {
  readonly code = 'RESIZE_OBSERVER_UNAVAILABLE';

  constructor() {
    super('ResizeObserver is unavailable in this environment');
    this.name = 'ResizeObserverUnavailableError';
  }
}

/** Raised when a disposed owner is used to change target registration. */
export class ResizeObserverOwnerDisposedError extends Error {
  readonly code = 'RESIZE_OBSERVER_OWNER_DISPOSED';

  constructor() {
    super('A disposed ResizeObserver owner cannot change target registration');
    this.name = 'ResizeObserverOwnerDisposedError';
  }
}

interface NativeOwner {
  readonly targets: Set<Element>;
  assertOpen(): void;
  observe(target: Element): void;
  unobserve(target: Element): void;
  dispose(): void;
}

type NativeOwnerAcquisition =
  | { readonly kind: 'available'; readonly native: NativeOwner }
  | { readonly kind: 'unsupported' };

/**
 * Constructs the one native observer behind either public cardinality.
 * Callback delivery is intersected with the current ownership set so a
 * queued entry for a removed target, or any entry after disposal, is ignored.
 */
function acquireNativeOwner(callback: ResizeObserverCallback): NativeOwnerAcquisition {
  if (typeof ResizeObserver !== 'function') return { kind: 'unsupported' };

  const targets = new Set<Element>();
  let disposed = false;
  const observer = new ResizeObserver((entries, currentObserver) => {
    if (disposed) return;
    const ownedEntries = entries.filter((entry) => targets.has(entry.target));
    if (ownedEntries.length > 0) callback(ownedEntries, currentObserver);
  });

  const native: NativeOwner = {
    targets,
    assertOpen: () => {
      if (disposed) throw new ResizeObserverOwnerDisposedError();
    },
    observe: (target) => {
      native.assertOpen();
      if (targets.has(target)) return;
      // Claim ownership before crossing the external boundary: a host shim
      // or test double may synchronously deliver from observe() itself.
      targets.add(target);
      try {
        observer.observe(target);
      } catch (error) {
        targets.delete(target);
        throw error;
      }
    },
    unobserve: (target) => {
      native.assertOpen();
      if (!targets.has(target)) return;
      // Remove callback eligibility before crossing the external boundary.
      targets.delete(target);
      try {
        observer.unobserve(target);
      } catch (error) {
        targets.add(target);
        throw error;
      }
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      targets.clear();
      observer.disconnect();
    },
  };
  return { kind: 'available', native };
}

/**
 * Create a single-target observer owner without assuming browser support.
 * Unsupported capability is explicit, never represented by a no-op owner.
 */
export function createSingleTargetResizeObserver(
  callback: ResizeObserverCallback,
): ResizeObserverAcquisition<SingleTargetResizeObserverOwner> {
  const acquired = acquireNativeOwner(callback);
  if (acquired.kind === 'unsupported') return acquired;

  const { native } = acquired;
  const owner: SingleTargetResizeObserverOwner = {
    cardinality: 'single-target',
    setTarget: (target) => {
      native.assertOpen();
      const current = native.targets.values().next().value;
      if (current === target) return;
      if (current !== undefined) native.unobserve(current);
      if (target !== null) native.observe(target);
    },
    dispose: native.dispose,
  };
  return { kind: 'available', owner };
}

/** Create a single-target owner or refuse explicitly when unsupported. */
export function requireSingleTargetResizeObserver(
  callback: ResizeObserverCallback,
): SingleTargetResizeObserverOwner {
  const acquired = createSingleTargetResizeObserver(callback);
  if (acquired.kind === 'unsupported') throw new ResizeObserverUnavailableError();
  return acquired.owner;
}

/**
 * Create a multi-target observer owner without assuming browser support.
 * Repeated registration of the same Element is idempotent.
 */
export function createMultiTargetResizeObserver(
  callback: ResizeObserverCallback,
): ResizeObserverAcquisition<MultiTargetResizeObserverOwner> {
  const acquired = acquireNativeOwner(callback);
  if (acquired.kind === 'unsupported') return acquired;

  const { native } = acquired;
  const owner: MultiTargetResizeObserverOwner = {
    cardinality: 'multi-target',
    observe: native.observe,
    unobserve: native.unobserve,
    dispose: native.dispose,
  };
  return { kind: 'available', owner };
}

/** Create a multi-target owner or refuse explicitly when unsupported. */
export function requireMultiTargetResizeObserver(
  callback: ResizeObserverCallback,
): MultiTargetResizeObserverOwner {
  const acquired = createMultiTargetResizeObserver(callback);
  if (acquired.kind === 'unsupported') throw new ResizeObserverUnavailableError();
  return acquired.owner;
}
