import { describe, expect, it } from 'vitest';
import {
  projectContinuousOwnershipFacet,
  projectCurrentOwnershipMarkers,
} from '../../../src/composables/board/ownership-display-projection';
import type { OwnershipProjection } from '../../../src/composables/board/useOwnershipProjection';

const currentCells = [
  { x: 3, y: 4, value: 0.6 },
  { x: 5, y: 6, value: -0.7 },
] as const;

const absoluteProjection: OwnershipProjection = {
  currentOwnership: { kind: 'available', cells: currentCells },
  continuousFacet: { kind: 'absolute', cells: currentCells },
};
const deltaCells = [
  { x: 3, y: 4, value: -0.4, currentOwnership: 0.6 },
  { x: 5, y: 6, value: 0.3, currentOwnership: -0.7 },
] as const;
const deltaProjection: OwnershipProjection = {
  currentOwnership: { kind: 'available', cells: currentCells },
  continuousFacet: { kind: 'delta', cells: deltaCells },
};
const hiddenProjection: OwnershipProjection = {
  currentOwnership: { kind: 'available', cells: currentCells },
  continuousFacet: { kind: 'hidden' },
};
const unavailableReferenceProjection: OwnershipProjection = {
  currentOwnership: { kind: 'available', cells: currentCells },
  continuousFacet: {
    kind: 'unavailable',
    reason: 'reference-analysis-unavailable',
  },
};

const selectedFacets: readonly {
  readonly label: string;
  readonly projection: OwnershipProjection;
  readonly expectedKind: 'absolute' | 'delta';
}[] = [
  { label: 'none / Absolute', projection: absoluteProjection, expectedKind: 'absolute' },
  { label: 'Last move / delta', projection: deltaProjection, expectedKind: 'delta' },
  { label: 'Reference / delta', projection: deltaProjection, expectedKind: 'delta' },
  { label: 'Smart / Absolute', projection: absoluteProjection, expectedKind: 'absolute' },
  { label: 'Smart / delta', projection: deltaProjection, expectedKind: 'delta' },
];

describe('ownership display projection channels', () => {
  it.each(selectedFacets)(
    '$label keeps the current ownership map available independently',
    ({ projection, expectedKind }) => {
      expect(projectCurrentOwnershipMarkers(projection)).toBe(currentCells);
      expect(projectContinuousOwnershipFacet(projection, true).kind).toBe(expectedKind);
      expect(projectContinuousOwnershipFacet(projection, false)).toEqual({ kind: 'hidden' });
      // Hiding the continuous fill does not mutate or consume the marker channel.
      expect(projectCurrentOwnershipMarkers(projection)).toBe(currentCells);
    },
  );

  it('keeps current-map markers when the selected comparison facet is unavailable', () => {
    expect(projectCurrentOwnershipMarkers(unavailableReferenceProjection)).toBe(currentCells);
    expect(projectContinuousOwnershipFacet(unavailableReferenceProjection, true))
      .toEqual({ kind: 'hidden' });
  });

  it('keeps current-map markers when the continuous facet is independently hidden', () => {
    expect(projectCurrentOwnershipMarkers(hiddenProjection)).toBe(currentCells);
    expect(projectContinuousOwnershipFacet(hiddenProjection, true))
      .toEqual({ kind: 'hidden' });
  });

  it('fails closed for missing current ownership evidence', () => {
    const unavailable: OwnershipProjection = {
      currentOwnership: {
        kind: 'unavailable',
        reason: 'current-ownership-unavailable',
      },
      continuousFacet: {
        kind: 'unavailable',
        reason: 'current-ownership-unavailable',
      },
    };
    expect(projectCurrentOwnershipMarkers(unavailable)).toEqual([]);
    expect(projectContinuousOwnershipFacet(unavailable, true)).toEqual({ kind: 'hidden' });
  });

  it('does not request ownership for a board with every ownership layer disabled', () => {
    const notRequested: OwnershipProjection = {
      currentOwnership: { kind: 'not-requested' },
      continuousFacet: { kind: 'hidden' },
    };
    expect(projectCurrentOwnershipMarkers(notRequested)).toEqual([]);
    expect(projectContinuousOwnershipFacet(notRequested, true)).toEqual({ kind: 'hidden' });
  });
});
