/**
 * src/composables/perf/keyboardAutorepeatScenario.ts
 *
 * Deterministic #734 X11-rate ArrowDown stimulus and repeated-sample protocol.
 * The actual dispatch/evidence pass is owned by keyboardAutorepeatPass.ts.
 *
 * License: Public Domain (The Unlicense)
 */
import { nextTick } from 'vue';
import type { BoardState, NodeId } from '../../.../types';
import { computeLayout, filterToExpandedSubtree } from '../../../engine/tree';
import type { PerfScenario } from '../types';
import {
  assertActiveBenchmarkBoard,
  browserEnvironment,
  frame,
  mainlinePath,
  requireInteger,
  requirePositiveFinite,
  resolveCommonOptions,
  settleTwoFrames,
  summarize,
  withFixture,
  type KeyboardTreeScenarioOptions,
} from './keyboardTreeScenarioSupport';
import { runKeyboardPass, type KeyboardSample } from './keyboardAutorepeatPass';
import { readMainlineViewportWitness, visibleTreeSvg } from './treeScreenWitness';

const DEFAULT_INITIAL_DELAY_MS = 195;
const DEFAULT_REPEAT_HZ = 62;

interface TreePresentationMilestone {
  readonly kind: 'fixed-mainline-cursor';
  readonly command: 'nav.goTo';
  readonly targetPathIndex: number;
  readonly pathNodeCount: number;
  readonly commandDispatchMs: number;
  readonly vueFlushMs: number;
  readonly twoFrameSettleMs: number;
  readonly elapsedMs: number;
  readonly viewportWitness: ReturnType<typeof readMainlineViewportWitness>;
}

/**
 * Measure one fixed, browser-independent presentation milestone. This runs
 * outside the timed-autorepeat sample windows: every browser receives the same
 * mainline cursor target, and the witness records the actual rendered rows
 * inside TreeWidget's scrollport.
 */
async function measureTreePresentationMilestone(
  ctx: Parameters<PerfScenario['run']>[0],
  board: BoardState,
  path: ReturnType<typeof mainlinePath>,
): Promise<TreePresentationMilestone> {
  assertActiveBenchmarkBoard(board, 'fixed-cursor presentation setup');
  ctx.nav.home();
  await settleTwoFrames();

  const targetPathIndex = Math.floor((path.length - 1) / 2);
  const targetNodeId = path[targetPathIndex];
  if (!targetNodeId) {
    throw new Error('#734 fixed-cursor presentation target is missing from the mainline.');
  }

  const startedAt = performance.now();
  ctx.nav.goTo(targetNodeId);
  const commandDispatchMs = performance.now() - startedAt;

  const vueFlushStartedAt = performance.now();
  await nextTick();
  const vueFlushMs = performance.now() - vueFlushStartedAt;

  const twoFrameStartedAt = performance.now();
  await frame();
  await frame();
  const twoFrameSettleMs = performance.now() - twoFrameStartedAt;
  const elapsedMs = performance.now() - startedAt;

  assertActiveBenchmarkBoard(board, 'fixed-cursor presentation observation');
  if (board.currentNodeId !== targetNodeId) {
    throw new Error(
      '#734 fixed-cursor presentation reached an unexpected board node: expected path index ' +
      targetPathIndex + '.',
    );
  }

  // TreeWidget reveals only non-mainline edges on the selected cursor path.
  // Reconstruct that exact edge set by NodeId rather than assuming every active
  // variation is the first child or revealing the fixture's entire SGF graph.
  const cursorPathChildren = new Map<NodeId, NodeId>();
  for (let index = 1; index < path.length; index += 1) {
    const parentId = path[index - 1];
    const childId = path[index];
    if (!parentId || !childId) {
      throw new Error('#734 cursor path contains a missing node while deriving the TreeWidget layout.');
    }
    cursorPathChildren.set(parentId, childId);
  }
  const visibleNodes = filterToExpandedSubtree(
    board.nodes,
    (parentId, childId) => cursorPathChildren.get(parentId) === childId,
    board.rootNodeId,
  );
  const layout = computeLayout(visibleNodes, board.rootNodeId);
  const viewportWitness = readMainlineViewportWitness(
    visibleTreeSvg(),
    board,
    layout,
    path,
    targetPathIndex,
  );
  if (viewportWitness.cursorPathIndex !== targetPathIndex) {
    throw new Error(
      '#734 fixed-cursor presentation witness does not identify the target cursor path index.',
    );
  }

  return {
    kind: 'fixed-mainline-cursor',
    command: 'nav.goTo',
    targetPathIndex,
    pathNodeCount: path.length,
    commandDispatchMs,
    vueFlushMs,
    twoFrameSettleMs,
    elapsedMs,
    viewportWitness,
  };
}

function resolveKeyboardOptions(options: KeyboardTreeScenarioOptions) {
  return {
    ...resolveCommonOptions(options),
    keyboardRepeats: options.keyboardRepeats === undefined
      ? undefined
      : requireInteger(options.keyboardRepeats, 'keyboardRepeats', 0),
    keyboardInitialDelayMs: requirePositiveFinite(
      options.keyboardInitialDelayMs ?? DEFAULT_INITIAL_DELAY_MS,
      'keyboardInitialDelayMs',
    ),
    keyboardRepeatHz: requirePositiveFinite(
      options.keyboardRepeatHz ?? DEFAULT_REPEAT_HZ,
      'keyboardRepeatHz',
    ),
  };
}

