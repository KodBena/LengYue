/**
 * src/composables/chrome/lyt-program-validation-rules.ts
 *
 * Local semantic rules for the emitted LYT runtime representation.
 * The Python compiler owns the concrete syntax and language laws.
 *
 * License: Public Domain (The Unlicense)
 */
import type { LytAxis, LytDemotion, LytTrackShape } from '../../state/lyt-layout-types';
import type { LytProgramIssue, LytProgramIssueCode } from './lyt-program-validation';

export function addIssue(issues: LytProgramIssue[], code: LytProgramIssueCode, at: string, message: string): void {
  issues.push({ code, at, message });
}

export function isAxis(value: LytAxis): boolean {
  return value === 'h' || value === 'v';
}

export function isIdentifier(value: string): boolean {
  return value.length > 0 && value.trim() === value && !/\s/.test(value);
}

export function isFiniteNonNegative(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

export function validateGap(value: number, at: string, issues: LytProgramIssue[]): void {
  if (!isFiniteNonNegative(value)) {
    addIssue(issues, 'invalid-gap', at, 'Gap must be a finite, non-negative number.');
  }
}

export function validateDemotion(demotion: LytDemotion | null, at: string, issues: LytProgramIssue[]): void {
  if (demotion !== null && (!isAxis(demotion.axis) || !isFiniteNonNegative(demotion.belowPx))) {
    addIssue(issues, 'invalid-demotion', at, 'Demotion requires an h/v axis and a finite, non-negative threshold.');
  }
}

export function validateTrack(track: LytTrackShape, at: string, issues: LytProgramIssue[]): void {
  let valid: boolean;
  switch (track.kind) {
    case 'fixed':
      valid = isFiniteNonNegative(track.px);
      break;
    case 'elastic':
      valid = isFiniteNonNegative(track.minPx) && Number.isFinite(track.frWeight) && track.frWeight > 0;
      break;
    case 'elastic-capped':
      valid = isFiniteNonNegative(track.minPx) && isFiniteNonNegative(track.maxPx) && track.maxPx >= track.minPx;
      break;
    case 'board-priority-clamp':
      valid = isFiniteNonNegative(track.minPx) &&
        isFiniteNonNegative(track.maxPx) &&
        track.maxPx >= track.minPx &&
        (track.naturalBoardCrossUnit === 'vh' || track.naturalBoardCrossUnit === 'vw') &&
        isFiniteNonNegative(track.fixedSiblingSumPx) &&
        isFiniteNonNegative(track.parentGapPx);
      break;
    case 'board-priority-self-clamp':
      valid = (track.naturalCrossUnit === 'vh' || track.naturalCrossUnit === 'vw') &&
        isFiniteNonNegative(track.fixedSiblingSumPx);
      break;
    default: {
      const unhandledTrack: never = track;
      addIssue(issues, 'invalid-track', at, 'Unsupported track shape: ' + JSON.stringify(unhandledTrack));
      return;
    }
  }

  if (!valid) {
    addIssue(issues, 'invalid-track', at, 'Track geometry contains a non-finite, negative, or contradictory bound.');
  }
}

export function registerChildPath(
  path: string,
  parentPath: string,
  firstPathByPath: Map<string, string>,
  issues: LytProgramIssue[],
): void {
  const parentPrefix = parentPath === '' ? '' : parentPath + '.';
  const suffix = path.startsWith(parentPrefix) ? path.slice(parentPrefix.length) : '';
  const isDirectChild = suffix.length > 0 &&
    !suffix.includes('.') &&
    /^(0|[1-9]\d*)$/.test(suffix) &&
    Number.isSafeInteger(Number(suffix));

  if (!isDirectChild) {
    addIssue(
      issues,
      'invalid-path',
      path,
      'Child path must be one canonical non-negative integer segment below its parent path.',
    );
    return;
  }
  if (firstPathByPath.has(path)) {
    addIssue(issues, 'duplicate-path', path, 'Path is already occupied.');
    return;
  }
  firstPathByPath.set(path, path);
}

export function registerWidget(
  widgetId: string,
  path: string,
  firstPathByWidgetId: Map<string, string>,
  issues: LytProgramIssue[],
): void {
  if (!isIdentifier(widgetId)) {
    addIssue(issues, 'invalid-widget-id', path, 'Widget identity must be a non-empty identifier without whitespace.');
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
