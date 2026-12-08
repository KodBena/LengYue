/**
 * tests/integration/MintCardModal-form.test.ts
 *
 * Component behavior witnesses for form validation, explicit cancellation,
 * and the non-dismissible submitting phase of the batch-mint dialog.
 *
 * License: Public Domain (The Unlicense)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';

vi.mock('../../src/services/backend-service', async () => {
  const { fakeBackendService } = await import('../fakes/backend-service');
  return { backendService: fakeBackendService };
});

import { addBoard, store } from '../../src/store';
import { createInitialBoard } from '../../src/store/board-factory';
import { i18n } from '../../src/i18n';
import MintCardModal from '../../src/components/modals/MintCardModal.vue';
import { removeSelectionSlot } from '../../src/composables/cards/mint-selection';
import { purgeAllNodeHashes } from '../../src/state/node-position-hashes';
import { purgeKnownPositions } from '../../src/state/known-positions';
import { fakeBackendService, resetFakeBackendService } from '../fakes/backend-service';
import type { BoardId, ContentHash } from '../../src/types';

let boardId: BoardId;
let mounted: ReturnType<typeof mount> | undefined;

beforeEach(() => {
  resetFakeBackendService();
  // The fake hashes the serialized position verbatim as the branded test hash.
  fakeBackendService.hashPosition.mockImplementation(async (raw: string) => raw as ContentHash);
  fakeBackendService.createCardsBatch.mockResolvedValue([1201]);
  purgeKnownPositions();
  purgeAllNodeHashes();
  store.boards.length = 0;
  store.activeBoardIndex = 0;
  store.profile.settings.minting.defaultPaletteId = 'active';
  const board = createInitialBoard();
  addBoard(board);
  boardId = board.id;
});

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  removeSelectionSlot(boardId);
  store.boards.length = 0;
  store.activeBoardIndex = 0;
});

function mountModal() {
  const wrapper = mount(MintCardModal, { global: { plugins: [i18n] } });
  mounted = wrapper;
  return {
    wrapper,
    open: async () => {
      // defineExpose deliberately keeps the public modal API to `open` only.
      await (wrapper.vm as unknown as { open: (id: BoardId) => Promise<void> }).open(boardId);
      await flushPromises();
    },
  };
}

describe('MintCardModal form behavior', () => {
  it('refuses invalid numeric form data without sending a batch', async () => {
    const { wrapper, open } = mountModal();
    await open();

    await wrapper.find('#mint-numMoves').setValue('51');
    await wrapper.find('#mint-defaultVisits').setValue('');
    await wrapper.find('#mint-card-modal-form').trigger('submit');

    expect(fakeBackendService.createCardsBatch).not.toHaveBeenCalled();
    expect(wrapper.find('.validation-message[role="alert"]').exists()).toBe(true);
    expect(wrapper.find('#mint-numMoves').attributes('aria-invalid')).toBe('true');
    expect(wrapper.find('#mint-defaultVisits').attributes('aria-invalid')).toBe('true');
    expect(wrapper.find('.modal-backdrop').exists()).toBe(true);

  });

  it('allows explicit cancellation while editing', async () => {
    const { wrapper, open } = mountModal();
    await open();

    await wrapper.find('.btn-cancel').trigger('click');

    expect(wrapper.find('.modal-backdrop').exists()).toBe(false);
  });

  it('keeps the modal open and refuses Escape while a batch submission is pending', async () => {
    const { wrapper, open } = mountModal();
    await open();

    let resolveBatch: ((cardIds: number[]) => void) | undefined;
    fakeBackendService.createCardsBatch.mockImplementation(() => new Promise(resolve => {
      resolveBatch = resolve;
    }));

    await wrapper.find('#mint-card-modal-form').trigger('submit');
    await flushPromises();

    expect(fakeBackendService.createCardsBatch).toHaveBeenCalledTimes(1);
    expect(wrapper.find('.btn-cancel').attributes('disabled')).toBeDefined();
    expect(wrapper.find('.btn-submit').attributes('disabled')).toBeDefined();

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await flushPromises();

    expect(wrapper.find('.modal-backdrop').exists()).toBe(true);

    if (resolveBatch === undefined) throw new Error('Batch submission did not start.');
    resolveBatch([1202]);
    await flushPromises();

    expect(wrapper.find('.modal-backdrop').exists()).toBe(false);
  });

  it('allows Escape to dismiss an idle form through the shared modal keyboard owner', async () => {
    const { wrapper, open } = mountModal();
    await open();

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await flushPromises();

    expect(wrapper.find('.modal-backdrop').exists()).toBe(false);
  });
});
