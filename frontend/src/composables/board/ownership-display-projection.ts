/**
 * frontend/src/composables/board/ownership-display-projection.ts
 *
 * Pure adapters for the independent ownership display channels:
 * current-map markers and the visibility-gated continuous facet.
 *
 * License: Public Domain (The Unlicense)
 */
import type { OwnershipCell, OwnershipContinuousFacet, OwnershipProjection } from './useOwnershipProjection';

/** Current-map consumers never depend on which continuous facet is selected. */
export function projectCurrentOwnershipMarkers(
  projection: OwnershipProjection,
): readonly OwnershipCell[] {
  switch (projection.currentOwnership.kind) {
    case 'available':
      return projection.currentOwnership.cells;
    case 'not-requested':
    case 'unavailable':
      return [];
    default: {
      const unhandled: never = projection.currentOwnership;
      return unhandled;
    }
  }
}

/** Only an enabled, renderable continuous facet may cross into the fill renderer. */
export function projectContinuousOwnershipFacet(
  projection: OwnershipProjection,
  continuousVisible: boolean,
): Exclude<OwnershipContinuousFacet, { readonly kind: 'unavailable' }> {
  if (!continuousVisible) return { kind: 'hidden' };

  switch (projection.continuousFacet.kind) {
    case 'hidden':
    case 'absolute':
    case 'delta':
      return projection.continuousFacet;
    case 'unavailable':
      return { kind: 'hidden' };
    default: {
      const unhandled: never = projection.continuousFacet;
      return unhandled;
    }
  }
}
