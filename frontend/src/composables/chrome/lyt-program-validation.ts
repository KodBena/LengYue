/**
 * src/composables/chrome/lyt-program-validation.ts
 *
 * Opaque validated stage for the generated LYT runtime program.
 * The Python research pipeline remains the sole .lyt parser and language
 * well-formedness authority; this boundary checks frontend runtime invariants.
 *
 * License: Public Domain (The Unlicense)
 */
import type { LytProgram } from '../../state/lyt-layout-types';
import { collectLytProgramIssues } from './lyt-program-validation-walk';

export type LytProgramCandidate = LytProgram;

const VALIDATED_LYT_PROGRAM: unique symbol = Symbol('ValidatedLytProgram');

export interface ValidatedLytProgram {
  readonly program: LytProgramCandidate;
  readonly [VALIDATED_LYT_PROGRAM]: true;
}

export type LytResult<T, E> =
  | { readonly kind: 'success'; readonly value: T }
  | { readonly kind: 'failure'; readonly error: E };

export type LytProgramIssueCode =
  | 'invalid-class-id'
  | 'invalid-widget-id'
  | 'duplicate-widget-id'
  | 'invalid-path'
  | 'duplicate-path'
  | 'invalid-axis'
  | 'invalid-gap'
  | 'invalid-track'
  | 'invalid-aspect'
  | 'invalid-orientation'
  | 'invalid-demotion'
  | 'invalid-presence'
  | 'invalid-node'
  | 'invalid-root'
  | 'invalid-split-children'
  | 'invalid-exclusive-children'
  | 'duplicate-tab-id'
  | 'invalid-tab'
  | 'invalid-default-tab'
  | 'missing-required-widget'
  | 'wrong-required-widget-kind'
  | 'missing-required-track'
  | 'missing-required-presence'
  | 'dom-path-collision';

export interface LytProgramIssue {
  readonly code: LytProgramIssueCode;
  readonly at: string;
  readonly message: string;
}

export type LytProgramValidationResult = LytResult<
  ValidatedLytProgram,
  readonly LytProgramIssue[]
>;

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

function immutableSnapshot(candidate: LytProgramCandidate): LytProgramCandidate {
  // The generated candidate is plain compiler data. structuredClone keeps
  // this boundary pure with respect to the caller; deepFreeze makes later
  // mutation of the validated stage impossible at runtime.
  return deepFreeze(structuredClone(candidate));
}

export function validateLytProgram(candidate: LytProgramCandidate): LytProgramValidationResult {
  const issues = collectLytProgramIssues(candidate);
  if (issues.length > 0) {
    return {
      kind: 'failure',
      error: Object.freeze(issues.map((issue) => Object.freeze(issue))),
    };
  }

  const validatedProgram: ValidatedLytProgram = Object.freeze({
    program: immutableSnapshot(candidate),
    [VALIDATED_LYT_PROGRAM]: true as const,
  });
  return { kind: 'success', value: validatedProgram };
}

/** Runtime error at the App boundary; preserves the structured issues. */
export class LytProgramContractError extends Error {
  readonly issues: readonly LytProgramIssue[];

  constructor(issues: readonly LytProgramIssue[]) {
    super(
      'Invalid LYT program:\n' +
        issues.map((issue) => issue.at + ': ' + issue.message).join('\n'),
    );
    this.name = 'LytProgramContractError';
    this.issues = issues;
  }
}
