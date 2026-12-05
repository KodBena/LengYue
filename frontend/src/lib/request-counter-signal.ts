/**
 * src/lib/request-counter-signal.ts
 * Shared owner for independently-scoped, observable request counters.
 *
 * Each factory call owns one mutable counter. Consumers receive only a
 * runtime-readonly Vue ref and the named operation that advances it.
 *
 * License: Public Domain (The Unlicense)
 */

import { readonly, ref, type Ref } from 'vue';

/**
 * A request counter's public capability: observe its count or request one
 * increment. The mutable ref itself never leaves the factory.
 */
export interface RequestCounterSignal {
  readonly count: Readonly<Ref<number>>;
  increment(): void;
}

/**
 * Create an independent request counter.
 *
 * The private ref is the sole mutable owner. Vue's readonly() proxy enforces
 * the public read-only view at runtime while preserving reactive observation.
 */
export function createRequestCounterSignal(): RequestCounterSignal {
  const count = ref(0);

  return Object.freeze({
    count: readonly(count),
    increment(): void {
      count.value += 1;
    },
  });
}
