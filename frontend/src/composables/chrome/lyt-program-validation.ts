/**
 * src/composables/chrome/lyt-program-validation.ts
 *
 * Frontend boundary for the generated LYT program.
 *
 * The concrete-syntax language is parsed and well-formedness checked by
 * research/lyt/parser.py, loader.py and wellformed.py before
 * emit_layout_tree.py writes these TypeScript values. This module does NOT
 * parse .lyt text or duplicate those language rules. It checks the runtime
 * invariants the Vue realization additionally depends on: unique widget
 * identities and paths, path ancestry, finite geometry, and a valid
 * Exclusive default tab.
 *
 * License: Public Domain (The Unlicense)
 */
import type {
  LytAxis,
  LytDemotion,
  LytNodeData,
  LytProgram,
  LytTrackShape,
} from '../../state/lyt-layout-types';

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
  | 'invalid-exclusive-children'
  | 'duplicate-tab-id'
  | 'invalid-tab'
  | 'invalid-default-tab'
  | 'missing-required-widget'
  | 'wrong-required-widget-kind'
  | 'missing-required-track'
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

function addIssue(
  issues: LytProgramIssue[],
  code: LytProgramIssueCode,
  at: string,
  message: string,
): void {
  issues.push({ code, at, message });
}

function isAxis(value: LytAxis): boolean {
  return value === 'h' || value === 'v';
}

function isNonEmptyIdentifier(value: string): boolean {
  return value.length > 0 && value.trim() === value && !/\s/.test(value);
}

