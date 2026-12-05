<!--
  src/components/tree/HorizontalTimelineVisualizer.vue
  License: Public Domain (The Unlicense)
-->
<template>
  <div 
    ref="containerRef"
    class="timeline-container"
    @mousedown="onContainerMouseDown"
    @touchstart.passive="onContainerMouseDown"
  >
    <!-- Grid Lines -->
    <div class="grid-lines">
      <div 
        v-for="i in 10" 
        :key="i" 
        class="grid-line" 
        :style="{ left: `${i * 10}%` }"
      ></div>
    </div>

    <!-- Data Track (Rug Plot Style) — drawn on a canvas off the Vue render
         path. Previously an <svg> with one <stop> per turn + a <rect>/
         <linearGradient> per segment (~N SVG nodes rebuilt every render);
         see the script's drawTrack for the canvas reproduction. The
         per-segment click is preserved via the canvas mousedown handler;
         the per-segment hover-brighten is dropped (a minor affordance not
         worth a mousemove redraw loop). -->
    <canvas
      ref="dataCanvas"
      class="data-svg"
      @mousedown.stop="onDataMouseDown"
      @touchstart.stop.passive="onDataMouseDown"
    ></canvas>

    <!-- Selection Slider -->
    <div
      class="selection-slider"
      :style="sliderStyle"
      @mousedown.stop="onSliderMouseDown"
      @touchstart.stop.passive="onSliderMouseDown"
    >
      <div 
        class="handle handle-left"
        @mousedown.stop="onHandleMouseDown($event, 'left')"
        @touchstart.stop.passive="onHandleMouseDown($event, 'left')"
      >
        <div class="handle-bar"></div>
      </div>

      <div 
        class="handle handle-right"
        @mousedown.stop="onHandleMouseDown($event, 'right')"
        @touchstart.stop.passive="onHandleMouseDown($event, 'right')"
      >
        <div class="handle-bar"></div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted, toRefs } from 'vue';
import { requireSingleTargetResizeObserver, type SingleTargetResizeObserverOwner } from '../../lib/resize-observer-owner';
import { useTimelineLogic, type Segment } from '../../composables/analysis/useTimelineLogic';
import { getIntensityColorLinear } from '../../engine/suggestion-colors';

interface Props {
  dataVector: number[];
  modelValue: [number, number];
  /**
   * Color-mode controls how per-position visit counts are mapped to
   * the intensity gradient:
   *
   *   - `global`            — pass raw value through `Math.min(1, v)`.
   *     Outliers (e.g., extended ponder on one position) saturate at
   *     the top and squash everything else to near-zero. Cheap but
   *     dominated by long-tail extrema.
   *   - `segment-normalized` — min-max within each contiguous segment.
   *     Parametric: assumes [min, max] is the meaningful scale anchor.
   *     A single 100× outlier still dominates the range; non-outlier
   *     turns render near the bottom of the gradient.
   *   - `quantile`          — non-parametric rank-based mapping. Each
   *     value maps to its empirical-CDF position (midrank for ties)
   *     across the segment's values, in [0, 1]. Robust to outliers:
   *     the heaviest-pondered turn gets quantile≈1, the next gets
   *     quantile≈(n−1)/n, etc., spread across the gradient regardless
   *     of magnitude ratios. Trade-off: scale information is lost
   *     (a 100× outlier and a 10000× outlier both render as the
   *     top quantile). Right call for analysis-intensity
   *     visualisations where ponder can produce wildly skewed
   *     distributions and the operator wants rank order, not
   *     absolute magnitude.
   *   - `aggregate`         — single color per segment (mean-of-segment).
   *     For segment-level summaries; not per-position.
   */
  colorMode?: 'global' | 'segment-normalized' | 'quantile' | 'aggregate';
}

const props = withDefaults(defineProps<Props>(), {
  colorMode: 'global'
});

