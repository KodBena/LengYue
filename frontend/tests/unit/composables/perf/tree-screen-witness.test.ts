// @vitest-environment node
/**
 * tests/unit/composables/perf/tree-screen-witness.test.ts
 *
 * Pure geometry contract tests for the #734 mainline viewport witness.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import {
  measureMainlineViewportVisibility,
  type MainlineNodeScreenBounds,
  type TreeScreenRect,
} from '../../../../src/composables/perf/issue-734/treeScreenWitness';

const viewport: TreeScreenRect = {
  left: 0,
  top: 0,
  right: 100,
  bottom: 100,
};

describe('#734 mainline viewport visibility witness', () => {
  it('distinguishes visible centres, partial intersections, and full containment', () => {
    const nodes: readonly MainlineNodeScreenBounds[] = [
      { pathIndex: 0, bounds: { left: 20, top: 20, right: 30, bottom: 30 } },
      { pathIndex: 1, bounds: { left: 40, top: 90, right: 50, bottom: 110 } },
      { pathIndex: 2, bounds: { left: 110, top: 20, right: 120, bottom: 30 } },
    ];

    expect(measureMainlineViewportVisibility(3, nodes, viewport)).toEqual({
      centerVisiblePathIndices: [0],
      intersectingPathIndices: [0, 1],
      fullyVisiblePathIndices: [0],
      partiallyVisiblePathIndices: [1],
    });
  });

  it('requires exactly one rendered rectangle for every mainline path index', () => {
    expect(() => measureMainlineViewportVisibility(
      2,
      [{ pathIndex: 0, bounds: { left: 1, top: 1, right: 2, bottom: 2 } }],
      viewport,
    )).toThrow('one rendered node rectangle per path node');
  });

  it('rejects duplicate path indices rather than double-counting a line', () => {
    const duplicate: readonly MainlineNodeScreenBounds[] = [
      { pathIndex: 0, bounds: { left: 1, top: 1, right: 2, bottom: 2 } },
      { pathIndex: 0, bounds: { left: 3, top: 3, right: 4, bottom: 4 } },
    ];
    expect(() => measureMainlineViewportVisibility(2, duplicate, viewport))
      .toThrow('duplicate path index 0');
  });

  it('rejects non-finite and degenerate node geometry', () => {
    expect(() => measureMainlineViewportVisibility(
      2,
      [
        { pathIndex: 0, bounds: { left: 1, top: 1, right: 2, bottom: 2 } },
        { pathIndex: 1, bounds: { left: 3, top: 3, right: Number.NaN, bottom: 4 } },
      ],
      viewport,
    )).toThrow('invalid screen bounds at path index 1');
  });

  it('does not count a centre on the clip edge as visible', () => {
    const nodes: readonly MainlineNodeScreenBounds[] = [
      { pathIndex: 0, bounds: { left: 95, top: 40, right: 105, bottom: 50 } },
      { pathIndex: 1, bounds: { left: 90, top: 40, right: 100, bottom: 50 } },
    ];
    const result = measureMainlineViewportVisibility(2, nodes, viewport);
    expect(result.centerVisiblePathIndices).toEqual([1]);
    expect(result.intersectingPathIndices).toEqual([0, 1]);
  });
});
