<!--
  src/components/chrome/SidebarWidget.vue
  License: Public Domain (The Unlicense)
-->
<script setup lang="ts">
import { ref, computed, watch, onMounted, nextTick } from 'vue';
import { store, setActiveBoard, createBoard } from '../../store';
import { mutateProfile } from '../../store/profile-owner';
import BoardTab from '../board/BoardTab.vue';
import MiniBoard from '../board/MiniBoard.vue';
import ConfirmCloseBoardModal from '../modals/ConfirmCloseBoardModal.vue';
import { useVirtualList } from '../../composables/chrome/useVirtualList';
import { useThumbnailCache } from '../../composables/cards/useThumbnailCache';
import { useCloseBoardGuard } from '../../composables/board/useCloseBoardGuard';
import {
  ownsBoardTabHoverLease,
  type BoardTabHoverLease,
} from '../../composables/chrome/board-tab-hover-lease';
import type { BoardId } from '../../types';
import type { BoardSnapshot } from '../../engine/board-geometry';

// Dev-only "jank test" affordance — REMOVED from this component, W4
// item 5. See DebugMenu.vue, which now owns `useJankTest()` directly.

// Load / save SGF emits — REMOVED (W4 item 2; see the template's own
// comment at the removed `.board-actions` header for the full
// derivation). The toolbar strip is now the one home for these two
// actions; this component no longer originates either event.

const { getSnapshot, getSnapshotSync } = useThumbnailCache();

// ── Virtualized board-tab rail ──────────────────────────────────────────────
// Only the visible BoardTabs render — the rail can hold hundreds of boards,
// each ~800 DOM nodes (~185k live at 230 boards before this). `useVirtualList`
// windows the render to the scroll viewport; see the close-at-scale postmortem
// (§2.2 space, §Finding 2 leak).
const thumbListRef = ref<HTMLElement | null>(null);
// Fixed BoardTab height. magic-literal tied to BoardTab.vue's CSS — `.thumb-
// container`'s `padding-top: 10px` (widened from 6px in the ADR-0019 audit S6
// dispatch, when the close button's hit area grew to the 24x24 C21 floor —
// see BoardTab.vue's `.thumb-container` comment; originally 6px for the
// tab-close-button clip fix, ui-defects-investigation.md Defect 4) +
// `.tab-thumb-wrap` 32 + `.indicator-row` (12 + 2px margin-top) = 56 (global
// box-sizing:border-box and the `*` margin reset). Measured at mount to
// self-correct if that drifts — `offsetHeight` includes padding, so the
// correction picks up the padding-top automatically without any change to
// this composable's math.
const tabHeight = ref(56);
const { window: tabWindow, topPadPx, bottomPadPx, scrollToIndex } = useVirtualList({
  items: () => store.boards,
  itemHeight: () => tabHeight.value,
  containerRef: thumbListRef,
  overscan: 4,
});
// Id-based active flag (not an index) so a tab's prop stays referentially stable
// across a sibling's close — the keyed diff then skips it.
const activeBoardId = computed(() => store.boards[store.activeBoardIndex]?.id ?? null);

onMounted(async () => {
  await nextTick();
  const firstTab = thumbListRef.value?.querySelector<HTMLElement>('.thumb-container');
  if (firstTab && firstTab.offsetHeight > 0) tabHeight.value = firstTab.offsetHeight;
  scrollToIndex(store.activeBoardIndex);
});

// Keep the active tab in view when the active board changes (keyboard switch, or
// a close re-selecting a new active). No-op when it is already visible.
watch(() => store.activeBoardIndex, (i) => scrollToIndex(i));

// ── Docked hover preview ────────────────────────────────────────────────────
// The board-tab hover preview is a DOCKED pane at the foot of the rail, not a
// cursor-following floating thumbnail. That redesign dissolves the two
// long-standing complaints about the old FloatingThumbnail at the root rather
// than guarding around them:
//
//   - "lingers forever": the floating thumbnail was shown via an async
//     `await getThumbnailSvg(...) → show()` while `hide()` ran synchronously on
//     mouseleave. A leave that raced the fetch — or, more often, a `mouseleave`
//     that was simply lost when the tab re-rendered under the pointer — left a
//     visible box with no pending hide, stranding it. Here the *visible state*
//     is `previewBoardId`, set and cleared synchronously; the rendered snapshot
//     is DERIVED from it (computed below). A late fetch only populates the
//     shared cache — it never writes the visible state — so it cannot resurrect
//     a cleared preview. Clearing the id empties the pane immediately and it
//     stays empty. No generation token, no imperative show/hide, no race to
//     guard.
//   - "moves around unpredictably": the pane is docked, so there is nothing to
//     reposition at the cursor.
//
// TreeWidget keeps the floating FloatingThumbnail for variation previews (it is
// contextual to the tree); that surface is hardened in FloatingThumbnail.vue
// itself rather than redesigned.
//
// We store the board *id*, not the BoardState object: `updateBoardState`
// replaces the object on navigation, so re-finding off the live store keeps the
// preview reading the board's current node.
const previewLease = ref<BoardTabHoverLease | null>(null);
const previewBoardId = computed(() => previewLease.value?.boardId ?? null);