const emit = defineEmits<{
  (e: 'update:modelValue', value: [number, number]): void;
  (e: 'segmentClick', segment: Segment): void;
}>();

const { dataVector } = toRefs(props);
const { segments } = useTimelineLogic(dataVector);

const containerRef = ref<HTMLElement | null>(null);
const dragMode = ref<'none' | 'move' | 'jump' | 'resize-left' | 'resize-right'>('none');
const startX = ref(0);
const hasMoved = ref(false);
const startRange = ref<[number, number]>([0, 0]);
const MIN_RANGE_SIZE = 1;
const DRAG_THRESHOLD = 3;

const sliderStyle = computed(() => {
  const total = props.dataVector.length;
  if (total === 0) return { display: 'none' };
  const left = (props.modelValue[0] / total) * 100;
  const width = ((props.modelValue[1] - props.modelValue[0]) / total) * 100;
  return { left: `${left}%`, width: `${width}%` };
});

const handleSegmentClick = (segment: Segment) => {
  emit('update:modelValue', [segment.start, segment.end]);
  emit('segmentClick', segment);
};

// Use the perceptually-uniform CIELAB visit-intensity LUT — the
// same gradient that drives the move-suggestion overlay and the
// BoardTab analysis-meter rugplot. The previous categorical
// mapping (sky-400 / amber-400 / slate-400 by threshold) was a
// long-standing visual bug in this band-1 component; replacing
// it puts the rug-plot here visually consistent with the rest of
// the app's analysis-depth signalling. Zero values render
// transparent so unanalyzed gaps show through honestly (matches
// BoardTab's `visits === 0 → transparent` discipline).
const getColor = (value: number): string => {
  if (value <= 0) return 'transparent';
  return getIntensityColorLinear.value(Math.min(1, value), 1);
};

const normalizeValue = (val: number, segment: Segment) => {
  if (props.colorMode === 'segment-normalized') {
    const range = segment.stats.max - segment.stats.min;
    return range === 0 ? 1 : (val - segment.stats.min) / range;
  }
  return val;
};

// Render every position in the segment as a gradient stop. The
// pre-v1.0.20 shape capped this at maxStops=20, which under-sampled
// any segment longer than 20 turns — adjacent stops were linearly
// interpolated in RGB by the SVG renderer, so a heavily-pondered
// outlier turn between two low-visit neighbours could be rendered
// as merely the interpolated midpoint of the two, making the
// outlier visually invisible. The same rationale that produced
// the v1.0.20 quantile color-mode (no parametric squashing of the
// distribution onto a min-max axis) applies to spatial sampling:
// the SVG renderer handles many gradient stops fine — browsers
// rasterise the gradient once and the per-stop cost is negligible
// — so the right move is to remove the cap and let every turn
// contribute its own stop. Caller's responsibility to keep
// segment lengths reasonable; in practice they're bounded by
// Go game lengths (well under 10^3 turns for any realistic game
// and well within the renderer's headroom).
const getSampledValues = (values: number[]) => values;

/**
 * Empirical-CDF midrank quantile of `val` within `sortedAsc`.
 *
 * Midrank-for-ties means a run of k equal values centred at sorted
 * indices [i, i+k) maps to position (i + (k-1)/2) / (n-1) — averaged,
 * so all tied values get the same quantile and they collectively
 * occupy the rank-position interval they would have if untied. The
 * midrank choice is standard for the empirical CDF; it's symmetric
 * (no left/right bias on ties) and produces a continuous gradient
 * when tied groups are small relative to n.
 *
 * Degenerate cases: n=0 returns 1 (no signal — render at max), n=1
 * returns 1 (single point — render at max so the lone segment is
 * visible rather than blank).
 *
 * Cost: O(n) per call; we call it once per sampled stop (≤20) per
 * segment, so total work is O(n × maxStops) ≈ 20n per segment,
 * which is well below the per-frame budget for any realistic
 * visit-vector length.
 */
