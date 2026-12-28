/**
 * src/composables/perf/keyboardAutorepeatPass.ts
 *
 * One keyboard autorepeat pass through the production keybinding registry.
 * Owns delivered/claimed/invoked/cursor evidence and observer lifetime.
 *
 * License: Public Domain (The Unlicense)
 */
import { watch } from 'vue';
import { getPath } from '../../../engine/navigator';
import { ACTIONS } from '../../keybindings-catalog';
import { observeKeybindingDispatch } from './keybinding-dispatch-observation';
import type { BoardState } from '../../.../types';
import type { ScenarioContext } from '../types';
import { Issue734ScenarioError } from './issue734Failure';
import {
  assertActiveBenchmarkBoard,
  frame,
  mainlinePath,
  settleTwoFrames,
  summarize,
  waitUntil,
  type NumericSummary,
} from './keyboardTreeScenarioSupport';

export interface KeyboardSample {
  readonly elapsedMs: number;
  readonly deliveredKeydownCount: number;
  readonly claimedKeydownCount: number;
  readonly registryClaimedEventIndices: readonly number[];
  readonly browserDefaultPreventedCount: number;
  readonly navigationHandlerInvocationCount: number;
  readonly cursorTransitionCount: number;
  readonly coalescedKeydownCount: number;
  readonly coalescingRatio: number;
  readonly navigationEventIndices: readonly number[];
  readonly availableMainlineSteps: number;
  readonly actualNavigationSteps: number;
  readonly finalCursorIndex: number;
  readonly resultingCursorPathIndices: readonly number[];
  readonly processedCursorIndices: readonly (number | null)[];
  readonly dispatchToCursorUpdateMs: NumericSummary;
  readonly handlerToCursorUpdateMs: NumericSummary;
  readonly dispatchDurationMs: NumericSummary;
  readonly interArrivalMs: NumericSummary;
  readonly scheduleLatenessMs: NumericSummary;
  readonly initialDelayObservedMs: number | null;
}

