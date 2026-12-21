// @vitest-environment node
/**
 * tests/integration/use-pv-animation-manual-preview.test.ts
 *
 * Pins the manual-preview state machine: instant mode rewinds to the start
 * on entry, staged modes preserve their current frame, manual movement
 * changes a linear prefix cursor, and release restores the original display
 * and remaining animation schedule.
 *
 * License: Public Domain (The Unlicense)
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import {
  usePvAnimation,
  type PvConfig,
  type PvMove,
} from '../../src/composables/board/use-pv-animation';
import { withSetup } from './with-setup';

const PV: PvMove[] = [
  { x: 0, y: 0, color: 'B', moveNumber: 1 },
  { x: 1, y: 0, color: 'W', moveNumber: 2 },
  { x: 2, y: 0, color: 'B', moveNumber: 3 },
];

afterEach(() => {
  vi.useRealTimers();
});

function visible(animation: ReturnType<typeof usePvAnimation>): boolean[] {
  return animation.displayStones.value.map(stone => stone.opacity > 0);
}

describe('usePvAnimation — manual-preview state', () => {
  it('instant mode rewinds to the beginning on entry and restores the complete line on release', async () => {
    vi.useFakeTimers();
    const config = ref<PvConfig>({ mode: 'instant' });
    const animation = withSetup(() => usePvAnimation(() => config.value));

    animation.startPv(PV);
    await vi.advanceTimersByTimeAsync(1);
    expect(visible(animation)).toEqual([true, true, true]);

    animation.beginManualPreview();
    expect(animation.manualCursor.value).toBe(0);
    expect(visible(animation)).toEqual([false, false, false]);

    // Downward manual steps reveal the PV from its first move.
    animation.stepManualPreview(1);
    expect(visible(animation)).toEqual([true, false, false]);
    animation.stepManualPreview(1);
    expect(visible(animation)).toEqual([true, true, false]);

    animation.endManualPreview();
    expect(animation.manualCursor.value).toBeNull();
    expect(visible(animation)).toEqual([true, true, true]);
  });

  it('sequential mode pauses at its current frontier and resumes the pending deadline without restarting', async () => {
    vi.useFakeTimers();
    const config = ref<PvConfig>({ mode: 'sequential', stepDelayMs: 100 });
    const animation = withSetup(() => usePvAnimation(() => config.value));

    animation.startPv(PV);
    await vi.advanceTimersByTimeAsync(1);
    expect(visible(animation)).toEqual([true, false, false]);
    await vi.advanceTimersByTimeAsync(40);

    animation.beginManualPreview();
    expect(animation.manualCursor.value).toBe(1);
    await vi.advanceTimersByTimeAsync(500);
    expect(visible(animation)).toEqual([true, false, false]);

    animation.stepManualPreview(1);
    expect(visible(animation)).toEqual([true, true, false]);
    animation.stepManualPreview(-1);
    expect(visible(animation)).toEqual([true, false, false]);

    animation.endManualPreview();
    await vi.advanceTimersByTimeAsync(59);
    expect(visible(animation)).toEqual([true, false, false]);
    await vi.advanceTimersByTimeAsync(1);
    expect(visible(animation)).toEqual([true, true, false]);
  });

  it('window mode restores both outstanding fade-out and reveal deadlines', async () => {
    vi.useFakeTimers();
    const config = ref<PvConfig>({
      mode: 'window',
      stepDelayMs: 100,
      windowDurationMs: 90,
      cycle: false,
    });
    const animation = withSetup(() => usePvAnimation(() => config.value));

    animation.startPv(PV);
    await vi.advanceTimersByTimeAsync(1);
    await vi.advanceTimersByTimeAsync(100);
    await vi.advanceTimersByTimeAsync(25);
    // Window mode's live frame is not a prefix: move 1 has faded out,
    // move 2 is visible, and the later move has not yet appeared.
    expect(visible(animation)).toEqual([false, true, false]);

    animation.beginManualPreview();
    expect(animation.manualCursor.value).toBe(2);
    // Acquiring manual control preserves the exact frame before any step.
    expect(visible(animation)).toEqual([false, true, false]);
    await vi.advanceTimersByTimeAsync(500);
    expect(visible(animation)).toEqual([false, true, false]);

    animation.stepManualPreview(-1);
    expect(visible(animation)).toEqual([true, false, false]);
    animation.stepManualPreview(1);
    expect(visible(animation)).toEqual([true, true, false]);
    animation.endManualPreview();
    // Releasing Shift restores the exact window frame, not the last prefix.
    expect(visible(animation)).toEqual([false, true, false]);

    await vi.advanceTimersByTimeAsync(64);
    expect(visible(animation)).toEqual([false, true, false]);
    await vi.advanceTimersByTimeAsync(1);
    expect(visible(animation)).toEqual([false, false, false]);
  });
  it('starts a held manual preview at the first scheduled step of a sequential PV', async () => {
    vi.useFakeTimers();
    const config = ref<PvConfig>({ mode: 'sequential', stepDelayMs: 100 });
    const animation = withSetup(() => usePvAnimation(() => config.value));

    animation.startPv(PV);
    animation.beginManualPreview();

    expect(animation.manualCursor.value).toBe(1);
    expect(visible(animation)).toEqual([true, false, false]);

    animation.endManualPreview();
    await vi.advanceTimersByTimeAsync(100);
    expect(visible(animation)).toEqual([true, false, false]);
    await vi.advanceTimersByTimeAsync(1);
    expect(visible(animation)).toEqual([true, true, false]);
  });

  it('terminal disposal invalidates a paused cycling preview and rejects later playback commands', async () => {
    vi.useFakeTimers();
    const config = ref<PvConfig>({
      mode: 'window',
      stepDelayMs: 100,
      windowDurationMs: 250,
      cycle: true,
    });
    const animation = withSetup(() => usePvAnimation(() => config.value));

    animation.startPv(PV);
    await vi.advanceTimersByTimeAsync(1);
    expect(visible(animation)).toEqual([true, false, false]);

    animation.beginManualPreview();
    expect(animation.manualCursor.value).toBe(1);
    expect(vi.getTimerCount()).toBe(0);

    animation.dispose();
    expect(animation.manualCursor.value).toBeNull();
    expect(visible(animation)).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);

    // A later manual-navigation unmount hook must be harmless: it cannot
    // resume the snapshot captured before disposal or restart the owner.
    animation.endManualPreview();
    animation.startPv(PV);
    animation.beginManualPreview();
    expect(animation.manualCursor.value).toBeNull();
    expect(animation.displayStones.value).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);

    await vi.advanceTimersByTimeAsync(5000);
    expect(visible(animation)).toEqual([]);
    expect(animation.displayStones.value).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not replace a non-prefix window frame when scrolling past the end', async () => {
    vi.useFakeTimers();
    const config = ref<PvConfig>({
      mode: 'window',
      stepDelayMs: 100,
      windowDurationMs: 90,
      cycle: false,
    });
    const animation = withSetup(() => usePvAnimation(() => config.value));

    animation.startPv(PV);
    await vi.advanceTimersByTimeAsync(201);
    expect(visible(animation)).toEqual([false, false, true]);

    animation.beginManualPreview();
    expect(animation.manualCursor.value).toBe(3);
    animation.stepManualPreview(1);
    expect(visible(animation)).toEqual([false, false, true]);
  });


});
