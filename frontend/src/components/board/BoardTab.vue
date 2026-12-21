<!--
  src/components/board/BoardTab.vue
  Tab item in the board-list rail. Carries the board's label, close
  button, and the analysis-meter rugplot.
  The board-tab hover events lease the docked preview to this tab instance.
  A tab releases that lease on pointer leave or before unmount.
  License: Public Domain (The Unlicense)
-->
<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted, onBeforeUnmount } from 'vue';
import { useI18n } from 'vue-i18n';
import { requireSingleTargetResizeObserver, type SingleTargetResizeObserverOwner } from '../../lib/resize-observer-owner';
import { getIntensityColorLinear } from '../../engine/suggestion-colors';
import { store } from '../../store';
import type { BoardId, BoardState } from '../../types';
import { ledger } from '../../state/analysis-ledger';
import { useVariationPathFor } from '../../composables/board/useVariationPath';
import { useBoardAnalysisViewContext } from '../../composables/board/useBoardAnalysisViewContext';
import { useThrottledSnapshot } from '../../composables/useThrottledSnapshot';
import { BOARD_TAB_RUGPLOT_REDRAW_THROTTLE_MS } from '../../lib/timing';
import { resolveGameName, resolveGameTabMetadata } from '../../engine/util';

const props = defineProps<{
  state: BoardState;
  isActive: boolean;
  reviewState?: 'ACTIVE' | 'INTERMISSION' | 'COMPLETE' | null;
}>();
// No `index` prop: the "Board N" ordinal is rendered as a CSS counter (see the
// `.tab-label-num` rule), so a close-induced reindex renumbers the labels on
// reflow without re-rendering — which is what lets the parent drop `index` from
// the BoardTab v-memo key (fix-boardtab-vmemo-index-key; the O(N²) close
// re-render storm in the close-at-scale postmortem).

// Events carry this tab's OWN board id so the parent can bind STABLE handlers
// (one function reference, not a per-`v-for`-item closure). A per-item inline
// handler (`@click="activate(board)"`) is a fresh closure on every parent
// render, which makes Vue's `shouldUpdateComponent` re-render every tab on every
// parent re-render — the real driver of the O(N²) close-render storm (the
// close-at-scale postmortem; v-memo only masked it for the nav case). With id-
// carrying events + stable parent handlers, an unchanged tab's props are
// referentially stable, so the keyed diff skips it.
const emit = defineEmits<{
  (e: 'activate', id: BoardId): void;
  // Renamed from 'close' (ADR-0019 audit S6): the parent no longer wires
  // this straight to the store's closeBoard — it's a REQUEST that the
  // parent may gate behind a confirm modal first (C10 — irreversible
  // actions guarded). The event name says so.
  (e: 'request-close', id: BoardId): void;
  (e: 'hover-enter', id: BoardId, ownerToken: symbol): void;
  (e: 'hover-leave', id: BoardId, ownerToken: symbol): void;
}>();

// ── Accessible tab name (ADR-0019 audit S11) ──────────────────────────────
// The visible "Board N" ordinal stays a CSS counter (see `.tab-label-num`
// below) — that's the deliberate perf choice that avoids a Vue re-render on
// every close-induced reflow, and this fix does not touch it. What was
// missing is the accessibility channel: a screen reader (or find-in-page,
// or copy-paste) sees only the literal word "Board" repeated across every
// tab, with no way to tell 92 tabs apart.
//
// `displayName` is bound to `aria-label`/`title` only — never rendered as
// DOM text in the counter's place — so it does NOT reintroduce the O(N²)
// close-render cost the counter exists to avoid: this is a single scalar
// attribute per tab, not a per-move v-for. It reads `resolveGameName`
// (the same GN → EV → sourceFileName → date-stamped-fallback ladder
// `useMetadata`/`useMinting` already use as the SSOT for "this board's
// name"), which only depends on the ROOT node's properties + the source
// filename — both are written once at SGF-load time, not per move and not
// per analysis packet, so this computed does not subscribe to anything
// high-frequency. It changes when a board's identity changes (load/close),
// not on the ~4 Hz colour-update cadence the canvas escape above exists to
// dodge.
const displayName = computed<string>(() => resolveGameName(props.state));
const tabMetadata = computed(() => resolveGameTabMetadata(props.state));
const { t } = useI18n({ useScope: 'global' });

