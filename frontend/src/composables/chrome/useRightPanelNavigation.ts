/**
 * src/composables/chrome/useRightPanelNavigation.ts
 *
 * Owns the App-level right-panel surface transitions over the existing
 * persisted `session.ui.activeTab` cell. Library/Cards are toolbar-launched
 * surfaces; Settings/Analysis/Other remain the control-panel tabs.
 *
 * The stored field intentionally remains a string because persisted sessions
 * can contain legacy values. Unknown stored values continue to fall through
 * to the control panel, while the generic string emitted by LytNode is
 * validated before it is accepted as a control-panel command.
 *
 * App remains the composition root: it owns the LYT-path check and supplies
 * this owner's readonly projections and typed actions to its existing leaves.
 * The board/tree/status leaves keep their own high-frequency navigation reads.
 *
 * License: Public Domain (The Unlicense)
 */

import { computed, onUnmounted, ref, watch, type ComputedRef } from 'vue';
import { CONTROL_PANEL_TAB_IDS, type ControlPanelTabId } from '../../state/layout-model';
import { store, touchSession } from '../../store';

export type RightPanelSurfaceId = 'library' | 'cards';
export type RightPanelMode = 'controlPanel' | RightPanelSurfaceId;

type RightPanelSelection = ControlPanelTabId | RightPanelSurfaceId;

export interface RightPanelNavigationHandle {
  /** Raw persisted selection; legacy/unknown strings are deliberately retained. */
  readonly activeTab: ComputedRef<string>;
  /** Presentation mode projected from the same persisted selection. */
  readonly mode: ComputedRef<RightPanelMode>;
  /** Validates the generic tab id emitted by LytNode before persisting it. */
  readonly selectControlPanelTab: (tabId: string) => void;
  readonly openLibrarySurface: () => void;
  readonly openCardsSurface: () => void;
}

function controlPanelTabFrom(value: string): ControlPanelTabId | undefined {
  return CONTROL_PANEL_TAB_IDS.find((candidate) => candidate === value);
}

export function useRightPanelNavigation(): RightPanelNavigationHandle {
  const activeTab = computed(() => store.session.ui.activeTab);
  const mode = computed<RightPanelMode>(() => {
    const selection = activeTab.value;
    return selection === 'library' || selection === 'cards'
      ? selection
      : 'controlPanel';
  });

  // One remembered value is necessary because the two promoted surfaces
  // occupy the same right-side rectangle as the control panel. A session
  // restored directly onto Library/Cards has no prior tab, so Settings is
  // the stable fallback, matching the prior App implementation.
  const initialControlPanelTab = controlPanelTabFrom(activeTab.value);
  const priorControlPanelTab = ref<ControlPanelTabId>(initialControlPanelTab ?? 'settings');

  // Retain compatibility with other deliberate writers of the persisted
  // field (notably the dev-only performance scenario normalizer). Overlay
  // selections do not replace the remembered control-panel tab.
  watch(activeTab, (selection) => {
    const tabId = controlPanelTabFrom(selection);
    if (tabId !== undefined) priorControlPanelTab.value = tabId;
  });

  function select(selection: RightPanelSelection): void {
    store.session.ui.activeTab = selection;
    touchSession();
    const tabId = controlPanelTabFrom(selection);
    if (tabId !== undefined) priorControlPanelTab.value = tabId;
  }

  function selectControlPanelTab(value: string): void {
    const tabId = controlPanelTabFrom(value);
    if (tabId === undefined) {
      throw new RangeError(`Unsupported control-panel tab id: ${value}`);
    }
    select(tabId);
  }

  function closeRightPanelSurface(): void {
    select(priorControlPanelTab.value);
  }

  function openLibrarySurface(): void {
    select(activeTab.value === 'library' ? priorControlPanelTab.value : 'library');
  }

  function openCardsSurface(): void {
    select(activeTab.value === 'cards' ? priorControlPanelTab.value : 'cards');
  }

  // This listener intentionally is not gated by modal visibility: existing
  // modal keyboard handlers prevent default but do not stop propagation.
  // The surface must remain dismissible even while an unrelated modal exists.
  function handleKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || mode.value === 'controlPanel') return;
    closeRightPanelSurface();
  }

  window.addEventListener('keydown', handleKeydown);
  onUnmounted(() => window.removeEventListener('keydown', handleKeydown));

  return {
    activeTab,
    mode,
    selectControlPanelTab,
    openLibrarySurface,
    openCardsSurface,
  };
}
