/**
 * tests/integration/TreeWidget-branch-collapse.test.ts
 *
 * The active cursor must remain visible when an explicit fork collapse hides
 * its variation. A cursor several edges below a non-mainline child relocates
 * atomically to the collapsed fork; the existing cursor watcher then centres
 * that now-visible node. The pure expansion contract is covered separately in
 * useTreeExpansion.test.ts.
 *
 * License: Public Domain (The Unlicense)
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mount, type VueWrapper } from '@vue/test-utils';
import { nextTick } from 'vue';

import { addBoard, resetWorkspace, store } from '../../src/store';
import { asNodeId, createInitialBoard } from '../../src/store/board-factory';
import { i18n } from '../../src/i18n';
import type { BoardState, GameNode, NodeId } from '../../src/types';
import TreeWidget from '../../src/components/tree/TreeWidget.vue';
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
  readonly leafId: NodeId;
} {
  const board = createInitialBoard();
  const rootId = board.rootNodeId;
  const mainlineId = asNodeId('mainline-child');
  const variationId = asNodeId('variation-head');
  const middleId = asNodeId('variation-middle');
  const leafId = asNodeId('variation-leaf');

  board.nodes[rootId]!.children = [mainlineId, variationId];
  board.nodes[mainlineId] = node(mainlineId, rootId);
  board.nodes[variationId] = node(variationId, rootId, [middleId]);
  board.nodes[middleId] = node(middleId, variationId, [leafId]);
  board.nodes[leafId] = node(leafId, middleId);
  board.currentNodeId = leafId;

  return { board, rootId, leafId };
}

describe('TreeWidget — collapsing a fork containing the active cursor', () => {
  let wrapper: VueWrapper<InstanceType<typeof TreeWidget>> | null = null;
  let previousScrollTo: typeof Element.prototype.scrollTo | undefined;
  const scrollCalls: ScrollToOptions[] = [];

  beforeEach(() => {
    installRenderEnvStubs();
    previousScrollTo = Element.prototype.scrollTo;
    Element.prototype.scrollTo = function scrollTo(options?: ScrollToOptions): void {
      scrollCalls.push(options ?? {});
    };
    scrollCalls.length = 0;
    resetWorkspace();
  });

  afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
    if (previousScrollTo) Element.prototype.scrollTo = previousScrollTo;
    previousScrollTo = undefined;
    scrollCalls.length = 0;
    removeRenderEnvStubs();
  });

  it('relocates a deeply nested variation cursor to the fork and centres the visible cursor', async () => {
    const fixture = boardWithDeepVariation();
    addBoard(fixture.board);
    const board = store.boards.find(item => item.id === fixture.board.id);
    if (!board) throw new Error('Test board was not installed in the workspace.');

    wrapper = mount(TreeWidget, {
      props: { nodes: board.nodes, boardId: board.id },
      global: { plugins: [i18n] },
    });
    await nextTick();
    await nextTick();

    expect(board.currentNodeId).toBe(fixture.leafId);
    expect(wrapper.findAll('circle.node-circle')).toHaveLength(5);
    expect(wrapper.find('g.toggle-group').exists()).toBe(true);

    // Ignore the immediate-mount centering of the original leaf. The click
    // below must produce one new centering operation for the relocated fork.
    scrollCalls.length = 0;
    await wrapper.find('g.toggle-group').trigger('click');
    await nextTick();
    await nextTick();

    expect(board.currentNodeId).toBe(fixture.rootId);
    expect(wrapper.findAll('circle.node-circle')).toHaveLength(2);

    const rootCircle = wrapper.findAll('circle.node-circle')[0];
    const centerRequest = scrollCalls.at(-1);
    expect(centerRequest).toEqual({
      left: Number(rootCircle.attributes('cx')),
      top: Number(rootCircle.attributes('cy')),
    });
  });
});

