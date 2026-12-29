/**
 * tests/integration/useCloseBoardGuard.test.ts
 *
 * Pins the persisted opt-in close-board confirmation policy (ADR-0019
 * audit S6 / C10): the default skips the prompt, the opt-in asks before
 * closing a board with moves, and blank boards always close immediately.
 * Either approved path delegates to the same store closeBoard mutation.
 *
 * `closeBoard` itself (the resource-ownership teardown chain) is already
 * pinned end to end in `store-mutators.test.ts` — this suite mocks it to
 * a spy so it stays scoped to the GUARD's own decision logic (per the
 * fakes discipline: closeBoard is an effect boundary the guard delegates
 * to, not what this suite verifies).
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils';
// @ts-expect-error — @sabaki/sgf has no published types declaration.
import sgf from '@sabaki/sgf';

vi.mock('../../src/store', async () => {
  const actual = await vi.importActual<typeof import('../../src/store')>('../../src/store');
  return { ...actual, closeBoard: vi.fn() };
});

import { store, addBoard, closeBoard, resetWorkspace } from '../../src/store';
import { mutateProfile } from '../../src/store/profile-owner';
import { createInitialBoard } from '../../src/store/board-factory';
import { loadSgf } from '../../src/engine/sgf-loader';
import { i18n } from '../../src/i18n';
import { useCloseBoardGuard } from '../../src/composables/board/useCloseBoardGuard';
import { PromiseModalAlreadyPendingError } from '../../src/lib/promise-modal-lifecycle';
import ConfirmCloseBoardModal from '../../src/components/modals/ConfirmCloseBoardModal.vue';
import type { BoardId, BoardState } from '../../src/types';

const ONE_MOVE_SGF = '(;FF[4]GM[1]SZ[19];B[pd])';

function getBackdrop(): HTMLElement | null {
  return document.body.querySelector(':scope > .modal-backdrop');
}

function requireModalElement<T extends HTMLElement>(selector: string): T {
  const element = document.body.querySelector<T>(selector);
  if (element === null) throw new Error(`ConfirmCloseBoardModal is missing ${selector}`);
  return element;
}

function boardWithMoves(): BoardState {
  const board = loadSgf(sgf.parse(ONE_MOVE_SGF));
  addBoard(board);
  return store.boards[store.boards.length - 1];
}

function optIntoCloseConfirmation(): void {
  mutateProfile(profile => {
    profile.settings.navigation.askBeforeCloseBoard = true;
  });
}

describe('useCloseBoardGuard — opt-in confirm-before-destroy policy', () => {
  let modalWrapper: VueWrapper<InstanceType<typeof ConfirmCloseBoardModal>>;

  beforeEach(() => {
    document.body.querySelectorAll(':scope > .modal-backdrop').forEach(element => element.remove());
    resetWorkspace();
    vi.mocked(closeBoard).mockReset();
    vi.mocked(closeBoard).mockImplementation(boardId => ({ kind: 'closed', boardId }));
    modalWrapper = mount(ConfirmCloseBoardModal, { global: { plugins: [i18n] } });
  });

  afterEach(() => {
    modalWrapper.unmount();
    document.body.querySelectorAll(':scope > .modal-backdrop').forEach(element => element.remove());
  });

  it('closes immediately, with no confirm, for a blank (root-only) board', async () => {
    const blank = createInitialBoard();
    addBoard(blank);

    const { requestCloseBoard } = useCloseBoardGuard(
      { value: modalWrapper.vm } as { value: InstanceType<typeof ConfirmCloseBoardModal> },
    );

    await requestCloseBoard(blank.id as BoardId);
    await flushPromises();

    expect(closeBoard).toHaveBeenCalledWith(blank.id);
    // The modal never opened — nothing worth confirming.
    expect(getBackdrop() !== null).toBe(false);
  });

  it('closes a board with moves immediately when the confirmation preference is off', async () => {
    const board = boardWithMoves();
    expect(store.profile.settings.navigation.askBeforeCloseBoard).toBe(false);
    const { requestCloseBoard } = useCloseBoardGuard(
      { value: modalWrapper.vm } as { value: InstanceType<typeof ConfirmCloseBoardModal> },
    );

    await requestCloseBoard(board.id as BoardId);
    await flushPromises();

    expect(closeBoard).toHaveBeenCalledWith(board.id);
    expect(getBackdrop() !== null).toBe(false);
  });

  it('opens the confirm modal for a board with moves, and does NOT close on cancel', async () => {
    optIntoCloseConfirmation();
    const board = boardWithMoves();
    const { requestCloseBoard } = useCloseBoardGuard(
      { value: modalWrapper.vm } as { value: InstanceType<typeof ConfirmCloseBoardModal> },
    );

    const pending = requestCloseBoard(board.id as BoardId);
    await flushPromises();

    // The guard is now awaiting the modal's resolution — closeBoard has
    // not run yet.
    expect(closeBoard).not.toHaveBeenCalled();
    expect(getBackdrop() !== null).toBe(true);
    // The modal body names the board (resolveGameName's fallback ladder —
    // no GN/EV/sourceFileName on this fixture, so the date-stamped "Free
    // play" rung), proving the guard resolved and passed a real name
    // rather than opening the modal blank.
    expect(requireModalElement('.modal-body').textContent).toMatch(/Free play/);

    requireModalElement<HTMLButtonElement>('.btn-cancel').click();
    await flushPromises();
    await pending;

    expect(closeBoard).not.toHaveBeenCalled();
    expect(getBackdrop() !== null).toBe(false);
  });

  it('closes only after an explicit confirm for a board with moves', async () => {
    optIntoCloseConfirmation();
    const board = boardWithMoves();
    const { requestCloseBoard } = useCloseBoardGuard(
      { value: modalWrapper.vm } as { value: InstanceType<typeof ConfirmCloseBoardModal> },
    );

    const pending = requestCloseBoard(board.id as BoardId);
    await flushPromises();

    expect(closeBoard).not.toHaveBeenCalled();

    requireModalElement<HTMLButtonElement>('.btn-close').click();
    await flushPromises();
    await pending;

    expect(closeBoard).toHaveBeenCalledWith(board.id);
  });

  it('surfaces an active benchmark lease refusal instead of reporting a successful close', async () => {
    const board = createInitialBoard();
    addBoard(board);
    vi.mocked(closeBoard).mockReturnValueOnce({
      kind: 'lease-protected',
      boardId: board.id as BoardId,
    });
    const beforeMessages = store.engine.messages.length;
    const { requestCloseBoard } = useCloseBoardGuard(
      { value: modalWrapper.vm } as { value: InstanceType<typeof ConfirmCloseBoardModal> },
    );

    await requestCloseBoard(board.id as BoardId);

    expect(store.engine.messages.slice(beforeMessages)).toContainEqual(
      expect.objectContaining({
        type: 'warning',
        text: i18n.global.t('board.close.leaseProtected'),
      }),
    );
  });

  it('is a no-op when the target board no longer exists', async () => {
    const { requestCloseBoard } = useCloseBoardGuard(
      { value: modalWrapper.vm } as { value: InstanceType<typeof ConfirmCloseBoardModal> },
    );

    await requestCloseBoard('not-a-real-board-id' as BoardId);

    expect(closeBoard).not.toHaveBeenCalled();
    expect(getBackdrop() !== null).toBe(false);
  });

  it('rejects re-entry without replacing the first board name or resolver', async () => {
    const first = modalWrapper.vm.open('First board');
    await flushPromises();

    const second = modalWrapper.vm.open('Second board');
    await expect(second).rejects.toBeInstanceOf(PromiseModalAlreadyPendingError);
    expect(requireModalElement('.modal-body').textContent).toContain('First board');
    expect(requireModalElement('.modal-body').textContent).not.toContain('Second board');

    requireModalElement<HTMLButtonElement>('.btn-cancel').click();
    await flushPromises();
    await expect(first).resolves.toBe(false);
    expect(getBackdrop() !== null).toBe(false);
  });

  it('fails loudly if the modal ref is unmounted when confirmation is enabled (ADR-0002)', async () => {
    optIntoCloseConfirmation();
    const board = boardWithMoves();
    const { requestCloseBoard } = useCloseBoardGuard(
      { value: null } as { value: InstanceType<typeof ConfirmCloseBoardModal> | null },
    );

    await expect(requestCloseBoard(board.id as BoardId)).rejects.toThrow(
      /ConfirmCloseBoardModal is not mounted/,
    );
    expect(closeBoard).not.toHaveBeenCalled();
  });
});
