/**
 * tests/integration/use-pv-manual-navigation.test.ts
 *
 * Pins Shift-key listener ownership and wheel routing for the manual PV
 * preview adapter, including key-release, window blur, and the requirement
 * that ordinary wheel events remain untouched outside manual mode.
 *
 * License: Public Domain (The Unlicense)
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { computed, ref } from 'vue';
import { usePvManualNavigation } from '../../src/composables/board/use-pv-manual-navigation';
import type { PvPreviewDirection } from '../../src/composables/board/use-pv-animation';
import { withSetup } from './with-setup';

describe('usePvManualNavigation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('maps held-Shift wheel input to typed linear steps and ends on keyup', () => {
    const hovering = ref(false);
    const cursor = ref<number | null>(null);
    const controller = {
      manualCursor: computed(() => cursor.value),
      beginManualPreview: vi.fn(() => { cursor.value = 2; }),
      stepManualPreview: vi.fn((direction: PvPreviewDirection) => {
        if (cursor.value !== null) cursor.value += direction;
      }),
      endManualPreview: vi.fn(() => { cursor.value = null; }),
    };
    const navigation = withSetup(() =>
      usePvManualNavigation(hovering, controller),
    );

    hovering.value = true;
    navigation.onHoverStart(false);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' }));
    expect(controller.beginManualPreview).toHaveBeenCalledOnce();

    const wheel = new WheelEvent('wheel', {
      deltaY: -100,
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    navigation.onWheel(wheel);
    expect(wheel.defaultPrevented).toBe(true);
    expect(wheel.cancelBubble).toBe(true);
    expect(controller.stepManualPreview).toHaveBeenCalledWith(-1);

    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift' }));
    expect(controller.endManualPreview).toHaveBeenCalledOnce();
    expect(cursor.value).toBeNull();
    navigation.onHoverEnd();
  });

  it('starts on hover when Shift was already held and releases on window blur', () => {
    const hovering = ref(false);
    const cursor = ref<number | null>(null);
    const controller = {
      manualCursor: computed(() => cursor.value),
      beginManualPreview: vi.fn(() => { cursor.value = 1; }),
      stepManualPreview: vi.fn(),
      endManualPreview: vi.fn(() => { cursor.value = null; }),
    };
    const navigation = withSetup(() =>
      usePvManualNavigation(hovering, controller),
    );

    hovering.value = true;
    navigation.onHoverStart(true);
    expect(controller.beginManualPreview).toHaveBeenCalledOnce();

    window.dispatchEvent(new Event('blur'));
    expect(controller.endManualPreview).toHaveBeenCalledOnce();
    expect(cursor.value).toBeNull();
    navigation.onHoverEnd();
  });

  it('leaves wheel scrolling untouched when no manual preview is active', () => {
    const hovering = ref(true);
    const cursor = ref<number | null>(null);
    const controller = {
      manualCursor: computed(() => cursor.value),
      beginManualPreview: vi.fn(),
      stepManualPreview: vi.fn(),
      endManualPreview: vi.fn(),
    };
    const navigation = withSetup(() =>
      usePvManualNavigation(hovering, controller),
    );
    navigation.onHoverStart(false);

    const wheel = new WheelEvent('wheel', {
      deltaY: 100,
      bubbles: true,
      cancelable: true,
    });
    navigation.onWheel(wheel);

    expect(wheel.defaultPrevented).toBe(false);
    expect(wheel.cancelBubble).toBe(false);
    expect(controller.stepManualPreview).not.toHaveBeenCalled();
    navigation.onHoverEnd();
  });

  it('keeps manual mode active until the last held Shift key is released', () => {
    const hovering = ref(true);
    const cursor = ref<number | null>(null);
    const controller = {
      manualCursor: computed(() => cursor.value),
      beginManualPreview: vi.fn(() => { cursor.value = 1; }),
      stepManualPreview: vi.fn(),
      endManualPreview: vi.fn(() => { cursor.value = null; }),
    };
    const navigation = withSetup(() =>
      usePvManualNavigation(hovering, controller),
    );

    navigation.onHoverStart(false);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' }));
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift', shiftKey: true }));
    expect(controller.endManualPreview).not.toHaveBeenCalled();
    expect(cursor.value).toBe(1);

    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift', shiftKey: false }));
    expect(controller.endManualPreview).toHaveBeenCalledOnce();
    expect(cursor.value).toBeNull();
    navigation.onHoverEnd();
  });

});
