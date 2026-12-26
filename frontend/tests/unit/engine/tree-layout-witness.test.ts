// @vitest-environment node
/**
 * tests/unit/engine/tree-layout-witness.test.ts
 *
 * Regression tests for stable, NodeId-independent tree layout witnesses and
 * the checked SVG-screen-coordinate to engine-grid conversion.
 *
 * License: Public Domain (The Unlicense)
 */

// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  checksumTreeLayout,
  treeGridPointFromScreen,
  type TreeGridPoint,
} from '../../../src/engine/tree-layout-witness';

describe('tree layout witness', () => {
  it('is independent of NodeId and traversal iteration order', () => {
    const forward: readonly TreeGridPoint[] = [
      { gx: 0, gy: 0 },
      { gx: 0, gy: 1 },
      { gx: 1, gy: 2 },
      { gx: 2, gy: 2 },
    ];
    const reverse = [...forward].reverse();

    expect(checksumTreeLayout(reverse)).toBe(checksumTreeLayout(forward));
  });

  it('changes when visible grid geometry changes', () => {
    const original = checksumTreeLayout([
      { gx: 0, gy: 0 },
      { gx: 0, gy: 1 },
    ]);
    const changed = checksumTreeLayout([
      { gx: 0, gy: 0 },
      { gx: 1, gy: 1 },
    ]);

    expect(changed).not.toBe(original);
  });

  it('normalizes vertical and horizontal screen coordinates to grid space', () => {
    const vertical = treeGridPointFromScreen(
      { x: 18, y: 66 },
      { origin: { x: 18, y: 18 }, cellSize: 24, orientation: 'vertical' },
    );
    const horizontal = treeGridPointFromScreen(
      { x: 66, y: 18 },
      { origin: { x: 18, y: 18 }, cellSize: 24, orientation: 'horizontal' },
    );

    expect(vertical).toEqual({ gx: 0, gy: 2 });
    expect(horizontal).toEqual(vertical);
  });

  it('refuses screen points that cannot be represented on the calibrated grid', () => {
    expect(() => treeGridPointFromScreen(
      { x: 19, y: 66 },
      { origin: { x: 18, y: 18 }, cellSize: 24, orientation: 'vertical' },
    )).toThrow('not on the calibrated grid');
  });

  it('rejects invalid layout coordinates rather than hashing them', () => {
    expect(() => checksumTreeLayout([{ gx: 1.5, gy: 0 }]))
      .toThrow('safe integers');
  });
});