function isFiniteNonNegative(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

function validateGap(
  value: number,
  at: string,
  issues: LytProgramIssue[],
): void {
  if (!isFiniteNonNegative(value)) {
    addIssue(issues, 'invalid-gap', at, 'Gap must be a finite, non-negative number.');
  }
}

function validateDemotion(
  demotion: LytDemotion | null,
  at: string,
  issues: LytProgramIssue[],
): void {
  if (demotion === null) return;

  if (!isAxis(demotion.axis) || !isFiniteNonNegative(demotion.belowPx)) {
    addIssue(
      issues,
      'invalid-demotion',
      at,
      'Demotion requires an h/v axis and a finite, non-negative threshold.',
    );
  }
}

function validateTrack(
  track: LytTrackShape,
  at: string,
  issues: LytProgramIssue[],
): void {
  let valid = false;

  switch (track.kind) {
    case 'fixed':
      valid = isFiniteNonNegative(track.px);
      break;
    case 'elastic':
      valid =
        isFiniteNonNegative(track.minPx) &&
        Number.isFinite(track.frWeight) &&
        track.frWeight > 0;
      break;
    case 'elastic-capped':
      valid =
        isFiniteNonNegative(track.minPx) &&
        isFiniteNonNegative(track.maxPx) &&
        track.maxPx >= track.minPx;
      break;
    case 'board-priority-clamp':
      valid =
        isFiniteNonNegative(track.minPx) &&
        isFiniteNonNegative(track.maxPx) &&
        track.maxPx >= track.minPx &&
        (track.naturalBoardCrossUnit === 'vh' || track.naturalBoardCrossUnit === 'vw') &&
        isFiniteNonNegative(track.fixedSiblingSumPx) &&
        isFiniteNonNegative(track.parentGapPx);
      break;
    case 'board-priority-self-clamp':
      valid =
        (track.naturalCrossUnit === 'vh' || track.naturalCrossUnit === 'vw') &&
        isFiniteNonNegative(track.fixedSiblingSumPx);
      break;
    default: {
      const exhaustive: never = track;
      return exhaustive;
    }
  }

  if (!valid) {
    addIssue(
      issues,
      'invalid-track',
      at,
      'Track geometry contains a non-finite, negative, or contradictory bound.',
    );
  }
}

function registerPath(
  path: string,
  parentPath: string,
  firstPathByPath: Map<string, string>,
  issues: LytProgramIssue[],
): void {
  const parentPrefix = parentPath === '' ? '' : parentPath + '.';
  const finalSegment = path.startsWith(parentPrefix) ? path.slice(parentPrefix.length) : '';
  const isDirectChild =
    finalSegment.length > 0 &&
    !finalSegment.includes('.') &&
    /^(0|[1-9]\d*)$/.test(finalSegment) &&
    Number.isSafeInteger(Number(finalSegment));

  if (!isDirectChild) {
    addIssue(
      issues,
      'invalid-path',
      path,
      'Child path must be one canonical non-negative integer segment below its parent path.',
    );
    return;
  }

  const firstPath = firstPathByPath.get(path);
  if (firstPath !== undefined) {
    addIssue(
      issues,
      'duplicate-path',
      path,
      'Path is already occupied by the node at ' + firstPath + '.',
    );
    return;
  }
  firstPathByPath.set(path, path);
}

function registerWidgetId(
  widgetId: string,
  path: string,
  firstPathByWidgetId: Map<string, string>,
  issues: LytProgramIssue[],
): void {
  if (!isNonEmptyIdentifier(widgetId)) {
    addIssue(
      issues,
      'invalid-widget-id',
      path,
      'Widget identity must be a non-empty identifier without whitespace.',
    );
    return;
  }

  const firstPath = firstPathByWidgetId.get(widgetId);
  if (firstPath !== undefined) {
    addIssue(
      issues,
      'duplicate-widget-id',
      path,
      'Widget identity ' + JSON.stringify(widgetId) + ' is already used at ' + firstPath + '.',
    );
    return;
  }
  firstPathByWidgetId.set(widgetId, path);
}

function validateNode(
  node: LytNodeData,
  path: string,
  firstPathByPath: Map<string, string>,
  firstPathByWidgetId: Map<string, string>,
  issues: LytProgramIssue[],
): void {
  switch (node.kind) {
    case 'leaf':
      registerWidgetId(node.widget, path, firstPathByWidgetId, issues);
      if (!isAxis(node.orientation)) {
        addIssue(
          issues,
          'invalid-orientation',
          path,
          'Leaf orientation must be one of the declared h/v axes.',
        );
      }
      if (
        node.aspect !== null &&
        (!Number.isFinite(node.aspect) || node.aspect <= 0)
      ) {
        addIssue(
          issues,
          'invalid-aspect',
          path,
          'Aspect ratio must be a finite, positive number when present.',
        );
      }
      validateDemotion(node.demote, path, issues);
      return;

    case 'blackbox':
      registerWidgetId(node.widget, path, firstPathByWidgetId, issues);
      validateDemotion(node.demote, path, issues);
      return;

    case 'split':
      if (!isAxis(node.axis)) {
        addIssue(issues, 'invalid-axis', path, 'Split axis must be h or v.');
      }
      validateGap(node.gapPx, path, issues);
      if (node.children.length === 0) {
        addIssue(issues, 'invalid-path', path, 'A Split node must contain at least one child.');
      }
      for (const child of node.children) {
        registerPath(child.path, path, firstPathByPath, issues);
        validateTrack(child.track, child.path, issues);
        validateNode(
          child.node,
          child.path,
          firstPathByPath,
          firstPathByWidgetId,
          issues,
        );
      }
      return;

    case 'exclusive': {
      registerWidgetId(node.widget, path, firstPathByWidgetId, issues);
      validateDemotion(node.demote, path, issues);

      if (node.children.length === 0) {
        addIssue(
          issues,
          'invalid-exclusive-children',
          path,
          'An Exclusive node must contain at least one tab child.',
        );
        return;
      }

      const tabIds = new Set<string>();
      for (const child of node.children) {
        registerPath(child.path, path, firstPathByPath, issues);
        if (!isNonEmptyIdentifier(child.tabId) || !isNonEmptyIdentifier(child.tabLabelKey)) {
          addIssue(
            issues,
            'invalid-tab',
            child.path,
            'Exclusive tab identity and label key must both be non-empty identifiers.',
          );
        }
        if (tabIds.has(child.tabId)) {
          addIssue(
            issues,
            'duplicate-tab-id',
            child.path,
            'Exclusive tab id ' + JSON.stringify(child.tabId) + ' is duplicated.',
          );
        }
        tabIds.add(child.tabId);
        validateNode(
          child.node,
          child.path,
          firstPathByPath,
          firstPathByWidgetId,
          issues,
        );
      }

      if (!tabIds.has(node.defaultTabId)) {
        addIssue(
          issues,
          'invalid-default-tab',
          path,
          'Default tab ' + JSON.stringify(node.defaultTabId) + ' does not name a child tab.',
        );
      }
      return;
    }

    default: {
      const exhaustive: never = node;
      return exhaustive;
    }
  }
}

/**
 * Validates the emitted TypeScript candidate and mints the opaque validated
 * stage. Path segments may be non-contiguous: the emitter deliberately keeps
 * source indices when children are pruned/promoted, so contiguity is NOT a
 * valid invariant. An identity or path collision is refused because the
 * runtime's widget-keyed and path-keyed projections cannot represent it.
 */
export function validateLytProgram(
  candidate: LytProgramCandidate,
): LytProgramValidationResult {
  const issues: LytProgramIssue[] = [];

  if (!isNonEmptyIdentifier(candidate.classId)) {
    addIssue(
      issues,
      'invalid-class-id',
      'classId',
      'Program class id must be a non-empty identifier.',
    );
  }

  const firstPathByPath = new Map<string, string>();
  const firstPathByWidgetId = new Map<string, string>();
  validateGap(candidate.root.gapPx, 'root', issues);

  for (const child of candidate.root.children) {
    registerPath(child.path, '', firstPathByPath, issues);
    validateTrack(child.track, child.path, issues);
    validateNode(
      child.node,
      child.path,
      firstPathByPath,
      firstPathByWidgetId,
      issues,
    );
  }

  if (issues.length > 0) {
    return { kind: 'failure', error: Object.freeze(issues) };
  }

  // The private symbol is minted only after every runtime invariant above
  // has been checked; downstream functions accept this opaque type rather
  // than the ordinary generated LytProgram candidate.
  const validatedProgram: ValidatedLytProgram = Object.freeze({
    program: candidate,
    [VALIDATED_LYT_PROGRAM]: true,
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
