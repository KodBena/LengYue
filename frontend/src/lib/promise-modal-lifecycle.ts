/**
 * src/lib/promise-modal-lifecycle.ts
 * Typed owner for one component instance's promise-backed modal lifecycle.
 *
 * A modal is either closed or owns exactly one pending request. Re-entry is
 * rejected rather than replacing the resolver; settlement clears the pending
 * state before resolving the promise, so repeated or late settlement is inert.
 *
 * License: Public Domain (The Unlicense)
 */

import { computed, shallowRef, type ComputedRef } from 'vue';

/** The public, resolver-free view of a component modal's lifecycle. */
export type PromiseModalState<Input> =
  | { readonly status: 'closed' }
  | { readonly status: 'pending'; readonly input: Input };

type PendingPromiseModalState<Input, Result> = {
  readonly status: 'pending';
  readonly input: Input;
  readonly resolve: (result: Result) => void;
};

type OwnedPromiseModalState<Input, Result> =
  | { readonly status: 'closed' }
  | PendingPromiseModalState<Input, Result>;

/** Rejected by open() when this component already owns an unresolved request. */
export class PromiseModalAlreadyPendingError extends Error {
  constructor() {
    super('This modal already has an unresolved request.');
    this.name = 'PromiseModalAlreadyPendingError';
  }
}

/** A single-instance, typed promise lifecycle for a component-owned modal. */
export interface PromiseModalLifecycle<Input, Result> {
  /** Observable state without exposing the resolver or mutable owner. */
  readonly state: ComputedRef<PromiseModalState<Input>>;
  /** Start one request; reject re-entry without changing the active request. */
  open(input: Input): Promise<Result>;
  /** Resolve the active request once; return false when already closed. */
  settle(result: Result): boolean;
}

const CLOSED: { readonly status: 'closed' } = Object.freeze({ status: 'closed' });

/**
 * Create a fresh lifecycle owner for one modal component instance.
 *
 * The resolver exists only in the private pending variant. Public observers
 * receive a resolver-free discriminated view. State is changed to closed
 * before the resolver is invoked, so the owner is already settled even if a
 * consumer's promise continuation immediately opens the modal again.
 */
export function createPromiseModalLifecycle<Input, Result>(): PromiseModalLifecycle<Input, Result> {
  const ownedState = shallowRef<OwnedPromiseModalState<Input, Result>>(CLOSED);

  const state = computed<PromiseModalState<Input>>(() => {
    const current = ownedState.value;
    if (current.status === 'closed') return CLOSED;
    const pendingState: PromiseModalState<Input> = {
      status: 'pending',
      input: current.input,
    };
    return Object.freeze(pendingState);
  });

  function open(input: Input): Promise<Result> {
    if (ownedState.value.status === 'pending') {
      return Promise.reject<Result>(new PromiseModalAlreadyPendingError());
    }

    return new Promise<Result>((resolve) => {
      ownedState.value = { status: 'pending', input, resolve };
    });
  }

  function settle(result: Result): boolean {
    const current = ownedState.value;
    if (current.status === 'closed') return false;

    ownedState.value = CLOSED;
    current.resolve(result);
    return true;
  }

  return Object.freeze({ state, open, settle });
}
