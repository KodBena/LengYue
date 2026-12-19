/**
 * frontend/src/composables/board/ownership-continuous-facet.ts
 *
 * The single visibility boundary between the selected ownership projection
 * and BoardDisplay's continuous-fill layer. Marker layers remain on the
 * original projection and retain their independent visibility policies.
 *
 * License: Public Domain (The Unlicense)
 */
import type { OwnershipProjection } from './useOwnershipProjection';

type VisibleOwnershipProjection = Extract<
  OwnershipProjection,
  { readonly kind: 'absolute' | 'delta' }
>;

/** Only an enabled, renderable ownership facet may cross into the fill renderer. */
export type ContinuousOwnershipFacet =
  | { readonly kind: 'hidden' }
  | VisibleOwnershipProjection;

/**
 * Apply the canonical continuous-fill visibility gate after facet selection.
 * Hidden/unavailable projections remain facetless; enabled absolute/delta
 * projections pass through unchanged, preserving the projector's decision.
 */
export function projectContinuousOwnershipFacet(
  projection: OwnershipProjection,
  continuousVisible: boolean,
): ContinuousOwnershipFacet {
  if (!continuousVisible) return { kind: 'hidden' };

  switch (projection.kind) {
    case 'absolute':
    case 'delta':
      return projection;
    case 'hidden':
    case 'unavailable':
      return { kind: 'hidden' };
    default: {
      const unhandled: never = projection;
      return unhandled;
    }
  }
}
