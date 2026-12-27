/**
 * src/composables/perf/treeScreenWitness.ts
 *
 * DOM-to-engine geometry calibration and SVG witnesses for #734's tree
 * expansion scenario. Owns screen-coordinate translation and structural
 * comparison between rendered TreeWidget and engine layout.
 *
 * License: Public Domain (The Unlicense)
 */
import type { BoardState, NodeId } from '../../types';
import { Issue734ScenarioError } from './issue734Failure';
import { computeLayout } from '../../engine/tree';
import {
  checksumTreeLayout,
  treeGridPointFromScreen,
  type TreeLayoutWitness,
  type TreeScreenCalibration,
  type TreeScreenPoint,
} from '../../engine/tree-layout-witness';

interface TreeDomWitness extends TreeLayoutWitness {
  readonly orientation: TreeScreenCalibration['orientation'];
  readonly cellSizePx: number;
}

export function visibleTreeSvg(): SVGSVGElement {
  const visible = [...document.querySelectorAll<SVGSVGElement>('.tree-svg')]
    .filter(svg => {
      const rect = svg.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
  if (visible.length !== 1) {
    throw new Error(
      `#734 requires exactly one visible TreeWidget; found ${visible.length}.`,
    );
  }
  const svg = visible[0];
  if (!svg) throw new Error('#734 visible TreeWidget disappeared during lookup.');
  return svg;
}

export function screenPoint(circle: SVGCircleElement): TreeScreenPoint {
  const bounds = circle.getBoundingClientRect();
  const point = {
    x: bounds.left + bounds.width / 2,
    y: bounds.top + bounds.height / 2,
  };
  if (
    !Number.isFinite(point.x) ||
    !Number.isFinite(point.y) ||
    bounds.width <= 0 ||
    bounds.height <= 0
  ) {
    throw new Error('#734 TreeWidget contains a node circle without rendered screen geometry.');
  }
  return point;
}

export function calibrationFor(
  svg: SVGSVGElement,
  board: BoardState,
  layout: ReturnType<typeof computeLayout>,
  mainline: readonly NodeId[],
): TreeScreenCalibration {
  const circles = [...svg.querySelectorAll<SVGCircleElement>('.node-circle')];
  const rootCircle = circles[0];
  const firstChildCircle = circles[1];
  const rootPosition = rootCircle ? screenPoint(rootCircle) : null;
  const firstChildPosition = firstChildCircle ? screenPoint(firstChildCircle) : null;
  const firstMainlineChild = mainline[1];
  const rootGridPosition = layout.positions.get(board.rootNodeId);
  const childGridPosition = firstMainlineChild
    ? layout.positions.get(firstMainlineChild)
    : undefined;

  if (!rootPosition || !firstChildPosition || !rootGridPosition || !childGridPosition) {
    throw new Error('#734 could not calibrate TreeWidget screen geometry from its root and first child.');
  }
  const dx = Math.abs(firstChildPosition.x - rootPosition.x);
  const dy = Math.abs(firstChildPosition.y - rootPosition.y);
  const cellSize = dx + dy;
  if (cellSize <= 0) throw new Error('#734 TreeWidget root and first child overlap.');

  const orientation: TreeScreenCalibration['orientation'] = dx > 0 ? 'horizontal' : 'vertical';
  const expectedChildDelta = orientation === 'vertical'
    ? { gx: childGridPosition.gx - rootGridPosition.gx, gy: childGridPosition.gy - rootGridPosition.gy }
    : { gx: childGridPosition.gy - rootGridPosition.gy, gy: childGridPosition.gx - rootGridPosition.gx };
  if (
    Math.abs(dx - Math.abs(expectedChildDelta.gx) * cellSize) > 0.01 ||
    Math.abs(dy - Math.abs(expectedChildDelta.gy) * cellSize) > 0.01
  ) {
    throw new Error('#734 TreeWidget orientation calibration disagrees with engine layout.');
  }
  return { origin: rootPosition, cellSize, orientation };
}

export function toScreenPoint(
  gx: number,
  gy: number,
  calibration: TreeScreenCalibration,
): TreeScreenPoint {
  const { origin, cellSize, orientation } = calibration;
  return orientation === 'vertical'
    ? { x: origin.x + gx * cellSize, y: origin.y + gy * cellSize }
    : { x: origin.x + gy * cellSize, y: origin.y + gx * cellSize };
}

export function findForkToggle(
  svg: SVGSVGElement,
  forkChildPosition: { readonly gx: number; readonly gy: number },
  calibration: TreeScreenCalibration,
): SVGGElement {
  const expected = toScreenPoint(
    forkChildPosition.gx,
    forkChildPosition.gy,
    calibration,
  );
  const matches = [...svg.querySelectorAll<SVGGElement>('.toggle-group')]
    .filter(group => {
      const circle = group.parentElement?.querySelector<SVGCircleElement>('.node-circle');
      if (!circle) return false;
      const actual = screenPoint(circle);
      return Math.abs(actual.x - expected.x) < 0.01 &&
        Math.abs(actual.y - expected.y) < 0.01;
    });

  if (matches.length !== 1) {
    throw new Error(
      `#734 expected one rendered toggle for the selected fork's mainline child; found ${matches.length}.`,
    );
  }
  const target = matches[0];
  if (!target) throw new Error('#734 selected fork toggle disappeared.');
  return target;
}

export function readDomWitness(
  svg: SVGSVGElement,
  calibration: TreeScreenCalibration,
): TreeDomWitness {
  const circles = [...svg.querySelectorAll<SVGCircleElement>('.node-circle')];
  const points = circles.map(circle =>
    treeGridPointFromScreen(screenPoint(circle), calibration),
  );
  const layoutChecksum = checksumTreeLayout(points);
  return {
    visibleNodeCount: circles.length,
    visibleEdgeCount: svg.querySelectorAll('.tree-edges path').length,
    layoutChecksum,
    orientation: calibration.orientation,
    cellSizePx: calibration.cellSize,
  };
}

export function assertDomWitness(
  label: string,
  actual: TreeDomWitness,
  expected: TreeLayoutWitness,
): void {
  if (
    actual.visibleNodeCount !== expected.visibleNodeCount ||
    actual.visibleEdgeCount !== expected.visibleEdgeCount ||
    actual.layoutChecksum !== expected.layoutChecksum
  ) {
    throw new Issue734ScenarioError(
      'tree-expand-collapse',
      `#734 ${label} witness mismatch: ` +
        `DOM nodes/edges/checksum=${actual.visibleNodeCount}/${actual.visibleEdgeCount}/${actual.layoutChecksum}; ` +
        `engine=${expected.visibleNodeCount}/${expected.visibleEdgeCount}/${expected.layoutChecksum}.`,
      { label, actual, expected },
    );
  }
}
