<!--
  src/components/tree/ForestDirectory.vue
  Master-Detail view for Database Exploration. Hosts the card-tree
  widget (per docs/archive/notes/card-tree-frontend-spec.md) in two modes:
  Decks tab drives the active-set rendering from a CardSet pipeline
  result; Browse tab drives a file-manager-style hierarchical
  navigator (game_sources → roots) via `useForestNavigation` +
  `ForestTreeNav.vue`, with selection driving the right pane through
  `useCardTreeData`'s loadBrowse / loadBrowseForest entry points.
  The per-board data state lives in `board-card-trees.ts`; this SFC
  reads it via `useCardTreeData(boardIdRef)`.
  License: Public Domain (The Unlicense)
-->
<script setup lang="ts">
import { errorToMessage } from '../../lib/error-message';
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { store, activeBoard, pushSystemMessage, touchSession } from '../../store';
import { useDeferredContainerBreakpoint } from '../../composables/chrome/useDeferredContainerBreakpoint';
import { useContainerAspectOrientation } from '../../composables/chrome/useContainerAspectOrientation';
import { reviewThreshold, STANDARD_REVIEW_MODE } from '../../types';
import type {
  BoardId,
  CardId,
  CardMetadataPatch,
  ForestStat,
  ReviewCard,
  ReviewSessionMode,
} from '../../types';
import { useCardTreeData } from '../../composables/cards/useCardTreeData';
import { useCardMetadata } from '../../composables/cards/useCardMetadata';
import { parseForestNavSortKey, useForestNavigation } from '../../composables/forest/useForestNavigation';
import { useForestBrowsePolicy } from '../../composables/forest/useForestBrowsePolicy';
import { useForestStats } from '../../composables/forest/useForestStats';
import { useReviewSession } from '../../composables/review/useReviewSession';
import { useAuth } from '../../composables/auth-app/useAuth';
import { FOREST_NARROW_THRESHOLD_PX, FOREST_TREE_TWO_COL_THRESHOLD_PX, PANEL_CONTENT_READING_MEASURE_CH } from '../../state/layout-model';
import { expandContextIdMacros } from '../../utils/context-id-macros';
import CardTreeWidget from '../charts/CardTreeWidget.vue';
import ForestTreeNav from './ForestTreeNav.vue';
import ReviewSessionPanel from '../ReviewSessionPanel.vue';
import CardMetadataPanel from '../CardMetadataPanel.vue';
import GoCardMetadataFields from '../GoCardMetadataFields.vue';
import TabWidget from '../chrome/TabWidget.vue';
import HyperparamPromptModal, { type HyperparamValues } from '../modals/HyperparamPromptModal.vue';

const { t } = useI18n();

function onBrowseSortChange(e: Event): void {
  const target = e.currentTarget;
  if (!(target instanceof HTMLSelectElement)) return;
  const sortKey = parseForestNavSortKey(target.value);
  if (sortKey !== undefined) nav.setSortKey(sortKey);
}

const emit = defineEmits<{
  (e: 'load-card', card: ReviewCard): void;
}>();

// Decks / Browse sub-tab strip, driven by the shared TabWidget (the
// pattern every other tab strip in the app uses). `activeTab` widens
// to `string` because TabWidget's `update:modelValue` contract is
// `string`, not a per-call literal union — the small precision loss
// the unification trades for one tab-strip implementation. The
// labels recompute reactively so a locale switch retitles the strip.
const activeTab = ref<string>('decks');
const tabs = computed(() => [
  { id: 'decks', label: t('cards.tab.decks') },
  { id: 'browse', label: t('cards.tab.browse') },
]);

// Browse-pane state. `roots` is the source for both the navigator
// (`useForestNavigation` consumes it) and the chart's tooltip
// header composer (`tree.setForestStats(roots.value)` populates the
// per-CardId Map). `browseError` is a UX-level signal, distinct
// from `tree.error` (fetch failures): set when game-node selection
// exceeds `MULTI_ROOT_DISPLAY_CAP` to nudge the user toward
// sub-selection.
const roots = ref<ForestStat[]>([]);
const isLoadingRoots = ref(false);
const browseError = ref<string | null>(null);

// Per-board projection: the composable reads/writes against the
// active board's slot in `board-card-trees.ts`. Switching boards
// (active-tab change in the workspace) atomically swaps what the
// widget displays — same shape as `useReviewSession(boardIdRef)`.
const boardIdRef = computed<BoardId | null>(() => activeBoard.value?.id ?? null);
const tree = useCardTreeData(boardIdRef);
// `roots` (the navigator tree) is workspace-global; `boardIdRef` keys the
// per-board selection axis (schema 59 — board-scope audit P0).
const nav = useForestNavigation(roots, boardIdRef);
const forestStats = useForestStats();
const auth = useAuth();
const cardMetadata = useCardMetadata();
const reviewSession = useReviewSession(boardIdRef);
const selectedDeckId = ref<string>(store.session.ui.activeCardSetId);
const grindModeEnabled = ref(false);
const grindThresholdPercent = ref('80');

// Item 1 (allocation-family closing arc, maintainer's own remedy): the
// card-tree's orientation auto-derives from `.tree-panel`'s own
// aspect ratio via `useContainerAspectOrientation` — a wide container
// gets 'horizontal', a tall one 'vertical' — so the tree no longer
// squishes into a narrow strip inside a wide-but-short container
// (fd2a_cardtree_poorly_utilized_space_when_selecting_card.png). The
// panel-header button becomes an OVERRIDE of that derived value,
// persisted at `store.session.ui.cardTreeOrientationOverride`
// ('horizontal' | 'vertical' | null — schema-version 78); `null` means
// "no override, use the derived value." `effectiveOrientation` is what
// actually reaches `CardTreeWidget`.
const treePanelEl = ref<HTMLElement | null>(null);
const {
  derivedOrientation,
  observe: observeTreePanelAspect,
  stop: stopTreePanelAspectObserver,
} = useContainerAspectOrientation();

