/**
 * Cross-file Vitest VM teardown witness — file 2 of 2.
 *
 * A native Node timer rejects file 1's pending request only after Vitest has
 * torn down and stripped file 1's VM globals. The first file's continuation
 * must still translate successfully through the Vite-transformed Intlify code.
 *
 * Keep the two filenames ordered by VmTeardownWitnessSequencer in vite.config.ts.
 *
 * License: Public Domain (The Unlicense)
 */

import { setTimeout as hostSetTimeout } from 'node:timers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const BRIDGE_KEY = Symbol.for('lengyue:issue-645:deferred-translation');

interface TranslationAfterTeardown {
  readonly vmTeardownObserved: boolean;
  readonly translated: string;
}

interface DeferredTranslationBridge {
  readonly rejectHashRequest: (reason: Error) => void;
  readonly translatedFailure: Promise<TranslationAfterTeardown>;
}

type TranslationOutcome =
  | { readonly kind: 'translated'; readonly result: TranslationAfterTeardown }
  | { readonly kind: 'rejected'; readonly reason: unknown };

function isDeferredTranslationBridge(value: unknown): value is DeferredTranslationBridge {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('rejectHashRequest' in value) ||
    !('translatedFailure' in value)
  ) {
    return false;
  }

  const rejectHashRequest = value.rejectHashRequest;
  const translatedFailure = value.translatedFailure;
  return (
    typeof rejectHashRequest === 'function' &&
    typeof translatedFailure === 'object' &&
    translatedFailure !== null &&
    'then' in translatedFailure &&
    typeof translatedFailure.then === 'function'
  );
}

let bridge: DeferredTranslationBridge | undefined;

describe('Issue #645: cross-file VM teardown witness', () => {
  beforeAll(() => {
    const candidate: unknown = Reflect.get(process, BRIDGE_KEY);
    if (!isDeferredTranslationBridge(candidate)) {
      throw new Error(
        'The first VM witness file did not publish its deferred translation. ' +
          'Run the complete integration-vm-teardown project with its sequencer.',
      );
    }
    bridge = candidate;
  });

  afterAll(() => {
    Reflect.deleteProperty(process, BRIDGE_KEY);
  });

  it('translates a rejection after the preceding file VM has been stripped', async () => {
    const activeBridge = bridge;
    if (activeBridge === undefined) {
      throw new Error('The cross-file VM teardown witness was not initialized.');
    }

    // This timer is owned by Node's host realm, not by the VM being observed.
    await new Promise<void>(resolve => {
      hostSetTimeout(() => {
        activeBridge.rejectHashRequest(
          new Error('Deterministic simulated hash endpoint rejection.'),
        );
        resolve();
      }, 0);
    });

    const outcome: TranslationOutcome = await activeBridge.translatedFailure.then(
      (result): TranslationOutcome => ({ kind: 'translated', result }),
      (reason: unknown): TranslationOutcome => ({ kind: 'rejected', reason }),
    );

    if (outcome.kind === 'rejected') {
      throw outcome.reason instanceof Error
        ? outcome.reason
        : new Error(`The deferred translation rejected: ${String(outcome.reason)}`);
    }

    expect(outcome.result).toEqual({
      vmTeardownObserved: true,
      translated: 'translated after VM teardown',
    });
  });
});
