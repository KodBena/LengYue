<!-- 
  src/components/board/BoardWidget.vue 
  License: Public Domain (The Unlicense)
-->
<script setup lang="ts">
import { computed, ref, toRaw } from 'vue';
import BoardDisplay from './BoardDisplay.vue';
import BoardHeatmapOverlay from './BoardHeatmapOverlay.vue';
import BoardVariationsOverlay from './BoardVariationsOverlay.vue';
import BoardDeltaAnnotation from './BoardDeltaAnnotation.vue';
import BoardStencilCoverOverlay from './BoardStencilCoverOverlay.vue';
import MoveSuggestions from './MoveSuggestions.vue';
import { useBoardAnalysisViewContext } from '../../composables/board/useBoardAnalysisViewContext';
import type { BoardState, NodeId, GameNode } from '../../types';
import { getBoardSize, decodeBoardArray } from '../../engine/util';
import { useScopedScroll } from '../../composables/useScopedScroll';
import { useNavigation } from '../../composables/useNavigation';
import { useSetupTools } from '../../composables/board/useSetupTools';
import { findPlacementOnActivePath } from '../../engine/navigator';
import { store } from '../../store';
import { ledger } from '../../state/analysis-ledger';

// ── Ownership overlay glue ───────────────────────────────────────────────────
// KataGo's `ownership` field comes back length size² in row-major order.
// The project follows KataGo's default convention: positive values
// indicate the *white* player expects to own that point; negative
// indicate black. Empirically verified against the live engine.
//
// The colorMap is shared across all three ownership sub-modes
// (continuous fill, discrete dots, stone liveness). For the liveness
// case, the call site encodes the disagreement-magnitude as a signed
// value — sign carries the opposing-stone colour, magnitude carries
// the confidence of the disagreement — and this same map paints it.
function ownershipColor(v: number): { fill: string; opacity: number } {
  const mag = Math.abs(v);
  // Dead-band threshold sourced from the registry leaf promoted in
  // the knob-registry Phase 6 magic-literals sweep (was a hardcoded
  // 0.05 literal). Below this magnitude the ownership signal is too
  // weak to render — paints transparent to prevent flicker as the
  // engine's confidence wavers around 0. Drives via the
  // `display.ownership-deadband-threshold` KnobDecl.
  const deadband = store.profile.settings.appearance.ownershipDeadbandThreshold;
  if (mag < deadband) return { fill: 'transparent', opacity: 0 };
  // Ownership overlay ceiling — sourced from the registry leaf
  // promoted in knob-registry Phase 3a (was a hardcoded 0.55 here
  // and at the magnitude multiplier; both still pull from the same
  // leaf so the "signal tops out at the same value it scales by"
  // coupling is preserved). The leaf is reactive — reads during
  // render trigger re-render on slider drag through the
  // `display.ownership-opacity-ceiling` KnobDecl.
  const ceiling = store.profile.settings.appearance.ownershipOpacityCeiling;
  return {
    fill: v > 0 ? '#fff' : '#000',
    opacity: Math.min(ceiling, mag * ceiling),
  };
}

// Liveness marker uses the conventional small-opposing-coloured-dot
// rendering inside the stone (Lizzie / KaTrain / Sabaki convention).
// The threshold filter at the call site has already gated to confident
// disagreement, so a flat near-opaque fill reads cleanly without the
// magnitude-modulated opacity that the territory overlays use.
function livenessColor(v: number): { fill: string; opacity: number } {
  // magic-literal: 0.95 liveness opacity — band-3 Go-bound visualization
  // decision. Higher than ownershipColor's ceiling because liveness
  // markers have already passed the registry-driven liveness-threshold
  // gate in `livenessCells` below, so the rendering can be near-opaque
  // without the magnitude-modulated fade territory overlays use.
  return { fill: v > 0 ? '#fff' : '#000', opacity: 0.95 };
}

const props = defineProps<{
  state: BoardState;
}>();

const emit = defineEmits<{
  (e: 'move', x: number, y: number): void;
  // Re-emitted from MoveSuggestions: modifier-click or middle-click
  // on a suggestion disc requests pasting that suggestion's PV
  // into the game tree as a sequential branch. The handler in
  // App.vue loops applyGoMove from the active board state.
  (e: 'paste-pv', pv: import('../../composables/board/use-pv-animation').PvMove[]): void;
}>();

