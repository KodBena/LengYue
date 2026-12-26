/**
 * src/composables/sgf/sgfLoadObserverRegistry.ts
 *
 * Board-scoped observer ownership for the optional SGF benchmark. An observer
 * is published before the board so TreeWidget can discover it on its first
 * render, and removed explicitly when the benchmark run completes.
 *
 * License: Public Domain (The Unlicense)
 */

import type { SgfLoadObserver } from '../../engine/sgf-load-observer';
import type { BoardId } from '../../types';

const observers = new Map<BoardId, SgfLoadObserver>();

export function registerSgfLoadObserver(
  boardId: BoardId,
  observer: SgfLoadObserver,
): void {
  if (!import.meta.env.DEV) {
    throw new Error('SGF load observers may only be registered in development builds.');
  }
  if (observers.has(boardId)) {
    throw new Error(`An SGF load observer is already registered for board ${boardId}.`);
  }
  observers.set(boardId, observer);
}

export function getSgfLoadObserver(boardId: BoardId): SgfLoadObserver | undefined {
  if (!import.meta.env.DEV) return undefined;
  return observers.get(boardId);
}

export function unregisterSgfLoadObserver(
  boardId: BoardId,
  observer: SgfLoadObserver,
): void {
  if (observers.get(boardId) === observer) observers.delete(boardId);
}
