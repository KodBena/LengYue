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
import type { BoardAnalysisViewContext } from '../../types';
import type { HeatmapCell, HeatmapResult } from '../../types/charts';

/**
 * The proxy's triangular tuples are a numeric wire boundary. Mint the
 * colour-local brand only after checking the representation promised by
 * the domain contract (non-negative safe integer).
 */
function colorMoveIndexFromNumber(value: number): ColorMoveIndex {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`Invalid colour-local move index: ${value}`);
  }
  return value as ColorMoveIndex; // ColorMoveIndex mint: checked non-negative safe integer at the proxy/range numeric boundary.
}

function triangularHeatmapCell(
  color: StoneColor,
  rawStart: number,
  rawEnd: number,
  value: number,
): HeatmapCell {
  const s = colorMoveIndexFromNumber(rawStart);
  const t = colorMoveIndexFromNumber(rawEnd);
  if (t < s) {
    throw new RangeError(`Invalid triangular heatmap interval: ${s}..${t}`);
  }
  return { color, s, t, value };
}

// Root→leaf by contract: the triangular heatmap is anchored on the
// whole active line (branded-path-types arc; fed by useVariationPath).
export function useTriangularHeatmap(
  variationPath: Ref<RootToLeafPath>,
  getBoardAnalysisViewContext: () => BoardAnalysisViewContext,
) {
  return computed<HeatmapResult>(() => {
    const cells: HeatmapCell[] = [];
    let min = Infinity;
    let max = -Infinity;

    const context = getBoardAnalysisViewContext();
    if (context.kind !== 'ready') {
      return { cells, min: 0, max: 2, moveCount: Math.ceil(variationPath.value.length / 2) };
    }

    variationPath.value.forEach((nodeId) => {
      const enrichment = ledger.getEnrichment(context.enrichedKey, nodeId);
      if (!enrichment) return;

      enrichment.black?.triangular?.forEach(([[s, t], value]) => {
        const cell = triangularHeatmapCell('B', s, t, value);
        cells.push(cell);
        if (value < min) min = value;
        if (value > max) max = value;
      });

      enrichment.white?.triangular?.forEach(([[s, t], value]) => {
        const cell = triangularHeatmapCell('W', s, t, value);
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
// One-way conversion: a typed colour-local move always maps to the
// corresponding absolute path position. Branded numbers are already
// numeric operands; only the derived output needs to be minted.
export const colorMoveToPly = (m: ColorMoveIndex, color: StoneColor): PlyIndex =>
  (m * 2 + (color === 'B' ? 1 : 2)) as PlyIndex; // PlyIndex mint: the single (ColorMoveIndex, StoneColor) → absolute-path conversion authority.

// Project an absolute [startPly, endPly] range onto the largest run
// of one colour's local move indices strictly contained in that range.
export function plyRangeToColorMoveRange(
  startPly: PlyIndex,
  endPly: PlyIndex,
  color: StoneColor,
): [ColorMoveIndex, ColorMoveIndex] | null {
  const offset = color === 'B' ? 1 : 2;
  const rawS = Math.ceil((startPly - offset) / 2);
  const rawT = Math.floor((endPly - offset) / 2);
  const s = Math.max(rawS, 0);
  if (s > rawT) return null;
  return [colorMoveIndexFromNumber(s), colorMoveIndexFromNumber(rawT)];
}

// Inverse conversion is partial: a ply must belong to the requested colour.
// Root, wrong-parity and negative arithmetic results do not denote a move.
export function plyToColorMove(
  ply: PlyIndex,
  color: StoneColor,
): ColorMoveIndex | null {
  const offset = color === 'B' ? 1 : 2;
  const moveIndex = (ply - offset) / 2;
  if (!Number.isSafeInteger(moveIndex) || moveIndex < 0) return null;
  return colorMoveIndexFromNumber(moveIndex);
}
