/**
 * frontend/src/engine/ownership-delta.ts
 *
 * Pure ownership-delta algebra and visual transfer functions. Analysis arrays
 * are validated at this boundary; the display adapter consumes only normalized
 * values. Transform, opacity policy, and diverging ramp are separate exports so
 * visual tuning does not alter the ownership arithmetic.
 *
 * License: Public Domain (The Unlicense)
 */

export type OwnershipDeltaFailure =
  | 'board-size-mismatch'
  | 'malformed-current-map'
  | 'malformed-reference-map'
  | 'invalid-current-value'
  | 'invalid-reference-value';

export type OwnershipDeltaResult =
  | { readonly kind: 'available'; readonly values: readonly number[]; readonly supremumNorm: number }
  | { readonly kind: 'unavailable'; readonly reason: OwnershipDeltaFailure };

export interface OwnershipOpacityPolicy {
  readonly deadband: number;
  readonly ceiling: number;
}

/** Delta opacity has its own contract: its ceiling is always exactly one. */
export type OwnershipDeltaOpacityPolicy =
  Omit<OwnershipOpacityPolicy, 'ceiling'> & { readonly ceiling: 1 };

/** Preserve the configured dead-band while refusing the base-ownership ceiling. */
export function ownershipDeltaOpacityPolicy(
  basePolicy: Pick<OwnershipOpacityPolicy, 'deadband'>,
): OwnershipDeltaOpacityPolicy {
  return { deadband: basePolicy.deadband, ceiling: 1 };
}

/** Directional eligibility is independent of opacity magnitude and the colour ramp. */
export type OwnershipDeltaDirectionPolicy =
  | { readonly kind: 'unrestricted' }
  | { readonly kind: 'same-direction-as-current'; readonly currentOwnership: number };

/** Counter-directional or exactly-neutral points are ineligible in conservative mode. */
export function ownershipDeltaDirectionEligible(
  normalizedDelta: number,
  policy: OwnershipDeltaDirectionPolicy,
): boolean {
  if (policy.kind === 'unrestricted') return true;
  return Number.isFinite(normalizedDelta)
    && Number.isFinite(policy.currentOwnership)
    && policy.currentOwnership * normalizedDelta > 0;
}

/**
 * Normalize current-minus-reference ownership from [-2, 2] to [-1, 1].
 * Positive values mean an increase in KataGo's predicted White ownership.
 */
export function ownershipDeltaTransform(current: number, reference: number): number {
  return (current - reference) / 2;
}

/** Pure, checked pointwise subtraction. Inputs are KataGo ownership in [-1, 1]. */
export function calculateOwnershipDelta(
  current: readonly number[],
  reference: readonly number[],
  boardSize: number,
): OwnershipDeltaResult {
  if (!Number.isSafeInteger(boardSize) || boardSize <= 0) {
    return { kind: 'unavailable', reason: 'board-size-mismatch' };
  }
  const expectedLength = boardSize * boardSize;
  if (current.length !== expectedLength) {
    return { kind: 'unavailable', reason: 'malformed-current-map' };
  }
  if (reference.length !== expectedLength) {
    return { kind: 'unavailable', reason: 'malformed-reference-map' };
  }

  const values: number[] = [];
  let supremumNorm = 0;
  for (let index = 0; index < expectedLength; index += 1) {
    const currentValue = current[index];
    const referenceValue = reference[index];
    if (!Number.isFinite(currentValue) || currentValue < -1 || currentValue > 1) {
      return { kind: 'unavailable', reason: 'invalid-current-value' };
    }
    if (!Number.isFinite(referenceValue) || referenceValue < -1 || referenceValue > 1) {
      return { kind: 'unavailable', reason: 'invalid-reference-value' };
    }
    const rawDifference = Math.abs(currentValue - referenceValue);
    supremumNorm = Math.max(supremumNorm, rawDifference);
    values.push(ownershipDeltaTransform(currentValue, referenceValue));
  }
  return { kind: 'available', values, supremumNorm };
}

/**
 * Shared nonlinear/dead-band opacity transfer. Each facet supplies its own
 * ceiling: absolute ownership uses the user-configured ceiling, while delta
 * uses the unit-ceiling policy built by ownershipDeltaOpacityPolicy().
 */
export function ownershipSignalOpacity(
  value: number,
  policy: OwnershipOpacityPolicy,
): number {
  if (!Number.isFinite(value)) return 0;
  const magnitude = Math.tanh(5 * Math.abs(value));
  if (magnitude < policy.deadband) return 0;
  return Math.min(policy.ceiling, magnitude * policy.ceiling);
}

/** Existing absolute ownership ramp: White ownership is white, Black is black. */
export function ownershipAbsoluteStyle(
  value: number,
  policy: OwnershipOpacityPolicy,
): { readonly fill: string; readonly opacity: number } {
  return {
    fill: value > 0 ? '#fff' : '#000',
    opacity: ownershipSignalOpacity(value, policy),
  };
}

/**
 * Replaceable signed delta ramp. Negative = less White / more Black ownership
 * (cyan); positive = more White ownership (magenta). Signal strength is carried
 * by the shared opacity transfer, not by the absolute map's black/white hues.
 *
 * The two anchors are intentionally named here rather than embedded in a
 * component so the visual decision is easy to inspect and replace.
 */
export function ownershipDeltaRamp(normalizedDelta: number): string {
  return normalizedDelta < 0 ? '#32cbe8' : '#e65bc5';
}

export function ownershipDeltaStyle(
  normalizedDelta: number,
  policy: OwnershipDeltaOpacityPolicy,
  directionPolicy: OwnershipDeltaDirectionPolicy,
): { readonly fill: string; readonly opacity: number } {
  return {
    fill: ownershipDeltaRamp(normalizedDelta),
    opacity: ownershipDeltaDirectionEligible(normalizedDelta, directionPolicy)
      ? ownershipSignalOpacity(normalizedDelta, policy)
      : 0,
  };
}

/** Preserve the established high-confidence opposing-stone marker treatment. */
export function ownershipLivenessStyle(
  value: number,
): { readonly fill: string; readonly opacity: number } {
  return { fill: value > 0 ? '#fff' : '#000', opacity: 0.95 };
}
