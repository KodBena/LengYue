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
  _mainline: readonly NodeId[],
): TreeScreenCalibration {
  const circles = [...svg.querySelectorAll<SVGCircleElement>('.node-circle')];
  const rootCircle = circles[0];
  const firstChildCircle = circles[1];
  const rootPosition = rootCircle ? screenPoint(rootCircle) : null;
  const firstChildPosition = firstChildCircle ? screenPoint(firstChildCircle) : null;
  // SVG insertion order follows the layout traversal: root, then child[0].
  // The selected cursor path can enter a later variation child, so its
  // second path node is not necessarily the SVG's first rendered child.
  const firstRenderedChild = board.nodes[board.rootNodeId]?.children[0];
  const rootGridPosition = layout.positions.get(board.rootNodeId);
  const childGridPosition = firstRenderedChild
    ? layout.positions.get(firstRenderedChild)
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


/** CSS-pixel rectangle in the browser's screen coordinate space. */
export interface TreeScreenRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface MainlineNodeScreenBounds {
  readonly pathIndex: number;
  readonly bounds: TreeScreenRect;
}

export interface MainlineViewportVisibility {
  /** Mainline node centres inside the measured scrollport clip. */
  readonly centerVisiblePathIndices: readonly number[];
  /** Mainline node bounds with any intersection with the measured clip. */
  readonly intersectingPathIndices: readonly number[];
  /** Mainline node bounds fully contained by the measured clip. */
  readonly fullyVisiblePathIndices: readonly number[];
  /** Intersecting nodes that are not fully contained. */
  readonly partiallyVisiblePathIndices: readonly number[];
}

/**
 * Classify every node on one exact mainline against a viewport clip.
 *
 * The input is deliberately complete: a missing, duplicated, non-finite, or
 * degenerate node rectangle is a rejected observation, not an invisible node.
 * This prevents a DOM lookup failure from being reported as a smaller tree.
 */
export function measureMainlineViewportVisibility(
  pathLength: number,
  nodeBounds: readonly MainlineNodeScreenBounds[],
  clip: TreeScreenRect,
): MainlineViewportVisibility {
  if (!Number.isSafeInteger(pathLength) || pathLength < 2) {
    throw new RangeError('Mainline viewport witness requires a path length of at least two.');
  }
  if (
    !Number.isFinite(clip.left) || !Number.isFinite(clip.top) ||
    !Number.isFinite(clip.right) || !Number.isFinite(clip.bottom) ||
    clip.right < clip.left || clip.bottom < clip.top
  ) {
    throw new TypeError('Mainline viewport witness requires a finite, non-inverted clip rectangle.');
  }
  if (nodeBounds.length !== pathLength) {
    throw new Error(
      'Mainline viewport witness requires one rendered node rectangle per path node; ' +
      'expected ' + pathLength + ', received ' + nodeBounds.length + '.',
    );
  }

  const byPathIndex = new Map<number, TreeScreenRect>();
  for (const entry of nodeBounds) {
    if (
      !Number.isSafeInteger(entry.pathIndex) ||
      entry.pathIndex < 0 ||
      entry.pathIndex >= pathLength
    ) {
      throw new RangeError(
        'Mainline viewport witness contains an invalid path index: ' + entry.pathIndex + '.',
      );
    }
    if (byPathIndex.has(entry.pathIndex)) {
      throw new Error('Mainline viewport witness contains duplicate path index ' + entry.pathIndex + '.');
    }
    const bounds = entry.bounds;
    if (
      !Number.isFinite(bounds.left) || !Number.isFinite(bounds.top) ||
      !Number.isFinite(bounds.right) || !Number.isFinite(bounds.bottom) ||
      bounds.right <= bounds.left || bounds.bottom <= bounds.top
    ) {
      throw new TypeError(
        'Mainline viewport witness contains invalid screen bounds at path index ' +
        entry.pathIndex + '.',
      );
    }
    byPathIndex.set(entry.pathIndex, bounds);
  }

  const centerVisiblePathIndices: number[] = [];
  const intersectingPathIndices: number[] = [];
  const fullyVisiblePathIndices: number[] = [];
  const partiallyVisiblePathIndices: number[] = [];

  for (let pathIndex = 0; pathIndex < pathLength; pathIndex += 1) {
    const bounds = byPathIndex.get(pathIndex);
    if (!bounds) {
      throw new Error('Mainline viewport witness is missing path index ' + pathIndex + '.');
    }
    const centerX = bounds.left + (bounds.right - bounds.left) / 2;
    const centerY = bounds.top + (bounds.bottom - bounds.top) / 2;
    if (
      centerX >= clip.left && centerX < clip.right &&
      centerY >= clip.top && centerY < clip.bottom
    ) {
      centerVisiblePathIndices.push(pathIndex);
    }

    const intersects =
      bounds.right > clip.left && bounds.left < clip.right &&
      bounds.bottom > clip.top && bounds.top < clip.bottom;
    if (intersects) {
      intersectingPathIndices.push(pathIndex);
      const fullyVisible =
        bounds.left >= clip.left && bounds.right <= clip.right &&
        bounds.top >= clip.top && bounds.bottom <= clip.bottom;
      if (fullyVisible) fullyVisiblePathIndices.push(pathIndex);
      else partiallyVisiblePathIndices.push(pathIndex);
    }
  }

  return {
    centerVisiblePathIndices,
    intersectingPathIndices,
    fullyVisiblePathIndices,
    partiallyVisiblePathIndices,
  };
}

function screenRectOfClientBox(element: HTMLElement): TreeScreenRect {
  const bounds = element.getBoundingClientRect();
  const left = bounds.left + element.clientLeft;
  const top = bounds.top + element.clientTop;
  return {
    left,
    top,
    right: left + element.clientWidth,
    bottom: top + element.clientHeight,
  };
}

function intersectScreenClips(
  current: TreeScreenRect,
  next: TreeScreenRect,
  clipsX: boolean,
  clipsY: boolean,
): TreeScreenRect {
  const left = clipsX ? Math.max(current.left, next.left) : current.left;
  const right = clipsX ? Math.min(current.right, next.right) : current.right;
  const top = clipsY ? Math.max(current.top, next.top) : current.top;
  const bottom = clipsY ? Math.min(current.bottom, next.bottom) : current.bottom;
  return {
    left,
    top,
    right: Math.max(left, right),
    bottom: Math.max(top, bottom),
  };
}

function visibleTreeScrollport(svg: SVGSVGElement): {
  readonly element: HTMLElement;
  readonly scrollport: TreeScreenRect;
  readonly visibleClip: TreeScreenRect;
} {
  const element = svg.parentElement;
  if (!(element instanceof HTMLElement) || !element.classList.contains('tree-widget-outer')) {
    throw new Error('#734 TreeWidget SVG is not owned by its expected scrollport.');
  }

  const scrollport = screenRectOfClientBox(element);
  const pageViewport: TreeScreenRect = {
    left: 0,
    top: 0,
    right: window.innerWidth,
    bottom: window.innerHeight,
  };
  let visibleClip = intersectScreenClips(scrollport, pageViewport, true, true);

  let ancestor = element.parentElement;
  while (ancestor) {
    const style = window.getComputedStyle(ancestor);
    const clipsX = style.overflowX !== 'visible';
    const clipsY = style.overflowY !== 'visible';
    if (clipsX || clipsY) {
      visibleClip = intersectScreenClips(
        visibleClip,
        screenRectOfClientBox(ancestor),
        clipsX,
        clipsY,
      );
    }
    ancestor = ancestor.parentElement;
  }

  return { element, scrollport, visibleClip };
}

export interface TreeMainlineViewportWitness {
  readonly orientation: TreeScreenCalibration['orientation'];
  readonly cellSizePx: number;
  readonly pathNodeCount: number;
  readonly treeLayoutWitness: TreeLayoutWitness;
  readonly cursorPathIndex: number;
  readonly targetPathIndex: number;
  readonly visibleMainlinePathIndices: readonly number[];
  readonly visibleMainlineLineCount: number;
  readonly targetCursorCenterVisible: boolean;
  readonly intersectingMainlinePathIndices: readonly number[];
  readonly partiallyVisibleMainlinePathIndices: readonly number[];
  readonly fullyVisibleMainlinePathIndices: readonly number[];
  readonly viewport: {
    readonly scrollport: TreeScreenRect;
    readonly visibleClip: TreeScreenRect;
    readonly clientWidthPx: number;
    readonly clientHeightPx: number;
    readonly scrollWidthPx: number;
    readonly scrollHeightPx: number;
    readonly scrollLeftPx: number;
    readonly scrollTopPx: number;
  };
}

/**
 * Read the actual rendered mainline node bounds and classify them against the
 * TreeWidget's scrollport. The engine layout supplies node identity/position;
 * SVG geometry supplies the browser's actual screen coordinates.
 */
export function readMainlineViewportWitness(
  svg: SVGSVGElement,
  board: BoardState,
  layout: ReturnType<typeof computeLayout>,
  mainline: readonly NodeId[],
  targetPathIndex: number,
): TreeMainlineViewportWitness {
  if (
    !Number.isSafeInteger(targetPathIndex) ||
    targetPathIndex < 0 ||
    targetPathIndex >= mainline.length
  ) {
    throw new RangeError('#734 presentation milestone path index is outside the mainline.');
  }
  const cursorPathIndex = mainline.indexOf(board.currentNodeId);
  if (cursorPathIndex < 0) {
    throw new Error('#734 current board cursor is not on the measured mainline.');
  }

  const calibration = calibrationFor(svg, board, layout, mainline);
  const actualLayoutWitness = readDomWitness(svg, calibration);
  const renderedByGridPoint = new Map<string, DOMRect>();
  for (const circle of svg.querySelectorAll<SVGCircleElement>('.node-circle')) {
    const gridPoint = treeGridPointFromScreen(screenPoint(circle), calibration);
    const key = gridPoint.gx + ',' + gridPoint.gy;
    if (renderedByGridPoint.has(key)) {
      throw new Error('#734 TreeWidget rendered duplicate nodes at grid position ' + key + '.');
    }
    renderedByGridPoint.set(key, circle.getBoundingClientRect());
  }

  const nodeBounds: MainlineNodeScreenBounds[] = mainline.map((nodeId, pathIndex) => {
    const position = layout.positions.get(nodeId);
    if (!position) {
      throw new Error(
        '#734 presentation mainline node ' + nodeId + ' is absent from the expected tree layout.',
      );
    }
    const key = position.gx + ',' + position.gy;
    const bounds = renderedByGridPoint.get(key);
    if (!bounds) {
      throw new Error(
        '#734 presentation mainline node ' + nodeId +
        ' has no matching rendered SVG node at grid position ' + key + '.',
      );
    }
    return {
      pathIndex,
      bounds: {
        left: bounds.left,
        top: bounds.top,
        right: bounds.right,
        bottom: bounds.bottom,
      },
    };
  });

  const scrollport = visibleTreeScrollport(svg);
  const visibility = measureMainlineViewportVisibility(
    mainline.length,
    nodeBounds,
    scrollport.visibleClip,
  );
  return {
    orientation: calibration.orientation,
    cellSizePx: calibration.cellSize,
    pathNodeCount: mainline.length,
    treeLayoutWitness: actualLayoutWitness,
    cursorPathIndex,
    targetPathIndex,
    visibleMainlinePathIndices: visibility.centerVisiblePathIndices,
    visibleMainlineLineCount: visibility.centerVisiblePathIndices.length,
    targetCursorCenterVisible: visibility.centerVisiblePathIndices.includes(targetPathIndex),
    intersectingMainlinePathIndices: visibility.intersectingPathIndices,
    partiallyVisibleMainlinePathIndices: visibility.partiallyVisiblePathIndices,
    fullyVisibleMainlinePathIndices: visibility.fullyVisiblePathIndices,
    viewport: {
      scrollport: scrollport.scrollport,
      visibleClip: scrollport.visibleClip,
      clientWidthPx: scrollport.element.clientWidth,
      clientHeightPx: scrollport.element.clientHeight,
      scrollWidthPx: scrollport.element.scrollWidth,
      scrollHeightPx: scrollport.element.scrollHeight,
      scrollLeftPx: scrollport.element.scrollLeft,
      scrollTopPx: scrollport.element.scrollTop,
    },
  };
}
