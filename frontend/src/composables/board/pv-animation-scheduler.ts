/**
 * src/composables/board/pv-animation-scheduler.ts
 *
 * Owns pending PV-animation deadlines. Pausing captures each action's
 * remaining wall-clock delay; resuming schedules those same actions from
 * their saved remainders rather than restarting the animation timeline.
 * The window-mode planner also lives here, beside the timer mechanism.
 *
 * License: Public Domain (The Unlicense)
 */
import { NEXT_TICK_DEFER_MS } from '../../lib/timing';

export interface PausedPvAction {
  readonly remainingMs: number;
  readonly action: () => void;
}

export interface PvAnimationScheduler {
  schedule(action: () => void, delayMs: number): void;
  clear(): void;
  pause(): PausedPvAction[];
  resume(paused: readonly PausedPvAction[]): void;
}

export interface PvWindowSchedule {
  readonly stepDelayMs: number;
  readonly windowDurationMs: number;
  readonly cycle: boolean;
}

interface PendingPvAction {
  readonly handle: ReturnType<typeof setTimeout>;
  readonly dueAt: number;
  readonly action: () => void;
}

export function createPvAnimationScheduler(): PvAnimationScheduler {
  const pending = new Set<PendingPvAction>();

  function schedule(action: () => void, delayMs: number): void {
    const dueAt = performance.now() + delayMs;
    let task!: PendingPvAction;
    const handle = setTimeout(() => {
      pending.delete(task);
      action();
    }, delayMs);
    task = { handle, dueAt, action };
    pending.add(task);
  }

  function clear(): void {
    for (const task of pending) clearTimeout(task.handle);
    pending.clear();
  }

  function pause(): PausedPvAction[] {
    const now = performance.now();
    const paused = [...pending].map(task => ({
      remainingMs: Math.max(0, task.dueAt - now),
      action: task.action,
    }));
    clear();
    return paused;
  }

  function resume(paused: readonly PausedPvAction[]): void {
    paused.forEach(({ remainingMs, action }) => schedule(action, remainingMs));
  }

  return { schedule, clear, pause, resume };
}

export function schedulePvWindow(
  scheduler: Pick<PvAnimationScheduler, 'schedule'>,
  moveNumbers: readonly number[],
  settings: PvWindowSchedule,
  setVisible: (moveNumber: number, visible: boolean) => void,
): void {
  moveNumbers.forEach((moveNumber, index) => {
    const fadeInAt = settings.stepDelayMs * index + NEXT_TICK_DEFER_MS;
    scheduler.schedule(() => setVisible(moveNumber, true), fadeInAt);

    const fadeOutAt = fadeInAt + settings.windowDurationMs;
    scheduler.schedule(() => setVisible(moveNumber, false), fadeOutAt);
  });

  if (settings.cycle) {
    const cycleDuration =
      (moveNumbers.length - 1) * settings.stepDelayMs +
      settings.windowDurationMs;
    if (cycleDuration > 0) {
      scheduler.schedule(
        () => schedulePvWindow(scheduler, moveNumbers, settings, setVisible),
        cycleDuration,
      );
    }
  }
}
