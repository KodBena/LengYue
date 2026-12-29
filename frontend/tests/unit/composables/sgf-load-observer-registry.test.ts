// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseAndLoadSgf } from '../../../src/engine/sgf-load';
import {
  getSgfLoadObserver,
  registerSgfLoadObserver,
  unregisterSgfLoadObserver,
} from '../../../src/composables/sgf/sgfLoadObserverRegistry';
import type { SgfLoadObserver } from '../../../src/engine/sgf-load-observer';

const boardId = parseAndLoadSgf('(;GM[1]SZ[9])').board.id;

function observer(): SgfLoadObserver {
  return {
    measure<T>(_phase, operation: () => T): T { return operation(); },
    async measureAsync<T>(_phase, operation: () => Promise<T>): Promise<T> {
      return operation();
    },
    record(): void {},
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
  unregisterSgfLoadObserver(boardId, registeredObserver);
});

const registeredObserver = observer();

describe('SGF load observer registry build boundary', () => {
  it('refuses writes outside development builds', () => {
    vi.stubEnv('DEV', false);

    expect(() => registerSgfLoadObserver(boardId, registeredObserver))
      .toThrow('only be registered in development builds');
    expect(getSgfLoadObserver(boardId)).toBeUndefined();
  });

  it('registers, reads, and unregisters observers in development builds', () => {
    vi.stubEnv('DEV', true);

    registerSgfLoadObserver(boardId, registeredObserver);
    expect(getSgfLoadObserver(boardId)).toBe(registeredObserver);

    unregisterSgfLoadObserver(boardId, registeredObserver);
    expect(getSgfLoadObserver(boardId)).toBeUndefined();
  });
});