const hoverSummary = computed(() => {
  const metadata = tabMetadata.value;
  return [
    displayName.value,
    metadata.blackPlayer ? t('boardTab.metadata.black', { name: metadata.blackPlayer }) : undefined,
    metadata.whitePlayer ? t('boardTab.metadata.white', { name: metadata.whitePlayer }) : undefined,
    metadata.event && metadata.event !== displayName.value
      ? t('boardTab.metadata.event', { value: metadata.event })
      : undefined,
    metadata.date ? t('boardTab.metadata.date', { value: metadata.date }) : undefined,
    metadata.result ? t('boardTab.metadata.result', { value: metadata.result }) : undefined,
    metadata.komi ? t('boardTab.metadata.komi', { value: metadata.komi }) : undefined,
    metadata.rules ? t('boardTab.metadata.rules', { value: metadata.rules }) : undefined,
  ].filter((line): line is string => line !== undefined).join(String.fromCharCode(10));
});

// A hover preview is a session owned by this BoardTab instance, not by the
// BoardId alone. The parent compares this token on release, so a delayed leave
// from an old virtualized tab cannot clear a newer tab's preview.
const hoverOwnerToken = Symbol('BoardTabHoverOwner');
let pointerWithin = false;

function onHoverEnter(): void {
  if (pointerWithin) return;
  pointerWithin = true;
  emit('hover-enter', props.state.id, hoverOwnerToken);
}

function releaseHoverOwner(): void {
  if (!pointerWithin) return;
  pointerWithin = false;
  emit('hover-leave', props.state.id, hoverOwnerToken);
}

// A virtualized tab may leave the DOM without delivering mouseleave. Release
// while the parent listener still exists; onUnmounted is too late to make the
// event channel a reliable teardown obligation.
onBeforeUnmount(releaseHoverOwner);

// Path from the OWN board object (props.state), NOT the id wrapper: the wrapper
// resolves through `boardsById`, which invalidates on every board-set change
// (any close) and would re-walk this tab's path on every close — O(N²) over the
// rail (CPU-profiled as ≈ half the close-at-scale close phase). props.state is
// stable across a sibling's close, so this only re-walks when THIS board moves.
const path = useVariationPathFor(() => props.state);
const analysisViewContext = useBoardAnalysisViewContext(() => props.state.id);

// ── Throttled rugplot source (per-node visit scan) ────────────────────
// `rugPlot` below colours a per-move depth meter from every node on the path
// — an O(path) colour-LUT walk, and the per-node ledger version refs bump on
// essentially every analysis packet, so without coalescing the whole meter
// recolours ~16/s. Split the work: `rugVisits` is the cheap,
// per-packet-reactive half (map lookups, no colour maths); a throttled
// snapshot of it — the shared subscriber-projection mechanism — drives the
// colour walk + re-render at the family ~4 Hz cadence while the meter still
// tracks ongoing analysis.
const rugVisits = computed<number[]>(() => {
  const context = analysisViewContext.value;
  if (context.kind !== 'ready') return path.value.map(() => 0);
  return path.value.map(id => ledger.getRaw(context.rawKey, id)?.rootInfo?.visits ?? 0);
});
const displayedVisits = useThrottledSnapshot(rugVisits, BOARD_TAB_RUGPLOT_REDRAW_THROTTLE_MS);

