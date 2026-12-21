/**
 * Cross-file Vitest VM teardown witness — file 1 of 2.
 *
 * Arms a pending hash-request rejection whose failure continuation translates
 * through Vue I18n. The continuation deliberately remains pending when this
 * file ends; file 2 rejects it from the host realm after this VM is stripped.
 *
 * Keep the two filenames ordered by VmTeardownWitnessSequencer in vite.config.ts.
 *
 * License: Public Domain (The Unlicense)
 */

import { createI18n } from 'vue-i18n';
import { describe, expect, it } from 'vitest';

const BRIDGE_KEY = Symbol.for('lengyue:issue-645:deferred-translation');
const VM_SENTINEL_KEY = '__LENGYUE_ISSUE_645_VM_SENTINEL__';

interface TranslationAfterTeardown {
  readonly vmTeardownObserved: boolean;
  readonly translated: string;
}

interface DeferredTranslationBridge {
  readonly rejectHashRequest: (reason: Error) => void;
  readonly translatedFailure: Promise<TranslationAfterTeardown>;
}

const i18n = createI18n({
  legacy: false,
  locale: 'en',
  messages: {
    en: {
      vmTeardownWitness: 'translated after VM teardown',
    },
  },
});

describe('Issue #645: cross-file VM teardown witness', () => {
  it('leaves a translated hash-request failure pending for the next file', () => {
    expect(Reflect.has(globalThis, VM_SENTINEL_KEY)).toBe(false);
    expect(Reflect.set(globalThis, VM_SENTINEL_KEY, true)).toBe(true);

    let rejectHashRequest: ((reason: Error) => void) | undefined;
    const hashRequest = new Promise<void>((_resolve, reject) => {
      rejectHashRequest = reject;
    });
    const translatedFailure = (async (): Promise<TranslationAfterTeardown> => {
      try {
        await hashRequest;
      } catch {
        // This continuation runs in this file's VM, even though file 2
        // triggers it. Vitest must already have removed the global sentinel.
        return {
          vmTeardownObserved: !Reflect.has(globalThis, VM_SENTINEL_KEY),
          translated: i18n.global.t('vmTeardownWitness'),
        };
      }
      throw new Error('The simulated hash request unexpectedly succeeded.');
    })();

    if (rejectHashRequest === undefined) {
      throw new Error('Deferred hash rejection was not initialized.');
    }

    const bridge: DeferredTranslationBridge = {
      rejectHashRequest,
      translatedFailure,
    };
    if (!Reflect.set(process, BRIDGE_KEY, bridge)) {
      throw new Error('Could not publish the cross-file VM teardown witness.');
    }
    expect(Reflect.has(globalThis, VM_SENTINEL_KEY)).toBe(true);
  });
});
