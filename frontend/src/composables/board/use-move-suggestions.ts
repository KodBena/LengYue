/**
 * src/composables/board/use-move-suggestions.ts
 * Refined Intensity Mapping: Normalized against max-visits of non-best moves.
 */

import { computed } from 'vue';
import { ledger } from '../../state/analysis-ledger';
import { store } from '../../store';
import type { RawAnalysis } from '../../engine/katago/types';
import type { BoardAnalysisViewContext, StoneColor, NodeId } from '../../types';
import { 
  BEST_MOVE_COLOR, 
  getIntensityColor, 
  CLUSTER_PALETTES 
} from '../../engine/suggestion-colors';
import { groupMovesByCluster } from '../../engine/analysis/clustering';
import type { PvMove } from './use-pv-animation';

const GTP_ALPHABET = 'ABCDEFGHJKLMNOPQRSTUVWXYZ';

// Power-of-thousand contraction for the per-suggestion visit count
// label. Raw integers like `1234567` are unreadable in the small
// stone-overlay typography and pushed long-running ponder against
// the limit of the disc; `1.2M` is the conventional compaction.
// Intl.NumberFormat('en', notation: 'compact') is the standardised
// API (Unicode CLDR, K/M/B/T suffixes for the English locale).
// `maximumFractionDigits: 1` matches the convention "show one
// decimal below ten of a unit, no decimal above": 12K rather than
// 12.0K, 1.2K rather than 1.234K. Locale 'en' is hardcoded because
// the suffix vocabulary (K/M/B) is part of the substrate's
// visual-design contract rather than user-locale-dependent prose;
// other locales would use different suffixes (e.g., '万' in zh)
// which would break the disc-label aesthetic the symbol-substrate
// optimises for.
const _visitsCompactFormatter = new Intl.NumberFormat('en', {
  notation: 'compact',
  maximumFractionDigits: 1,
});
// Exported: `BoardDeltaAnnotation.vue` (the delta+visits board overlay,
// wiki Wanted #7) reuses this for its own visit-count label rather than
// duplicating the Intl.NumberFormat setup.
export function formatVisitsCompact(visits: number): string {
  return _visitsCompactFormatter.format(visits);
}

export function gtpToBoard(gtp: string): { x: number; y: number } | null {
  if (!gtp || gtp.toLowerCase() === 'pass') return null;
  const letter = gtp[0].toUpperCase();
  const col = GTP_ALPHABET.indexOf(letter);
  if (col === -1) return null;
  const row = parseInt(gtp.slice(1), 10) - 1; 
  if (isNaN(row) || row < 0) return null;
  return { x: col, y: row };
}

export interface SuggestionDisk {
  x: number;
  y: number;
  color: string;
  isBest: boolean;
  winrateLabel: string;
  scoreLabel: string;
  moveIndex: number;
  clusterColor?: string;
  clusterId?: string | number;
}

/**
 * `getNodeId` is typed as `() => NodeId | null` — `NodeId` because every
 * call site with a real position produces NodeIds (they come from
 * `currentNodeId` on the active board, or from the variation path), the
 * loose `string` return type this replaced was a signature lie; `| null`
 * because `PreviewBoardPanel.vue` (mandate addendum item 2) is a
 * genuinely optional caller — `activeBoard` can itself be null (no board
 * open), and there is no honest NodeId to hand back in that case. `null`
 * short-circuits `packet` to "no analysis" below rather than forcing a
 * synthetic placeholder NodeId into the ledger lookup.
 */