const orientationOverride = computed<'horizontal' | 'vertical' | null>(
  () => store.session.ui.cardTreeOrientationOverride,
);
const orientation = computed<'horizontal' | 'vertical'>(
  () => orientationOverride.value ?? derivedOrientation.value,
);

// Phase 3 (audit finding R3) — the metadata panel's own width when
// reflowed beside the chart (`.panel-content-two-col`, style block
// below). Sourced from the SAME declared reading measure LibraryTab.vue's
// split cap uses, so this and that never drift into two independently
// hand-picked `ch` figures.
const cardMetadataMaxWidthCss = computed(() => `${PANEL_CONTENT_READING_MEASURE_CH}ch`);

// two-col-class-closure-build (ADR-0000 Rule 2(a) closure, ledger rows
// 2564/2565): defect (e) (statusbar-cards-completion-build) found the
// original `props.twoColumnReflow` gate wrong-currency — it was derived
// from the WHOLE-WORKSPACE viewport width class (App.vue's
// `panelContentPolicy`), not from this panel's own rendered width; the
// Cards surface shares the split layout's right column with the goban, so
// a wide/vast viewport could still leave `.tree-panel` too narrow for a
// side-by-side chart+metadata split (live-witnessed: selecting a card
// squeezed the chart to a ~23px sliver, reading as "the tree disappeared").
// The first patch ANDed a container-measured guard onto that prop; ruled
// insufficient because the wrong-currency signal stayed representable at
// the seam (`getPanelContentPolicy`, since deleted — see
// `state/layout-model.ts`'s HISTORICAL note above
// `PANEL_CONTENT_READING_MEASURE_CH`). The prop is gone: this panel's
// own-container-measured breakpoint is the ONLY input now, via the SAME
// `useDeferredContainerBreakpoint` mid-drag-flip-avoidance mechanism
// `forestNarrow` below already uses (see `FOREST_TREE_TWO_COL_THRESHOLD_PX`'s
// own header, state/layout-model.ts, for the full derivation — the
// "committed" naming below is "narrow", i.e. two-col does NOT fit).
const {
  committed: treePanelTooNarrowForTwoCol,
  observe: observeTreePanelTwoColWidth,
  stop: stopTreePanelTwoColWidthObserver,
} = useDeferredContainerBreakpoint(FOREST_TREE_TWO_COL_THRESHOLD_PX);
const effectiveTwoColumnReflow = computed(() => !treePanelTooNarrowForTwoCol.value);

// "In-session" gating for the Decks panel: when a session is running
// against the active board, the Decks left panel hosts the
// ReviewSessionPanel in place of the deck-config form. Mirrors the
// pre-merge SR tab's gating: deck-config form when IDLE / LOADING,
// in-session controls when a current card exists. Per
// `cards-tab-merge-plan.md`'s "in-session state" section.
const inReviewSession = computed<boolean>(() =>
  reviewSession.currentCard.value !== null
);

// Render-time overlay: highlight the active board's current review
// card in orange against the forest's blue active-set rendering.
// Routes through `reviewSession.currentCard` rather than reading
// `store.session.reviews` directly because the composable's
// projection already does the boardId-keyed lookup; passing through
// keeps one source of truth for "what card is the user reviewing".
const currentCardId = computed<CardId | null>(() => {
  const card = reviewSession.currentCard.value;
  return card ? card.id : null;
});

// Cycles the persisted override: auto (null) -> horizontal -> vertical
// -> auto. Three states because the field now expresses three real
// choices (let it derive vs. force either orientation), not two.
function cycleOrientation(): void {
  const cur = orientationOverride.value;
  const next: 'horizontal' | 'vertical' | null =
    cur === null ? 'horizontal' : cur === 'horizontal' ? 'vertical' : null;
  store.session.ui.cardTreeOrientationOverride = next;
  touchSession();
}

// Load the forest roots once authenticated — NOT on a bare onMounted.
// ForestDirectory can mount during cold-start bootstrap, before useAuth has
// obtained and stored the token, so an unconditional mount-time fetch races
// auth and 401s on GET /stats/forests (harmless — it logs and shows an empty
// forest — but it surfaces a spurious "Not authenticated" error every load).
// `isAuthenticated` is a sound readiness gate: api-client stores the token
// (localStorage) before useAuth flips the state to 'authenticated', so a true
// here means the Bearer header is attached. `immediate: true` fetches at once
// when the component mounts already-authenticated (the common case after
// bootstrap), and the watch re-fires on a later (re)authentication.
watch(
  auth.isAuthenticated,
  async (isAuth) => {
    if (!isAuth) return;
    isLoadingRoots.value = true;
    try {
      roots.value = await forestStats.fetchForestStats();
      tree.setForestStats(roots.value);
      // The selection watcher below (immediate: true) drives the right pane
      // from the persisted `nav.selection` once roots load. No auto-select —
      // fresh users land on a fully collapsed nav and pick what they want;
      // returning users resume their last selection.
    } catch (err) {
      console.error('Failed to load Forest Directory:', err);
    } finally {
      isLoadingRoots.value = false;
    }
  },
  { immediate: true },
);

// Re-seed forestStats into the active board's slot when the board
// changes (the slot may be empty if it's a never-explored board).
// The roots list itself is workspace-global, so we don't reload it.
watch(boardIdRef, () => {
  if (roots.value.length > 0) tree.setForestStats(roots.value);
});

