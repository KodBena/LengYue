/**
 * src/composables/board/use-move-suggestions.ts
 * Refined Intensity Mapping: Normalized against max-visits of non-best moves.
 */

import { computed } from 'vue';
import { ledger } from '../../state/analysis-ledger';
import { store } from '../../store';
import type { RawAnalysis } from '../../engine/katago/types';
import type {
  BoardAnalysisViewContext,
  BoardId,
  NodeId,
  ReadyBoardAnalysisViewContext,
  StoneColor,
} from '../../types';
import {
  BEST_MOVE_COLOR,
  getIntensityColor,
  CLUSTER_PALETTES,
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

/** A rendered move suggestion. Packet positions are deliberately not exposed. */
export interface SuggestionDisk {
  x: number;
  y: number;
  color: string;
  isBest: boolean;
  winrateLabel: string;
  scoreLabel: string;
  clusterColor?: string;
  clusterId?: string | number;
}

/**
 * Stable identity of one hovered suggestion. The exact ready view-context
 * object, board, and node fence this target to the analysis source from which
 * it was selected. Coordinates identify the move across packet reordering.
 */
export interface SuggestionTarget {
  readonly context: ReadyBoardAnalysisViewContext;
  readonly nodeId: NodeId;
  readonly x: number;
  readonly y: number;
}

interface IndexedSuggestion {
  readonly suggestion: SuggestionDisk;
  /** Private to this resolver; never crosses the composable boundary. */
  readonly packetIndex: number;
}

/**
 * Projects raw analysis into move suggestions and owns the only translation
 * from stable suggestion identity to the current packet's transient position.
 * A target is valid only for the same board, analysis-view object, and node
 * that minted it, and only while its coordinate is still rendered.
 */
export function useMoveSuggestions(
  getBoardId: () => BoardId | null,
  getNodeId: () => NodeId | null,
  getBoardAnalysisViewContext: () => BoardAnalysisViewContext,
) {
  const readyContext = computed<ReadyBoardAnalysisViewContext | null>(() => {
    const boardId = getBoardId();
    const context = getBoardAnalysisViewContext();
    return boardId !== null && context.kind === 'ready' && context.boardId === boardId
      ? context
      : null;
  });

  const packet = computed<RawAnalysis | null>(() => {
    const nodeId = getNodeId();
    const context = readyContext.value;
    if (nodeId === null || context === null) return null;
    return ledger.getRaw(context.rawKey, nodeId);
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

  const indexedSuggestions = computed<IndexedSuggestion[]>(() => {
    const currentPacket = packet.value;
    // The wire-type declares moveInfos as required, but the proxy can deliver
    // packets where the field is absent (early/intermediate packets,
    // enrichment-only updates that the ledger merges in).
    if (!currentPacket?.moveInfos?.length) return [];

    const filterFn = compiledFilter.value;
    const uiContext = { threshold: store.session.ui.moveFilterThreshold };
    const visibleMoves = currentPacket.moveInfos
      .map((info, packetIndex) => ({ info, packetIndex }))
      .filter(({ info }) => {
        try {
          return filterFn(info, currentPacket.rootInfo, uiContext);
        } catch {
          return false;
        }
      });

    const clusters = groupMovesByCluster(visibleMoves.map(move => move.info));
    const multiTenantIds = Array.from(clusters.entries())
      .filter(([, moves]) => moves.length > 1)
      .map(([id]) => id);

    const clusterColorMap = new Map<string, string>();
    const numClusters = multiTenantIds.length;
    if (numClusters > 0) {
      const paletteKey = numClusters === 1 ? 2 : Math.min(numClusters, 16);
      const palette = CLUSTER_PALETTES[paletteKey];
      multiTenantIds.forEach((clusterId, index) => {
        clusterColorMap.set(clusterId, palette[index % palette.length]);
      });
    }

    const nonBestMoves = visibleMoves.filter(move => move.info.order !== 0);
    const maxNonBestVisits = nonBestMoves.length > 0
      ? Math.max(...nonBestMoves.map(move => move.info.visits))
      : 0;

    return visibleMoves.flatMap(({ info, packetIndex }) => {
      const coords = gtpToBoard(info.move);
      if (!coords) return [];

      const isBest = info.order === 0;
      let z = 0;
      if (!isBest && maxNonBestVisits > 0) {
        z = info.visits / maxNonBestVisits;
      }

      const color = isBest ? BEST_MOVE_COLOR : getIntensityColor.value(z);
      const winrateLabel = formatVisitsCompact(info.visits);
      const scoreLabel = (info.scoreLead >= 0 ? '+' : '') + info.scoreLead.toFixed(1);
      const clusterColor = info.clusterId !== undefined
        ? clusterColorMap.get(String(info.clusterId))
        : undefined;

      return [{
        suggestion: {
          ...coords,
          color,
          isBest,
          winrateLabel,
          scoreLabel,
          clusterColor,
          clusterId: info.clusterId,
        },
        packetIndex,
      }];
    });
  });

  const suggestions = computed<SuggestionDisk[]>(() =>
    indexedSuggestions.value.map(({ suggestion }) => suggestion),
  );

  function resolveIndexedSuggestion(target: SuggestionTarget): IndexedSuggestion | null {
    const context = readyContext.value;
    const nodeId = getNodeId();
    if (context === null || context !== target.context || nodeId !== target.nodeId) return null;

    // Identity and current packet position are resolved together from the same
    // current projection; no consumer can retain an index across packet swaps.
    return indexedSuggestions.value.find(({ suggestion }) =>
      suggestion.x === target.x && suggestion.y === target.y,
    ) ?? null;
  }

  function createSuggestionTarget(
    suggestion: Pick<SuggestionDisk, 'x' | 'y'>,
  ): SuggestionTarget | null {
    const context = readyContext.value;
    const nodeId = getNodeId();
    if (context === null || nodeId === null) return null;

    const target: SuggestionTarget = {
      context,
      nodeId,
      x: suggestion.x,
      y: suggestion.y,
    };
    return resolveIndexedSuggestion(target) === null ? null : target;
  }

  function resolveSuggestion(target: SuggestionTarget): SuggestionDisk | null {
    return resolveIndexedSuggestion(target)?.suggestion ?? null;
  }

  function buildPvMoves(target: SuggestionTarget): PvMove[] {
    const resolved = resolveIndexedSuggestion(target);
    const currentPacket = packet.value;
    if (resolved === null || !currentPacket?.rootInfo) return [];

    const info = currentPacket.moveInfos?.[resolved.packetIndex];
    if (!info?.pv?.length) return [];

    const firstPlayer = currentPacket.rootInfo.currentPlayer;
    const moves: PvMove[] = [];
    for (let i = 0; i < info.pv.length; i++) {
      const coords = gtpToBoard(info.pv[i]);
      if (!coords) continue;
      const color: StoneColor = i % 2 === 0
        ? firstPlayer
        : (firstPlayer === 'B' ? 'W' : 'B');
      moves.push({ ...coords, color, moveNumber: i + 1 });
    }
    return moves;
  }

  return {
    suggestions,
    packet,
    createSuggestionTarget,
    resolveSuggestion,
    buildPvMoves,
  };
}
