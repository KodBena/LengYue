/**
 * src/composables/board/pv-animation-scheduler.ts
 *
 * Owns pending PV-animation deadlines. Pausing captures each action's
 * remaining monotonic-clock delay; resuming schedules those same actions
 * from their saved remainders rather than restarting the animation timeline.
 * The window-mode planner also lives here, beside the timer mechanism.
 *
 * License: Public Domain (The Unlicense)
 */
import {
  NEXT_TICK_DEFER_MS,
  monotonicNow,
  monotonicDeadlineAfter,
  monotonicElapsedMilliseconds,
  type MonotonicInstant,
} from '../../lib/timing';

export type PvAnimationPhase = 'initial-frame' | 'timeline';

export interface PausedPvAction {
  readonly remainingMs: number;
  readonly phase: PvAnimationPhase;
  readonly action: () => void;
}

export interface PvAnimationScheduler {
  schedule(action: () => void, delayMs: number, phase?: PvAnimationPhase): void;
  clear(): void;
  pause(): PausedPvAction[];
  resume(paused: readonly PausedPvAction[]): void;
  /** Permanently closes this scheduler and invalidates every pending action. */
  dispose(): void;
}

export interface PvWindowSchedule {
  readonly stepDelayMs: number;
  readonly windowDurationMs: number;
  readonly cycle: boolean;
}

interface PendingPvAction {
  readonly handle: ReturnType<typeof setTimeout>;
  readonly dueAt: MonotonicInstant;
  readonly phase: PvAnimationPhase;
  readonly action: () => void;
}

export function createPvAnimationScheduler(): PvAnimationScheduler {
  const pending = new Set<PendingPvAction>();
  let disposed = false;

  function schedule(
    action: () => void,
    delayMs: number,
    phase: PvAnimationPhase = 'timeline',
  ): void {
    if (disposed) return;
    const dueAt = monotonicDeadlineAfter(monotonicNow(), delayMs);
    let task!: PendingPvAction;
    const handle = setTimeout(() => {
      pending.delete(task);
      if (disposed) return;
      action();
    }, delayMs);
    task = { handle, dueAt, phase, action };
    pending.add(task);
  }

  function clear(): void {
    for (const task of pending) clearTimeout(task.handle);
    pending.clear();
  }

  function pause(): PausedPvAction[] {
    if (disposed) return [];
    const now = monotonicNow();
    const paused = [...pending].map(task => ({
      remainingMs: Math.max(0, monotonicElapsedMilliseconds(now, task.dueAt)),
      phase: task.phase,
      action: task.action,
    }));
    clear();
    return paused;
  }

  function resume(paused: readonly PausedPvAction[]): void {
    if (disposed) return;
    paused.forEach(({ remainingMs, phase, action }) => schedule(action, remainingMs, phase));
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    clear();
  }

  return { schedule, clear, pause, resume, dispose };
}

export function schedulePvWindow(
  scheduler: Pick<PvAnimationScheduler, 'schedule'>,
  moveNumbers: readonly number[],
  settings: PvWindowSchedule,
  setVisible: (moveNumber: number, visible: boolean) => void,
): void {
  moveNumbers.forEach((moveNumber, index) => {
    const fadeInAt = settings.stepDelayMs * index + NEXT_TICK_DEFER_MS;
    scheduler.schedule(
      () => setVisible(moveNumber, true),
      fadeInAt,
      index === 0 ? 'initial-frame' : 'timeline',
    );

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
