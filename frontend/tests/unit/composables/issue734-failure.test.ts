/**
 * tests/unit/composables/issue734-failure.test.ts
 *
 * Contract tests for the closed #734 capture-failure representation.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import {
  createIssue734Failure,
  Issue734ScenarioError,
  parseIssue734FailurePayload,
  serializeIssue734ScenarioFailure,
} from '../../../src/composables/perf/issue-734/issue734Failure';

describe('Issue-734 failure contract', () => {
  it("preserves a workload invariant's typed witness", () => {
    const witness = {
      deliveredKeydownCount: 5,
      claimedKeydownCount: 5,
      navigationHandlerInvocationCount: 4,
      cursorTransitionCount: 3,
      processedCursorIndices: [1, 2, 3],
    };
    const error = new Issue734ScenarioError(
      'keyboard-autorepeat',
      'handler and cursor witness disagree',
      witness,
    );

    expect(serializeIssue734ScenarioFailure('keyboard-autorepeat', error)).toEqual({
      schemaVersion: 1,
      scenario: 'keyboard-autorepeat',
      kind: 'workload-invariant',
      message: 'handler and cursor witness disagree',
      errorName: 'Issue734ScenarioError',
      witness,
    });
  });

  it('does not silently reinterpret an unknown thrown value as success', () => {
    expect(serializeIssue734ScenarioFailure('tree-expand-collapse', 'unexpected rejection'))
      .toEqual({
        schemaVersion: 1,
        scenario: 'tree-expand-collapse',
        kind: 'scenario-execution',
        message: 'unexpected rejection',
        errorName: 'NonErrorThrown',
        witness: null,
      });
  });

  it('keeps capture-stage failures in the same schema with an explicit kind', () => {
    expect(createIssue734Failure(
      'tree-expand-collapse',
      'profile-export',
      'Gecko did not produce the requested local profile file.',
      'ProfileExportError',
    )).toEqual({
      schemaVersion: 1,
      scenario: 'tree-expand-collapse',
      kind: 'profile-export',
      message: 'Gecko did not produce the requested local profile file.',
      errorName: 'ProfileExportError',
      witness: null,
    });
  });

  it('decodes only complete same-scenario failure payloads', () => {
    const payload = createIssue734Failure(
      'keyboard-autorepeat',
      'workload-invariant',
      'cursor and handler counts differ',
      'Issue734ScenarioError',
      { deliveredKeydownCount: 5, navigationHandlerInvocationCount: 4 },
    );
    expect(parseIssue734FailurePayload(payload, 'keyboard-autorepeat')).toEqual(payload);
    expect(parseIssue734FailurePayload(payload, 'tree-expand-collapse')).toBeNull();
    expect(parseIssue734FailurePayload({ ...payload, witness: [] }, 'keyboard-autorepeat')).toBeNull();
    expect(parseIssue734FailurePayload({ ...payload, kind: 'unknown' }, 'keyboard-autorepeat')).toBeNull();
    expect(parseIssue734FailurePayload(null, 'keyboard-autorepeat')).toBeNull();
  });

  it('refuses a mismatch between an invariant error and the requested scenario', () => {
    const error = new Issue734ScenarioError(
      'keyboard-autorepeat',
      'wrong scenario',
      {},
    );
    expect(() => serializeIssue734ScenarioFailure('tree-expand-collapse', error))
      .toThrow('belongs to "keyboard-autorepeat"');
  });
});
