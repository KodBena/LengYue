<!--
  src/components/board/MoveSuggestions.vue
  Stateless Move Suggestion Overlay.
  Now supports real-time PV updates during pondering in 'instant' mode.
  License: Public Domain (The Unlicense)
-->
<script setup lang="ts">
import { computed, onBeforeUnmount, shallowRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { BOARD_PX, LABEL_BAND, TOTAL_PX, STONE_RADIUS_RATIO } from '../../engine/constants';
import {
  useMoveSuggestions,
  type SuggestionDisk,
  type SuggestionTarget,
} from '../../composables/board/use-move-suggestions';
import { usePvAnimation, type PvConfig, type PvMove } from '../../composables/board/use-pv-animation';
import { usePvManualNavigation } from '../../composables/board/use-pv-manual-navigation';
import { useTransientHint } from '../../composables/useTransientHint';
import { isPasteClick, isMiddleButtonMousedown, pasteModifierLabel } from '../../utils/modifier-key';
import type { BoardAnalysisViewContext, BoardId, NodeId } from '../../types';

// Branded-type signature discipline (Commit 5a): boardId and currentNodeId
// are tightened from `string` to BoardId/NodeId. The caller (BoardWidget)
// passes `state.id` and `state.currentNodeId` from BoardState — both
// already branded. The previous loose signature was a signature lie that
// forced a downstream type mismatch when getNodeId is passed to
// useMoveSuggestions (whose parameter was tightened in Commit 2a).
const props = defineProps<{
  boardId: BoardId;
  currentNodeId: NodeId;
  boardSize: number;
  analysisViewContext: BoardAnalysisViewContext;
  pvConfig?: PvConfig;
  currentMoveNumber?: number;
  // Whether to render the solid colored ring around moves that
  // share a cluster (a transposition). Default true preserves
  // pre-toggle behaviour; the host (`BoardWidget`) threads the
  // `session.ui.showTranspositionRings` flag through here so the
  // setting can be flipped without remounting MoveSuggestions.
  showTranspositionRings?: boolean;
  // Fade duration (ms) for the suggestion-ring outline + suggestion-
  // disk opacity transitions. Threaded from
  // `profile.settings.appearance.moveSuggestionsFadeMs` (knob:
  // `display.move-suggestions-fade-ms`). Value 0 → no animation (CSS
  // interprets `0ms ease` as a no-op; the value snaps without an
  // intermediate frame). Default 60 preserves the prior hardcoded
  // inline `transition: opacity 60ms ease` behaviour for callers
  // that don't pass the prop.
  moveSuggestionsFadeMs?: number;
}>();

const emit = defineEmits<{
  (e: 'move', x: number, y: number): void;
  // Paste the principal variation of a suggestion into the game
  // tree as a sequential branch. Triggered by modifier-click
  // (Ctrl on Win/Linux, Cmd on Mac) or middle-click on a
  // suggestion disc; the caller in App.vue loops applyGoMove over
  // the PV, inheriting the existing dedup-or-descend behaviour at
  // logic.ts:79–82, so moves that already exist as children of
  // the current node are descended into rather than duplicated.
  (e: 'paste-pv', pv: PvMove[]): void;
  // Fires `true` when the user starts hovering a suggestion (PV
  // preview becomes the user's mental context), `false` when they
  // leave it. Consumed by `BoardWidget` to suppress the game-tree
  // move-number annotation on actual played stones while the PV
  // preview is up — those numbers belong to the played sequence,
  // not to the hypothetical variation the user is reading. The
  // PV's own per-move numbering (driven by `currentMoveNumber` +
  // `cfg.annotation`) is rendered independently and is exactly
  // what the user wants to see in this context.
  (e: 'pv-preview-active', active: boolean): void;
}>();

const { t } = useI18n();
const { setHint, clearHint } = useTransientHint();

// ── Composables ───────────────────────────────────────────────────────────────

const { suggestions, packet, createSuggestionTarget, resolveSuggestion, buildPvMoves } = useMoveSuggestions(
  () => props.boardId,
  () => props.currentNodeId,
  () => props.analysisViewContext,
);
// Pass the prop as a getter so registry changes to
// `session.ui.pvAnimation` (mode / timings / etc.) reach the live
// composable without requiring a remount of MoveSuggestions.
const {
  startPv,
  stopPv,
  dispose: disposePv,
  displayStones,
  cfg: pvCfg,
  manualCursor,
  beginManualPreview,
  stepManualPreview,
  endManualPreview,
} = usePvAnimation(() => props.pvConfig);

const hoveredTarget = shallowRef<SuggestionTarget | null>(null);
type HoverResolution =
  | { readonly kind: 'idle' }
  | { readonly kind: 'missing'; readonly target: SuggestionTarget }
  | { readonly kind: 'resolved'; readonly target: SuggestionTarget; readonly suggestion: SuggestionDisk };

const hoverResolution = computed<HoverResolution>(() => {
  const target = hoveredTarget.value;
  if (target === null) return { kind: 'idle' };
  const suggestion = resolveSuggestion(target);
  return suggestion === null
    ? { kind: 'missing', target }
    : { kind: 'resolved', target, suggestion };
});
const hoveredClusterId = computed(() =>
  hoverResolution.value.kind === 'resolved'
    ? hoverResolution.value.suggestion.clusterId
    : undefined,
);
const isPreviewing = computed(() => hoverResolution.value.kind === 'resolved');

const manualNavigation = usePvManualNavigation(
  isPreviewing,
  { manualCursor, beginManualPreview, stepManualPreview, endManualPreview },
);

// Publish the parent's suppression state from the same resolved target
// that owns PV playback. A disappearing target tears down the whole session,
// even when Vue removes its SVG group without dispatching mouseleave.
let previewActive = false;
function publishPreviewActive(active: boolean): void {
  if (previewActive === active) return;
  previewActive = active;
  emit('pv-preview-active', active);
}

// The computed creates a fresh tagged value on each dependency change, even
// when the resolved target is equivalent. This latch makes the parent signal
// transition-based rather than evaluation-based.
watch(hoverResolution, resolution => {
  if (resolution.kind === 'missing') {
    onLeave();
    return;
  }
  publishPreviewActive(resolution.kind === 'resolved');
}, { flush: 'sync' });

// Unmount is a terminal owner transition, not just a parent-visibility
// update. Dispose before either composable's onUnmounted hooks can run:
// manual-navigation's later endManualPreview must not resume paused actions.
onBeforeUnmount(() => {
  disposePv();
  manualNavigation.onHoverEnd();
  hoveredTarget.value = null;
  clearHint();
  publishPreviewActive(false);
});

// ── Logic ─────────────────────────────────────────────────────────────────────

/**
 * Transforms raw PV moves into UI-ready moves with correct move numbering.
 */
function getAnnotatedPv(target: SuggestionTarget): PvMove[] {
  let pv = buildPvMoves(target);
  const ann = pvCfg.annotation; 
  
  if (ann === 'fromCurrent' && props.currentMoveNumber !== undefined) {
    pv = pv.map(m => ({
      ...m,
      moveNumber: props.currentMoveNumber! + m.moveNumber,
    }));
  }
  return pv;
}

/**
 * Handles the initial hover event.
 */
function onDiskEnter(suggestion: SuggestionDisk, event: MouseEvent) {
  const target = createSuggestionTarget(suggestion);
  if (target === null) {
    onLeave();
    return;
  }
  // A suggestion hand-off is a new preview session: discard the prior
  // cursor/frame before installing the new line.
  manualNavigation.onHoverEnd();
  hoveredTarget.value = target;
  const pv = getAnnotatedPv(target);
  // Seed the fingerprint so the packet watcher's first post-hover
  // fire short-circuits when the arriving packet's PV is identical
  // to the one we just rendered (the common case for the same node
  // mid-ponder / mid-range-query). See the watcher block below.
  prevPvFingerprint = pvFingerprint(pv);
  startPv(pv);
  manualNavigation.onHoverStart(event.shiftKey);
  setHint(t('moveSuggestions.pasteHint', { key: pasteModifierLabel() }));
}

/**
 * Real-time Update Guard:
 * When pondering/analysis data arrives, update the displayed stones instantly
 * ONLY if the user is in 'instant' mode. The fingerprint short-circuit prevents
 * the re-render cascade (startPv → clearTimers + new `visible` Set + new
 * `pvMoves` array → `displayStones` invalidation → SVG diff over all PV stones,
 * re-evaluating every stone's `:style` binding) when the arriving packet's PV
 * for the hovered suggestion is structurally identical to the prior one — the
 * common case during a range query, where most packets carry updated visit
 * counts and winrate but the same continuation. Diagnosed in
 * `docs/notes/audit/perf-audit-nav-and-pv-hover-2026-05-27.md` Bug C.
 */
let prevPvFingerprint = '';
function pvFingerprint(pv: PvMove[]): string {
  return pv.map(m => `${m.x}.${m.y}.${m.color}.${m.moveNumber}`).join('|');
}
watch(packet, () => {
  const resolution = hoverResolution.value;
  if (resolution.kind !== 'resolved' || pvCfg.mode !== 'instant') return;
  const pv = getAnnotatedPv(resolution.target);
  const fp = pvFingerprint(pv);
  if (fp === prevPvFingerprint) return;
  prevPvFingerprint = fp;
  startPv(pv);
});

function onLeave(): void {
  // Resume/release manual navigation before stopPv clears the animation
  // scheduler and retained source line.
  manualNavigation.onHoverEnd();
  hoveredTarget.value = null;
  stopPv();
  clearHint();
  // Reset the PV-change guard so a fresh hover (even on the same
  // suggestion) starts from a known-empty fingerprint and the
  // initial seed in `onDiskEnter` is the only authority.
  prevPvFingerprint = '';
}

/**
 * Dispatches the click to one of two affordances:
 *  - Modifier-held click (Ctrl on Win/Linux, Cmd on Mac) emits
 *    `paste-pv` with the suggestion's full PV.
 *  - Plain left-click emits `move` with the suggestion's
 *    coordinate, matching the historical behaviour.
 * Middle-click is handled separately on `mousedown` because
 * `click` events are unreliable for the middle button across
 * browsers — see `utils/modifier-key.ts`.
 */
function onSuggestionClick(event: MouseEvent, suggestion: SuggestionDisk) {
  const target = createSuggestionTarget(suggestion);
  if (target === null) {
    onLeave();
    return;
  }
  if (isPasteClick(event)) {
    emit('paste-pv', getAnnotatedPv(target));
  } else {
    emit('move', suggestion.x, suggestion.y);
  }
  onLeave();
}

/**
 * Middle-button mousedown handler. Vue's `@click.middle` does not
 * reliably fire across browsers; binding on `mousedown` and
 * filtering on `button === 1` is the portable shape. The
 * `preventDefault()` suppresses the platform default (auto-scroll
 * cursor on Win/Linux).
 */
function onSuggestionMousedown(event: MouseEvent, suggestion: SuggestionDisk) {
  if (!isMiddleButtonMousedown(event)) return;
  event.preventDefault();
  const target = createSuggestionTarget(suggestion);
  if (target !== null) emit('paste-pv', getAnnotatedPv(target));
  onLeave();
}

function isHoveredSuggestion(suggestion: SuggestionDisk): boolean {
  const resolution = hoverResolution.value;
  return resolution.kind === 'resolved'
    && resolution.suggestion.x === suggestion.x
    && resolution.suggestion.y === suggestion.y;
}

// ── SVG Geometry ──────────────────────────────────────────────────────────────

const pad    = computed(() => BOARD_PX / (props.boardSize + 1));
const cell   = computed(() => (BOARD_PX - 2 * pad.value) / (props.boardSize - 1));
const stoneR = computed(() => cell.value * STONE_RADIUS_RATIO);
const safeUid = computed(() => props.boardId.replace(/[^a-z0-9]/gi, ''));

function toSvg(x: number, y: number): { x: number; y: number } {
  return {
    x: pad.value + x * cell.value,
    y: pad.value + (props.boardSize - 1 - y) * cell.value,
  };
}

// CSS `transition` is banned (ledger row 1506, no carve-outs): the
// opacity fade this module drives is no longer painted via a CSS
// transition on the `opacity` style — it snaps instantly to its
// target value. The `moveSuggestionsFadeMs` prop above is unrelated
// to this comment's original subject (`pvCfg.fadeDurationMs`, the
// PV-fade knob) and is left as-is here. The PV-fade knob itself was
// removed outright (wiki2-pv-fade-knob) rather than kept as inert
// timing logic — see `use-pv-animation.ts`'s file header.
</script>

<template>
  <svg
    :viewBox="`0 0 ${TOTAL_PX} ${TOTAL_PX}`"
    class="suggestions-overlay"
    aria-hidden="true"
    @wheel="manualNavigation.onWheel"
  >
    <defs>
      <radialGradient :id="`gb-${safeUid}`" cx="35%" cy="30%" r="50%">
        <stop offset="0%" stop-color="#666" />
        <stop offset="100%" stop-color="#111" />
      </radialGradient>
      <radialGradient :id="`gw-${safeUid}`" cx="35%" cy="30%" r="50%">
        <stop offset="0%" stop-color="#fff" />
        <stop offset="100%" stop-color="#d0d0d0" />
      </radialGradient>
    </defs>

    <!-- Translate into the inner playing area so the toSvg / stoneR
         formulas above stay BoardDisplay-aligned without carrying the
         LABEL_BAND offset. -->
    <g :transform="`translate(${LABEL_BAND}, ${LABEL_BAND})`">

    <!-- 1. Suggestion Disks (Interactions) -->
    <g
      v-for="s in suggestions"
      :key="`sugg-${s.x}-${s.y}`"
      class="suggestion-group"
      @mouseenter="(e) => onDiskEnter(s, e)"
      @mouseleave="onLeave"
      @click="(e) => onSuggestionClick(e, s)"
      @mousedown="(e) => onSuggestionMousedown(e, s)"
      :style="{ pointerEvents: (isPreviewing && !isHoveredSuggestion(s)) ? 'none' : 'all' }"
    >
      <!-- Suggestion-ring/disk opacity swap is instant (CSS transition
           banned, ledger row 1506) — no fade, snaps to the target
           opacity on hover change. -->
      <circle
        v-if="s.clusterColor && (showTranspositionRings ?? true)"
        :cx="toSvg(s.x, s.y).x"
        :cy="toSvg(s.x, s.y).y"
        :r="stoneR * 1.01"
        fill="none"
        :stroke="s.clusterColor"
        stroke-width="2.5"
        :style="{
          opacity: (!isPreviewing || isHoveredSuggestion(s) || (s.clusterId !== undefined && s.clusterId === hoveredClusterId)) ? 0.8 : 0,
        }"
      />

      <circle
        :cx="toSvg(s.x, s.y).x"
        :cy="toSvg(s.x, s.y).y"
        :r="stoneR"
        :fill="s.color"
        class="suggestion-disk"
        :style="{
          opacity: isPreviewing ? 0 : 1,
        }"
      />
      <!--
        Labels hide on any hover (not just hovers of *other* suggestions):
        the hovered suggestion's disk fades to opacity 0 and is replaced
        by the PV preview stone at the same location, which renders its
        own move-number text. Showing both texts on one stone clutters
        the read.
      -->
      <text
        v-if="!isPreviewing"
        :x="toSvg(s.x, s.y).x"
        :y="toSvg(s.x, s.y).y + 1"
        class="suggestion-label"
        :font-size="stoneR * 0.59"
        dominant-baseline="middle"
        :fill="s.isBest ? '#003040' : '#000'"
      >{{ s.winrateLabel }}</text>
      <text
        v-if="s.isBest && !isPreviewing"
        :x="toSvg(s.x, s.y).x"
        :y="toSvg(s.x, s.y).y + stoneR * 0.62"
        class="suggestion-label"
        :font-size="stoneR * 0.58"
        dominant-baseline="middle"
        fill="#003040"
        opacity="0.75"
      >{{ s.scoreLabel }}</text>
    </g>

    <!-- 2. Animated PV Stones -->
    <g
      v-for="stone in displayStones"
      :key="`pv-${stone.moveNumber}`"
      class="pv-stone-group"
    >
      <circle
        :cx="toSvg(stone.x, stone.y).x"
        :cy="toSvg(stone.x, stone.y).y"
        :r="stoneR"
        :fill="stone.color === 'B' ? `url(#gb-${safeUid})` : `url(#gw-${safeUid})`"
        :stroke="stone.color === 'B' ? '#000' : '#aaa'"
        stroke-width="0.5"
        :style="{ opacity: stone.opacity }"
      />
      <text
        v-if="pvCfg.annotation !== 'none'"
        :x="toSvg(stone.x, stone.y).x"
        :y="toSvg(stone.x, stone.y).y + 1"
        class="pv-label"
        :font-size="stoneR * 0.82"
        dominant-baseline="middle"
        :fill="stone.color === 'B' ? '#e8e8e8' : '#1a1a1a'"
        :style="{ opacity: stone.opacity }"
      >{{ stone.moveNumber }}</text>
    </g>

    </g>
  </svg>
</template>

<style scoped>
.suggestions-overlay { position: absolute; top: 0; left: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; }
.suggestion-group { pointer-events: all; cursor: pointer; }
.suggestion-label, .pv-label { pointer-events: none; text-anchor: middle; font-family: var(--font-mono); font-weight: bold; user-select: none; }
.pv-stone-group { pointer-events: none; }
</style>