// Re-hydrate the forest from the active board's review queue when
// the queue is non-empty but the slot's forest hasn't been
// populated yet — the cross-session re-hydrate path. The review
// queue persists via SyncService so a browser reload restores it
// from the backend; the forest doesn't (`board-card-trees.ts`
// holds it as ephemeral analysis-shaped data, not synced). Without
// this watcher the user lands mid-session with `inReviewSession`
// true (panel visible, status correct) but the Lineage Explorer
// empty — no view of where they are in the deck.
//
// `tree.seedFromQueue` is internally idempotent (short-circuits
// when the slot's forest is already populated), so the watcher
// can fire freely on any board switch or queue mutation. The
// `immediate: true` flag covers the mount-time case where the
// queue is already in the store from SyncService's hydrate.
//
// Reads the queue from the store directly rather than instantiating
// `useReviewSession` for this single read — same cheap-projection
// pattern the rest of this file uses for `currentCardId`.
watch(
  [boardIdRef, () => {
    const id = boardIdRef.value;
    return id ? store.session.reviews[id]?.queue ?? [] : [];
  }],
  ([id, queue]) => {
    if (id && queue.length > 0) {
      void tree.seedFromQueue(queue);
    }
  },
  { immediate: true },
);

// Selection → right-pane policy lives in its own composable so the
// orchestration is named and findable. The policy writes
// `browseError` for UX-cap messages; the right-pane empty-state
// cascade below reads it alongside `tree.error`. Slot ownership
// (deck-pipeline / review vs browse) is enforced inside `clearBrowse`,
// not here — see `useCardTreeData`; this fixes the forest vanishing on
// tab-away/back for both review and pipeline-preview content.
useForestBrowsePolicy(nav, tree, browseError);

async function reloadRoots(): Promise<void> {
  roots.value = await forestStats.fetchForestStats();
  tree.setForestStats(roots.value);
}

// Bind-time prompt for the deck's hyperparameter harness. Resolves
// to a `Record<name, value>` on submit or `null` on cancel; when the
// deck declares no hyperparameters, we skip the modal entirely and
// pass `{}` through to `runPipeline`. The modal lives in the
// component layer — composables stay UI-free per the layering tenet.
const harnessModalRef = ref<InstanceType<typeof HyperparamPromptModal> | null>(null);

async function collectHyperparameters(
  deck: { hyperparameters: { name: string }[] } & { hyperparameters: unknown[] },
): Promise<HyperparamValues | 'skipped' | 'cancelled'> {
  if (!deck.hyperparameters || deck.hyperparameters.length === 0) return 'skipped';
  if (!harnessModalRef.value) return 'cancelled';
  const result = await harnessModalRef.value.open(
    // The deck's hyperparameters carry the `{name}` shape the modal's open()
    // expects; narrow to its exact parameter type (the structural overlap the
    // generic deck signature can't express).
    deck.hyperparameters as Parameters<typeof harnessModalRef.value.open>[0],
  );
  return result ?? 'cancelled';
}

async function runDeck(): Promise<void> {
  const deck = store.profile.cardSets[selectedDeckId.value];
  if (!deck) return;
  const collected = await collectHyperparameters(deck);
  if (collected === 'cancelled') return;
  const values: HyperparamValues = collected === 'skipped' ? {} : collected;
  // Single ephemeral context (schema-version 16): the deck is a pure
  // strategy, the context lives on `cardsContextIds` /
  // `cardsContextGameSourceOrdinals`. The matched-cards return value
  // is unused here — this codepath is browse-only, distinct from the
  // start-review-session flow that consumes it.
  await tree.runPipeline(
    deck,
    store.session.ui.cardsContextIds,
    values,
    store.session.ui.cardsContextGameSourceOrdinals,
  );
}

/**
 * Start a review session from the currently-selected deck-config.
 * The cards-tab-merge arc collapses two backend round-trips
 * (pipeline + start-session) to one — `tree.runPipeline` populates
 * the forest visualisation AND returns the matched cards;
 * `reviewSession.startSession` consumes the queue directly without
 * a second fetch. The forest's active set and the review queue are
 * by-construction the same set of cards.
 *
 * If the deck declares hyperparameters, the harness prompt modal
 * opens first; cancelling skips the session start. Empty pipeline
 * result still routes through `startSession` short-circuit to IDLE.
 */
async function startReviewFromConfig(): Promise<void> {
  const deck = store.profile.cardSets[selectedDeckId.value];
  if (!deck) return;

  let mode: ReviewSessionMode = STANDARD_REVIEW_MODE;
  if (grindModeEnabled.value) {
    try {
      const rawThreshold = grindThresholdPercent.value.trim();
      if (rawThreshold.length === 0) {
        throw new RangeError('Threshold is required.');
      }
      mode = {
        kind: 'grind',
        threshold: reviewThreshold(Number(rawThreshold) / 100),
      };
    } catch {
      pushSystemMessage('error', t('cards.decks.grindThresholdInvalid'));
      return;
    }
  }

  const collected = await collectHyperparameters(deck);
  if (collected === 'cancelled') return;
  const values: HyperparamValues = collected === 'skipped' ? {} : collected;
  const matched = await tree.runPipeline(
    deck,
    store.session.ui.cardsContextIds,
    values,
    store.session.ui.cardsContextGameSourceOrdinals,
  );
  if (matched.length > 0) {
    await reviewSession.startSession(matched, mode);
  }
}

