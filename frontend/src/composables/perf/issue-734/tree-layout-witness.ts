/**
 * src/engine/tree-layout-witness.ts
 *
 * Stable structural witness for a visible tree layout. NodeIds are excluded
 * because they are generated per load; the witness records only grid geometry
 * and visible graph cardinality so Node and browser runs can be compared.
 *
 * License: Public Domain (The Unlicense)
 */
import type { GameNode, NodeId } from '../../../types.ts';
import type { LayoutResult } from '../../../engine/tree.ts';

export interface TreeGridPoint {
  readonly gx: number;
  readonly gy: number;
}

export interface TreeScreenPoint {
  readonly x: number;
  readonly y: number;
}

export type TreeScreenOrientation = 'vertical' | 'horizontal';

export interface TreeLayoutWitness {
  readonly visibleNodeCount: number;
  readonly visibleEdgeCount: number;
  readonly layoutChecksum: string;
}

export interface TreeScreenCalibration {
  readonly origin: TreeScreenPoint;
  readonly cellSize: number;
  readonly orientation: TreeScreenOrientation;
}

/** Convert a rendered SVG node position back into the engine's grid space. */
export function treeGridPointFromScreen(
  point: TreeScreenPoint,
  calibration: TreeScreenCalibration,
): TreeGridPoint {
  const { origin, cellSize, orientation } = calibration;
  if (!Number.isFinite(cellSize) || cellSize <= 0) {
    throw new RangeError(`Tree screen cell size must be positive; received ${cellSize}.`);
  }

  const dx = (point.x - origin.x) / cellSize;
  const dy = (point.y - origin.y) / cellSize;
  const gx = orientation === 'vertical' ? dx : dy;
  const gy = orientation === 'vertical' ? dy : dx;
  const roundedGx = Math.round(gx);
  const roundedGy = Math.round(gy);
  if (Math.abs(gx - roundedGx) > 0.001 || Math.abs(gy - roundedGy) > 0.001) {
    throw new Error(
      `Rendered tree position (${point.x}, ${point.y}) is not on the calibrated grid.`,
    );
  }
  return { gx: roundedGx, gy: roundedGy };
}

/** Stable FNV-1a checksum over sorted, NodeId-independent grid coordinates. */
export function checksumTreeLayout(points: readonly TreeGridPoint[]): string {
  const canonical = [...points]
    .sort((left, right) => left.gx - right.gx || left.gy - right.gy)
    .map(point => {
      if (!Number.isSafeInteger(point.gx) || !Number.isSafeInteger(point.gy)) {
        throw new TypeError('Tree layout witness coordinates must be safe integers.');
      }
      return `${point.gx},${point.gy}\n`;
    })
    .join('');

  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  for (let index = 0; index < canonical.length; index += 1) {
    hash ^= BigInt(canonical.charCodeAt(index));
    hash = BigInt.asUintN(64, hash * prime);
  }
  return hash.toString(16).padStart(16, '0');
}

/** Witness the actual visible graph and layout produced by engine primitives. */
export function getTreeLayoutWitness(
  nodes: Record<NodeId, GameNode>,
  layout: LayoutResult,
): TreeLayoutWitness {
  const points: TreeGridPoint[] = [];
  let visibleEdgeCount = 0;

  for (const [nodeId, position] of layout.positions) {
    const node = nodes[nodeId];
    if (!node) throw new Error(`Tree layout references missing node ${nodeId}.`);
    points.push({ gx: position.gx, gy: position.gy });
    for (const childId of node.children) {
      if (layout.positions.has(childId)) visibleEdgeCount += 1;
    }
  }

  return {
    visibleNodeCount: points.length,
    visibleEdgeCount,
    layoutChecksum: checksumTreeLayout(points),
  };
}