const containerRef = ref<HTMLElement | null>(null);
const nav = useNavigation();
const setupTools = useSetupTools();

useScopedScroll(containerRef, (deltaY) => {
  if (deltaY > 0) nav.next();
  else nav.prev();
});

const boardSize = computed(() => getBoardSize(props.state));
const analysisViewContext = useBoardAnalysisViewContext(() => props.state.id);

const lastMovePoint = computed(() => {
  const currentNode = props.state.nodes[props.state.currentNodeId];
  return currentNode?.move ?? null;
});

// Decoded ownership cells reactive to the active-palette hash and the
// current node. Both the continuous and dots sub-modes consume this
// list; the liveness sub-mode consumes its sibling `livenessCells`.
const decodedOwnership = computed(() => {
  const context = analysisViewContext.value;
  if (context.kind !== 'ready') return null;
  const packet = ledger.getRaw(context.rawKey, props.state.currentNodeId);
  const raw = packet?.ownership;
  if (!raw) return null;
  return decodeBoardArray(raw, boardSize.value);
});

// Split into two variants because the continuous-mode shading
// extends across occupied vertices (rendered as an underlay
// INSIDE BoardDisplay's SVG, between hoshi and stones — the
// stones occlude the underlay's centers while the corners remain
// visible at the cell boundaries, giving the "spatial
// continuity" reading of the engine's ownership map). The
// dots-mode markers stay empty-only — discrete markers on
// stones aren't a meaningful signal.
const allOwnershipCells = computed(() => {
  return decodedOwnership.value ?? [];
});
const emptyOwnershipCells = computed(() => {
  const cells = decodedOwnership.value;
  if (!cells) return [];
  return cells.filter(({ x, y }) => !props.state.stones[`${x},${y}`]);
});

const continuousCells = computed(
  () => store.session.ui.overlayLayers.ownership.continuous ? allOwnershipCells.value : [],
);

const dotsCells = computed(
  () => store.session.ui.overlayLayers.ownership.dots ? emptyOwnershipCells.value : [],
);

// Stone-position cells where the engine's predicted owner disagrees
// with the stone's own colour. The encoded `value` is the raw
// ownership reading — its sign already addresses the colorMap toward
// the *opposing* colour (positive ownership = white-tint over a black
// stone; negative ownership = black-tint over a white stone).
const livenessCells = computed(() => {
  if (!store.session.ui.overlayLayers.ownership.liveness) return [];
  const cells = decodedOwnership.value;
  if (!cells) return [];
  // Liveness threshold sourced from the registry leaf promoted in
  // the knob-registry Phase 6 magic-literals sweep (was a hardcoded
  // `LIVENESS_THRESHOLD = 0.3` const). Below this magnitude the
  // engine is genuinely undecided about the region; the highlight
  // would flicker as packets arrive. Drives via the
  // `display.liveness-threshold` KnobDecl.
  const livenessThreshold = store.profile.settings.appearance.livenessThreshold;
  return cells.filter(({ x, y, value }) => {
    const stone = props.state.stones[`${x},${y}`];
    if (!stone) return false;
    return (stone === 'B' && value > livenessThreshold)
        || (stone === 'W' && value < -livenessThreshold);
  });
});

const currentMoveNumber = computed(() => {
  let count = 0;
  // Tightened from `string | null` to `NodeId | null`. The walk starts
  // at `props.state.currentNodeId` (which is NodeId) and proceeds via
  // `node.parent` (which is `NodeId | null`); the loose `string` was a
  // signature lie covering for the loose type. With the branded type,
  // the Record indexing on rawNodes[currId] is type-safe with no cast.
  let currId: NodeId | null = props.state.currentNodeId;
  const rawNodes = toRaw(props.state.nodes);
  while (currId) {
    // Explicit annotation breaks TS7022 circular inference. After
    // ADR-0001's readonly removal, TS can no longer use the readonly
    // hint to break the cycle between `node`'s inferred type and
    // `currId`'s reassignment from `node.parent`. Annotating `node`
    // breaks the cycle by removing one side of the inference.
    const node: GameNode | undefined = rawNodes[currId];
    if (!node) break;
    if (node.move?.type === 'place') count++;
    currId = node.parent;
  }
  return count;
});

