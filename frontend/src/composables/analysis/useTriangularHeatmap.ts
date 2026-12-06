/**
 * src/composables/analysis/useTriangularHeatmap.ts
 * Extracts pre-calculated triangular heatmap data from the Ledger
 * for a given anchored variation path.
 *
 * The proxy emits triangular pairs per colour in the colour-local
 * move-index domain. This producer preserves that semantic coordinate
 * system and carries the colour through each cell so consumers can
 * convert to absolute ply via colorMoveToPly.
 *
 * Renderer coordinates (including the White-axis transpose) are owned
 * by HeatmapChart's pure projection, not by this analysis producer.
 *
 * License: Public Domain (The Unlicense)
 */
import { computed, type Ref } from 'vue';
import { ledger } from '../../state/analysis-ledger';
import type { ColorMoveIndex, PlyIndex, RootToLeafPath, StoneColor } from '../../types/game';
import type { HeatmapCell, HeatmapResult } from '../../types/charts';
import { activeAnalysisKeys } from '../../state/analysis-config';

// Root→leaf by contract: the triangular heatmap is anchored on the
// whole active line (branded-path-types arc; fed by useVariationPath).
export function useTriangularHeatmap(variationPath: Ref<RootToLeafPath>) {
  return computed<HeatmapResult>(() => {
    const cells: HeatmapCell[] = [];
    let min = Infinity;
    let max = -Infinity;

    variationPath.value.forEach((nodeId) => {
      const enrichment = ledger.getEnrichment(activeAnalysisKeys.value.enrichedKey, nodeId);
      if (!enrichment) return;

      enrichment.black?.triangular?.forEach(([[s, t], value]) => {
        const cell: HeatmapCell = {
          color: 'B',
          s: s as ColorMoveIndex, // brand mint: triangular tuple index → ColorMoveIndex
          t: t as ColorMoveIndex, // brand mint: triangular tuple index → ColorMoveIndex
          value,
        };
        cells.push(cell);
        if (value < min) min = value;
        if (value > max) max = value;
      });

      enrichment.white?.triangular?.forEach(([[s, t], value]) => {
        const cell: HeatmapCell = {
          color: 'W',
          s: s as ColorMoveIndex, // brand mint: triangular tuple index → ColorMoveIndex
          t: t as ColorMoveIndex, // brand mint: triangular tuple index → ColorMoveIndex
          value,
        };
        cells.push(cell);
        if (value < min) min = value;
        if (value > max) max = value;
      });
    });

    return {
      cells,
      min: min === Infinity ? 0 : min,
      max: max === -Infinity ? 2 : max,
      moveCount: Math.ceil(variationPath.value.length / 2),
    };
  });
}

// Convert a colour-local move index to an absolute PlyIndex into a
// variationPath. Black's m-th colour-local move (0-indexed) lives at
// ply 2m+1; White's at ply 2m+2. Slot 0 is the root (no move played).
//
// The casts are justified per ADR-0002 Rule 2: this is the single
// authority that establishes the PlyIndex invariant from a
// (ColorMoveIndex, StoneColor) pair.
export const colorMoveToPly = (m: ColorMoveIndex, color: StoneColor): PlyIndex =>
  ((m as number) * 2 + (color === 'B' ? 1 : 2)) as PlyIndex;

// Project an absolute [startPly, endPly] range onto the largest run
// of one colour's local move indices strictly contained in that range.
export function plyRangeToColorMoveRange(
  startPly: PlyIndex,
  endPly: PlyIndex,
  color: StoneColor,
): [ColorMoveIndex, ColorMoveIndex] | null {
  const offset = color === 'B' ? 1 : 2;
  const rawS = Math.ceil(((startPly as number) - offset) / 2);
  const rawT = Math.floor(((endPly as number) - offset) / 2);
  const s = Math.max(rawS, 0);
  if (s > rawT) return null;
  return [s as ColorMoveIndex, rawT as ColorMoveIndex];
}

// Inverse of colorMoveToPly for consumers holding a PlyIndex and colour.
export const plyToColorMove = (ply: PlyIndex, color: StoneColor): ColorMoveIndex =>
  (((ply as number) - (color === 'B' ? 1 : 2)) / 2) as ColorMoveIndex;