// The context-id input is a local-ref-owned display because
// `:value="store.session.ui.cardsContextIds.join(', ')"` would
// reset the DOM whenever the parser dropped non-digit chars
// (the parsed-then-formatted value differs from the user's
// raw typing, so Vue's reactivity stomps the input). Writes
// flow input → store one-way: every keystroke updates the
// local ref (preserving typing) and re-parses into the store
// in expanded form. The store-side ref is the source of truth
// for the deck pipeline; the local ref is the source of truth
// for what the user sees.
const contextIdInput = ref(store.session.ui.cardsContextIds.join(', '));

// Whether the current input contains a macro — gates the
// "→ Expands to" hint below the input so the user can see
// what the macro resolved to (since the input itself now
// shows their literal typing rather than the parsed form).
const hasContextIdMacro = computed(() => /\$\{/.test(contextIdInput.value));

// macro-public-id-tokens: the hint can no longer show the FINAL
// resolved root card ids (resolution is server-side now, not a
// client-side lookup) — it shows what will actually be SENT: the
// literal card ids plus each recognized game_source ordinal, tagged
// so it's clear which is which. `t('cards.decks.expandsToGameTag')`
// (e.g. "game N") disambiguates a bare number typed outside a macro
// from a resolved-at-request-time game token.
const expandsToDisplay = computed(() => {
  const parts = [
    ...store.session.ui.cardsContextIds.map(id => String(id)),
    ...store.session.ui.cardsContextGameSourceOrdinals.map(
      ordinal => t('cards.decks.expandsToGameTag', { ordinal }),
    ),
  ];
  return parts.length > 0 ? parts.join(', ') : t('cards.decks.expandsToEmpty');
});

// macro-public-id-tokens (ledger rows 456/498/500): restores the
// `${gameSourceId}` macro that browse-leak-fix broke. The macro
// expander no longer resolves a token to a raw root card id itself
// (`ForestStat` has none to give it) — it just recognizes which
// typed macro tokens are known `gameSourceDisplayOrdinal` values and
// hands both the literal card ids and the recognized ordinals to
// `/forests/query` unresolved; the backend resolves each ordinal to
// its game_source's root card id(s) server-side, within this user's
// tenancy (`PipelineExecutor.run`'s `game_source_ordinals` param).
// The SPA never sees or handles a raw root-card PK for this purpose.
const warnedUnknownMacroTokens = new Set<number>();

function updateContextIds(val: string): void {
  // Preserve the user's literal typing in the local ref.
  contextIdInput.value = val;
  const expanded = expandContextIdMacros(
    val,
    roots.value.map(s => s.gameSourceDisplayOrdinal),
  );
  /*
  const expanded = expandContextIdMacros(val, (gameSourceDisplayOrdinal) =>
    roots.value.some(
      // Brand-strip GameDisplayOrdinal -> raw number to compare against the
      // macro's parsed-int token; documented debt, IDENTIFIERS.md erosion
      // (b) (maintainer-directed re-brand-helper fix, not done here).
      s => (s.gameSourceDisplayOrdinal as unknown as number) === gameSourceDisplayOrdinal,
    ),
  );
  */
  // A token inside `${...}` that doesn't match any of the user's own
  // known game sources is still the ADR-0002 UI-input-validation
  // exception (silently drop from the request), but warned once per
  // distinct value so a typo doesn't look like an unexplained no-op.
  for (const token of expanded.unknownGameSourceOrdinalTokens) {
    if (!warnedUnknownMacroTokens.has(token)) {
      warnedUnknownMacroTokens.add(token);
      console.warn(
        `[ForestDirectory] \${${token}} does not match any of your ` +
        'game sources — dropped from the query. Check the Browse tab ' +
        'for the game source\'s actual display id.',
      );
    }
  }
  store.session.ui.cardsContextIds = [...expanded.cardIds];
  store.session.ui.cardsContextGameSourceOrdinals = [...expanded.gameSourceOrdinals];
  // Persisted `session.ui` fields — bump the session counter SyncService
  // keys persistence on (it no longer deep-watches `store.session`; see
  // `sessionVersion` in `store/index.ts`).
  touchSession();
}

function handleNodeClick(payload: { cardId: CardId; role: 'active' | 'context' }): void {
  // Track the clicked card as the inline-edit panel's subject in
  // addition to loading it onto the board. The metadata panel
  // below the tree binds to this selection so the user can
  // inspect / edit metadata without starting a review session
  // (which is the gap that surfaced when suspended cards in
  // legacy decks silently emptied review queues).
  selectedCardId.value = payload.cardId;
  const card = tree.cards.value.get(payload.cardId);
  if (card) {
    emit('load-card', card);
    return;
  }
  // Card not yet hydrated — fetch then load.
  tree.requestCard(payload.cardId).then(() => {
    const fresh = tree.cards.value.get(payload.cardId);
    if (fresh) emit('load-card', fresh);
  });
}

// ─── Browse-mount of the inline-edit panel ───────────────────────────
// Selection state lives locally to ForestDirectory; the active
// board may show the loaded card, but we deliberately don't tie
// the panel's subject to "what's on the board" because the
// loaded board changes via other affordances (mint, SGF load).
// The panel's selection is "what did the user click in the
// tree?" — a Browse-specific notion.
const selectedCardId = ref<CardId | null>(null);

const selectedCard = computed<ReviewCard | null>(() => {
  const id = selectedCardId.value;
  if (id === null) return null;
  return tree.cards.value.get(id) ?? null;
});

const cardMetadataSaving = ref(false);

async function handleCardMetadataPatch(patch: CardMetadataPatch): Promise<void> {
  const card = selectedCard.value;
  if (!card) return;
  cardMetadataSaving.value = true;
  try {
    const updated = await cardMetadata.updateMetadata(card.id, patch);
    // Splice the updated card back into the tree composable's
    // local card map so the panel's reactive props.card picks
    // up the new values. The composable's Map is the source of
    // truth for what tooltips and the tree's per-card lookups
    // see; `setCard` keeps every Browse-side consumer
    // consistent (mirrors `requestCard`'s writeback shape).
    tree.setCard(updated);
  } catch (err) {
    pushSystemMessage('error', t('cardMetadata.saveFailed', {
      detail: errorToMessage(err),
    }));
  } finally {
    cardMetadataSaving.value = false;
  }
}

// resizer-rearch charter amendment (deferred-reorg mechanism, ledger
// row 391): the row↔column reflow below used to be a pure CSS
// `@container (max-width: 479px)` query (iter-17, see the template
// comment). That's exactly the class of "discrete responsiveness
// reorganization" the amendment names — this panel is hosted inside
// #control-panel (the Cards tab), so a resizer drag sweeps this
// wrapper's width continuously through the threshold, and the CQ used
// to flip the layout mid-gesture. Converted to a ResizeObserver-driven
// class via useDeferredContainerBreakpoint, which freezes the reorg
// while EITHER resizer bar is dragging and commits once, with
// hysteresis, on release. See that composable's header for the full
// mechanism.
//
// Phase 0 (resolution roadmap): the threshold itself is no longer the
// bare literal `479` — it's `FOREST_NARROW_THRESHOLD_PX`
// (state/layout-model.ts), projected from this panel's own content
// facts (`.left-panel`'s natural width + the ECharts forest's usable
// floor, both declared there) via `computeForestNarrowThresholdPx`.
// See that module's header for why this and
// `CONTROL_PANEL_MIN_WIDTH_PX` are documentation-adjacent, not
// numerically coupled, despite App.vue's own pre-existing comment
// once claiming otherwise.
const forestCqWrapperEl = ref<HTMLElement | null>(null);
const {
  committed: forestNarrow,
  observe: observeForestWidth,
  stop: stopForestWidthObserver,
} = useDeferredContainerBreakpoint(FOREST_NARROW_THRESHOLD_PX);

onMounted(() => {
  if (forestCqWrapperEl.value) observeForestWidth(forestCqWrapperEl.value);
  if (treePanelEl.value) observeTreePanelAspect(treePanelEl.value);
  if (treePanelEl.value) observeTreePanelTwoColWidth(treePanelEl.value);
});
// ADR-0010 imperative-escape step 4: all three ResizeObservers live
// outside Vue's reactivity graph and must be released, or every mounted
// ForestDirectory leaks an observer for the component's lifetime.
onUnmounted(() => {
  stopForestWidthObserver();
  stopTreePanelAspectObserver();
  stopTreePanelTwoColWidthObserver();
});
</script>

<template>
  <!-- Was a container-query wrapper (iter-17); converted to a
       ResizeObserver-driven class (resizer-rearch charter amendment,
       ledger row 391) — see the script's forestNarrow comment for
       why. The wrapper element is kept as the ResizeObserver's
       target (same ancestor-not-self reasoning iter-17 established:
       `.forest-container` cannot observe/react to its own width). -->
  <div class="forest-cq-wrapper" ref="forestCqWrapperEl">
  <div class="forest-container" :class="{ 'forest-narrow-stack': forestNarrow, 'panel-content-two-col': effectiveTwoColumnReflow }">

    <!-- LEFT PANEL: Navigation — Decks / Browse via the shared TabWidget -->
    <div class="left-panel">
      <TabWidget :tabs="tabs" v-model="activeTab">
        <!-- TAB 1: DECKS — deck-config form when idle, ReviewSessionPanel when a session is running -->
        <template #decks>
          <div class="decks-view">
            <ReviewSessionPanel v-if="inReviewSession" />
            <div v-else class="deck-selector-box">
              <label>{{ $t('cards.decks.selectDeck') }}</label>
              <select v-model="selectedDeckId" class="dark-select deck-dropdown">
                <option v-for="set in store.profile.cardSets" :key="set.id" :value="set.id">
                  {{ set.name }}
                </option>
              </select>
              <p class="hint">{{ store.profile.cardSets[selectedDeckId]?.description }}</p>

              <label style="margin-top: var(--space-default);">{{ $t('cards.decks.contextIds') }}</label>
              <input
                type="text"
                class="dark-input deck-dropdown"
                :placeholder="$t('cards.decks.contextIdsPlaceholder', ['${12}'])"
                :value="contextIdInput"
                @input="(e: any) => updateContextIds(e.target.value)"
                :title="$t('cards.decks.contextIdsTooltip', ['${N}', '${N, M, ...}'])"
              />
              <p v-if="hasContextIdMacro" class="macro-hint">
                {{ $t('cards.decks.expandsTo', { ids: expandsToDisplay }) }}
              </p>

              <div class="grind-controls">
                <label class="grind-toggle">
                  <input v-model="grindModeEnabled" type="checkbox" />
                  <span>{{ $t('cards.decks.grindMode') }}</span>
                </label>
                <label v-if="grindModeEnabled" class="grind-threshold">
                  <span>{{ $t('cards.decks.grindThreshold') }}</span>
                  <input
                    v-model="grindThresholdPercent"
                    class="dark-input"
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                  />
                </label>
              </div>

              <button
                class="action-btn-large start-review-btn"
                @click="startReviewFromConfig"
                :disabled="!store.profile.cardSets[selectedDeckId]"
                :title="$t('cards.decks.startReviewTooltip')"
              >
                {{ $t('cards.decks.startReview') }}
              </button>
              <button
                class="action-btn-large"
                @click="runDeck"
                :disabled="!store.profile.cardSets[selectedDeckId]"
                :title="$t('cards.decks.runPipelineTooltip')"
              >
                {{ $t('cards.decks.runPipeline') }}
              </button>
            </div>
          </div>
        </template>

        <!-- TAB 2: BROWSE — file-manager hierarchy (games → roots) -->
        <template #browse>
          <div class="browse-view">
	    <div class="tools-row">
  <span style="font-size: var(--text-body); color: var(--text-0);">{{ $t('cards.browse.allGameSources') }}</span>
  <div class="tools-row-actions">
    <select
      class="dark-select sort-select"
      :value="nav.sortKey.value ?? ''"
      @change="onBrowseSortChange"
      :title="$t('cards.browse.sortTooltip')"
    >
      <option value="">{{ $t('cards.browse.sortDefault') }}</option>
      <option value="averageRecall">{{ $t('cards.browse.sortAverageRecall') }}</option>
      <option value="gameId">{{ $t('cards.browse.sortGameId') }}</option>
      <option value="totalReviews">{{ $t('cards.browse.sortTotalReviews') }}</option>
      <option value="rootCount">{{ $t('cards.browse.sortRootCount') }}</option>
      <option value="totalCards">{{ $t('cards.browse.sortTotalCards') }}</option>
    </select>
    <button class="reload-btn" @click="reloadRoots">↻</button>
  </div>
</div>

            <div v-if="isLoadingRoots" class="empty-state">{{ $t('cards.browse.loading') }}</div>
            <div v-else-if="roots.length === 0" class="empty-state">{{ $t('cards.browse.empty') }}</div>
            <ForestTreeNav v-else :nav="nav" />
          </div>
        </template>
      </TabWidget>
    </div>

    <!-- RIGHT PANEL: Card-tree widget. `ref="treePanelEl"` is the
         ResizeObserver target for auto-derived orientation (item 1) —
         observing this container (not `.chart-wrapper` alone) means
         the derivation reacts to the same space the metadata panel's
         side-by-side reflow (`.panel-content-two-col`) also competes
         for, so the tree's orientation and its available room stay
         consistent. -->
    <div class="tree-panel" ref="treePanelEl">
      <div class="panel-header">
        <span>{{ $t('cards.lineage.header') }}</span>
        <div class="header-controls">
          <button
            class="orient-btn"
            :title="orientationOverride === null
              ? $t('cards.lineage.switchToHorizontal')
              : orientationOverride === 'horizontal'
                ? $t('cards.lineage.switchToVertical')
                : $t('cards.lineage.switchToAuto')"
            @click="cycleOrientation"
          >
            {{ orientationOverride === null
              ? `⇆ ${$t('cards.lineage.orientationAuto')}`
              : orientationOverride === 'horizontal'
                ? `⇥ ${$t('cards.lineage.orientationHorizontal')}`
                : `⇩ ${$t('cards.lineage.orientationVertical')}` }}
          </button>
          <span class="tree-meta" v-if="tree.forest.value.length">
            {{ $t('cards.lineage.treeCount', tree.forest.value.length) }} ·
            {{ $t('cards.lineage.activeCount', { n: tree.activeSet.value.size }) }}
          </span>
        </div>
      </div>

      <div v-if="tree.isLoading.value" class="empty-state">{{ $t('cards.lineage.loadingTree') }}</div>
      <div v-else-if="browseError" class="empty-state error">{{ browseError }}</div>
      <div v-else-if="tree.error.value" class="empty-state error">{{ tree.error.value }}</div>
      <div v-else-if="tree.forest.value.length === 0" class="empty-state">
        {{ activeTab === 'decks' ? $t('cards.lineage.emptyDecks') : $t('cards.lineage.emptyBrowse') }}
      </div>

      <div v-else class="chart-wrapper">
        <CardTreeWidget
          :forest="tree.forest.value"
          :active-set="tree.activeSet.value"
          :cards="tree.cards.value"
          :forest-stats="tree.forestStats.value"
          :manual-expand="tree.manualExpand.value"
          :orientation="orientation"
          :current-card-id="currentCardId"
          :selected-card-id="selectedCardId"
          @node-click="handleNodeClick"
          @request-card="tree.requestCard"
          @toggle-manual-expand="tree.toggleManualExpand"
          @collapse-tree="tree.clearManualExpandForTree"
        />
      </div>

      <!-- Inline-edit panel for the most-recently-clicked card.
           Surfaces here (Browse view) so the user can inspect /
           edit metadata without starting a review session — the
           gap that surfaced when legacy decks' suspended cards
           silently emptied review queues. Phase 3 (audit finding R3):
           at wide/vast LayoutWidthClass (.panel-content-two-col below,
           `.tree-panel`'s own CSS), this sits BESIDE the chart/empty-
           state block instead of stacked below it — `.tree-panel`
           itself is the shared flex container for both, so this stays
           a plain sibling; only the container's flex-direction and
           this panel's own max-width change. -->
      <CardMetadataPanel
        v-if="selectedCard"
        :card-id="String(selectedCard.id)"
        :tags="selectedCard.tags"
        :suspended="selectedCard.suspended"
        :disabled="cardMetadataSaving"
        @patch="handleCardMetadataPatch"
      >
        <template #domain-fields="{ disabled }">
          <GoCardMetadataFields
            :card="selectedCard"
            :disabled="disabled"
            @patch="handleCardMetadataPatch"
          />
        </template>
      </CardMetadataPanel>
    </div>

    <HyperparamPromptModal ref="harnessModalRef" />

  </div>
  </div>
</template>

<style scoped>
/* Was a `@container` query (iter-17 correction of iter-16); converted
   to a ResizeObserver-driven `.forest-narrow-stack` class
   (resizer-rearch charter amendment, ledger row 391 — see the
   script's forestNarrow comment for why: a live `@container` flips
   mid-drag, which is exactly the "discrete reorganization during a
   continuous gesture" the amendment forbids). `.forest-cq-wrapper`
   is kept as the ResizeObserver's target (an ancestor of
   `.forest-container`, not the styled element itself — the
   ancestor-not-self lesson iter-17 originally paid for still applies
   to a ResizeObserver target the same way it applied to a CQ
   container). Threshold (`FOREST_NARROW_THRESHOLD_PX`,
   state/layout-model.ts) is content-derived (left-panel natural width
   280 + tree-panel usable floor 200 = 480, threshold fires strictly
   below), not viewport-derived — a user widening the control panel
   above that gets the side-by-side layout regardless of the actual
   viewport. */
.forest-cq-wrapper { display: flex; flex: 1; height: 100%; min-height: 0; min-width: 0; }
.forest-container { display: flex; flex: 1; height: 100%; min-height: 0; min-width: 0; overflow: hidden; background: var(--surface-0); }
.left-panel { 
	width: 220px;
	display: flex;
	flex-direction: column;
	min-height: 0;
	border-right: 1px solid var(--surface-3);
	flex-shrink: 0; }

/* FOREST_NARROW_THRESHOLD_PX (useDeferredContainerBreakpoint call
   site in the script, state/layout-model.ts) — derived, not
   arbitrary, and no longer a bare literal here (Phase 0, resolution
   roadmap). The side-by-side layout needs `.left-panel`'s natural
   width (280px, `FOREST_LEFT_PANEL_NATURAL_WIDTH_PX`, set immediately
   above) plus `.tree-panel`'s usable minimum (~200px,
   `FOREST_TREE_USABLE_FLOOR_PX`, the threshold below which the
   lineage explorer's ECharts forest renders unintelligibly). If
   either fact changes, update it at its declaration in
   state/layout-model.ts — this threshold re-derives from it by
   construction, nothing here to keep in sync by hand. */
.forest-container.forest-narrow-stack {
  flex-direction: column;
}
/* magic-literal: 40% max-height on stacked left-panel — leaves ~60%
   for the tree-panel below. Picked so the lineage explorer gets the
   larger share (it's the visualization the user came to this tab
   for); left-panel is navigation + form chrome and 40% of a ~700px
   stacked container is ~280px, enough for the deck-selector form to
   render without internal scroll in the common case. Soft cap — if
   left-panel content is shorter than 40%, it sizes to content. */
.forest-container.forest-narrow-stack .left-panel {
  width: 100%; max-height: 40%; border-right: none; border-bottom: 1px solid var(--surface-3); flex-shrink: 1;
}
.panel-header { display: flex; justify-content: space-between; align-items: center; padding: var(--space-tight) var(--space-default); border-bottom: 1px solid var(--surface-3); background: var(--surface-2); font-size: var(--text-emphasis); /* text-transform: uppercase; letter-spacing: var(--tracking-default); */ color: var(--text-0); flex-shrink: 0; }
.decks-view, .browse-view { display: flex; flex-direction: column; flex: 1; min-height: 0; }
.deck-selector-box { padding: var(--space-default); border-bottom: 1px solid var(--surface-3); }
.deck-selector-box label { font-size: var(--text-emphasis); color: var(--text-0); display: block; margin-bottom: 3px; /* text-transform: uppercase; */ }
.deck-dropdown { width: 100%; padding: 2px 4px; font-size: var(--text-emphasis); margin-bottom: var(--space-tight); background: var(--surface-0); color: var(--text-0); border: 1px solid var(--border-2); border-radius: var(--radius-default); outline: none; }
.deck-dropdown:focus { border-color: var(--accent-primary); }
.hint { font-size: var(--text-body); color: var(--text-0); margin: 0 0 var(--space-tight) 0; }
.macro-hint { font-size: var(--text-body); color: var(--text-0); margin: 2px 0 var(--space-tight) 0; font-style: italic; word-break: break-all; }
/* wC-contrast (F9): readable text is --text-0, not accent-primary — 2.08:1 in the default cluster theme. */
.action-btn-large {
	width: 100%;
	background: var(--surface-2);
	color: var(--text-0);
	border: 1px solid var(--border-2);
	padding: 0px 0px;
	border-radius: var(--radius-default);
	font-size: var(--text-emphasis);
	cursor: pointer;
	/* text-transform: uppercase; *
	/* letter-spacing: var(--tracking-tight); */
}
.action-btn-large:disabled { opacity: var(--alpha-disabled); cursor: not-allowed; }
/* wC-contrast (F9 class, MOVE-95-chip pattern): --surface-1 text on an
   --accent-secondary fill measures ~2.03:1 in the default cluster
   theme. --text-on-accent is the token minted for text directly on an
   accent fill (theme.css, ledger rows 1018/1144). */
.start-review-btn { background: var(--accent-secondary); color: var(--text-on-accent); margin-bottom: var(--space-tight); }
.tools-row { display: flex; justify-content: space-between; align-items: center; padding: 3px 8px; border-bottom: 1px solid var(--surface-3); }
.reload-btn { background: none; border: none; color: var(--text-disabled); cursor: pointer; font-size: var(--text-heading); padding: 0; line-height: 1; }
.tree-panel { flex: 1; display: flex; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden; }
.header-controls { display: flex; align-items: center; gap: var(--space-default); }
/* wC-contrast (F9): readable text is --text-0, not accent-primary — 2.08:1 in the default cluster theme. */
.orient-btn { background: var(--surface-2); color: var(--text-0); border: 1px solid var(--border-2); border-radius: var(--radius-default); padding: 1px 3px; font-size: var(--text-tiny); text-transform: uppercase; letter-spacing: var(--tracking-tight); cursor: pointer; font-family: inherit; }
.tree-meta { color: var(--text-0); font-size: var(--text-body); }
.empty-state { flex: 1; display: flex; align-items: center; justify-content: center; color: var(--text-0); font-size: var(--text-emphasis); }
.empty-state.error { color: var(--state-error); }
.chart-wrapper { flex: 1; padding: var(--space-tight); min-height: 0; min-width: 0; overflow: hidden; display: flex; }

/* Phase 3 (audit finding R3): at wide/vast LayoutWidthClass, the
   right pane's chart + metadata panel sit SIDE BY SIDE (genre's "two
   columns") instead of the chart stretching across the panel's full
   width with CardMetadataPanel stacked below it.

   cardtrees-fix-next (ledger row 1937): this was originally a
   wrapped flexbox (`flex-flow: row wrap` + `align-content:
   flex-start`) with `.panel-header`/`.empty-state` forced onto their
   own full-width line via `flex: 1 1 100%`. That shape has a defeat
   case per docs/adr/0000 Rule 2(a): `align-content` other than the
   stretch-by-default `normal` opts *every* flex line out of
   cross-axis stretch, sized to its own hypothetical content height
   instead — so whenever `.chart-wrapper` lands alone on the second
   line (no `CardMetadataPanel` sibling, the ordinary Browse-tab case
   with nothing selected for inline edit), its `flex: 1 1 0` only
   still governs its *width* (the row's main axis); its *height* (the
   cross axis) collapses to content instead of filling the panel's
   available space, and `CardTreeWidget`'s `height: 100%` chain
   bottoms out at 0 — see
   .claude/dispatch-reports/lyt-cardtrees-regression.md for the full
   diagnosis. Dropping the `align-content` override alone doesn't
   foreclose the class cleanly either: flexbox's *default*
   multi-line stretch distributes the container's leftover cross
   space equally across every line, so `.panel-header`'s forced
   full-width line would grow past its own content height too,
   stealing space from the chart instead of staying compact.

   Converted to `display: grid` with two explicit tracks
   (`grid-template-rows: auto 1fr`) so the header row is sized to its
   own content (`auto`) and the body row (chart-wrapper /
   card-metadata-panel) is an explicit fraction of the remaining
   space (`1fr`) — never an implicit content-hypothetical default,
   and never subject to a wrap-axis flip's cross-axis stretch
   surprise. `grid-template-columns: 1fr auto` gives `.chart-wrapper`
   the flexible column and the metadata panel its own natural
   ("auto") column, collapsing to zero width when the panel isn't
   mounted. `cardMetadataMaxWidthCss` (script) keeps the metadata
   column's own width sourced from `PANEL_CONTENT_READING_MEASURE_CH`,
   the same declared measure LibraryTab.vue's split cap uses — no
   second hand-typed `ch` literal.

   defect (e) repair (statusbar-cards-completion-build), closed in full
   under ADR-0000 Rule 2(a) by two-col-class-closure-build (ledger rows
   2564/2565): this class is gated on `effectiveTwoColumnReflow` (script),
   which is now this panel's OWN container-measured breakpoint alone — the
   original viewport-width-derived `props.twoColumnReflow` prop that said
   "yes" even when THIS panel's own rendered width couldn't actually fit
   both columns (the Cards surface shares the split layout's right column
   with the goban, squeezing `.chart-wrapper`'s `1fr` down to a
   live-witnessed ~23px sliver the instant a card was selected — the tree
   effectively vanished) is DELETED, not merely AND-guarded. See
   `FOREST_TREE_TWO_COL_THRESHOLD_PX`'s header (state/layout-model.ts)
   for the container-measured guard. */
.forest-container.panel-content-two-col .tree-panel {
  display: grid;
  grid-template-columns: 1fr auto;
  grid-template-rows: auto 1fr;
  overflow: auto;
}
.forest-container.panel-content-two-col .tree-panel > .panel-header {
  grid-column: 1 / -1;
  grid-row: 1;
}
.forest-container.panel-content-two-col .tree-panel > .empty-state {
  grid-column: 1 / -1;
  grid-row: 2;
}
.forest-container.panel-content-two-col .tree-panel > .chart-wrapper {
  grid-column: 1;
  grid-row: 2;
  min-width: 0;
  min-height: 0;
}
.forest-container.panel-content-two-col .tree-panel :deep(.card-metadata-panel) {
  grid-column: 2;
  grid-row: 2;
  width: v-bind(cardMetadataMaxWidthCss);
  max-width: 100%;
  margin-top: 0;
  align-self: start;
}
.grind-controls {
  display: flex;
  flex-direction: column;
  gap: var(--space-tight);
  margin: var(--space-default) 0;
}
.grind-toggle, .grind-threshold {
  display: flex;
  align-items: center;
  gap: var(--space-tight);
  color: var(--text-0);
  font-size: var(--text-body);
}
.grind-threshold input { width: 5rem; }
.tools-row-actions { display: flex; align-items: center; gap: var(--space-tight); }
.sort-select { font-size: var(--text-tiny); padding: 1px 4px; background: var(--surface-0); color: var(--text-0); border: 1px solid var(--border-2); border-radius: var(--radius-default); outline: none; }
.sort-select:focus { border-color: var(--accent-primary); }
</style>
