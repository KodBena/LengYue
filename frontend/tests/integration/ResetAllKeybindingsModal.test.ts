/**
 * tests/integration/ResetAllKeybindingsModal.test.ts
 *
 * Exercises the destructive-confirm modal's exposed Promise API against its
 * real template, including confirm, Escape cancellation, and re-entry refusal.
 *
 * License: Public Domain (The Unlicense)
 */
import { afterEach, describe, expect, it } from 'vitest';
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils';
import { i18n } from '../../src/i18n';
import ResetAllKeybindingsModal from '../../src/components/modals/ResetAllKeybindingsModal.vue';
import { PromiseModalAlreadyPendingError } from '../../src/lib/promise-modal-lifecycle';

function dispatchKey(target: EventTarget, key: string): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}

let modalWrapper: VueWrapper<InstanceType<typeof ResetAllKeybindingsModal>> | null = null;

afterEach(() => {
  modalWrapper?.unmount();
  modalWrapper = null;
});

describe('ResetAllKeybindingsModal', () => {
  it('resolves confirmation and Escape cancellation, and rejects re-entry without orphaning the first promise', async () => {
    modalWrapper = mount(ResetAllKeybindingsModal, { global: { plugins: [i18n] } });

    const confirmed = modalWrapper.vm.open();
    await flushPromises();
    await modalWrapper.get('.btn-destructive').trigger('click');
    await expect(confirmed).resolves.toBe(true);
    expect(modalWrapper.find('.modal-backdrop').exists()).toBe(false);

    const cancelled = modalWrapper.vm.open();
    await flushPromises();
    const reentrant = modalWrapper.vm.open();
    await expect(reentrant).rejects.toBeInstanceOf(PromiseModalAlreadyPendingError);
    expect(modalWrapper.find('.modal-backdrop').exists()).toBe(true);

    dispatchKey(window, 'Escape');
    await expect(cancelled).resolves.toBe(false);
    expect(modalWrapper.find('.modal-backdrop').exists()).toBe(false);
  });
});
