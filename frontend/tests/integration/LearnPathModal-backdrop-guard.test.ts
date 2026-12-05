/**
 * tests/integration/LearnPathModal-backdrop-guard.test.ts
 *
 * Fresh-context review finding (`.claude/dispatch-reports/
 * wf8-learn-this-path-review.md`, ADVISORY upgraded to REQUIRED by the
 * coordinator): the modal-local backdrop handler had no phase guard,
 * unlike the footer "Close" button's `:disabled` during `'exploring'`.
 * A backdrop dismissal while an `explore()` call was still in flight
 * tore down `exploration.value`/`phase.value` out from under the pending
 * promise — orphaning the walk (it kept mutating the board and adding
 * selection marks) with no reachable discard path once it eventually
 * resolved. ModalShell now supplies the shared pointer-origin/release
 * gesture; this test exercises the phase guard through that shell contract.
 *
 * Updated for the batch card-minting affordance (ledger rows
 * 926/957/1008): `LearnPathModal` no longer has its own "Mint All"
 * phase/button or a context-tag field — `useLearnPath()`'s surface
 * shrank to `{explore, discardExploration}` (minting moved to the
 * generic "Mint card(s)" affordance). `useLearnPath` is mocked with a
 * manually-resolved `explore()` so this test controls exactly when the
 * in-flight phase transitions, without depending on real walk timing.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, it, expect, beforeEach, onTestFinished, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';

let resolveExplore!: (v: unknown) => void;
const explore = vi.fn(() => new Promise(resolve => { resolveExplore = resolve; }));
const discardExploration = vi.fn();

vi.mock('../../src/composables/cards/useLearnPath', async () => {
  const actual = await vi.importActual<typeof import('../../src/composables/cards/useLearnPath')>(
    '../../src/composables/cards/useLearnPath',
  );
  return {
    ...actual,
    useLearnPath: () => ({ explore, discardExploration }),
  };
});

import { i18n } from '../../src/i18n';
import LearnPathModal from '../../src/components/modals/LearnPathModal.vue';
import { LearnPathError } from '../../src/composables/cards/useLearnPath';
import type { BoardId } from '../../src/types';

beforeEach(() => {
  explore.mockClear();
  discardExploration.mockClear();
});

describe('LearnPathModal — backdrop close guard during an in-flight explore()', () => {
  it('absorbs a backdrop pointer gesture while exploring — no teardown, walk stays reachable', async () => {
    const wrapper = mount(LearnPathModal, { global: { plugins: [i18n] } });
    onTestFinished(() => wrapper.unmount());
    const vm = wrapper.vm as unknown as { open: (b: BoardId) => void };
    vm.open('board-a' as BoardId);
    await wrapper.vm.$nextTick();
    await wrapper.find('.btn-submit').trigger('click'); // runExplore()
    await flushPromises();

    // explore() is in flight — its promise hasn't resolved yet.
    expect(explore).toHaveBeenCalledTimes(1);

    // Backdrop click during 'exploring': must be absorbed, not torn down.
    const backdrop = wrapper.find('.modal-backdrop');
    await backdrop.trigger('pointerdown', { pointerId: 11, isPrimary: true, button: 0 });
    await backdrop.trigger('pointerup', { pointerId: 11, isPrimary: true, button: 0 });
    await flushPromises();

    expect(discardExploration).not.toHaveBeenCalled();
    expect(wrapper.find('.modal-backdrop').exists()).toBe(true); // still open

    // Now let the walk resolve — the modal must still be able to show it
    // (proving the earlier backdrop click did NOT reset exploration/phase
    // out from under the in-flight promise).
    resolveExplore({
      boardId: 'board-a', anchorCardId: null,
      pendingSeedCount: 1, existingCount: 0, frontierCount: 0, unplayableCount: 0,
      addedNodeIds: ['n1'],
    });
    await flushPromises();

    expect(wrapper.find('.result-box').exists()).toBe(true);
    expect(wrapper.text()).toContain('1');

    // A SECOND gesture, now that the phase has landed on 'explored',
    // works normally — the guard only blocks mid-flight.
    await backdrop.trigger('pointerdown', { pointerId: 11, isPrimary: true, button: 0 });
    await backdrop.trigger('pointerup', { pointerId: 11, isPrimary: true, button: 0 });
    await flushPromises();
    expect(discardExploration).toHaveBeenCalledTimes(1);
    expect(wrapper.find('.modal-backdrop').exists()).toBe(false); // closed
  });

  it('the footer Close button remains the equivalent disabled affordance during exploring', async () => {
    const wrapper = mount(LearnPathModal, { global: { plugins: [i18n] } });
    onTestFinished(() => wrapper.unmount());
    const vm = wrapper.vm as unknown as { open: (b: BoardId) => void };
    vm.open('board-a' as BoardId);
    await wrapper.vm.$nextTick();
    await wrapper.find('.btn-submit').trigger('click');
    await flushPromises();

    const closeBtn = wrapper.find('.btn-cancel');
    expect((closeBtn.element as HTMLButtonElement).disabled).toBe(true);
    expect((wrapper.get('.close-btn').element as HTMLButtonElement).disabled).toBe(true);

    resolveExplore({
      boardId: 'board-a', anchorCardId: null,
      pendingSeedCount: 0, existingCount: 0, frontierCount: 0, unplayableCount: 0,
      addedNodeIds: [],
    });
    await flushPromises();
  });

  it('shows typed LearnPath failures as user text and retains type names for unexpected failures', async () => {
    const wrapper = mount(LearnPathModal, { global: { plugins: [i18n] } });
    onTestFinished(() => wrapper.unmount());
    const vm = wrapper.vm as unknown as { open: (b: BoardId) => void };
    vm.open('board-a' as BoardId);
    await wrapper.vm.$nextTick();

    explore.mockRejectedValueOnce(new LearnPathError('expected domain failure'));
    await wrapper.find('.btn-submit').trigger('click');
    await flushPromises();
    expect(wrapper.get('.error-box').text()).toBe('expected domain failure');

    explore.mockRejectedValueOnce(new TypeError('unexpected runtime failure'));
    await wrapper.find('.btn-submit').trigger('click');
    await flushPromises();
    expect(wrapper.get('.error-box').text()).toBe('TypeError: unexpected runtime failure');
  });

});