// Per-node analysis depth, surfaced as a colour stripe per move along
// the active variation. Derived from the throttled `displayedVisits`
// snapshot above (not the live ledger), so the colour-LUT walk runs at the
// snapshot's ~4 Hz rather than per packet.
//
// Three visual decisions distinct from how the intensity gradient is
// consumed elsewhere (move suggestions, ColorDebugStrip):
//
//   • Target floor is the user-configured ponder ceiling
//     (`engine.katago.ponderMaxVisits`, default 2,000,000; tunable
//     via the registry editor and applied as `maxVisits` in
//     analysis-service's ponder mode). A deeper user-specified
//     `analyzeRange` target wins. Without the floor, the meter
//     saturates instantly on ponder when the user hasn't run a
//     range analysis, because the default `state.maxVisitsTarget`
//     is 1000. The pre-v1.0.20 shape pinned this to a hardcoded
//     100,000 constant; after the v1.0.20 surfacing the analysis
//     service goes deeper than that on ponder, so the meter
//     saturated 20× too quickly. SSOT: same setting both ends
//     consume.
//
//   • Logarithmic compression on visits → t. Linear `visits / target`
//     would put the entire 1k–10k–100k progression into the bottom
//     decile; log mapping spreads each ~10× of visits across roughly
//     equal slices of t, so the colour gradates smoothly as ponder
//     accumulates. `log1p` keeps `visits === 0 → t = 0` clean.
//
//     Distinct from the timeline-panel rug-plot's quantile mapping:
//     the rail meter answers "how deep has analysis gone on this
//     board, on an absolute scale anchored to the configured
//     ceiling?" — magnitude information is the point. The timeline-
//     panel rug-plot answers "which turns in this game got
//     relatively more attention than others?" — rank-position
//     information is the point. Different questions, different
//     mappings; the shared SSOT is the gradient LUT
//     (`getIntensityColorLinear`), the transparent-for-zero rule,
//     and the ponder-ceiling reference.
//
//   • The linear (non-ECDF) variant of the gradient is the right fit
//     here. The ECDF variant remaps `t` through the visit-ratio
//     population's CDF — calibrated for "this move's share of visits
//     at a node," not for "fraction of an absolute target." Feeding
//     log-compressed `visits / target` through the ECDF would just
//     collapse our practical range onto a narrow band of the LUT, so
//     the colour wouldn't change as ponder progressed. `getIntensity-
//     ColorLinear` walks the LUT uniformly with `alpha = 1`, giving
//     hue-only depth signalling at full visibility.
//
//   • Unanalyzed nodes (`visits === 0`) render as transparent so the
//     meter's dark background shows through. Encoding "no data" as a
//     specific gradient endpoint would lie about the absence.
const rugPlot = computed<string[]>(() => {
  const visitsList = displayedVisits.value;
  if (visitsList.length === 0) return [];
  const ponderCeiling = store.profile.settings.engine.katago.ponderMaxVisits;
  const target = Math.max(props.state.maxVisitsTarget ?? 0, ponderCeiling);
  const targetLog = Math.log1p(target);
  return visitsList.map((visits) => {
    if (visits === 0) return 'transparent';
    const t = Math.min(1, Math.log1p(visits) / targetLog);
    return getIntensityColorLinear.value(t, 1);
  });
});

// ── Canvas rendering ──────────────────────────────────────────────────────
// The meter was previously one <div> per path move (v-for over rugPlot) with a
// per-slice i18n :title — so a 300-move game rebuilt ~300 vnodes + ~300 t()
// calls on *every* re-render, and reading rugPlot in the template meant every
// 4 Hz colour update re-rendered the whole tab (BoardTab was the single most
// expensive component render in the combined-stress profile, ~7.6ms/render).
//
// A canvas needs none of that: the meter is a fixed ~86×4px strip with no
// per-slice layout, scaling, or interaction (the per-slice tooltip was
// sub-pixel and unusable, so it's dropped). The draw is imperative and runs at
// the existing 4 Hz throttle, entirely off Vue's render path — so the template
// no longer reads rugPlot and the tab stops re-rendering on colour updates.
// (Same reasoning HeatmapChart uses for its canvas renderer over per-cell SVG.)
const meterRef = ref<HTMLCanvasElement | null>(null);
let meterW = 0; // CSS px, cached from the ResizeObserver (avoids a layout read per draw)
let meterH = 0;
let resizeObs: SingleTargetResizeObserverOwner | null = null;

function drawMeter(): void {
  const canvas = meterRef.value;
  if (!canvas || meterW === 0 || meterH === 0) return;
  const dpr = window.devicePixelRatio || 1;
  const bw = Math.max(1, Math.round(meterW * dpr));
  const bh = Math.max(1, Math.round(meterH * dpr));
  if (canvas.width !== bw) canvas.width = bw;
  if (canvas.height !== bh) canvas.height = bh;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, bw, bh); // transparent slices → the CSS background shows through

  const colors = rugPlot.value;
  const n = colors.length;
  if (n === 0) return;
  const sliceW = bw / n;
  for (let i = 0; i < n; i++) {
    if (colors[i] === 'transparent') continue;
    const x0 = Math.floor(i * sliceW);
    const x1 = Math.floor((i + 1) * sliceW);
    ctx.fillStyle = colors[i];
    ctx.fillRect(x0, 0, Math.max(1, x1 - x0), bh);
  }
}

onMounted(() => {
  const canvas = meterRef.value;
  if (!canvas) return;
  resizeObs = requireSingleTargetResizeObserver(() => {
    // Reads inside the RO callback are post-layout, so no forced reflow.
    meterW = canvas.clientWidth;
    meterH = canvas.clientHeight;
    drawMeter();
  });
  resizeObs.setTarget(canvas);
  // Seed once (the RO callback fires async).
  meterW = canvas.clientWidth;
  meterH = canvas.clientHeight;
  drawMeter();
});