// Per-coordinate move-number map for the active variation up to and
// including the current node. Walks the parent chain in reverse so
// the ordinal at "x,y" is the ordinal of the LAST placement-move at
// that coordinate — a later move overwrites an earlier one whose
// stone has since been captured and replaced. Setup stones from the
// root's AB/AW properties have no `move` event and aren't included.
// Returned undefined (not empty object) when the toggle is off so
// BoardDisplay's v-if cleanly skips the render branch.
// Tracks whether MoveSuggestions is currently previewing a PV
// (the user is hovering a suggestion). Used to suppress two
// overlays that describe the *real* game-tree state while a
// hypothetical PV preview is up, since both would conflict with
// the PV's own mental frame: the move-number annotation on actual
// played stones (`moveNumbersByCoord`, below) and
// `BoardVariationsOverlay`'s dashed visited-move/next-move rings
// (`:suppressed="pvHoverActive"` in the template — consumed at the
// top of that component's `markers` computed so it stays mounted
// across the hover transition rather than flickering via
// unmount/remount). The signal is a derived boolean from
// MoveSuggestions' `hoveredIndex !== null`, fired on the has-hover
// ↔ no-hover transition; see that component's `pv-preview-active`
// emit.
const pvHoverActive = ref(false);

const moveNumbersByCoord = computed((): Record<string, number> | undefined => {
  if (!store.session.ui.showStoneMoveNumbers) return undefined;
  if (pvHoverActive.value) return undefined;
  const rawNodes = toRaw(props.state.nodes);
  // Walk root → current first by collecting the parent chain, then
  // numbering forward. Walking forward via children is awkward
  // because of variation choices; the parent walk is unambiguous.
  const chain: NodeId[] = [];
  let currId: NodeId | null = props.state.currentNodeId;
  // Annotated exemption (local/hand-rolled-path-walk): this re-derives
  // getPath's root→current walk (then reverses) as a bare `NodeId[]`. It runs
  // on a `toRaw` snapshot inside a render-coupled computed (ADR-0010); routing
  // it through navigator.ts's `getPath` is sound but a perf-sensitive change
  // (the reactivity shape this computed reads is load-bearing), so it is the
  // branded-path-consolidation arc's work, named-as-debt here.
  // eslint-disable-next-line local/hand-rolled-path-walk -- render-coupled computed; route through getPath in the path-consolidation arc
  while (currId) {
    chain.push(currId);
    const node: GameNode | undefined = rawNodes[currId];
    if (!node) break;
    currId = node.parent;
  }
  chain.reverse();
  const result: Record<string, number> = {};
  let n = 0;
  for (const id of chain) {
    const node = rawNodes[id];
    if (!node) continue;
    if (node.move?.type === 'place') {
      n++;
      result[`${node.move.x},${node.move.y}`] = n;
    }
  }
  return result;
});

// Triangle marks (SGF `TR`) on the CURRENT node only — markup has no
// carry-forward to descendants (see `applyMarkup`'s doc comment), so
// unlike `moveNumbersByCoord` this reads a single node's properties,
// no parent-chain walk. Decoded from the SGF coordinate alphabet the
// rest of this component already uses (`String.fromCharCode`
// pairs — same convention `applySetup`/`applyMarkup` encode with).
const triangleMarks = computed((): { x: number; y: number }[] => {
  const currentNode = props.state.nodes[props.state.currentNodeId];
  const coords = currentNode?.properties.TR;
  if (!coords || coords.length === 0) return [];
  return coords.map(sgf => ({
    x: sgf.charCodeAt(0) - 97,
    y: boardSize.value - 1 - (sgf.charCodeAt(1) - 97),
  }));
});

/**
 * Board click, routed: with a setup tool armed, the click places (or
 * toggles off) that tool's element on the current node and does NOT
 * reach `useBoardMoveRouting` at all — setup edits are a distinct,
 * always-available editor action, not a move subject to the review
 * session's AWAITING_MOVE grading gate. `applyToolAt` returns `false`
 * when no tool is armed, and the click falls through to the normal
 * `move` emit exactly as before this feature existed.
 */
function onBoardClick(x: number, y: number) {
  if (setupTools.applyToolAt(x, y)) return;
  emit('move', x, y);
}