const quantileOf = (val: number, sortedAsc: number[]): number => {
  const n = sortedAsc.length;
  if (n <= 1) return 1;
  let lt = 0, eq = 0;
  for (const x of sortedAsc) {
    if (x < val) lt++;
    else if (x === val) eq++;
  }
  if (eq === 0) {
    return lt / (n - 1);
  }
  // Midrank of the equal-run: ((lt) + (lt + eq - 1)) / 2 / (n - 1).
  return (lt + (eq - 1) / 2) / (n - 1);
};

// FIX: Safely compute gradient stops to prevent NaN% in the SVG
const processedSegments = computed(() => {
  return segments.value.map(segment => {
    const sampled = getSampledValues(segment.values);
    // For the quantile color mode, precompute the segment's sorted
    // values once; each sampled stop then resolves via quantileOf.
    const sortedAsc =
      props.colorMode === 'quantile'
        ? [...segment.values].sort((a, b) => a - b)
        : null;
    const stops = sampled.map((val, idx) => {
      // Guard against division by zero
      const offset = sampled.length <= 1
        ? '0%'
        : `${(idx / (sampled.length - 1)) * 100}%`;

      const normalised = sortedAsc !== null
        ? quantileOf(val, sortedAsc)
        : normalizeValue(val, segment);
      const color = getColor(normalised);
      return { offset, color };
    });
    return { ...segment, stops };
  });
});

// ── Canvas data-track rendering ───────────────────────────────────────────
// processedSegments is consumed only here (imperatively), not in the
// template, so analysis-driven data updates redraw the canvas without
// re-rendering the component. Backing store sized to clientWidth×dpr, cached
// from a ResizeObserver (no forced reflow on the draw path). Each segment is
// one fillRect — either a flat colour (aggregate mode) or a horizontal
// linear-gradient whose stops reproduce the prior per-turn SVG stops.
const dataCanvas = ref<HTMLCanvasElement | null>(null);
let trackW = 0;
let trackH = 0;
let trackResizeObs: SingleTargetResizeObserverOwner | null = null;

function drawTrack(): void {
  const canvas = dataCanvas.value;
  if (!canvas || trackW === 0 || trackH === 0) return;
  const dpr = window.devicePixelRatio || 1;
  const bw = Math.max(1, Math.round(trackW * dpr));
  const bh = Math.max(1, Math.round(trackH * dpr));
  if (canvas.width !== bw) canvas.width = bw;
  if (canvas.height !== bh) canvas.height = bh;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, bw, bh); // transparent turns → CSS background shows through

  const total = props.dataVector.length;
  if (total === 0) return;
  for (const segment of processedSegments.value) {
    const x0 = (segment.start / total) * bw;
    const x1 = ((segment.end + 1) / total) * bw;
    if (x1 <= x0) continue;

    if (props.colorMode === 'aggregate') {
      const color = getColor(segment.stats.mean);
      if (color === 'transparent') continue;
      ctx.fillStyle = color;
    } else {
      const grad = ctx.createLinearGradient(x0, 0, x1, 0);
      const stops = segment.stops;
      const n = stops.length;
      for (let i = 0; i < n; i++) {
        const off = n <= 1 ? 0 : i / (n - 1);
        grad.addColorStop(off, stops[i].color);
      }
      ctx.fillStyle = grad;
    }
    ctx.fillRect(x0, 0, x1 - x0, bh);
  }
}

// Click a data segment → select its range (reproduces the per-rect mousedown).
const onDataMouseDown = (e: MouseEvent | TouchEvent) => {
  const idx = getIndexFromEvent(e);
  const segment = segments.value.find(s => idx >= s.start && idx <= s.end);
  if (segment) handleSegmentClick(segment);
};

