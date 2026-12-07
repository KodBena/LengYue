import { describe, expect, it } from 'vitest';

import { LYT_LANDSCAPE } from '../../../../src/state/lyt-layout.gen';
import { LYT_PORTRAIT } from '../../../../src/state/lyt-layout-portrait.gen';
import {
  interpretAppLytProgram,
  type AppLytProgramIntent,
} from '../../../../src/composables/chrome/lyt-app-program-intent';
import {
  createLytLayoutExecutionOwner,
  type LytLayoutExecutionOwner,
  type LytLayoutWarningDetails,
} from '../../../../src/composables/chrome/useLytLayoutExecution';
import { px, type SovereignOverrideDiagnostic } from '../../../../src/state/feasible-layout';

type LytProgramCandidate = Parameters<typeof interpretAppLytProgram>[0];

function requireAppIntent(candidate: LytProgramCandidate): AppLytProgramIntent {
  const result = interpretAppLytProgram(candidate);
  if (result.kind === 'failure') {
    throw new Error(result.error.map((issue) => issue.message).join('\n'));
  }
  return result.value;
}

const LANDSCAPE = requireAppIntent(LYT_LANDSCAPE);
const PORTRAIT = requireAppIntent(LYT_PORTRAIT);

interface ScheduledTask {
  readonly callback: () => void;
  cancelled: boolean;
  finished: boolean;
}

interface WarningCall {
  readonly message: string;
  readonly details: LytLayoutWarningDetails;
}

interface Harness {
  readonly owner: LytLayoutExecutionOwner;
  readonly tasks: ScheduledTask[];
  readonly warnings: WarningCall[];
  readonly cleanups: (() => void)[];
  readonly measurementCalls: { count: number };
  flushScheduled(): void;
  pendingCount(): number;
}

function createHarness(onReattach: () => void = () => undefined): Harness {
  const tasks: ScheduledTask[] = [];
  const warnings: WarningCall[] = [];
  const cleanups: (() => void)[] = [];
  const measurementCalls = { count: 0 };

  const owner = createLytLayoutExecutionOwner(LANDSCAPE, {
    storeMutation: {
      publishWarning(message, details) {
        warnings.push({ message, details });
      },
    },
    measurement: {
      reattachObservers() {
        measurementCalls.count += 1;
        onReattach();
      },
    },
    scheduling: {
      afterDomPatch(callback) {
        const task: ScheduledTask = { callback, cancelled: false, finished: false };
        tasks.push(task);
        return {
          cancel() {
            task.cancelled = true;
          },
        };
      },
    },
    cleanup: {
      register(dispose) {
        cleanups.push(dispose);
      },
    },
  });

  return {
    owner,
    tasks,
    warnings,
    cleanups,
    measurementCalls,
    flushScheduled() {
      for (const task of tasks) {
        if (task.finished) continue;
        task.finished = true;
        if (!task.cancelled) task.callback();
      }
    },
    pendingCount() {
      return tasks.filter((task) => !task.cancelled && !task.finished).length;
    },
  };
}

function makeOuterDiagnostic(message: string): SovereignOverrideDiagnostic {
  return {
    location: 'wrapper',
    starved: [
      {
        kind: 'starved',
        region: 'board',
        axis: 'h',
        demandPx: px(300),
        grantedPx: px(200),
      },
    ],
    message,
    remediation: "reduce this region's width, or use Default Layout to reset",
    nextAction: 'open-default-layout-control',
  };
}

function disposeThroughRegisteredOwner(harness: Harness): void {
  const cleanup = harness.cleanups[0];
  if (cleanup === undefined) throw new Error('Expected the executor to register its disposal.');
  cleanup();
}

