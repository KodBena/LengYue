/**
 * src/composables/sgf/loadSgfFile.ts
 *
 * The single File -> SGF -> BoardState -> workspace publication path.
 * Both the file picker and the isolated SGF-load benchmark use this function,
 * so measurements cannot drift onto a second implementation.
 *
 * License: Public Domain (The Unlicense)
 */

import { addBoard, addEphemeralBoard } from '../../store';
import { getActiveVariationPath } from '../../engine/util';
import { navigateTo } from '../../engine/navigator';
import { parseAndLoadSgf } from '../../engine/sgf-load';
import type { SgfLoadResult } from '../../engine/sgf-loader';
import { measureSgfLoadPhase, measureSgfLoadPhaseAsync, type SgfLoadObserver } from '../../engine/sgf-load-observer';
import { registerSgfLoadObserver, unregisterSgfLoadObserver } from './sgfLoadObserverRegistry';
export type SgfFileLoadResult = SgfLoadResult;

export interface SgfFileLoadOptions {
  readonly observer?: SgfLoadObserver;
  readonly navigateToLastNode?: boolean;
  /** Ephemeral boards are visible in-session but omitted from workspace persistence. */
  readonly workspaceOwnership?: 'persistent' | 'ephemeral';
}

/**
 * Read and load one File, then publish its board to the workspace.
 * The observer is optional and has no effect on ordinary file loads.
 */
export async function loadSgfFile(
  file: File,
  options: SgfFileLoadOptions = {},
): Promise<SgfFileLoadResult> {
  const {
    observer,
    navigateToLastNode = false,
    workspaceOwnership = 'persistent',
  } = options;
  const content = await measureSgfLoadPhaseAsync(observer, 'file-read', () => file.text());
  const loaded = parseAndLoadSgf(content, observer);
  const { board } = loaded;
  board.sourceFileName = file.name;

  if (navigateToLastNode || observer) {
    const path = measureSgfLoadPhase(observer, 'active-path-selection', () =>
      getActiveVariationPath(board),
    );
    if (navigateToLastNode && path.length > 0) {
      navigateTo(board, path[path.length - 1]);
    }
  }

  if (observer) registerSgfLoadObserver(board.id, observer);
  try {
    measureSgfLoadPhase(observer, 'board-publication', () => {
      if (workspaceOwnership === 'ephemeral') addEphemeralBoard(board);
      else addBoard(board);
    });
  } catch (error) {
    if (observer) unregisterSgfLoadObserver(board.id, observer);
    throw error;
  }
  return loaded;
}
