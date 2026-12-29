/**
 * Board-scoped, development-only observer publication for the rooted-tree
 * measurement scenario. A consumer can observe only the board it owns.
 *
 * License: Public Domain (The Unlicense)
 */

import type { BoardId } from '../../types';
import type { TreeLayoutMeasurementObserver } from '../../engine/tree-layout-observer';

const observers = new Map<BoardId, TreeLayoutMeasurementObserver>();

export function registerTreeLayoutObserver(
  boardId: BoardId,
  observer: TreeLayoutMeasurementObserver,
): void {
  if (!import.meta.env.DEV) {
    throw new Error('Tree-layout observers may only be registered in development builds.');
  }
  if (observers.has(boardId)) {
    throw new Error(\`A tree-layout observer is already registered for board \${boardId}.\`);
  }
  observers.set(boardId, observer);
}

export function getTreeLayoutObserver(
  boardId: BoardId,
): TreeLayoutMeasurementObserver | undefined {
  if (!import.meta.env.DEV) return undefined;
  return observers.get(boardId);
}

export function unregisterTreeLayoutObserver(
  boardId: BoardId,
  observer: TreeLayoutMeasurementObserver,
): void {
  if (observers.get(boardId) === observer) observers.delete(boardId);
}