/**
 * Shift-click on a board vertex: navigate to the nearest node on
 * the active variation path that placed a stone at (x, y), backward
 * search first (the "where did this stone come from?" reading),
 * forward second (an empty intersection the active path plays
 * later). No-op when (x, y) is never played on the active line.
 * The helper resolves the target nodeId; `nav.goTo` performs the
 * navigation through the same `navigateTo` primitive the arrow-
 * key handlers compose on top of.
 */
function onShiftClick(x: number, y: number) {
  const targetId = findPlacementOnActivePath(props.state, x, y);
  if (targetId !== null) nav.goTo(targetId);
}
</script>

<template>
  <div ref="containerRef" class="board-widget-container">
    <BoardDisplay
      :size="boardSize"
      :stones="state.stones"
      :last-move="lastMovePoint"
      :show-labels="true"
      :move-numbers="moveNumbersByCoord"
      :underlay-cells="continuousCells"
      :underlay-color-map="ownershipColor"
      :triangles="triangleMarks"
      :ghost-stone-enabled="store.session.ui.showGhostStone"
      :turn="state.turn"
      @click="onBoardClick"
      @shift-click="onShiftClick"
    />
    <BoardHeatmapOverlay
      v-if="dotsCells.length > 0"
      :cells="dotsCells"
      :size="boardSize"
      :color-map="ownershipColor"
      shape="disc"
      :scale="0.3"
    />
    <BoardHeatmapOverlay
      v-if="livenessCells.length > 0"
      :cells="livenessCells"
      :size="boardSize"
      :color-map="livenessColor"
      shape="disc"
      :scale="0.13"
    />
    <!-- Leaf-sourced raw-ledger annotation (ADR-0010): the parent passes
         only nav-rate identity/geometry and the PV-preview suppression flag.
         Packet-rate stencilCover reads stay inside the leaf. -->
    <BoardStencilCoverOverlay
      v-if="store.session.ui.overlayLayers.ownership.stencilCover"
      :current-node-id="state.currentNodeId"
      :size="boardSize"
      :analysis-view-context="analysisViewContext"
      :suppressed="pvHoverActive"
    />
    <!-- Bound to the new global toggle -->
    <MoveSuggestions
      v-if="store.session.ui.showMoveSuggestions"
      :board-id="state.id"
      :current-node-id="state.currentNodeId"
      :board-size="boardSize"
      :analysis-view-context="analysisViewContext"
      :pv-config="store.session.ui.pvAnimation"
      :current-move-number="currentMoveNumber"
      :show-transposition-rings="store.session.ui.showTranspositionRings"
      :move-suggestions-fade-ms="store.profile.settings.appearance.moveSuggestionsFadeMs"
      @move="(x, y) => emit('move', x, y)"
      @paste-pv="(pv) => emit('paste-pv', pv)"
      @pv-preview-active="pvHoverActive = $event"
    />
    <!-- Game-tree variations overlay: stroke-only colored rings (or
         A/B/C lettered rings) for sibling variations from the
         current node, plus an optional gray ring at the next move
         on the active path. Independent of `showMoveSuggestions`
         since this is the user's own exploration state, not engine
         analysis. Mounted only when at least one of the two
         settings is on, so the off/off pair has zero runtime
         cost. -->
    <BoardVariationsOverlay
      v-if="store.session.ui.boardVariations !== 'off' || store.session.ui.showActiveNextMove"
      :state="state"
      :size="boardSize"
      :variations-mode="store.session.ui.boardVariations"
      :show-active-next-move="store.session.ui.showActiveNextMove"
      :analysis-view-context="analysisViewContext"
      :show-move-suggestions="store.session.ui.showMoveSuggestions"
      :suppressed="pvHoverActive"
    />
    <!-- Wiki Wanted #7 / #7.1: the just-played move's delta (vs its
         parent) + the child's visit count. Own leaf per ADR-0010
         read-locality — see BoardDeltaAnnotation's header. Structural
         props only (state, currentNodeId, mode); the leaf self-sources
         the per-packet delta/visit values. -->
    <BoardDeltaAnnotation
      v-if="store.session.ui.moveDeltaAnnotation !== 'off'"
      :state="state"
      :current-node-id="state.currentNodeId"
      :board-size="boardSize"
      :analysis-view-context="analysisViewContext"
      :mode="store.session.ui.moveDeltaAnnotation"
    />
  </div>
</template>

<style scoped>
.board-widget-container {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  justify-content: center;
  align-items: center;
}
</style>