export function useMoveSuggestions(
  getNodeId: () => NodeId | null,
  getBoardAnalysisViewContext: () => BoardAnalysisViewContext,
) {
  const packet = computed<RawAnalysis | null>(() => {
    const nodeId = getNodeId();
    if (nodeId === null) return null;
    const context = getBoardAnalysisViewContext();
    return context.kind === 'ready' ? ledger.getRaw(context.rawKey, nodeId) : null;
  });

  const compiledFilter = computed(() => {
    const exprString = store.session.ui.moveFilterExpression
      || 'move.order === 0 || (move.visits / root.visits) >= ui.threshold';
    try {
      return new Function('move', 'root', 'ui', `return ${exprString};`);
    } catch (err) {
      console.error('[MoveFilter] Failed to compile expression:', err);
      return () => true; 
    }
  });

  const suggestions = computed<SuggestionDisk[]>(() => {
    const p = packet.value;
    // The wire-type declares `moveInfos` as required, but the proxy can
    // deliver packets where the field is absent (early/intermediate
    // packets, enrichment-only updates that the ledger merges in).
    // Guard defensively here — tightening the wire type to mark
    // `moveInfos?:` and propagating the optional through all consumers
    // is the type-honest fix and is post-release work.
    if (!p || !p.moveInfos || p.moveInfos.length === 0) return [];

    const filterFn = compiledFilter.value;
    const uiContext = { threshold: store.session.ui.moveFilterThreshold };

    // 1. First Pass: Filter visible moves
    const visibleMoves = p.moveInfos.map((info, moveIndex) => ({ info, moveIndex })).filter(({ info }) => {
      try { return filterFn(info, p.rootInfo, uiContext); } catch { return false; }
    });

    // 2. Identify Multi-Tenant Clusters (Transpositions)
    const clusters = groupMovesByCluster(visibleMoves.map(m => m.info));
    const multiTenantIds = Array.from(clusters.entries()).filter(([_, moves]) => moves.length > 1).map(([id]) => id);

    const clusterColorMap = new Map<string, string>();
    const numClusters = multiTenantIds.length;
    if (numClusters > 0) {
      const paletteKey = numClusters === 1 ? 2 : Math.min(numClusters, 16);
      const palette = CLUSTER_PALETTES[paletteKey];
      multiTenantIds.forEach((cid, index) => {
        clusterColorMap.set(cid, palette[index % palette.length]);
      });
    }

    // ─── 3. NEW: Normalized Intensity Calculation ───────────────────────────
    // We find the max visits among moves that are NOT the best move (order != 0).
    // This allows the color gradient to use its full range on the "runners up".
    const nonBestMoves = visibleMoves.filter(m => m.info.order !== 0);
    const maxNonBestVisits = nonBestMoves.length > 0 
      ? Math.max(...nonBestMoves.map(m => m.info.visits))
      : 0;
    // ───────────────────────────────────────────────────────────────────────

    // 4. Final Pass: Map to UI Disks
    return visibleMoves.flatMap(({ info, moveIndex }) => {
      const coords = gtpToBoard(info.move);
      if (!coords) return [];

      const isBest = info.order === 0;
      
      // Calculate 'z' (normalized visit ratio)
      let z = 0;
      if (!isBest && maxNonBestVisits > 0) {
        z = info.visits / maxNonBestVisits;
      }

      const color = isBest ? BEST_MOVE_COLOR : getIntensityColor.value(z);

      const winrateLabel = formatVisitsCompact(info.visits);
      const scoreLabel = (info.scoreLead >= 0 ? '+' : '') + info.scoreLead.toFixed(1);
      const clusterColor = info.clusterId !== undefined ? clusterColorMap.get(String(info.clusterId)) : undefined;

      return [{ ...coords, color, isBest, winrateLabel, scoreLabel, moveIndex, clusterColor, clusterId: info.clusterId }];
    });
  });

  function buildPvMoves(moveIndex: number): PvMove[] {
    const p = packet.value;
    if (!p || !p.moveInfos || !p.rootInfo) return [];
    const info = p.moveInfos[moveIndex];
    if (!info?.pv?.length) return [];
    const firstPlayer = p.rootInfo.currentPlayer;
    const moves: PvMove[] = [];
    for (let i = 0; i < info.pv.length; i++) {
      const coords = gtpToBoard(info.pv[i]);
      if (!coords) continue; 
      const color: StoneColor = i % 2 === 0 ? firstPlayer : (firstPlayer === 'B' ? 'W' : 'B');
      moves.push({ ...coords, color, moveNumber: i + 1 });
    }
    return moves;
  }

  return { suggestions, packet, buildPvMoves };
}
