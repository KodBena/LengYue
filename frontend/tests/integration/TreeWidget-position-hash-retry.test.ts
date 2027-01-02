/**
 * tests/integration/TreeWidget-position-hash-retry.test.ts
 *
 * Narrow component/composable integration witness for the TreeWidget
 * projection-cache boundary: replacing a Set prop with an equal-membership
 * Set recomputes the node pass but retains the cached node-list identity,
 * so the hash-fill watcher does not fire again. A failed hash request must
 * nevertheless recover through the composable-owned retry lifecycle.
 *
 * This pins the concrete watcher/cache interaction from PR #802's review;
 * it is not a general template or rendering test.
 *
 * License: Public Domain (The Unlicense)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, type VueWrapper } from '@vue/test-utils';
import { nextTick } from 'vue';

vi.mock('../../src/services/backend-service', async () => {
  const { fakeBackendService } = await import('../fakes/backend-service');
  return { backendService: fakeBackendService };
});

import TreeWidget from '../../src/components/tree/TreeWidget.vue';
import { TreeWidgetProjectionCache, type TreeNodeProjection } from '../../src/composables/forest/treeWidgetProjectionCache';
import { i18n } from '../../src/i18n';
import { closeBoard, addBoard, resetWorkspace } from '../../src/store';
import { createInitialBoard } from '../../src/store/board-factory';
import {
  getCachedNodeHash,
  purgeAllNodeHashes,
} from '../../src/state/node-position-hashes';
import type { BoardState, ContentHash, NodeId } from '../../src/types';
import { fakeBackendService, resetFakeBackendService } from '../fakes/backend-service';
import { rootedGameTreeOf } from '../helpers/rooted-game-tree';
import { installRenderEnvStubs, removeRenderEnvStubs } from './render-count/jsdom-stubs';

const HASH_ROOT = 'a'.repeat(64) as ContentHash;

describe('TreeWidget — hash retry across stable projection identity', () => {
  let board: BoardState | null = null;
  let wrapper: VueWrapper<InstanceType<typeof TreeWidget>> | null = null;

  beforeEach(() => {
    vi.useFakeTimers();
    resetWorkspace();
    resetFakeBackendService();
    purgeAllNodeHashes();
    installRenderEnvStubs();
  });

  afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
    if (board) closeBoard(board.id);
    board = null;
    resetWorkspace();
    purgeAllNodeHashes();
    removeRenderEnvStubs();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('retries without a nodeList identity change after an equal-membership Set replacement', async () => {
    board = createInitialBoard();
    addBoard(board);
    fakeBackendService.hashPositionsBatch
      .mockRejectedValueOnce(new Error('transient network failure'))
      .mockResolvedValueOnce([HASH_ROOT]);

    const finishNodePass = vi.spyOn(TreeWidgetProjectionCache.prototype, 'finishNodePass');
    wrapper = mount(TreeWidget, {
      props: {
        tree: rootedGameTreeOf(board),
        boardId: board.id,
        gameHeadIds: new Set<NodeId>(),
      },
      global: { plugins: [i18n] },
    });
    await nextTick();

    const latestNodeList = (): readonly TreeNodeProjection[] => {
      const result = finishNodePass.mock.results[finishNodePass.mock.results.length - 1];
      if (!result || result.type !== 'return') {
        throw new Error('TreeWidget did not complete its node projection pass.');
      }
      return result.value;
    };

    const firstNodeList = latestNodeList();
    expect(fakeBackendService.hashPositionsBatch).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(150);
    expect(fakeBackendService.hashPositionsBatch).toHaveBeenCalledTimes(1);
    expect(getCachedNodeHash(board.rootNodeId)).toBeUndefined();

    const finishCallsBeforePropChange = finishNodePass.mock.calls.length;
    await wrapper.setProps({ gameHeadIds: new Set<NodeId>() });
    await nextTick();
    expect(finishNodePass.mock.calls.length).toBeGreaterThan(finishCallsBeforePropChange);
    expect(latestNodeList()).toBe(firstNodeList);

    // The prop replacement recomputed the projection pass but preserved
    // nodeList identity, so its watcher did not schedule a second debounce.
    await vi.advanceTimersByTimeAsync(150);
    expect(fakeBackendService.hashPositionsBatch).toHaveBeenCalledTimes(1);

    // The independent retry fires at the composable's 1s initial backoff.
    await vi.advanceTimersByTimeAsync(850);
    expect(fakeBackendService.hashPositionsBatch).toHaveBeenCalledTimes(2);
    expect(getCachedNodeHash(board.rootNodeId)).toBe(HASH_ROOT);
  });
});
