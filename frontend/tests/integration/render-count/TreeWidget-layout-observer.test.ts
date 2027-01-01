/**
 * Live observer-wiring contract for TreeWidget's filter and layout phases.
 *
 * The unit observer-port tests prove the wrapper's direct delegation. This
 * mount-level witness proves the real component wires its board-scoped
 * observer into useTreeLayout and emits exactly one paired observation for
 * initial layout and one paired observation when cursor-path visibility
 * reveals a hidden variation.
 *
 * License: Public Domain (The Unlicense).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mount, type VueWrapper } from '@vue/test-utils';
import { nextTick } from 'vue';
// @ts-expect-error — @sabaki/sgf has no published types declaration.
import sgf from '@sabaki/sgf';

import { loadSgf } from '../../../src/engine/sgf-loader';
import { navigateTo } from '../../../src/engine/navigator';
import { addBoard, mutateBoard, resetWorkspace, store } from '../../../src/store';
import { i18n } from '../../../src/i18n';
import type { BoardState, NodeId } from '../../../src/types';
import type {
  TreeLayoutMeasurementObserver,
  TreeLayoutMeasurementPhase,
} from '../../../src/engine/tree-layout-observer';
import {
  registerTreeLayoutObserver,
  unregisterTreeLayoutObserver,
} from '../../../src/composables/perf/treeLayoutObserverRegistry';
import TreeWidget from '../../../src/components/tree/TreeWidget.vue';
import { rootedGameTreeOf } from '../../helpers/rooted-game-tree';
import { installRenderEnvStubs, removeRenderEnvStubs } from './jsdom-stubs';

// Hash fill is an asynchronous, unrelated phase. Keep the production
// TreeWidget path but replace the HTTP boundary so a network error cannot
// arrive after the synchronous filter/layout assertions.
vi.mock('../../../src/services/backend-service', async () => {
  const { fakeBackendService } = await import('../../fakes/backend-service');
  return { backendService: fakeBackendService };
});

import {
  fakeBackendService,
  resetFakeBackendService,
} from '../../fakes/backend-service';
import type { ContentHash } from '../../../src/types';

const FORKED_SGF =
  '(;FF[4]GM[1]SZ[19];B[pd](;W[dd];B[pp])(;W[dp];B[qq])(;W[qp];B[rr]))';

function loadBoardIntoStore(source: string): BoardState {
  const board = loadSgf(sgf.parse(source));
  addBoard(board);
  return store.boards[store.boards.length - 1]!;
}

function variationLeaf(board: BoardState): NodeId {
  const fork = Object.values(board.nodes).find(node => node.children.length > 1);
  if (!fork) throw new Error('Test SGF did not produce a variation fork.');
  const variationChildId = fork.children[1];
  if (!variationChildId) throw new Error('Test SGF did not produce a variation child.');

  let currentId = variationChildId;
  for (;;) {
    const node = board.nodes[currentId];
    if (!node) throw new Error('Test variation path references a missing node.');
    const nextId = node.children[0];
    if (!nextId) return currentId;
    currentId = nextId;
  }
}

function mainlineLeaf(board: BoardState): NodeId {
  let currentId = board.rootNodeId;
  for (;;) {
    const node = board.nodes[currentId];
    if (!node) throw new Error('Test mainline references a missing node.');
    const nextId = node.children[0];
    if (!nextId) return currentId;
    currentId = nextId;
  }
}

function createCountingObserver(): {
  readonly observer: TreeLayoutMeasurementObserver;
  readonly count: (phase: TreeLayoutMeasurementPhase) => number;
} {
  const counts = new Map<TreeLayoutMeasurementPhase, number>();
  const record = (phase: TreeLayoutMeasurementPhase): void => {
    counts.set(phase, (counts.get(phase) ?? 0) + 1);
  };
  return {
    observer: {
      measure<T>(phase: TreeLayoutMeasurementPhase, operation: () => T): T {
        record(phase);
        return operation();
      },
      async measureAsync<T>(
        phase: TreeLayoutMeasurementPhase,
        operation: () => Promise<T>,
      ): Promise<T> {
        record(phase);
        return operation();
      },
    },
    count: phase => counts.get(phase) ?? 0,
  };
}

describe('TreeWidget — live filter/layout observer wiring', () => {
  let wrapper: VueWrapper<InstanceType<typeof TreeWidget>> | null = null;
  let registered: {
    readonly boardId: BoardState['id'];
    readonly observer: TreeLayoutMeasurementObserver;
  } | null = null;

  beforeEach(() => {
    installRenderEnvStubs();
    resetWorkspace();
    resetFakeBackendService();
    const renderOnlyHash = '0'.repeat(64) as ContentHash;
    fakeBackendService.hashPositionsBatch.mockImplementation(
      async rawContents => rawContents.map(() => renderOnlyHash),
    );
  });

  afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
    if (registered) {
      unregisterTreeLayoutObserver(registered.boardId, registered.observer);
      registered = null;
    }
    removeRenderEnvStubs();
  });

  it('records one filter and one layout phase per real TreeWidget recomputation', async () => {
    const board = loadBoardIntoStore(FORKED_SGF);
    const variationLeafId = variationLeaf(board);
    const variationFork = Object.values(board.nodes).find(node => node.children.length > 2);
    const stillHiddenVariationId = variationFork?.children[2];
    if (!stillHiddenVariationId) {
      throw new Error('Test SGF must retain a second hidden variation after the first visit.');
    }
    const { observer, count } = createCountingObserver();

    registerTreeLayoutObserver(board.id, observer);
    registered = { boardId: board.id, observer };

    wrapper = mount(TreeWidget, {
      props: { tree: rootedGameTreeOf(board), boardId: board.id },
      global: { plugins: [i18n] },
    });
    await nextTick();

    expect(count('visible-subtree-filter')).toBe(1);
    expect(count('tree-layout')).toBe(1);

    // Mainline navigation leaves expansion state unchanged. The current
    // implementation nevertheless recomputes because filtering a collapsed
    // fork spreads the full reactive GameNode, subscribing the layout effect
    // to non-layout metadata such as lastVisitedDescendant.
    const mainlineLeafId = mainlineLeaf(board);
    mutateTo(board, mainlineLeafId);
    await nextTick();

    expect(board.currentNodeId).toBe(mainlineLeafId);
    expect(count('visible-subtree-filter')).toBe(2);
    expect(count('tree-layout')).toBe(2);

    // Entering a hidden variation introduces a second, independent trigger:
    // cursor metadata invalidates the reactive full-node projection, then
    // ensureVisible publishes the variation-edge map. Pin both recomputes;
    // a later structural-only projection can change this baseline with its
    // own measured evidence and contract review.
    mutateTo(board, variationLeafId);
    await nextTick();

    expect(board.currentNodeId).toBe(variationLeafId);
    expect(count('visible-subtree-filter')).toBe(4);
    expect(count('tree-layout')).toBe(4);
    expect(wrapper?.find(`[data-tree-node-id="${stillHiddenVariationId}"]`).exists()).toBe(false);

    // #787 first-visit versus warm-revisit witness:
    // returning to the mainline and re-entering the same variation leaves
    // the reveal set unchanged. Each cursor movement still causes the
    // separate metadata invalidation recorded by GDC #795, but the warm
    // revisit must not cause another visibility-map invalidation.
    mutateTo(board, mainlineLeafId);
    await nextTick();

    expect(board.currentNodeId).toBe(mainlineLeafId);
    expect(count('visible-subtree-filter')).toBe(5);
    expect(count('tree-layout')).toBe(5);

    mutateTo(board, variationLeafId);
    await nextTick();

    expect(board.currentNodeId).toBe(variationLeafId);
    expect(count('visible-subtree-filter')).toBe(6);
    expect(count('tree-layout')).toBe(6);
  });
});

function mutateTo(board: BoardState, nodeId: NodeId): void {
  // Use the production cursor mutation path; replacing the store slot would
  // bypass the owner contract and test a different reactivity discipline.
  mutateBoard(board.id, draft => navigateTo(draft, nodeId));
}
