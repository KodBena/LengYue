// @vitest-environment jsdom
/**
 * tests/unit/composables/perf/tree-screen-calibration.test.ts
 *
 * Regression witness for #741: the selected cursor path may enter a variation,
 * while SVG traversal still places the root's first child before that branch.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it, vi } from 'vitest';
import type { BoardState, NodeId } from '../../../../src/types';
import type { LayoutResult } from '../../../../src/engine/tree';
import { calibrationFor } from '../../../../src/composables/perf/issue-734/treeScreenWitness';

function screenRect(left: number, top: number, width: number, height: number): DOMRect {
  return {
    x: left,
    y: top,
    left,
    top,
    right: left + width,
    bottom: top + height,
    width,
    height,
    toJSON: () => ({}),
  } as DOMRect;
}

describe('#734 TreeWidget screen calibration', () => {
  it('anchors to the first rendered child when the selected cursor path enters a variation', () => {
    const rootId = 'root' as NodeId;
    const firstChildId = 'mainline-child' as NodeId;
    const selectedVariationId = 'selected-variation' as NodeId;
    const board = {
      rootNodeId: rootId,
      nodes: {
        [rootId]: {
          id: rootId,
          parent: null,
          children: [firstChildId, selectedVariationId],
        },
        [firstChildId]: {
          id: firstChildId,
          parent: rootId,
          children: [],
        },
        [selectedVariationId]: {
          id: selectedVariationId,
          parent: rootId,
          children: [],
        },
      },
    } as unknown as BoardState;
    const layout: LayoutResult = {
      positions: new Map([
        [rootId, { gx: 0, gy: 0 }],
        [firstChildId, { gx: 0, gy: 1 }],
        [selectedVariationId, { gx: 1, gy: 1 }],
      ]),
      cols: 2,
      rows: 2,
    };

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const rootCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    const firstChildCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    rootCircle.setAttribute('class', 'node-circle');
    firstChildCircle.setAttribute('class', 'node-circle');
    svg.append(rootCircle, firstChildCircle);
    vi.spyOn(rootCircle, 'getBoundingClientRect').mockReturnValue(
      screenRect(100, 100, 10, 10),
    );
    vi.spyOn(firstChildCircle, 'getBoundingClientRect').mockReturnValue(
      screenRect(100, 124, 10, 10),
    );

    const calibration = calibrationFor(
      svg,
      board,
      layout,
      [rootId, selectedVariationId],
    );

    expect(calibration.orientation).toBe('vertical');
    expect(calibration.cellSize).toBe(24);
    expect(calibration.origin).toEqual({ x: 105, y: 105 });
  });
});