onMounted(() => {
  const canvas = dataCanvas.value;
  if (!canvas) return;
  trackResizeObs = requireSingleTargetResizeObserver(() => {
    trackW = canvas.clientWidth;
    trackH = canvas.clientHeight;
    drawTrack();
  });
  trackResizeObs.setTarget(canvas);
  trackW = canvas.clientWidth;
  trackH = canvas.clientHeight;
  drawTrack();
});

watch(processedSegments, drawTrack);

const getIndexFromEvent = (e: MouseEvent | TouchEvent) => {
  if (!containerRef.value) return 0;
  const rect = containerRef.value.getBoundingClientRect();
  const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
  const percentage = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  return percentage * props.dataVector.length;
};

const onContainerMouseDown = (e: MouseEvent | TouchEvent) => {
  dragMode.value = 'jump';
  const targetIndex = getIndexFromEvent(e);
  const width = props.modelValue[1] - props.modelValue[0];
  let newStart = targetIndex - width / 2;
  let newEnd = targetIndex + width / 2;

  if (newStart < 0) { newStart = 0; newEnd = width; }
  if (newEnd > props.dataVector.length) { newEnd = props.dataVector.length; newStart = props.dataVector.length - width; }

  emit('update:modelValue', [newStart, newEnd]);
  startX.value = 'touches' in e ? e.touches[0].clientX : e.clientX;
  startRange.value = [newStart, newEnd];
  attachListeners();
};

const onSliderMouseDown = (e: MouseEvent | TouchEvent) => {
  dragMode.value = 'move';
  hasMoved.value = false;
  startX.value = 'touches' in e ? e.touches[0].clientX : e.clientX;
  startRange.value = [...props.modelValue];
  attachListeners();
};

const onHandleMouseDown = (e: MouseEvent | TouchEvent, type: 'left' | 'right') => {
  dragMode.value = type === 'left' ? 'resize-left' : 'resize-right';
  hasMoved.value = true;
  startX.value = 'touches' in e ? e.touches[0].clientX : e.clientX;
  startRange.value = [...props.modelValue];
  attachListeners();
};

const handleGlobalMove = (e: MouseEvent | TouchEvent) => {
  if (dragMode.value === 'none' || !containerRef.value) return;
  const currentX = 'touches' in e ? e.touches[0].clientX : e.clientX;
  const deltaX = currentX - startX.value;

  if (!hasMoved.value && Math.abs(deltaX) > DRAG_THRESHOLD) {
    hasMoved.value = true;
  }

  if (!hasMoved.value) return;

  const rect = containerRef.value.getBoundingClientRect();
  const deltaIndex = (deltaX / rect.width) * props.dataVector.length;
  
  let [newStart, newEnd] = [...props.modelValue];

  if (dragMode.value === 'move' || dragMode.value === 'jump') {
    const width = startRange.value[1] - startRange.value[0];
    newStart = Math.max(0, Math.min(props.dataVector.length - width, startRange.value[0] + deltaIndex));
    newEnd = newStart + width;
  } else if (dragMode.value === 'resize-left') {
    newStart = Math.max(0, Math.min(startRange.value[0] + deltaIndex, startRange.value[1] - MIN_RANGE_SIZE));
  } else if (dragMode.value === 'resize-right') {
    newEnd = Math.max(startRange.value[0] + MIN_RANGE_SIZE, Math.min(props.dataVector.length, startRange.value[1] + deltaIndex));
  }
  
  emit('update:modelValue', [newStart, newEnd]);
};

