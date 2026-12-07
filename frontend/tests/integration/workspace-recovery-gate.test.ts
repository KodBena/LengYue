/**
 * tests/integration/workspace-recovery-gate.test.ts
 *
 * Drives `WorkspaceRecoveryGate.vue` + `useWorkspaceRecovery.ts`
 * (work item `next-futureblob-recovery`, ratified program row 1937,
 * incident row 1942) end to end against the REAL `AppConfirmDialog`
 * component, the same pattern `useAppDialogs.test.ts` established for
 * driving the confirm dialog against real button clicks rather than
 * mocking `dialogs.confirm` away. The narrow `WorkspaceRecoveryPort`
 * is a lightweight fake with a small `vi.fn()` collaborator surface.
 * This suite pins UI action routing: destructive reset requires explicit
 * confirmation, and load/save retry intents pass through the recovery
 * owner. Network/store behavior remains covered by the real SyncService
 * tests, including `sync-service-future-version.test.ts`.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { defineComponent } from 'vue';
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils';
import { i18n } from '../../src/i18n';
import WorkspaceRecoveryGate from '../../src/components/chrome/WorkspaceRecoveryGate.vue';
import AppConfirmDialog from '../../src/components/modals/AppConfirmDialog.vue';
import { useWorkspaceRecovery } from '../../src/composables/auth-app/useWorkspaceRecovery';
import type { WorkspaceRecoveryPort } from '../../src/composables/auth-app/useWorkspaceRecovery';
import { currentDialogRequest } from '../../src/composables/useAppDialogs';

function fakeSync(): WorkspaceRecoveryPort {
  return {
    continueOnDefaults: vi.fn(),
    retryHydrate: vi.fn(),
    retrySave: vi.fn(),
    resetServerWorkspaceToDefaults: vi.fn(),
  };
}

const BLOB_VERSION = 77;
const APP_VERSION = 75;

function mountHost(sync: WorkspaceRecoveryPort): VueWrapper {
  const Host = defineComponent({
    components: { WorkspaceRecoveryGate, AppConfirmDialog },
    setup() {
      const recovery = useWorkspaceRecovery(sync);
      return { recovery };
    },
    template: `
      <div>
        <WorkspaceRecoveryGate
          :blob-version="${BLOB_VERSION}"
          :app-version="${APP_VERSION}"
          @continue="recovery.continueOnDefaults()"
          @reset="recovery.resetServerWorkspace(${BLOB_VERSION}, ${APP_VERSION})"
        />
        <button data-testid="retry-hydrate" @click="recovery.retryHydrate()">Retry load</button>
        <button data-testid="retry-save" @click="recovery.retrySave()">Retry save</button>
        <AppConfirmDialog />
      </div>
    `,
  });
  return mount(Host, { attachTo: document.body, global: { plugins: [i18n] } });
}

let wrapper: VueWrapper | null = null;
afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
  expect(currentDialogRequest.value).toBeNull();
});

describe('WorkspaceRecoveryGate — continue (default, non-destructive) action', () => {
  it('calls SyncService.continueOnDefaults() directly, with no confirmation dialog', async () => {
    const sync = fakeSync();
    wrapper = mountHost(sync);

    await wrapper.get('.action-btn-large').trigger('click');
    await flushPromises();

    expect(sync.continueOnDefaults).toHaveBeenCalledTimes(1);
    expect(sync.resetServerWorkspaceToDefaults).not.toHaveBeenCalled();
    // No dialog was ever opened for the non-destructive path.
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
  });
});

describe('WorkspaceRecoveryGate — reset (explicit destructive) action', () => {
  it('does NOT reset until the confirmation dialog is accepted', async () => {
    const sync = fakeSync();
    wrapper = mountHost(sync);

    await wrapper.get('.recovery-btn-danger').trigger('click');
    await flushPromises();

    // The confirm dialog is up; the destructive action has not fired yet.
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true);
    expect(sync.resetServerWorkspaceToDefaults).not.toHaveBeenCalled();

    // This test leaves the destructive action untouched; it still owns the
    // request it opened, so close it through the real cancel affordance.
    await wrapper.get('[role="dialog"]').get('.btn-secondary').trigger('click');
    await flushPromises();
    expect(sync.resetServerWorkspaceToDefaults).not.toHaveBeenCalled();
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
  });

  it('cancelling the confirmation dialog never calls resetServerWorkspaceToDefaults()', async () => {
    const sync = fakeSync();
    wrapper = mountHost(sync);

    await wrapper.get('.recovery-btn-danger').trigger('click');
    await flushPromises();

    const dialog = wrapper.get('[role="dialog"]');
    await dialog.get('.btn-secondary').trigger('click');
    await flushPromises();

    expect(sync.resetServerWorkspaceToDefaults).not.toHaveBeenCalled();
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
  });

  it('accepting the confirmation dialog calls resetServerWorkspaceToDefaults() exactly once', async () => {
    const sync = fakeSync();
    wrapper = mountHost(sync);

    await wrapper.get('.recovery-btn-danger').trigger('click');
    await flushPromises();

    const dialog = wrapper.get('[role="dialog"]');
    // Destructive confirms render via .btn-danger (AppConfirmDialog's
    // `request.danger` styling) — same idiom useAppDialogs.test.ts
    // pins for the confirm-accept path.
    await dialog.get('.btn-danger').trigger('click');
    await flushPromises();

    expect(sync.resetServerWorkspaceToDefaults).toHaveBeenCalledTimes(1);
    expect(sync.continueOnDefaults).not.toHaveBeenCalled();
  });

  it("the confirmation names both versions (honest wording about what is lost)", async () => {
    const sync = fakeSync();
    wrapper = mountHost(sync);

    await wrapper.get('.recovery-btn-danger').trigger('click');
    await flushPromises();

    const dialog = wrapper.get('[role="dialog"]');
    const text = dialog.text();
    expect(text).toContain(String(BLOB_VERSION));
    expect(text).toContain(String(APP_VERSION));

    await dialog.get('.btn-secondary').trigger('click');
    await flushPromises();
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
  });
});

describe('WorkspaceRecovery actions — retries', () => {
  it('routes a failed workspace-load retry through the recovery owner', async () => {
    const sync = fakeSync();
    wrapper = mountHost(sync);

    await wrapper.get('[data-testid="retry-hydrate"]').trigger('click');

    expect(sync.retryHydrate).toHaveBeenCalledTimes(1);
    expect(sync.retrySave).not.toHaveBeenCalled();
  });

  it('routes a failed workspace-save retry through the recovery owner', async () => {
    const sync = fakeSync();
    wrapper = mountHost(sync);

    await wrapper.get('[data-testid="retry-save"]').trigger('click');

    expect(sync.retrySave).toHaveBeenCalledTimes(1);
    expect(sync.retryHydrate).not.toHaveBeenCalled();
  });
});

describe('WorkspaceRecoveryGate — rendering', () => {
  it('names both versions in the blocking prompt itself', () => {
    const sync = fakeSync();
    wrapper = mountHost(sync);
    const text = wrapper.text();
    expect(text).toContain(String(BLOB_VERSION));
    expect(text).toContain(String(APP_VERSION));
  });
});
