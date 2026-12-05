/**
 * tests/integration/HyperparamPromptModal-teleport.test.ts
 *
 * The hyperparameter prompt is launched from deeply nested Cards content.
 * Its fixed backdrop must be teleported to the document root; its public
 * Promise contract must preserve accepted declarations and typed results.
 *
 * License: Public Domain (The Unlicense)
 */
import { afterEach, describe, expect, it } from 'vitest';
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils';
import { defineComponent, nextTick } from 'vue';
import { i18n } from '../../src/i18n';
import HyperparamPromptModal, { type HyperparamValues } from '../../src/components/modals/HyperparamPromptModal.vue';
import type { HyperparamDecl } from '../../src/types';
import { PromiseModalAlreadyPendingError } from '../../src/lib/promise-modal-lifecycle';

const DeeplyNestedHost = defineComponent({
  components: { HyperparamPromptModal },
  template: `
    <div class="outer-a"><div class="outer-b"><div class="outer-c">
      <HyperparamPromptModal ref="modalRef" />
    </div></div></div>
  `,
});

type HyperparamModalApi = {
  open(declarations: HyperparamDecl[]): Promise<HyperparamValues | null>;
};

let wrapper: VueWrapper | null = null;

afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
  document.body.querySelectorAll('.modal-backdrop').forEach((element) => element.remove());
});

function openModal(declarations: HyperparamDecl[]): Promise<HyperparamValues | null> {
  if (wrapper === null) throw new Error('HyperparamPromptModal host is not mounted');
  const modal = wrapper.findComponent(HyperparamPromptModal);
  // defineExpose's public method is the contract under test; the Vue SFC
  // instance type does not retain its generic exposed-method signature here.
  const api = modal.vm as unknown as HyperparamModalApi;
  return api.open(declarations);
}

const deckSize: HyperparamDecl[] = [
  { name: 'deck_size', type: 'number', default: 10, label: 'Deck size' },
];

describe('HyperparamPromptModal — typed promise lifecycle and Teleport', () => {
  it('teleports its backdrop to body and resolves null on cancellation', async () => {
    wrapper = mount(DeeplyNestedHost, { global: { plugins: [i18n] } });

    const pending = openModal(deckSize);
    await flushPromises();

    expect(wrapper.find('.modal-backdrop').exists()).toBe(false);

    const backdrop = document.body.querySelector(':scope > .modal-backdrop');
    expect(backdrop).not.toBeNull();
    expect(backdrop?.querySelector('#harness-prompt-title')?.textContent).toContain(
      i18n.global.t('harnessPrompt.title'),
    );

    const cancelButton = document.body.querySelector<HTMLButtonElement>('.btn-cancel');
    if (cancelButton === null) throw new Error('Hyperparameter prompt cancel button is missing');
    cancelButton.click();
    await expect(pending).resolves.toBeNull();
    await nextTick();
    expect(document.body.querySelector('.modal-backdrop')).toBeNull();
  });

  it('rejects re-entry without changing declarations and resolves validated values as numbers', async () => {
    wrapper = mount(DeeplyNestedHost, { global: { plugins: [i18n] } });

    const pending = openModal(deckSize);
    const rejected = openModal([
      { name: 'replacement', type: 'string', default: 'must not appear' },
    ]);
    await expect(rejected).rejects.toBeInstanceOf(PromiseModalAlreadyPendingError);
    await flushPromises();

    expect(document.body.querySelector('#hpv-deck_size')).not.toBeNull();
    expect(document.body.querySelector('#hpv-replacement')).toBeNull();

    const input = document.body.querySelector<HTMLInputElement>('#hpv-deck_size');
    if (input === null) throw new Error('Deck size input is missing');
    input.value = '17';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();

    const submitButton = document.body.querySelector<HTMLButtonElement>('.btn-submit');
    if (submitButton === null) throw new Error('Hyperparameter prompt submit button is missing');
    expect(submitButton.disabled).toBe(false);
    submitButton.click();

    await expect(pending).resolves.toEqual({ deck_size: 17 });
    await nextTick();
    expect(document.body.querySelector('.modal-backdrop')).toBeNull();
  });
});
