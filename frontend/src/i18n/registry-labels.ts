/**
 * src/i18n/registry-labels.ts
 *
 * S9 (component-shoddiness audit, 2026-08-21): RegistryEditor.vue rendered
 * every leaf/branch key VERBATIM — `activeTab`, `moveFilterThreshold`,
 * `LYTPRESENCE` (the uppercase-transformed `lytPresence` group heading),
 * `PVANIMATION`, `OVERLAYLAYERS`, `OWNERSHIP` — with no human-readable
 * label. `PATH_LABELS` is the same "dot-joined path relative to the
 * editor's mount root → i18n key" convention `RegistryEditor.vue`'s own
 * `PATH_ENUMS`/`PATH_TOOLTIPS` tables already use (this file's sibling
 * data, not duplicated logic — ADR-0012 P10, content is data).
 *
 * Coverage: every key under `store.session.ui` (`defaults.ts`'s
 * `defaultSessionUI`) — the "Session (UI)" registry tab the finding
 * named. The "Advanced Registry" tab (`store.profile.settings`) is
 * intentionally not covered: its unmapped identifiers remain visible
 * as raw keys rather than being assigned guessed labels. Those keys
 * are not translation lookups and therefore are not catalogue-drift
 * warnings. A mapped key always resolves through vue-i18n, so a
 * genuinely missing catalogue message continues to warn with
 * `missingWarn: true` / `fallbackWarn: true`.
 *
 * The resolver below makes this distinction explicit: catalogue-backed
 * labels and raw-key fallbacks are separate variants, not two strings
 * that happen to be returned by the same lookup.
 *
 * License: Public Domain (The Unlicense)
 */

/** Dot-joined path (relative to the RegistryEditor's mount root) → i18n
 *  key. Values live in `src/locales/en.json` (and siblings) under the
 *  `registry.label.*` namespace. */
const PATH_LABELS_SOURCE = {
  activeTab:                              'registry.label.activeTab',
  lytPresence:                            'registry.label.lytPresence',
  'lytPresence.boardRail':                'registry.label.boardRail',
  'lytPresence.previewBoard':             'registry.label.previewBoard',
  railStyle:                              'registry.label.railStyle',
  treeExpanded:                           'registry.label.treeExpanded',
  systemLogExpanded:                      'registry.label.systemLogExpanded',
  moveFilterThreshold:                    'registry.label.moveFilterThreshold',
  moveFilterExpression:                   'registry.label.moveFilterExpression',
  analysisLayout:                         'registry.label.analysisLayout',
  showMoveSuggestions:                    'registry.label.showMoveSuggestions',
  showStoneMoveNumbers:                   'registry.label.showStoneMoveNumbers',
  loadSgfAtLastNode:                      'registry.label.loadSgfAtLastNode',
  pvAnimation:                            'registry.label.pvAnimation',
  'pvAnimation.mode':                     'registry.label.pvAnimationMode',
  'pvAnimation.stepDelayMs':              'registry.label.pvAnimationStepDelayMs',
  'pvAnimation.windowDurationMs':         'registry.label.pvAnimationWindowDurationMs',
  'pvAnimation.cycle':                    'registry.label.pvAnimationCycle',
  'pvAnimation.pvOpacity':                'registry.label.pvAnimationOpacity',
  'pvAnimation.annotation':               'registry.label.pvAnimationAnnotation',
  overlayLayers:                          'registry.label.overlayLayers',
  'overlayLayers.ownership':              'registry.label.ownership',
  'overlayLayers.ownership.continuous':   'registry.label.ownershipContinuous',
  'overlayLayers.ownership.dots':         'registry.label.ownershipDots',
  conservativeDelta:                      'registry.label.conservativeDelta',
  'overlayLayers.ownership.liveness':     'registry.label.ownershipLiveness',
  'overlayLayers.ownership.stencilCover': 'registry.label.ownershipStencilCover',
  activeCardSetId:                        'registry.label.activeCardSetId',
  cardsContextIds:                        'registry.label.cardsContextIds',
  cardsContextGameSourceOrdinals:         'registry.label.cardsContextGameSourceOrdinals',
  qeuboToolbarView:                       'registry.label.qeuboToolbarView',
  deltaViewMode:                          'registry.label.deltaViewMode',
  boardVariations:                        'registry.label.boardVariations',
  showActiveNextMove:                     'registry.label.showActiveNextMove',
  showTranspositionRings:                 'registry.label.showTranspositionRings',
  watchdogColorTransition:                'registry.label.watchdogColorTransition',
  forestNav:                              'registry.label.forestNav',
  'forestNav.expanded':                   'registry.label.forestNavExpanded',
  'forestNav.selection':                  'registry.label.forestNavSelection',
  cardTreeNav:                            'registry.label.cardTreeNav',
  moveDeltaAnnotation:                    'registry.label.moveDeltaAnnotation',
  settingsTabsOrientation:                'registry.label.settingsTabsOrientation',
  showGhostStone:                         'registry.label.showGhostStone',
} as const satisfies Readonly<Record<string, `registry.label.${string}`>>;

export type RegistryLabelKey = (typeof PATH_LABELS_SOURCE)[keyof typeof PATH_LABELS_SOURCE];
export const PATH_LABELS: Readonly<Partial<Record<string, RegistryLabelKey>>> = PATH_LABELS_SOURCE;

export type RegistryLabelResolution =
  | { readonly kind: 'catalogued'; readonly translationKey: RegistryLabelKey }
  | { readonly kind: 'raw-fallback'; readonly label: string };

/**
 * Resolve the label ownership boundary. Only explicitly catalogued paths
 * enter vue-i18n; every other path keeps its raw storage key as the visible
 * label, without inventing a translation lookup.
 */
export function resolveRegistryLabel(path: string, rawLabel: string): RegistryLabelResolution {
  const translationKey = PATH_LABELS[path];
  return translationKey === undefined
    ? { kind: 'raw-fallback', label: rawLabel }
    : { kind: 'catalogued', translationKey };
}