// `e` is now optional. Two call modes:
//   - As an event handler (mouseup/touchend): `e` is provided; the
//     click-vs-drag detection branch runs to fire a segment click if
//     the user pressed-and-released without moving.
//   - As a cleanup (onUnmounted): no `e`; only the listener-removal
//     and dragMode-reset run. The component is being torn down; there
//     is no segment click to detect.
// This is the only intentional change from the pre-Commit-1b file
// shape: making `e` optional aligns the type signature with both
// call modes honestly. The previous version's `(e: MouseEvent | TouchEvent)`
// signature lied about the cleanup-call mode; strict mode (vue-tsc -b)
// flagged this as a TS2554 error.
const stopDragging = (e?: MouseEvent | TouchEvent) => {
  if (e && !hasMoved.value && dragMode.value === 'move') {
    const index = getIndexFromEvent(e);
    const segment = segments.value.find(s => index >= s.start && index <= s.end);
    if (segment) handleSegmentClick(segment);
  }

  dragMode.value = 'none';
  window.removeEventListener('mousemove', handleGlobalMove);
  window.removeEventListener('touchmove', handleGlobalMove);
  window.removeEventListener('mouseup', stopDragging);
  window.removeEventListener('touchend', stopDragging);
};

const attachListeners = () => {
  window.addEventListener('mousemove', handleGlobalMove);
  window.addEventListener('touchmove', handleGlobalMove);
  window.addEventListener('mouseup', stopDragging);
  window.addEventListener('touchend', stopDragging);
};

onUnmounted(() => {
  stopDragging();
  trackResizeObs?.dispose();
  trackResizeObs = null;
});
</script>

<style scoped>
/* theme-exception: the selection slider (sky-400 alpha), grid lines
   (slate-400) and handle bar (pink-200) are preserved as a deliberate
   Tailwind-style palette for this band-1 visualizer's data-adjacent
   chrome — the data gradient itself uses the perceptually-uniform
   CIELAB LUT the rest of the app uses for analysis-depth signalling,
   see the script's `getColor`. Whether to sweep THOSE to the chrome
   substrate remains the separate UX decision the prior comment named
   (would lose the slate tint for grayscale surface anchors).

   S5 (component-shoddiness audit, 2026-08-21): the container's OWN
   background/border is different — it is plain chrome, not a data
   color, and the slate-950 literal it used to carry painted a
   near-black slab in the pale `cluster` (light) theme, reading as
   unstyled or half-rendered. Today's ruling (ledger row 2511)
   authorizes doing
   the container half of the deferred sweep now: background moves to
   `--surface-0` and the border to `--border-2` (the standing
   default-border-token, matching every other bordered chrome box in
   this codebase) so the track reads as a themed panel in both
   themes. The slate DATA colors above are untouched. */
.timeline-container {
  position: relative;
  width: 100%;
  height: 16px;
  background-color: var(--surface-0);
  overflow: hidden;
  user-select: none;
  cursor: crosshair;
  border: 1px solid var(--border-2);
  border-radius: var(--radius-default);
}

.grid-lines {
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0.1;
  display: flex;
}

.grid-line {
  height: 100%;
  width: 1px;
  background-color: #94a3b8;
  position: absolute;
}

.data-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  pointer-events: auto;
  cursor: pointer;
}

.selection-slider {
  position: absolute;
  top: 0;
  bottom: 0;
  border-left: 1px solid rgba(56, 189, 248, 0.5);
  border-right: 1px solid rgba(56, 189, 248, 0.5);
  background-color: rgba(56, 189, 248, 0.1);
  pointer-events: auto;
  cursor: grab;
}

.selection-slider:active {
  cursor: grabbing;
}

.timeline-container:hover .selection-slider {
  background-color: rgba(56, 189, 248, 0.2);
}

.handle {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 16px;
  cursor: ew-resize;
  z-index: var(--z-popover);
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
}

.handle-left { left: -8px; }
.handle-right { right: -8px; }

/* magic-literal: 9999px is the canonical "max-out radius" pill-shape
   trick — any value larger than half the element's longest dimension
   produces fully-rounded ends. Substrate's --radius-circle (50%) would
   require knowing the element's aspect; the pill idiom is dimension-
   agnostic. */
.handle-bar {
  height: 12px;
  width: 4px;
  background-color: #f8bdf8;
  border-radius: 9999px;
}
</style>
