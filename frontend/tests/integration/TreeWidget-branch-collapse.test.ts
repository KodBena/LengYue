/**
 * tests/integration/TreeWidget-branch-collapse.test.ts
 *
 * Explicit collapse must relocate a cursor out of a hidden variation and
 * normalize the fork's continuation to its mainline. The regression sequence
 * includes Next and End, followed by an explicit reopen. A second-board case
 * verifies that board-local NodeIds are always mutated through their owner.
 *
 * License: Public Domain (The Unlicense)
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mount, type VueWrapper } from '@vue/test-utils';
import { nextTick } from 'vue';

import { addBoard, resetWorkspace, store } from '../../src/store';
import { createInitialBoard } from '../../src/store/board-factory';
import { nodeIdForTest } from '../helpers/node-id';
import { i18n } from '../../src/i18n';
import type { BoardId, BoardState, GameNode, NodeId } from '../../src/types';
import TreeWidget from '../../src/components/tree/TreeWidget.vue';
import { rootedGameTreeOf } from '../helpers/rooted-game-tree';
import { useNavigation } from '../../src/composables/useNavigation';
import { installRenderEnvStubs, removeRenderEnvStubs } from './render-count/jsdom-stubs';

function node(id: NodeId, parent: NodeId, children: readonly NodeId[] = []): GameNode {
  return {
    id,
    parent,
    children: [...children],
    activeChildIndex: 0,
    properties: {},
    move: null,
  };
}

function boardWithDeepVariation(): {
  readonly board: BoardState;
  readonly rootId: NodeId;
  readonly mainlineId: NodeId;
  readonly leafId: NodeId;
} {
  const board = createInitialBoard();
  const rootId = board.rootNodeId;
  const mainlineId = nodeIdForTest('mainline-child');
  const variationId = nodeIdForTest('variation-head');
  const middleId = nodeIdForTest('variation-middle');
  const leafId = nodeIdForTest('variation-leaf');

  board.nodes[rootId]!.children = [mainlineId, variationId];
  // The selected cursor entered through child 1; this is the stale selection
  // that previously survived relocation and made Next/End re-open the fork.
  board.nodes[rootId]!.activeChildIndex = 1;
  board.nodes[mainlineId] = node(mainlineId, rootId);
  board.nodes[variationId] = node(variationId, rootId, [middleId]);
  board.nodes[middleId] = node(middleId, variationId, [leafId]);
  board.nodes[leafId] = node(leafId, middleId);
  board.currentNodeId = leafId;

  return { board, rootId, mainlineId, leafId };
}

describe('TreeWidget — collapsing a fork containing the active cursor', () => {
  let wrapper: VueWrapper | null = null;
  let previousScrollTo: PropertyDescriptor | undefined;
  let previousClientWidth: PropertyDescriptor | undefined;
  let previousClientHeight: PropertyDescriptor | undefined;
  const scrollCalls: ScrollToOptions[] = [];

  beforeEach(() => {
    installRenderEnvStubs();

    previousScrollTo = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTo');
    previousClientWidth = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth');
    previousClientHeight = Object.getOwnPropertyDescriptor(Element.prototype, 'clientHeight');

    // Give the viewport non-degenerate geometry. centerOn must subtract half
    // the actual viewport dimensions rather than passing the SVG coordinate
    // through only because jsdom reports a zero-sized viewport.
    Object.defineProperty(Element.prototype, 'clientWidth', {
      configurable: true,
      get: () => 240,
    });
    Object.defineProperty(Element.prototype, 'clientHeight', {
      configurable: true,
      get: () => 180,
    });
    Object.defineProperty(Element.prototype, 'scrollTo', {
      configurable: true,
      writable: true,
      value: function scrollTo(options?: ScrollToOptions): void {
        scrollCalls.push(options ?? {});
      },
    });

    scrollCalls.length = 0;
    resetWorkspace();
  });

  afterEach(() => {
    wrapper?.unmount();
    wrapper = null;

    for (const [property, descriptor] of [
      ['scrollTo', previousScrollTo],
      ['clientWidth', previousClientWidth],
      ['clientHeight', previousClientHeight],
    ] as const) {
      if (descriptor) Object.defineProperty(Element.prototype, property, descriptor);
      else Reflect.deleteProperty(Element.prototype, property);
    }
    previousScrollTo = undefined;
    previousClientWidth = undefined;
    previousClientHeight = undefined;

    scrollCalls.length = 0;
    removeRenderEnvStubs();
  });

  async function mountTree(boardId: BoardId): Promise<void> {
    const board = store.boards.find(item => item.id === boardId);
    if (!board) throw new Error('Test board was not installed in the workspace.');

    wrapper = mount(TreeWidget, {
      props: { tree: rootedGameTreeOf(board), boardId: board.id },
      global: { plugins: [i18n] },
    });
    await nextTick();
    await nextTick();
  }

  it('relocates to the fork, keeps Next on mainline, and reopens only on explicit request', async () => {
    const fixture = boardWithDeepVariation();
    addBoard(fixture.board);
    await mountTree(fixture.board.id);

    const board = store.boards.find(item => item.id === fixture.board.id);
    if (!board || !wrapper) throw new Error('Mounted test board was not found.');

    expect(board.currentNodeId).toBe(fixture.leafId);
    expect(board.nodes[fixture.rootId]!.activeChildIndex).toBe(1);
    expect(wrapper.findAll('circle.node-circle')).toHaveLength(5);

    scrollCalls.length = 0;
    await wrapper.find('g.toggle-group').trigger('click');
    await nextTick();
    await nextTick();

    expect(board.currentNodeId).toBe(fixture.rootId);
    expect(board.nodes[fixture.rootId]!.activeChildIndex).toBe(0);
    expect(wrapper.findAll('circle.node-circle')).toHaveLength(2);

    const rootCircle = wrapper.findAll('circle.node-circle')[0];
    const centerRequest = scrollCalls.at(-1);
    expect(centerRequest).toEqual({
      left: Number(rootCircle.attributes('cx')) - 120,
      top: Number(rootCircle.attributes('cy')) - 90,
    });

    useNavigation().next();
    await nextTick();
    await nextTick();

    expect(board.currentNodeId).toBe(fixture.mainlineId);
    expect(board.nodes[fixture.rootId]!.activeChildIndex).toBe(0);
    expect(wrapper.findAll('circle.node-circle')).toHaveLength(2);

    await wrapper.find('g.toggle-group').trigger('click');
    await nextTick();
    await nextTick();
    expect(wrapper.findAll('circle.node-circle')).toHaveLength(5);
  });

  it('keeps End on the mainline after collapsing a selected variation', async () => {
    const fixture = boardWithDeepVariation();
    addBoard(fixture.board);
    await mountTree(fixture.board.id);

    const board = store.boards.find(item => item.id === fixture.board.id);
    if (!board || !wrapper) throw new Error('Mounted test board was not found.');

    await wrapper.find('g.toggle-group').trigger('click');
    await nextTick();
    await nextTick();
    expect(board.currentNodeId).toBe(fixture.rootId);

    useNavigation().end();
    await nextTick();
    await nextTick();

    expect(board.currentNodeId).toBe(fixture.mainlineId);
    expect(board.nodes[fixture.rootId]!.activeChildIndex).toBe(0);
    expect(wrapper.findAll('circle.node-circle')).toHaveLength(2);
  });

  it('relocates the board named by the widget rather than the globally active board', async () => {
    const fixture = boardWithDeepVariation();
    addBoard(fixture.board);

    const activeBoard = createInitialBoard();
    addBoard(activeBoard);
    const activeCursorBefore = activeBoard.currentNodeId;

    await mountTree(fixture.board.id);

    const selectedBoard = store.boards.find(item => item.id === fixture.board.id);
    const activeBoardAfter = store.boards.find(item => item.id === activeBoard.id);
    if (!selectedBoard || !activeBoardAfter || !wrapper) {
      throw new Error('Both board identities must remain installed during the test.');
    }
    expect(store.boards[store.activeBoardIndex]?.id).toBe(activeBoard.id);

    await wrapper.find('g.toggle-group').trigger('click');
    await nextTick();
    await nextTick();

    expect(selectedBoard.currentNodeId).toBe(fixture.rootId);
    expect(selectedBoard.nodes[fixture.rootId]!.activeChildIndex).toBe(0);
    expect(activeBoardAfter.currentNodeId).toBe(activeCursorBefore);
    expect(wrapper.findAll('circle.node-circle')).toHaveLength(2);
  });
});
