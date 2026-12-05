/**
 * tests/integration/promise-modal-lifecycle.test.ts
 *
 * Tier-3 witnesses for the Vue-backed, single-instance promise lifecycle:
 * closed/pending state, typed resolution (including a false/cancel result),
 * single-shot settlement, resolver clearing, and re-entry refusal.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import {
  createPromiseModalLifecycle,
  PromiseModalAlreadyPendingError,
} from '../../src/lib/promise-modal-lifecycle';

describe('createPromiseModalLifecycle', () => {
  it('publishes the accepted input, resolves once, and returns to closed', async () => {
    const lifecycle = createPromiseModalLifecycle<string, boolean>();

    expect(lifecycle.state.value).toEqual({ status: 'closed' });

    const confirmation = lifecycle.open('discard board');
    expect(lifecycle.state.value).toEqual({
      status: 'pending',
      input: 'discard board',
    });

    expect(lifecycle.settle(true)).toBe(true);
    await expect(confirmation).resolves.toBe(true);
    expect(lifecycle.state.value).toEqual({ status: 'closed' });
  });

  it('represents cancellation as a typed result and refuses repeated settlement', async () => {
    const lifecycle = createPromiseModalLifecycle<void, boolean>();

    const confirmation = lifecycle.open(undefined);
    expect(lifecycle.settle(false)).toBe(true);
    await expect(confirmation).resolves.toBe(false);

    expect(lifecycle.settle(true)).toBe(false);
    expect(lifecycle.state.value).toEqual({ status: 'closed' });
  });

  it('rejects re-entry without changing the first request, then permits a new request after settlement', async () => {
    const lifecycle = createPromiseModalLifecycle<string, string>();

    const first = lifecycle.open('first input');
    const rejected = lifecycle.open('replacement input');

    await expect(rejected).rejects.toBeInstanceOf(PromiseModalAlreadyPendingError);
    expect(lifecycle.state.value).toEqual({
      status: 'pending',
      input: 'first input',
    });

    expect(lifecycle.settle('first result')).toBe(true);
    await expect(first).resolves.toBe('first result');

    const reopened = lifecycle.open('next input');
    expect(lifecycle.state.value).toEqual({
      status: 'pending',
      input: 'next input',
    });
    expect(lifecycle.settle('next result')).toBe(true);
    await expect(reopened).resolves.toBe('next result');
  });
});