describe('createLytLayoutExecutionOwner', () => {
  it('reattaches measurements only after the replacement DOM patch', () => {
    const harness = createHarness();

    harness.owner.onCalculatedIntentChanged(PORTRAIT);

    expect(harness.pendingCount()).toBe(1);
    expect(harness.measurementCalls.count).toBe(0);

    harness.flushScheduled();

    // A duplicated delivery cannot reuse a revision after its pending
    // token has already been consumed.
    const completed = harness.tasks[0];
    if (completed === undefined) throw new Error('Expected the completed scheduled task.');
    completed.callback();

    expect(harness.measurementCalls.count).toBe(1);
    expect(harness.pendingCount()).toBe(0);
  });

  it('cancels a superseded class swap and does not reattach when calculation returns to the applied class', () => {
    const harness = createHarness();

    harness.owner.onCalculatedIntentChanged(PORTRAIT);
    harness.owner.onCalculatedIntentChanged(LANDSCAPE);

    // The generation check remains authoritative even if a cancelled
    // callback was already queued and still reaches the scheduler.
    const superseded = harness.tasks[0];
    if (superseded === undefined) throw new Error('Expected the superseded scheduled task.');
    superseded.callback();
    expect(harness.measurementCalls.count).toBe(0);

    expect(harness.pendingCount()).toBe(0);
    harness.flushScheduled();
    expect(harness.measurementCalls.count).toBe(0);

    harness.owner.onCalculatedIntentChanged(PORTRAIT);
    harness.owner.onCalculatedIntentChanged(PORTRAIT);
    expect(harness.pendingCount()).toBe(1);

    harness.flushScheduled();
    expect(harness.measurementCalls.count).toBe(1);
  });

  it('does not mark a calculated class as applied when measurement reattachment fails', () => {
    let shouldFail = true;
    const harness = createHarness(() => {
      if (!shouldFail) return;
      shouldFail = false;
      throw new Error('measurement failed');
    });

    harness.owner.onCalculatedIntentChanged(PORTRAIT);
    expect(() => harness.flushScheduled()).toThrow('measurement failed');

    harness.owner.onCalculatedIntentChanged(PORTRAIT);
    expect(harness.pendingCount()).toBe(1);
    harness.flushScheduled();

    expect(harness.measurementCalls.count).toBe(2);
  });

  it('cancels pending work and refuses later effects when its registered owner is disposed', () => {
    const harness = createHarness();

    harness.owner.onCalculatedIntentChanged(PORTRAIT);
    disposeThroughRegisteredOwner(harness);
    harness.flushScheduled();
    harness.owner.onCalculatedIntentChanged(PORTRAIT);
    harness.owner.onOuterRowDiagnosticsChanged([makeOuterDiagnostic('starved')]);
    harness.owner.onRootSplitClampChanged(720, false);

    expect(harness.measurementCalls.count).toBe(0);
    expect(harness.warnings).toHaveLength(0);
    expect(harness.pendingCount()).toBe(0);

    harness.owner.dispose();
    expect(harness.cleanups).toHaveLength(1);
  });

  it('deduplicates outer-row diagnostics by the starved-region set and re-arms after recovery', () => {
    const harness = createHarness();
    const diagnostic = makeOuterDiagnostic('The board is starved.');

    harness.owner.onOuterRowDiagnosticsChanged([diagnostic]);
    harness.owner.onOuterRowDiagnosticsChanged([diagnostic]);
    expect(harness.warnings).toHaveLength(1);

    harness.owner.onOuterRowDiagnosticsChanged([]);
    harness.owner.onOuterRowDiagnosticsChanged([
      { ...diagnostic, message: 'The board is still starved.' },
    ]);

    expect(harness.warnings).toHaveLength(2);
    expect(harness.warnings[1]?.message).toBe('The board is still starved.');
  });

  it('does not latch a suppressed root-split warning and re-arms after the clamp clears', () => {
    const harness = createHarness();

    harness.owner.onRootSplitClampChanged(720, true);
    expect(harness.warnings).toHaveLength(0);

    harness.owner.onRootSplitClampChanged(720, false);
    harness.owner.onRootSplitClampChanged(720, false);
    expect(harness.warnings).toHaveLength(1);
    expect(harness.warnings[0]?.details.nextAction).toBe('open-default-layout-control');

    harness.owner.onRootSplitClampChanged(null, false);
    harness.owner.onRootSplitClampChanged(720, false);

    expect(harness.warnings).toHaveLength(2);
    expect(harness.warnings[1]?.message).toBe(
      'Your geometry modification no longer fits within the available space.',
    );
  });
});
