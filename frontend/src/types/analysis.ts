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
export const OWNERSHIP_SCOPES = ['none', 'last-move', 'reference'] as const;
export type OwnershipScope = typeof OWNERSHIP_SCOPES[number];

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