export async function runKeyboardPass(
  ctx: ScenarioContext,
  board: BoardState,
  availableMainlineSteps: number,
  repeats: number,
  initialDelayMs: number,
  repeatHz: number,
  sampleIndex: number,
): Promise<KeyboardSample> {
  assertActiveBenchmarkBoard(board, 'keyboard setup');
  ctx.nav.home();
  await settleTwoFrames();

  const path = mainlinePath(board);
  const initialCursorIndex = path.indexOf(board.currentNodeId);
  if (initialCursorIndex !== 0) {
    throw new Error(
      `#734 keyboard workload expected root cursor before input; found path index ${initialCursorIndex}.`,
    );
  }

  const timestamps: number[] = [];
  const dispatchDurations: number[] = [];
  const scheduleLateness: number[] = [];
  const dispatchToCursorUpdates: number[] = [];
  const handlerToCursorUpdates: number[] = [];
  const navigationCursorIndices: Array<number | null> = [];
  const navigationEventIndices: number[] = [];
  const registryClaimedEventIndices: number[] = [];
  const eventDispatchStartedAt = new WeakMap<KeyboardEvent, {
    readonly eventIndex: number;
    readonly dispatchStartedAt: number;
  }>();
  const startedAt = performance.now();
  const intervalMs = 1000 / repeatHz;
  let browserDefaultPreventedCount = 0;
  let navigationHandlerInvocationCount = 0;
  let latestNavigationInvocation: {
    readonly eventIndex: number;
    readonly dispatchStartedAt: number;
    readonly invokedAt: number;
  } | null = null;

  const stopDispatchObservation = observeKeybindingDispatch({
    onEventClaim(claim) {
      if (
        claim.actionId !== ACTIONS.navNext ||
        claim.key !== 'ArrowDown' ||
        claim.sourceEvent.isTrusted
      ) return;
      const source = eventDispatchStartedAt.get(claim.sourceEvent);
      const eventIndex = source?.eventIndex ?? -1;
      registryClaimedEventIndices.push(eventIndex);
      ctx.mark('keyboard-keydown-claimed', { sampleIndex, eventIndex, repeat: claim.repeat });
    },
    onHandlerInvocation(invocation) {
      if (
        invocation.actionId !== ACTIONS.navNext ||
        invocation.key !== 'ArrowDown' ||
        invocation.sourceEvent.isTrusted
      ) return;
      const source = eventDispatchStartedAt.get(invocation.sourceEvent);
      navigationHandlerInvocationCount += 1;
      const eventIndex = source?.eventIndex ?? -1;
      navigationEventIndices.push(eventIndex);
      latestNavigationInvocation = {
        eventIndex,
        dispatchStartedAt: source?.dispatchStartedAt ?? performance.now(),
        invokedAt: performance.now(),
      };
      ctx.mark('keyboard-navigation-command-invoked', {
        sampleIndex,
        eventIndex,
        repeat: invocation.repeat,
        dispatchMode: invocation.dispatchMode,
        invocationIndex: navigationHandlerInvocationCount - 1,
      });
    },
  });

  const stopNavigationObserver = watch(
    () => board.currentNodeId,
    currentNodeId => {
      const updatedAt = performance.now();
      const cursorIndex = path.indexOf(currentNodeId);
      const invocation = latestNavigationInvocation;
      navigationCursorIndices.push(cursorIndex < 0 ? null : cursorIndex);
      if (invocation !== null) {
        dispatchToCursorUpdates.push(updatedAt - invocation.dispatchStartedAt);
        handlerToCursorUpdates.push(updatedAt - invocation.invokedAt);
      }
      ctx.mark('keyboard-navigation-processed', {
        sampleIndex,
        eventIndex: invocation?.eventIndex ?? null,
        cursorIndex: cursorIndex < 0 ? null : cursorIndex,
        dispatchToCursorUpdateMs: invocation === null ? null : updatedAt - invocation.dispatchStartedAt,
        handlerToCursorUpdateMs: invocation === null ? null : updatedAt - invocation.invokedAt,
        processedAtMs: updatedAt - startedAt,
      });
    },
    { flush: 'sync' },
  );

  try {
    for (let eventIndex = 0; eventIndex <= repeats; eventIndex += 1) {
      const scheduledAt = eventIndex === 0
        ? startedAt
        : startedAt + initialDelayMs + (eventIndex - 1) * intervalMs;
      await waitUntil(scheduledAt);
      assertActiveBenchmarkBoard(board, `keyboard event ${eventIndex}`);
      const dispatchStartedAt = performance.now();
      scheduleLateness.push(dispatchStartedAt - scheduledAt);
      const event = new KeyboardEvent('keydown', {
        key: 'ArrowDown',
        bubbles: true,
        cancelable: true,
        repeat: eventIndex > 0,
      });
      eventDispatchStartedAt.set(event, { eventIndex, dispatchStartedAt });
      window.dispatchEvent(event);
      const dispatchedAt = performance.now();
      const dispatchDurationMs = dispatchedAt - dispatchStartedAt;
      if (event.defaultPrevented) browserDefaultPreventedCount += 1;
      timestamps.push(dispatchedAt);
      dispatchDurations.push(dispatchDurationMs);
      ctx.mark('keyboard-input', {
        sampleIndex,
        eventIndex,
        repeat: eventIndex > 0,
        scheduledAtMs: scheduledAt - startedAt,
        dispatchStartedAtMs: dispatchStartedAt - startedAt,
        dispatchedAtMs: dispatchedAt - startedAt,
        scheduleLatenessMs: dispatchStartedAt - scheduledAt,
        dispatchDurationMs,
        browserDefaultPrevented: event.defaultPrevented,
      });
    }
  } finally {
    try {
      window.dispatchEvent(new KeyboardEvent('keyup', {
        key: 'ArrowDown',
        bubbles: true,
        cancelable: true,
      }));
      await frame();
      await frame();
    } finally {
      try {
        stopNavigationObserver();
      } finally {
        stopDispatchObservation();
      }
    }
  }

  const finalCursorIndex = path.indexOf(board.currentNodeId);
  if (finalCursorIndex < 0) {
    throw new Error('#734 keyboard dispatch moved the cursor outside the active mainline.');
  }
  const resultingCursorPathIndices = getPath(board.nodes, board.currentNodeId)
    .map(nodeId => path.indexOf(nodeId));
  const cursorPathIsPrefix =
    !resultingCursorPathIndices.some(index => index < 0) &&
    resultingCursorPathIndices.length === finalCursorIndex + 1 &&
    resultingCursorPathIndices.every((index, pathIndex) => index === pathIndex);
  const cursorTransitionsMatchFinalPath =
    navigationCursorIndices.length === finalCursorIndex - initialCursorIndex &&
    navigationCursorIndices.every((cursorIndex, index) => cursorIndex === index + 1);
  const registryClaimEventIndicesAreValid =
    registryClaimedEventIndices.length === timestamps.length &&
    registryClaimedEventIndices.every((eventIndex, index) =>
      eventIndex >= 0 &&
      eventIndex < timestamps.length &&
      (index === 0 || eventIndex > (registryClaimedEventIndices[index - 1] ?? -1)),
    );
  const invocationEventIndicesAreValid =
    navigationEventIndices.length === navigationHandlerInvocationCount &&
    navigationEventIndices.every((eventIndex, index) =>
      registryClaimedEventIndices.includes(eventIndex) &&
      (index === 0 || eventIndex > (navigationEventIndices[index - 1] ?? -1)),
    );
  const cursorTransitionsMatchInvocations =
    navigationCursorIndices.length === navigationHandlerInvocationCount;
  const browserDefaultPreventionMatchesRegistryClaims =
    browserDefaultPreventedCount === registryClaimedEventIndices.length;
  const invocationCountDoesNotExceedClaims =
    navigationHandlerInvocationCount <= registryClaimedEventIndices.length;
  const claimedKeydownCount = registryClaimedEventIndices.length;
  const coalescedKeydownCount = claimedKeydownCount - navigationHandlerInvocationCount;
  const coalescingRatio = claimedKeydownCount === 0
    ? 0
    : coalescedKeydownCount / claimedKeydownCount;

  const witness = {
    sampleIndex,
    initialCursorIndex,
    deliveredKeydownCount: timestamps.length,
    claimedKeydownCount,
    registryClaimedEventIndices,
    browserDefaultPreventedCount,
    unclaimedKeydownCount: timestamps.length - claimedKeydownCount,
    navigationHandlerInvocationCount,
    navigationEventIndices,
    cursorTransitionCount: navigationCursorIndices.length,
    processedCursorIndices: navigationCursorIndices,
    finalCursorIndex,
    actualNavigationSteps: finalCursorIndex - initialCursorIndex,
    resultingCursorPathIndices,
    cursorPathIsPrefix,
    cursorTransitionsMatchFinalPath,
    cursorTransitionsMatchInvocations,
    registryClaimEventIndicesAreValid,
    browserDefaultPreventionMatchesRegistryClaims,
    invocationEventIndicesAreValid,
    invocationCountDoesNotExceedClaims,
    coalescedKeydownCount,
    coalescingRatio,
  };
  const violations = [
    !registryClaimEventIndicesAreValid ? 'registry did not claim each delivered keydown exactly once' : null,
    !browserDefaultPreventionMatchesRegistryClaims ? 'browser default-prevention state disagrees with registry claims' : null,
    !invocationEventIndicesAreValid ? 'handler invocation did not map to a strictly ordered registry-claimed keydown' : null,
    !invocationCountDoesNotExceedClaims ? 'handler invocations exceeded claimed keydowns' : null,
    !cursorPathIsPrefix ? 'resulting cursor path is not a mainline prefix' : null,
    !cursorTransitionsMatchFinalPath ? 'observed cursor transitions do not match the resulting cursor path' : null,
    !cursorTransitionsMatchInvocations ? 'handler invocations and cursor transitions disagree' : null,
  ].filter((violation): violation is string => violation !== null);
  if (violations.length > 0) {
    throw new Issue734ScenarioError(
      'keyboard-autorepeat',
      `#734 keyboard workload witness invalid: ${violations.join('; ')}.`,
      witness,
    );
  }

  const intervals = timestamps.slice(1).map((timestamp, index) =>
    timestamp - (timestamps[index] ?? timestamp),
  );
  const initialDelayObservedMs = intervals[0] ?? null;

  return {
    elapsedMs: performance.now() - startedAt,
    deliveredKeydownCount: timestamps.length,
    claimedKeydownCount,
    registryClaimedEventIndices,
    browserDefaultPreventedCount,
    navigationHandlerInvocationCount,
    cursorTransitionCount: navigationCursorIndices.length,
    coalescedKeydownCount,
    coalescingRatio,
    navigationEventIndices,
    availableMainlineSteps,
    actualNavigationSteps: finalCursorIndex - initialCursorIndex,
    finalCursorIndex,
    resultingCursorPathIndices,
    processedCursorIndices: navigationCursorIndices,
    dispatchToCursorUpdateMs: summarize(dispatchToCursorUpdates),
    handlerToCursorUpdateMs: summarize(handlerToCursorUpdates),
    dispatchDurationMs: summarize(dispatchDurations),
    interArrivalMs: summarize(intervals),
    scheduleLatenessMs: summarize(scheduleLateness),
    initialDelayObservedMs,
  };
}
