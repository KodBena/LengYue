import { describe, expect, it } from 'vitest';
import {
  projectContinuousOwnershipFacet,
} from '../../../src/composables/board/ownership-continuous-facet';
import type { OwnershipProjection } from '../../../src/composables/board/useOwnershipProjection';

const absolute: OwnershipProjection = {
  kind: 'absolute',
  cells: [{ x: 3, y: 4, value: 0.6 }],
};
const delta: OwnershipProjection = {
  kind: 'delta',
  cells: [{ x: 3, y: 4, value: -0.4, currentOwnership: -0.8 }],
};
const hidden: OwnershipProjection = { kind: 'hidden' };
const unavailable: OwnershipProjection = {
  kind: 'unavailable',
  reason: 'current-analysis-unavailable',
};

const selectedFacets: readonly { readonly label: string; readonly projection: OwnershipProjection }[] = [
  { label: 'none / Absolute', projection: absolute },
  { label: 'Last move / delta', projection: delta },
  { label: 'Reference / delta', projection: delta },
  { label: 'Smart / Absolute', projection: absolute },
  { label: 'Smart / delta', projection: delta },
];

describe('continuous ownership facet visibility', () => {
  it.each(selectedFacets)('$label obeys the single continuous-fill gate', ({ projection }) => {
    expect(projectContinuousOwnershipFacet(projection, false)).toEqual({ kind: 'hidden' });
    expect(projectContinuousOwnershipFacet(projection, true)).toBe(projection);
  });

  it('does not turn hidden or unavailable projections into visible fills', () => {
    expect(projectContinuousOwnershipFacet(hidden, true)).toEqual({ kind: 'hidden' });
    expect(projectContinuousOwnershipFacet(unavailable, true)).toEqual({ kind: 'hidden' });
  });

  it('retains the selected facet across an off/on visibility cycle', () => {
    expect(projectContinuousOwnershipFacet(delta, false)).toEqual({ kind: 'hidden' });
    expect(projectContinuousOwnershipFacet(delta, true)).toBe(delta);
    expect(delta).toEqual({
      kind: 'delta',
      cells: [{ x: 3, y: 4, value: -0.4, currentOwnership: -0.8 }],
    });
  });
});