const previewSnapshot = computed<BoardSnapshot | null>(() => {
  const id = previewBoardId.value;
  if (!id) return null;
  const board = store.boards.find(b => b.id === id);
  if (!board) return null;
  // Synchronous, reactive read of the shared snapshot cache. The cache Map is
  // reactive, so this re-evaluates when the warm in onHoverEnter populates the
  // entry; it returns null on a miss, so the first frame of an as-yet-uncached
  // hover is the empty placeholder, filled in once the warm resolves.
  return getSnapshotSync(board.currentNodeId);
});

function handleAdd() {
  createBoard();
}

// Stable per-tab handlers — defined ONCE, not as per-`v-for`-item closures.
// This is what lets Vue's keyed diff skip an unchanged tab when a sibling
// closes, instead of re-rendering all of them (the O(N²) close-render storm;
// see the BoardTab emit comment + the close-at-scale postmortem). BoardTab
// emits its own board id, resolved to the CURRENT position at event time.
function onActivate(id: BoardId) {
  setActiveBoard(store.boards.findIndex(b => b.id === id));
}

function getReviewState(boardId: BoardId) {
  const status = store.session.reviews[boardId]?.status;
  if (!status) return null;

  if (status === 'AWAITING_MOVE') return 'ACTIVE';
  // Persisted interrupted and previously-completed rows are settled,
  // view-only intermissions; runtime LOADING/ANALYZING never enter the store.
  if (status === 'REVIEWED' || status === 'INTERRUPTED') return 'INTERMISSION';
  return null;
}

function onHoverEnter(id: BoardId, ownerToken: symbol) {
  previewLease.value = { boardId: id, ownerToken };
  // Fire-and-forget warm of the shared cache for that board's current node.
  // The reactive `previewSnapshot` picks the result up; we deliberately do NOT
  // assign the awaited value to any visible state — that async write-back is
  // exactly the race this redesign removes.
  const board = store.boards.find(b => b.id === id);
  if (board) void getSnapshot(board.currentNodeId, id);
}

function onHoverLeave(id: BoardId, ownerToken: symbol) {
  const releasingLease = { boardId: id, ownerToken };
  if (ownsBoardTabHoverLease(previewLease.value, releasingLease)) {
    previewLease.value = null;
  }
}

const askBeforeCloseBoard = computed({
  get: () => store.profile.settings.navigation.askBeforeCloseBoard,
  set: (enabled: boolean) => {
    mutateProfile(profile => {
      profile.settings.navigation.askBeforeCloseBoard = enabled;
    });
  },
});

// ── Close guard (ADR-0019 audit S6 / C10) ───────────────────────────────
// Board close used to go straight to the store's closeBoard — irreversible,
// no confirm, no undo. BoardTab now emits 'request-close' (renamed from
// 'close' so the wiring can't silently regress back to the direct call);
// the policy (when to confirm, resolving the board's display name, calling
// closeBoard) lives in useCloseBoardGuard.ts — same composable-owns-the-
// decision shape as useDirtyBoardGuard, and independently unit-testable
// without mounting this whole widget.

const confirmCloseBoardModalRef = ref<InstanceType<typeof ConfirmCloseBoardModal> | null>(null);
const { requestCloseBoard } = useCloseBoardGuard(confirmCloseBoardModalRef);
</script>

