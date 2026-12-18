/**
 * tests/integration/StatusBar-ownership-scope.test.ts
 *
 * The ownership-map facet selector and reference action belong to the
 * board status bar, immediately before move navigation.
 *
 * License: Public Domain (The Unlicense)
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mount, type VueWrapper } from '@vue/test-utils';
import { i18n } from '../../src/i18n';
import StatusBar from '../../src/components/board/StatusBar.vue';
import { activeBoard, resetWorkspace, store } from '../../src/store';
import {
  clearReferenceNode,
  selectedReferenceNode,
} from '../../src/state/reference-analysis-buffer';

describe('StatusBar — ownership scope and reference controls', () => {
  let wrapper: VueWrapper | null = null;

  beforeEach(() => {
    resetWorkspace();
    clearReferenceNode();
    store.session.ui.ownershipScope = 'none';
  });

  afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
    clearReferenceNode();
    store.session.ui.ownershipScope = 'none';
  });

  function mountStatusBar(): void {
    const board = activeBoard.value;
    if (!board) throw new Error('resetWorkspace must provide an active board.');
    wrapper = mount(StatusBar, {
      props: {
        board,
        metadata: { blackName: 'Black', whiteName: 'White', komi: 6.5, rules: 'Chinese' },
        canPass: true,
      },
      global: { plugins: [i18n] },
    });
  }

  it('renders the scope selector before the move-navigation cluster', () => {
    mountStatusBar();
    const statusLeft = wrapper!.find('.status-left').element;
    const children = Array.from(statusLeft.children);
    const scopeIndex = children.findIndex(element => element.matches('[data-testid="ownership-scope-control"]'));
    const navIndex = children.findIndex(element => element.matches('.toolbar-move-nav'));
    expect(scopeIndex).toBeGreaterThanOrEqual(0);
    expect(navIndex).toBeGreaterThan(scopeIndex);
    expect(wrapper!.find('[data-testid="ownership-scope-select"]').exists()).toBe(true);
    expect(wrapper!.find('[data-testid="ownership-reference-button"]').exists()).toBe(true);
  });

  it('writes only a validated member of the closed scope domain', async () => {
    mountStatusBar();
    const selector = wrapper!.find('[data-testid="ownership-scope-select"]');
    await selector.setValue('last-move');
    expect(store.session.ui.ownershipScope).toBe('last-move');
    await selector.setValue('reference');
    expect(store.session.ui.ownershipScope).toBe('reference');
    await selector.setValue('smart');
    expect(store.session.ui.ownershipScope).toBe('smart');
  });

  it('sets the reference to this status bar board and current node without changing scope', async () => {
    mountStatusBar();
    const board = activeBoard.value;
    if (!board) throw new Error('Expected active board fixture.');
    store.session.ui.ownershipScope = 'last-move';
    await wrapper!.find('[data-testid="ownership-reference-button"]').trigger('click');
    expect(selectedReferenceNode.value).toEqual({
      boardId: board.id,
      nodeId: board.currentNodeId,
    });
    expect(store.session.ui.ownershipScope).toBe('last-move');
    expect(wrapper!.find('[data-testid="ownership-reference-summary"]').text()).toContain('B1');
  });
});
