/**
 * src/composables/perf/keyboardAutorepeatScenario.ts
 *
 * Deterministic #734 X11-rate ArrowDown stimulus and repeated-sample protocol.
 * The actual dispatch/evidence pass is owned by keyboardAutorepeatPass.ts.
 *
 * License: Public Domain (The Unlicense)
 */
import type { PerfScenario } from './types';
import {
  browserEnvironment,
  mainlinePath,
  requireInteger,
  requirePositiveFinite,
  resolveCommonOptions,
  summarize,
  withFixture,
  type KeyboardTreeScenarioOptions,
} from './keyboardTreeScenarioSupport';
import { runKeyboardPass, type KeyboardSample } from './keyboardAutorepeatPass';

const DEFAULT_INITIAL_DELAY_MS = 195;
const DEFAULT_REPEAT_HZ = 62;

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
