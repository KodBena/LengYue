/**
 * src/composables/sgf/useSgfLoader.ts
 * Self-contained SGF file-loading composable.
 *
 * ## Contract
 * Exposes a single action: `openFileDialog()`. Calling it creates a
 * transient `<input type="file" multiple>` element, opens the OS file
 * picker, and for each selected file (in selection order) reads it,
 * parses the SGF, and pushes the resulting board into the store — one
 * new board per file, as if opened one at a time — then destroys itself.
 *
 * The transient-element pattern keeps the composable fully self-contained:
 * it requires no template ref, no `<input>` in App.vue's markup, and no
 * lifecycle coupling to any parent component.
 *
 * License: Public Domain (The Unlicense)
 */

import { errorToMessage } from '../../lib/error-message';
// @ts-ignore — @sabaki/sgf has no type declarations
import sgf from '@sabaki/sgf';
import { loadSgf } from '../../engine/sgf-loader';
import { navigateTo } from '../../engine/navigator';
import { getActiveVariationPath } from '../../engine/util';
import { addBoard, store, pushSystemMessage } from '../../store';
import { i18n } from '../../i18n';

// ── Public contract ───────────────────────────────────────────────────────────

export interface SgfLoaderActions {
  /** Opens the OS file picker and loads the selected SGF into the store. */
  openFileDialog: () => void;
}

// ── Composable ────────────────────────────────────────────────────────────────

export function useSgfLoader(): SgfLoaderActions {
  async function loadFile(file: File): Promise<void> {
    try {
      const content = await file.text();
      const sabakiTrees = sgf.parse(content);
      const newBoard = loadSgf(sabakiTrees);
      // Stamp the source filename onto the board. `loadSgf` lives in
      // `engine/` and doesn't see the File API — this composable is the
      // boundary where the user's chosen filename is observable. Read
      // by `resolveGameName` (`engine/util.ts`) as the third rung of
      // the description fallback ladder. The raw filename (with
      // extension) is stored; the ladder strips `.sgf` for display.
      newBoard.sourceFileName = file.name;
      // Optional post-walk to the leaf of the active variation: when
      // the user has opted in via `session.ui.loadSgfAtLastNode`, the
      // freshly-loaded board cursor lands on the final mainline
      // position rather than the root. Scoped to file uploads only —
      // card-load (`useDirtyBoardGuard.handleLoadCard`) and review-
      // session (`useReviewSession.loadCard`) flows start at the
      // card's recorded position by intent, and we don't want to
      // override that with a "load at last node" rule.
      if (store.session.ui.loadSgfAtLastNode) {
        const path = getActiveVariationPath(newBoard);
        if (path.length > 0) navigateTo(newBoard, path[path.length - 1]);
      }
      addBoard(newBoard);
    } catch (err) {
      // Surface a corrupt file to the user (ADR-0002 level 4) — this is
      // the explicit file-pick path, so a malformed SGF (unparseable
      // tree, bad SZ geometry, or a malformed coordinate that `loadSgf`
      // rejects) is exactly the case the file-trust boundary exists to
      // make visible. The prior shape logged to the console only, so a
      // user who picked a broken file saw nothing happen. Mirrors the
      // sibling `useSgfDownload` save-error idiom.
      const detail = errorToMessage(err);
      pushSystemMessage('error', i18n.global.t('sgf.loadFailed', { detail }));
      console.error('[useSgfLoader] Failed to load SGF:', err);
    }
  }

  /**
   * Opens each selected file as its own new board, in selection order,
   * through the single-file `loadFile` path (no parallel batch loader).
   * Sequential on purpose: board creation order matches selection order,
   * and `loadFile`'s own try/catch reports a corrupt file without
   * aborting the rest of the batch.
   */
  async function loadFiles(files: readonly File[]): Promise<void> {
    for (const file of files) {
      await loadFile(file);
    }
  }

  function openFileDialog(): void {
    // A transient input element: created on demand, garbage-collected after use.
    // This avoids any template coupling — the composable owns its entire lifecycle.
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.sgf';
    input.multiple = true;
    input.onchange = (e: Event) => {
      const files = Array.from((e.target as HTMLInputElement).files ?? []); // DOM: onchange set on the file <input> just created, so target is it
      void loadFiles(files);
    };
    input.click();
  }

  return { openFileDialog };
}
