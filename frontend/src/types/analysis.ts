/**
 * frontend/src/types/analysis.ts
 *
 * Typed analysis-result values shared by trajectory metrics and their
 * presentation adapters. Absence reasons are first-class values rather
 * than numeric sentinels (ADR-0012 P11).
 *
 * License: Public Domain (The Unlicense).
 */

/** Which ownership-map facet is active; comparison facets replace the absolute map. */
export const OWNERSHIP_SCOPES = ['none', 'last-move', 'reference', 'smart'] as const;
export type OwnershipScope = typeof OWNERSHIP_SCOPES[number];

/** Raw ownership-difference domain used by Smart mode and its scalar knob. */
export const OWNERSHIP_DELTA_THRESHOLD_RANGE = [0, 2] as const;

/** Five percentage points in normalized ownership, expressed before /2. */
export const DEFAULT_OWNERSHIP_DELTA_THRESHOLD = 0.1;

/** Supported calibration range for the shared ownership-opacity response gain. */
export const OWNERSHIP_SIGNAL_OPACITY_GAIN_RANGE = [0, 10] as const;

/** Preserves the existing tanh(5 × |value|) response until retuned. */
export const DEFAULT_OWNERSHIP_SIGNAL_OPACITY_GAIN = 5;

export type StabilityMetricUnavailableReason =
  | 'window-not-open'
  | 'no-anchor-value-at-v-term'
  | 'no-value-at-v-max'
  | 'no-known-values-in-window';

export type StabilityAnchorUnavailableReason =
  | 'no-analysis-packets'
  | 'window-not-open'
  | 'no-anchor-value-at-v-term'
  | 'no-value-at-v-max';

export type StabilityMetricAnchor =
  | { kind: 'at'; visits: number }
  | { kind: 'not-applicable' }
  | { kind: 'unavailable'; reason: StabilityAnchorUnavailableReason };

export type StabilityMetricResult =
  | { kind: 'defined'; value: number; isStable: boolean; anchor: StabilityMetricAnchor; nChanges: number }
  | { kind: 'unavailable'; reason: StabilityMetricUnavailableReason; isStable: false; anchor: StabilityMetricAnchor; nChanges: number };

export type StabilityPointAbsenceReason = 'no-analysis-packets' | StabilityMetricUnavailableReason;

export type StabilityFraction =
  | { kind: 'defined'; value: number }
  | { kind: 'unavailable'; reason: StabilityPointAbsenceReason };