<template>
  <div id="sidebar-widget">
    <!-- File-ops header — LOAD / SAVE for SGF import/export — REMOVED
         (W4 commission item 2, roadmap `.claude/dispatch-reports/
         lyt-vue-realization-roadmap.md` §8 W4; parity inventory's own
         "Chrome-mounted features" census lists "SGF import/export
         toolbar entries" as ONE feature with ONE home). Pre-LYT-rework
         this rail was that home; the LYT skeleton's own toolbar strip
         (originally `Toolbar.vue`'s merged A_go mount, `App.vue`'s
         `#leaf-A_go`/`#leaf-A_top` templates; since the 2026-08-11
         toolbar ontology reencode, `ToolbarAppCluster.vue`'s own mount
         at `#leaf-A_app` in both classes) grew its OWN Load/Save SGF buttons
         during the W1 skeleton build (disclosed there as "no dedicated
         boardRail mount in this wave") — since boardRail can now
         genuinely be visible again (W2's presence menu / popover
         style), both surfaces rendered simultaneously, a real
         duplicate the commissioner's screenshot review caught. The
         toolbar strip is the one census-declared home going forward;
         this rail's own copy is removed, not the toolbar's — the
         toolbar's Load/Save buttons already reuse this component's
         OWN i18n keys (`sidebar.loadSgf`/`sidebar.saveSgf`) and the
         SAME `openFileDialog`/`downloadActiveBoard` handlers, so no
         behavior is lost, only the second surface. The `load-sgf`/
         `save-sgf` emits below are ALSO removed — nothing in this
         component emits them anymore; App.vue's own `@load-sgf`/
         `@save-sgf` listeners on `<SidebarWidget>` are removed in the
         same change (there is no longer a source event to bind). -->

    <!-- Virtualized board-tab rail: only the visible slice renders
         (`useVirtualList` windows on scroll). The padded inner wrapper preserves
         the scrollbar geometry; its `counter-reset: boardtab <start>` keeps the
         "Board N" CSS-counter labels ABSOLUTE (the first rendered tab is board
         `tabWindow.start`). Per-tab props stay referentially stable — stable
         module handlers (BoardTab emits its own id) + an id-based `:isActive` —
         so Vue's keyed diff skips an unchanged tab on a sibling's close (the
         close-render-storm fix; close-at-scale postmortem). No v-memo: it caches
         positionally and never helped the close path.

         @request-close (not @close, ADR-0019 audit S6 / C10): BoardTab no
         longer wires straight to the store's closeBoard — requestCloseBoard
         (from useCloseBoardGuard) decides whether the target board's close
         needs confirming first. See the composable + ConfirmCloseBoardModal
         below. -->
    <div class="thumb-list" ref="thumbListRef">
      <div
        class="thumb-virt"
        :style="{
          paddingTop: topPadPx + 'px',
          paddingBottom: bottomPadPx + 'px',
          counterReset: 'boardtab ' + tabWindow.start,
        }"
      >
        <BoardTab
          v-for="board in tabWindow.items"
          :key="board.id"
          :state="board"
          :isActive="board.id === activeBoardId"
          :reviewState="getReviewState(board.id)"
          @activate="onActivate"
          @request-close="requestCloseBoard"
          @hover-enter="onHoverEnter"
          @hover-leave="onHoverLeave"
        />
      </div>
    </div>

    <!-- Close-confirm guard (ADR-0019 audit S6 / C10) — opened by
         requestCloseBoard only when the target board has moves. -->
    <ConfirmCloseBoardModal ref="confirmCloseBoardModalRef" />

    <button class="tab-add-btn" :title="$t('sidebar.newBoard')" @click="handleAdd">+</button>

    <label class="close-confirmation-setting">
      <input type="checkbox" v-model="askBeforeCloseBoard" />
      <span>{{ $t('sidebar.askBeforeCloseBoard') }}</span>
    </label>

    <!-- Dev-only thumbnail-preview "jank test" — REMOVED from this
         surface, W4 item 5 (roadmap §7 resolution 4). Now lives in
         DebugMenu.vue (App.vue's corner chrome cluster), dev builds
         only, alongside Clear Cache / Auto-Nav Perf / Popover Stress. -->

    <!-- Docked hover-preview shelf — the vertical split below `+`. A fixed
         framed box that shows the hovered board's current position and falls
         back to an empty frame when nothing is hovered (previewSnapshot null).
         Reactive MiniBoard, not v-html: same race-free projection the analysis
         chart-hover preview uses. -->
    <div class="board-preview">
      <MiniBoard v-if="previewSnapshot" :snapshot="previewSnapshot" />
    </div>
  </div>
</template>

<style scoped>
/* magic-literal: 168px `#sidebar-widget` width. The rail was 90px when it held
   only the centred board tabs (`--tab-width`, currently 86px in BoardTab.vue);
   it was widened to seat the 150px docked preview box (`.board-preview` below)
   at the foot. 168px = 150px preview + a ~9px gutter each side. The board tabs
   still render at their own 86px and sit centred, so they carry a wider gutter
   now — a deliberate "narrow tab strip + preview shelf" split. Both the rail
   width and the tab gutter are visual tunables (the author retunes by eye); if
   `.board-preview`'s box grows, raise this in tandem, floor = that box width.

   Content-need audit (commission row 848): the docked preview box is the
   width DRIVER — the `--tab-width: 86px` tabs fit well inside 168px with
   room to spare, so they add no width pressure of their own (the LOAD/SAVE
   buttons this note originally also named are gone — W4 item 2 removed
   them, see the removed `.board-actions` header comment above). No further
   narrowing available without shrinking the preview box itself, which is a
   separate, out-of-scope surface (not named in the commission). */
#sidebar-widget {
  display: flex; flex-direction: column; align-items: center;
  padding: var(--space-tight) 0; background: var(--surface-0); height: 100%;
  border-right: 1px solid var(--surface-1); width: 122px;
}

/* Scroll container for the virtualized rail (block, not flex — the flex-column
   centering moves to `.thumb-virt`, the single padded child whose height the
   spacer padding inflates to N×tabHeight so the scrollbar geometry is correct).
   `min-height: 0` is LOAD-BEARING: a flex item defaults to `min-height: auto`,
   which refuses to shrink below its content — so without this the list grows to
   fit ALL tabs (clientHeight = full content) and the virtual window spans
   everything (windowing inert). The classic flexbox-scroll footgun. */
.thumb-list {
  flex: 1; min-height: 0; overflow-y: auto; width: 100%;
  /* Disable scroll-anchoring: when the window scrolls and the inline top-pad
     (content ABOVE the viewport) changes height, the browser would re-adjust
     scrollTop to preserve the visual position — which fires another scroll
     event, recomputes the window/pad, re-anchors… a per-frame busy-loop. The
     window math owns scrollTop here; the browser must not also move it. */
  overflow-anchor: none;
}

/* Windowed-slice wrapper. Its inline `counter-reset: boardtab <start>` offsets
   the "Board N" CSS counter (BoardTab's `.tab-label-num`) so labels stay
   ABSOLUTE though only the visible slice renders; the inline top/bottom padding
   reserves the off-screen space (set from useVirtualList). */
.thumb-virt {
  display: flex; flex-direction: column; align-items: center;
  width: 100%; box-sizing: border-box;
}

.tab-add-btn {
  width: 20px; height: 20px; border-radius: 0%; border: none;
  background: var(--surface-2); color: var(--text-0); font-size: var(--text-emphasis); cursor: pointer; margin-top: var(--space-tight);
}

/* The label itself is the pointer target (C21); the checkbox remains
   a native control, and its v-model writes through the profile owner. */
.close-confirmation-setting {
  display: flex;
  align-items: center;
  gap: var(--space-tight);
  width: 100%;
  min-height: var(--control-height-min);
  box-sizing: border-box;
  padding: var(--space-tight);
  color: var(--text-0);
  font-size: var(--text-body);
  text-align: left;
  cursor: pointer;
}
.close-confirmation-setting input {
  flex: 0 0 auto;
  margin: 0;
  accent-color: var(--accent-primary);
}
.close-confirmation-setting span { min-width: 0; }

/* Docked hover-preview shelf. magic-literal: 150px box matches the app's
   established thumbnail size (the old FloatingThumbnail, the card thumbnails).
   A top border sets the shelf off from the scrollable list / `+` above it —
   the "vertical split". When idle (no board hovered) the frame stands empty as
   a quiet placeholder, honouring the rail's understated chrome register. The
   MiniBoard fills the frame; box-sizing keeps the 1px border inside the 150px. */
.board-preview {
  width: 120px;
  height: 120px;
  box-sizing: border-box;
  margin-top: var(--space-tight);
  border: 1px solid var(--border-2);
  /*border-radius: var(--radius-default);*/
  background: var(--surface-0);
  overflow: hidden;
  flex-shrink: 0;
}

/* LOAD / SAVE file-ops header — REMOVED (W4 item 2; see the template's
   own comment at the removed header markup for the full derivation).
   `.board-actions`/`.board-action-btn` no longer have any markup to
   style; the rule bodies are deleted rather than left as dead CSS. */
</style>
