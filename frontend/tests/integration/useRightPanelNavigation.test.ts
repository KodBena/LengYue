/**
 * tests/integration/useRightPanelNavigation.test.ts
 *
 * Tier-3 owner tests for the App-scoped right-panel surface coordinator.
 * The real store remains the single persisted selection source; this suite
 * pins Library/Cards toggling, restoration, the generic tab-id ACL and Escape
 * listener disposal. App-library-cards-promotion.test.ts remains the full
 * App/component interaction witness.
 *
 * License: Public Domain (The Unlicense)
 */
import { defineComponent } from 'vue';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';

import {
  useRightPanelNavigation,
  type RightPanelNavigationHandle,
} from '../../src/composables/chrome/useRightPanelNavigation';
import { resetWorkspace, store } from '../../src/store';

let wrapper: VueWrapper | null = null;
let navigation: RightPanelNavigationHandle | null = null;

const Host = defineComponent({
  setup() {
    navigation = useRightPanelNavigation();
    return () => null;
  },
});

function mountNavigation(): RightPanelNavigationHandle {
  wrapper = mount(Host);
  if (navigation === null) {
    throw new Error('right-panel navigation owner was not installed');
  }
  return navigation;
}

beforeEach(() => {
  resetWorkspace();
  navigation = null;
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
  navigation = null;
});

describe('useRightPanelNavigation', () => {
  it('preserves the Cards boot default and toggles it back to the control-panel fallback', () => {
    const panel = mountNavigation();

    expect(panel.activeTab.value).toBe('cards');
    expect(panel.mode.value).toBe('cards');

    panel.openCardsSurface();

    expect(store.session.ui.activeTab).toBe('settings');
    expect(panel.mode.value).toBe('controlPanel');
  });

  it('remembers the last control-panel tab across Library/Cards switches and Escape', async () => {
    const panel = mountNavigation();
    panel.selectControlPanelTab('analysis');
    await flushPromises();

    panel.openLibrarySurface();
    expect(store.session.ui.activeTab).toBe('library');
    expect(panel.mode.value).toBe('library');

    panel.openCardsSurface();
    expect(store.session.ui.activeTab).toBe('cards');
    expect(panel.mode.value).toBe('cards');

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await flushPromises();

    expect(store.session.ui.activeTab).toBe('analysis');
    expect(panel.mode.value).toBe('controlPanel');
  });


  it('treats unknown persisted tab strings as the control panel with the Settings fallback', () => {
    store.session.ui.activeTab = 'legacy-control-tab';
    const panel = mountNavigation();

    expect(panel.mode.value).toBe('controlPanel');

    panel.openLibrarySurface();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(store.session.ui.activeTab).toBe('settings');
  });

  it('refuses tab ids outside the compiled control-panel vocabulary', () => {
    const panel = mountNavigation();
    const before = store.session.ui.activeTab;

    expect(() => panel.selectControlPanelTab('library')).toThrow(RangeError);
    expect(() => panel.selectControlPanelTab('stale-tab')).toThrow(RangeError);
    expect(store.session.ui.activeTab).toBe(before);
  });

  it('releases its Escape listener when the App-scoped owner unmounts', () => {
    const panel = mountNavigation();
    panel.openLibrarySurface();

    wrapper?.unmount();
    wrapper = null;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(store.session.ui.activeTab).toBe('library');
  });
});