export function createKeyboardAutorepeatScenario(
  options: KeyboardTreeScenarioOptions = {},
): PerfScenario {
  const cfg = resolveKeyboardOptions(options);
  return {
    name: 'keyboard-autorepeat',
    async run(ctx) {
      await withFixture(ctx, async fixture => {
        const path = mainlinePath(fixture.board);
        const availableMainlineSteps = path.length - 1;
        const repeats = requireInteger(
          cfg.keyboardRepeats ?? Math.max(0, availableMainlineSteps - 1),
          'keyboardRepeats',
          0,
        );
        const warmups: KeyboardSample[] = [];
        for (let index = 0; index < cfg.warmups; index += 1) {
          warmups.push(await runKeyboardPass(
            ctx, fixture.board, availableMainlineSteps, repeats,
            cfg.keyboardInitialDelayMs, cfg.keyboardRepeatHz, -index - 1,
          ));
        }

        const measured: KeyboardSample[] = [];
        for (let index = 0; index < cfg.repetitions; index += 1) {
          let sample: KeyboardSample | undefined;
          await ctx.measure(`sample-${index + 1}`, async () => {
            sample = await runKeyboardPass(
              ctx, fixture.board, availableMainlineSteps, repeats,
              cfg.keyboardInitialDelayMs, cfg.keyboardRepeatHz, index,
            );
          });
          if (!sample) throw new Error('#734 keyboard benchmark sample did not return.');
          measured.push(sample);
        }

        const presentationMilestone = await measureTreePresentationMilestone(
          ctx,
          fixture.board,
          path,
        );
        ctx.mark('tree-presentation-milestone', presentationMilestone);

        const referenceSample = measured[0];
        if (!referenceSample) {
          throw new Error('#734 keyboard benchmark produced no measured samples.');
        }
        const navigationWorkloadEquivalent = measured.every(sample =>
          sample.deliveredKeydownCount === referenceSample.deliveredKeydownCount &&
          sample.claimedKeydownCount === referenceSample.claimedKeydownCount &&
          sample.registryClaimedEventIndices.length === referenceSample.registryClaimedEventIndices.length &&
          sample.registryClaimedEventIndices.every(
            (index, eventIndex) => index === referenceSample.registryClaimedEventIndices[eventIndex],
          ) &&
          sample.browserDefaultPreventedCount === referenceSample.browserDefaultPreventedCount &&
          sample.navigationHandlerInvocationCount === referenceSample.navigationHandlerInvocationCount &&
          sample.cursorTransitionCount === referenceSample.cursorTransitionCount &&
          sample.navigationEventIndices.length === referenceSample.navigationEventIndices.length &&
          sample.navigationEventIndices.every(
            (index, eventIndex) => index === referenceSample.navigationEventIndices[eventIndex],
          ) &&
          sample.resultingCursorPathIndices.length === referenceSample.resultingCursorPathIndices.length &&
          sample.resultingCursorPathIndices.every(
            (index, pathIndex) => index === referenceSample.resultingCursorPathIndices[pathIndex],
          ) &&
          sample.processedCursorIndices.length === referenceSample.processedCursorIndices.length &&
          sample.processedCursorIndices.every(
            (index, eventIndex) => index === referenceSample.processedCursorIndices[eventIndex],
          )
        );
        const summary = {
          scenario: 'keyboard-autorepeat',
          stimulus: {
            kind: 'synthetic-timed-autorepeat',
            source: 'window.KeyboardEvent',
            eventTrust: 'untrusted',
            schedule: 'absolute-deadline',
          },
          environment: browserEnvironment(),
          graphWitness: fixture.graphWitness,
          navigationWorkloadEquivalent,
          presentationMilestone,
          mainlineNodeCount: path.length,
          initialDelayMs: cfg.keyboardInitialDelayMs,
          repeatHz: cfg.keyboardRepeatHz,
          repeatsPerSample: repeats,
          requestedKeydownsPerSample: repeats + 1,
          warmupCount: warmups.length,
          repetitionCount: measured.length,
          measured: measured.map(sample => ({
            ...sample,
            dispatchDurationMs: sample.dispatchDurationMs,
            interArrivalMs: sample.interArrivalMs,
          })),
          aggregate: {
            elapsedMs: summarize(measured.map(sample => sample.elapsedMs)),
            actualNavigationSteps: summarize(measured.map(sample => sample.actualNavigationSteps)),
            navigationHandlerInvocationCount: summarize(
              measured.map(sample => sample.navigationHandlerInvocationCount),
            ),
            coalescingRatio: summarize(measured.map(sample => sample.coalescingRatio)),
            dispatchP50Ms: summarize(measured.map(sample => sample.dispatchDurationMs.median ?? 0)),
            interArrivalP50Ms: summarize(measured.map(sample => sample.interArrivalMs.median ?? 0)),
          },
        };
        ctx.mark('keyboard-summary', summary);
        console.info('[perf:#734] keyboard-autorepeat', summary);
      });
    },
  };
}