// rugPlot is consumed only here (not in the template), so 4 Hz colour updates
// drive an imperative redraw, not a Vue re-render.
watch(rugPlot, drawMeter);

onUnmounted(() => {
  resizeObs?.dispose();
  resizeObs = null;
});
</script>

<template>
  <div
    class="thumb-container"
    @click="emit('activate', state.id)"
    @mouseenter="onHoverEnter"
    @mouseleave="releaseHoverOwner"
  >
    <!-- `.tab-thumb-wrap` carries the active/review visual state (border,
         background, glow) that used to live directly on `.tab-thumb`; it now
         also owns the `position: relative` anchor for `.close-board-btn`'s
         absolute offset. `.tab-thumb` became a real <button> (ADR-0019 audit
         S6 — keyboard-reachable tab selection, standard Enter/Space
         activation, native tab-order presence) and a <button> cannot legally
         nest another <button>, so `.close-board-btn` moved out to be its
         sibling instead of `.tab-thumb`'s child. Visually unchanged: the
         close button still overlaps the same corner at the same offset. -->
    <div
      class="tab-thumb-wrap"
      :class="{
        active: isActive,
        'review-active': reviewState === 'ACTIVE',
        'review-intermission': reviewState === 'INTERMISSION',
        'review-complete': reviewState === 'COMPLETE'
      }"
    >
      <button
        type="button"
        class="tab-thumb"
        :aria-label="displayName"
        :aria-description="hoverSummary"
        :aria-current="isActive ? 'true' : undefined"
        :title="hoverSummary"
      >
        <!-- "Board N": the localized word comes from i18n (relabels on a language
             switch — the parent's v-memo carries `locale`), the number is a CSS
             counter so it renumbers on a close-induced reflow with no Vue render.
             `aria-hidden` on the counter span: the visible ordinal is positional
             (renumbers on close) and carries no stable identity, so it is
             excluded from the accessible name — the button's `aria-label` above
             (the resolved game name / stable fallback) is the real name a
             screen reader announces. -->
        <i18n-t keypath="boardTab.label" tag="span" class="tab-label" scope="global" aria-hidden="true">
          <template #n><span class="tab-label-num" /></template>
        </i18n-t>
      </button>
      <button
        type="button"
        class="close-board-btn"
        @click.stop="emit('request-close', state.id)"
        :title="$t('boardTab.close')"
        :aria-label="$t('boardTab.closeAria', { name: displayName })"
      >
        <span class="close-icon" aria-hidden="true">×</span>
      </button>
    </div>

    <div class="indicator-row">
      <canvas ref="meterRef" class="analysis-meter"></canvas>
    </div>
  </div>
</template>

<style scoped>
/* magic-literal: 86px sidebar-tab outer width (iter-21). Was 88
   across both `.thumb-container` and `.tab-thumb`; hoisted into a
   single scoped CSS custom property `--tab-width` so the two
   consumers can't drift. 86 trims 2px back to the gutter inside
   `#sidebar-widget` (currently 90px wide → 4px total gutter at this
   value), giving the chrome a tighter wrap without crowding the
   tab-label. `.thumb-container` sets the var; `.tab-thumb` (a
   descendant) inherits it through the cascade. If you retune, the
   sidebar width in `SidebarWidget.vue` (`#sidebar-widget`) needs to
   keep at least 2-4px of headroom over this value for the gutter
   to read as breathing room. The 32px height on `.tab-thumb` is
   separate — the thumb's portrait/landscape aspect (88×32 → now
   86×32) reads as a short label band rather than a card. */
/* padding-top: 10px absorbs .close-board-btn's `top: -10px` overshoot (see
   that rule's comment) INSIDE this element's own box, so the button's
   rendered top edge never sits negative relative to `.thumb-container` —
   load-bearing for the virtualized rail in SidebarWidget.vue: `.thumb-list`
   there is a real scroll/clip container (`overflow-y: auto`, and per CSS 2.1
   §11.1.1 the un-authored `overflow-x` computes to `auto` too once one axis
   is non-visible), so whichever tab is scrolled flush to the container's own
   top edge has anything poking above ITS OWN box clipped outright — this is
   true for every tab that becomes flush-topmost (e.g. via `scrollToIndex`
   snapping a newly-activated board into view), not only the rail's first
   tab, so a one-time buffer at the top of the whole scrollable list (the
   naive fix) only protects tab index 0 and silently leaves every other tab
   unprotected once scrolled to. This per-tab padding is a real, disclosed
   visual change (a uniform 10px gap now separates each tab; they previously
   sat flush) but is included in `offsetHeight`, so `SidebarWidget.vue`'s
   `tabHeight` self-correction (measuring `.thumb-container.offsetHeight` in
   `onMounted`) absorbs it automatically — no separate height-math
   compensation needed. Investigation: `.claude/dispatch-reports/
   ui-defects-investigation.md`, Defect 4. Does NOT move `.close-board-btn`
   itself or change its offset relative to `.tab-thumb-wrap` — the detached
   half-overlapping-corner look is unchanged.

   Bumped from 6px to 10px in the ADR-0019 audit S6 dispatch: the close
   button's hit area grew from 16x16 to 24x24 (C21) while its visible
   circle stayed 16x16, which widened the button's own top overshoot from
   6px to 10px (see .close-board-btn's comment) — the padding must track
   the HIT AREA's overshoot, not the visible circle's, since a wider
   invisible-until-hover/focus hit box scrolled flush-topmost would
   otherwise get its keyboard-focusable region clipped even though nothing
   visibly changes until it's focused or hovered. */
.thumb-container {
	--tab-width: 86px;
	display: flex;
	flex-direction: column;
	align-items: center;
	width: var(--tab-width);
	padding-top: 10px;
	counter-increment: boardtab;
}

/* `.tab-thumb-wrap` carries the box + active/review visual state that used
   to live directly on `.tab-thumb` (ADR-0019 audit S6 — see the template
   comment for why the button-nesting constraint forced this split). It is
   the `position: relative` anchor `.close-board-btn` offsets against, so
   the button's rendered corner position is unchanged from before the
   split.

   `overflow: visible` is declared explicitly, not left to the default,
   because `.close-board-btn` below deliberately overshoots this box's own
   top and right edges (the "detached affordance" look) — an
   `overflow: hidden` on this element clips the button along its
   rectangular edges, producing a crescent-shaped clip on the button's
   circular border (ui-fix-4b-tab-clip.md: a stale global `.tab-thumb`
   rule in style.css, dead since BoardTab's pre-rewrite 88x88-card design,
   set `overflow: hidden` and this scoped rule never overrode that one
   property, so the cascade let it through even though every other
   property here won on specificity — the dead global rule has been
   removed, but this declaration is kept as defense-in-depth so a future
   global rule touching this box can't silently reintroduce the same
   clip). */
.tab-thumb-wrap {
  /* width: var(--tab-width); */
  /* height: 32px; */
  border: 1px solid var(--surface-3);
  background: var(--surface-0);
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  /* border-radius: var(--radius-default); */
  overflow: visible;
}

/* The selection surface itself: a real <button> (ADR-0019 audit S6) so
   board selection is standard-keyboard-reachable (Tab to focus, Enter/
   Space to activate) rather than only a bare `<div @click>`. No border/
   background of its own — `.tab-thumb-wrap` (its parent) already paints
   the box this button fills; a second border here would double it up. */
.tab-thumb {
  width: 100%; height: 100%; border: none; background: transparent; padding: 0;
  cursor: pointer; display: flex; align-items: center; justify-content: center;
  border-radius: var(--radius-default);
  font: inherit;
  font-family: var(--font-mono);
  color: inherit;
}
/* Visible keyboard-focus ring (ADR-0019 audit S6/C17 — the tab previously
   had no focusable element at all, so there was nothing to show a focus
   indicator on). Browser default `outline` would work too, but an explicit
   rule keeps the ring legible against `.tab-thumb-wrap`'s own border. */
.tab-thumb:focus-visible {
  outline: 2px solid var(--accent-primary); outline-offset: 1px;
}

.tab-label { font-size: var(--text-emphasis); color: var(--text-0); font-weight: bold; pointer-events: none; }
/* The "Board N" ordinal as a CSS counter: `.thumb-list` (SidebarWidget) resets
   `boardtab`, each `.thumb-container` increments it, so the number is the tab's
   1-based DOM position and renumbers on a close-induced reflow WITHOUT a Vue
   re-render. This is the half of fix-boardtab-vmemo-index-key that lets the
   parent drop `index` from the v-memo key (the O(N²) close storm). */
.tab-label-num::before { content: counter(boardtab); }
.tab-thumb-wrap:hover .tab-label { color: var(--text-0); }

.tab-thumb-wrap.active {
  background: var(--surface-2);
  /* magic-literal: 3px active-edge geometry. The same edge dimension is
     the accent stroke width, its vertical inset, and the text-free inline
     gutter that keeps the marker out of the centered "Board N" label.
     This is a one-off tab affordance below the 4px spacing tier; it has no
     second consumer that would justify promoting it into the substrate. */
  --board-tab-active-marker-edge: 3px;
  padding-inline-start: var(--board-tab-active-marker-edge);
}

/* Independent active-board annotation: review status keeps its own border
   colours, while the active board always has one high-contrast, persistent
   marker. The marker is decorative; aria-current carries the semantic state.
   The inline-start gutter above is part of the layout contract: the absolute
   marker occupies that reserved padding, never the button's text box. */
.tab-thumb-wrap.active::before {
  content: "";
  position: absolute;
  top: var(--board-tab-active-marker-edge);
  bottom: var(--board-tab-active-marker-edge);
  inset-inline-start: 0;
  width: var(--board-tab-active-marker-edge);
  background: var(--accent-primary);
  pointer-events: none;
}
/* wC-contrast (F9): readable text is --text-0, not accent-primary — 2.08:1 in the default cluster theme. */
.tab-thumb-wrap.active .tab-label { color: var(--text-0); }

.tab-thumb-wrap.review-active { border-color: var(--review-active); }
.tab-thumb-wrap.review-intermission { border-color: var(--review-intermission); }
.tab-thumb-wrap.review-complete { border-color: var(--review-complete); }

.tab-thumb-wrap.active.review-active { border-width: 3px; }
.tab-thumb-wrap.active.review-intermission { border-width: 3px; }
.tab-thumb-wrap.active.review-complete { border-width: 3px; }

/* magic-literal: .close-board-btn's `top: -10px; right: -10px` on a 24x24
   button keeps the same VISIBLE circle position as the pre-audit 16x16
   button at `top: -6px; right: -6px` (center offset unchanged: -6 - (24-16)/2
   = -10), while widening the actual hit target to the C21 floor (24x24 CSS
   px) — the audit measured the old target at 16x16 half-hanging off the
   corner. `.close-icon` inside carries the ORIGINAL 16x16 visible circle
   (background/border/radius), centered in the button via flex, so the
   click/tap area grows without changing what's drawn.

   `.thumb-container`'s `padding-top` (below) must absorb THIS overshoot,
   not the pre-audit 6px one: the wider 24x24 hit box overshoots its
   `.tab-thumb-wrap` parent's top edge by 10px, not 6px, so the padding-top
   compensation was widened from 6px to 10px in the same change — see that
   rule's comment. Left at the old 6px, the top-scrolled tab in the
   virtualized rail would clip 4px off the ENLARGED (now invisible-until-
   hover, but still keyboard-focusable) hit area, silently reintroducing a
   narrower version of ui-defects-investigation.md Defect 4 for exactly the
   keyboard-focus case this dispatch's C21 fix exists to serve. */
.close-board-btn {
  position: absolute; top: -10px; right: -10px;
  width: 24px; height: 24px; border: none; background: transparent; padding: 0;
  display: flex; align-items: center; justify-content: center;
  cursor: pointer; opacity: 0;
}
.close-icon {
  width: 16px; height: 16px; font-size: var(--text-emphasis); line-height: 1;
  background: var(--surface-3); color: var(--text-0); border: 1px solid var(--border-3); border-radius: var(--radius-circle);
  display: flex; align-items: center; justify-content: center;
}

.tab-thumb-wrap:hover .close-board-btn { opacity: 1; }
/* :focus-visible OVERRIDES the opacity:0 hover-reveal (ADR-0019 audit S6 —
   the audit's exact finding: a `:hover`-only reveal paints the keyboard
   focus indicator on an invisible element). A keyboard user tabbing to the
   close button must see it before activating it. */
.close-board-btn:focus-visible {
  opacity: 1;
}
.close-board-btn:focus-visible .close-icon {
  outline: 2px solid var(--accent-primary); outline-offset: 1px;
}

.indicator-row {
  width: 100%;
  height: 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  /* margin-top: 2px; */
  padding: 0 var(--space-tight);
}

/* magic-literal: .analysis-meter's `border-radius: 1px` is a hairline
   rounding that softens the meter's corners without making them visibly
   rounded — below the substrate's smallest tier (3px). Intentional fine
   detail on a 4px-tall element. */
.analysis-meter {
  flex: 1; height: 4px; background: var(--surface-0); border-radius: 1px;
  display: block; overflow: hidden;
}
</style>
