/**
 * src/composables/board/useCloseBoardGuard.ts
 * Owns the close-board guard policy (ADR-0019 audit S6 / C10 — board
 * close was previously irreversible and unconfirmed: `closeBoard` was
 * wired straight from BoardTab's close button with no confirm, no undo).
 *
 * The caller passes in a `confirmCloseBoardModalRef` (the template-bound
 * ref to `<ConfirmCloseBoardModal />`), same contract shape as
 * `useDirtyBoardGuard`'s `confirmLoadModalRef`. Holding the ref at the
 * caller's top level lets vue-tsc track string-ref usage; the composable
 * consumes it. If the ref is null at handler-call time, the contract has
 * been violated by a missing template mount; we throw rather than
 * silently swallow (per ADR-0002).
 *
 * Guard policy: confirmation is an explicit, persisted opt-in at
 * `profile.settings.navigation.askBeforeCloseBoard`. When enabled, only a
 * board with more than its root node is confirmed — a freshly-created blank
 * board contains nothing a user could lose and always closes immediately.
 * When confirmation is disabled, a non-empty board also closes immediately.
 * Both paths delegate to the same `closeBoard` mutation, so this preference
 * changes only whether the prompt is shown, never the cleanup or lifecycle.
 *
 * License: Public Domain (The Unlicense).
 */
import { store, closeBoard, pushSystemMessage } from '../../store';
import { i18n } from '../../i18n';
import { resolveGameName } from '../../engine/util';
import type { BoardId } from '../../types';
import type { CloseBoardConfirmationPort } from '../../lib/ports/board-confirmation';

export function useCloseBoardGuard(
  // Read only: the template owns and updates the modal ref; the policy
  // consumes its capability but cannot replace the mounted instance.
  confirmCloseBoardModalRef: Readonly<{ value: CloseBoardConfirmationPort | null }>,
): {
  requestCloseBoard: (id: BoardId) => Promise<void>;
} {
  async function requestCloseBoard(id: BoardId): Promise<void> {
    const board = store.boards.find(b => b.id === id);
    if (!board) return; // already gone — nothing to confirm or close

    const nodeCount = Object.keys(board.nodes).length;
    if (nodeCount > 1 && store.profile.settings.navigation.askBeforeCloseBoard) {
      // Contract: ConfirmCloseBoardModal must be mounted via
      // confirmCloseBoardModalRef before this handler can be invoked.
      // Fail loud if the contract is broken (per ADR-0002), rather than
      // silently closing without the guard the caller asked for.
      if (!confirmCloseBoardModalRef.value) {
        throw new Error(
          'useCloseBoardGuard: ConfirmCloseBoardModal is not mounted — bind ' +
          'confirmCloseBoardModalRef in the template before requestCloseBoard can run.',
        );
      }
      const confirmed = await confirmCloseBoardModalRef.value.open(resolveGameName(board));
      if (!confirmed) return;
    }

    const result = closeBoard(id);
    switch (result.kind) {
      case 'closed':
      case 'not-found':
        return;
      case 'lease-protected':
        pushSystemMessage('warning', i18n.global.t('board.close.leaseProtected'));
        return;
      default: {
        const exhaustive: never = result;
        throw new Error('Unknown board-close result: ' + String(exhaustive));
      }
    }
  }

  return { requestCloseBoard };
}
