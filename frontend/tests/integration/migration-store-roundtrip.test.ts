/**
 * tests/integration/migration-store-roundtrip.test.ts
 *
 * Composition-level invariant test for the schema-migration corpus
 * (work-status item `migration-leaf-assertion-and-composition-test`,
 * audit `docs/notes/audit/audit-spa-history-lessons-2026-06-10.md`
 * §3.13; extends Phase 1 of
 * `docs/notes/design/migration-test-rotation-plan.md`).
 *
 * The unit suite (`tests/unit/store/migrations.test.ts`) exercises
 * migration bodies in isolation; this file exercises the COMPOSITION
 * a real hydrate/save cycle runs:
 *
 *   legacy blob → migrate() → updateFromRemote() (deepMerge into the
 *   defaults-initialised store) → buildPersistencePayload() (the
 *   exact object SyncService.sendSync PUTs)
 *
 * and compares the round-tripped payload's key set against a clean
 * `migrate()` of the same blob. The invariant the comparison pins:
 *
 *   - `cleanOnly` (keys the corpus produces that the round trip
 *     drops) must equal the small documented set — at HEAD, the
 *     drained `_pendingMigrationMessages` transient and the legacy
 *     `engine.*` subtree, which `updateFromRemote` /
 *     `buildPersistencePayload` deliberately no longer carry.
 *   - `payloadOnly` (keys the round trip carries that the clean
 *     migration never produced) must equal the pinned
 *     EXPECTED_DEFAULTS_ONLY_PATHS set below. Every entry is a key
 *     the defaults provide but no migration backfills; each is
 *     classified in the pinned list. A NEW unexplained entry here is
 *     exactly the 47 → 48 incident signature — a backfill migration
 *     that silently no-oped while the version stamp advanced — and
 *     fails this test instead of shipping.
 *
 * Known blind spot, recorded honestly: a STRIP migration that
 * silently no-ops is invisible to this comparison (the stale key
 * survives `deepMerge` on the round-trip side and the clean side
 * alike). The witnessed-container helper in `src/store/migrations.ts`
 * is the guard aimed at that half of the class.
 *
 * Array values are compared as leaf paths (no index recursion):
 * `deepMerge` replaces arrays wholesale, so the round trip cannot
 * diverge inside an array the migration corpus produced.
 *
 * License: Public Domain (The Unlicense)
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';

// Service mocks (network boundaries) — same preamble as
// `store-mutators.test.ts`; importing `src/store` pulls the effectful
// service singletons, which must be faked in jsdom.
vi.mock('../../src/services/analysis-service', async () => {
  const { fakeAnalysisService } = await import('../fakes/analysis-service');
  return { analysisService: fakeAnalysisService };
});

vi.mock('../../src/services/analysis-persistence-service', async () => {
  const { fakeAnalysisPersistenceService } = await import('../fakes/analysis-persistence-service');
  return { analysisPersistenceService: fakeAnalysisPersistenceService };
});

vi.mock('../../src/composables/cards/useCardThumbnail', () => ({
  clearCardThumbnailCache: vi.fn(),
  getCardThumbnailSync: vi.fn(() => ''),
}));

vi.mock('../../src/composables/cards/useThumbnailCache', () => ({
  useThumbnailCache: () => ({
    warmPath: vi.fn(),
  }),
}));

// The purge surface lives in its owner module (thumbnail-render-resources);
// the store calls it during resetWorkspace / closeBoard, so keep it off the
// real Map for isolation.
vi.mock('../../src/composables/cards/thumbnail-render-resources', () => ({
  purgeBoardThumbnails: vi.fn(),
  purgeAllThumbnails: vi.fn(),
}));

vi.mock('../../src/composables/cards/board-card-trees', () => ({
  removeBoardCardTree: vi.fn(),
  clearAllBoardCardTrees: vi.fn(),
  getOrCreateBoardCardTree: vi.fn(),
  getBoardCardTree: vi.fn(() => null),
}));

import {
  addBoard,
  migrate,
  CURRENT_SCHEMA_VERSION,
  updateBoardState,
  updateFromRemote,
  buildPersistencePayload,
  resetWorkspace,
  store,
} from '../../src/store';
import { createInitialBoard } from '../../src/store/board-factory';

// ── Key-path collection ─────────────────────────────────────────────

/**
 * Collects the leaf key-paths of a plain-JSON value. Arrays and
 * primitives are leaves (see the header for why); an empty object
 * records its own path so `{}` vs absent stays distinguishable.
 */
function keyPaths(value: unknown, prefix = ''): string[] {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return [prefix];
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length === 0) return [prefix];
  return keys.flatMap(k => keyPaths(record[k], prefix === '' ? k : `${prefix}.${k}`));
}

// ── Legacy fixture ──────────────────────────────────────────────────

const NIL = '00000000-0000-0000-0000-000000000000';

/**
 * A schema-1 persisted blob, realistic for the fields that existed
 * pre-framework (those pass through the walker untouched and are
 * what a real v1 user's save carried) and deliberately MINIMAL for
 * everything later: any post-v1 field must be produced by its
 * backfill migration or it lands in the diff below. Authoring rule
 * (the co-tested-fixture hazard, rotation-plan Open Question 1): do
 * NOT add a field here to make the diff smaller if that field has a
 * backfill migration — that hides exactly the no-op this test
 * exists to catch.
 *
 * Dynamic-key containers (boards, session.reviews) are empty so the
 * key-set comparison stays deterministic.
 */
function legacyV1Blob(): any {
  return {
    schemaVersion: 1,
    activeBoardIndex: 0,
    boards: [],
    profile: {
      id: NIL,
      username: 'Guest',
      settings: {
        engine: {
          katago: {
            url: 'ws://127.0.0.1:41948',
            analysis_env: {
              // The v1-era broken seed, verbatim (same literals the
              // unit suite's 6 → 7 block uses) — realistic input for
              // the repair migrations.
              symbols: {
                visit_entropy: 'safe(entropy([mi["visits"] for mi in x["moveInfos"]]))',
                visit_ratio:   'uservisits(x[0]) / x[0]["rootInfo"]["visits"]',
                spread:        'x[0]["moveInfos"][0]["visits"] / x[0]["rootInfo"]["visits"]',
                quality_delta: 'visit_ratio(x)**(spread(x)**alpha)',
                winrate:       'x["rootInfo"]["winrate"]',
                score_lead:    'x["rootInfo"]["scoreLead"]',
                min_summary:   'float(np.min(x))',
              },
              palettes: [
                {
                  id: 'default',
                  name: 'Standard Evaluation',
                  delta_fn: 'quality_delta',
                  summary_fn: 'min_summary',
                  state_fns: {
                    'Complexity':      'visit_entropy',
                    'Win Probability': 'winrate',
                    'Score Advantage': 'score_lead',
                  },
                },
              ],
              activePaletteId: 'default',
              parameters: {},
            },
          },
        },
        persistence: { debounceInterval: 1000 },
        appearance: { theme: 'ebisu-dark' },
        minting: {
          defaultVisits: 1000,
          defaultNumMoves: 1,
          defaultPaletteId: 'active',
        },
        navigation: { actionOnDirtyBoard: 'ask' },
      },
      thumbnailSettings: { showOnHover: true, sizePx: 120 },
      cardSets: {
        default_ebisu: {
          id: 'default_ebisu',
          name: 'Standard',
          description: 'Breadth-first pool.',
          pipeline: [],
        },
      },
    },
    session: {
      id: NIL,
      profileId: NIL,
      ui: {
        activeTab: 'sr',
        sidebarExpanded: true,
        treeExpanded: true,
        controlsExpanded: true,
        boardExpanded: true,
        systemLogExpanded: true,
        // Exercises the 61 → 62 (resizer-rearch) strip end-to-end: this
        // dead pre-rearch field is deleted by that migration and never
        // reappears (no backfill to the current-model fields,
        // treePanelWidthPx / treeControlRegionWidthPx — nested-
        // splitter amendment ledger rows 391/414; see the migration's
        // own comment), so it must NOT show up in either EXPECTED_*
        // pin below.
        controlPanelWidth: 340,
        moveFilterThreshold: 0.05,
        moveFilterExpression: 'move.order === 0 || (move.visits / root.visits) >= ui.threshold',
        analysisLayout: 'horizontal',
        showMoveSuggestions: true,
        activeCardSetId: 'default_ebisu',
      },
      reviews: {},
    },
    engine: { activeMode: {} },
  };
}

// ── Pinned expected divergences ─────────────────────────────────────

/**
 * Keys present in the round-tripped payload but NOT in the clean
 * migration of the same blob — i.e., keys only the defaults provide.
 * Every entry is classified; an unexplained addition fails the test.
 *
 * Classes:
 *   [no-backfill] — the field shipped in `defaults.ts` without a
 *       backfill migration; persisted blobs acquire it only through
 *       `updateFromRemote`'s deepMerge against defaults. Recorded as
 *       found; whether any deserves a backfill is a maintainer call
 *       (the bump-cadence question, audit §7.5, is out of scope
 *       here).
 *   [silent-no-op] — a backfill migration EXISTED but provably
 *       no-oped: the archived 45 → 46 body walks
 *       `out.settings?.engine?.katago` and the archived 46 → 47 body
 *       walks `out.settings?.appearance` — both missing the
 *       `profile.` prefix, the same wrong-path class as the
 *       corrected 47 → 48 incident, but never themselves corrected.
 *       Surfaced by this test 2026-06-10. RESOLVED 2026-06-11 (item
 *       `archived-migration-wrong-path-corrective`): the 59 → 60
 *       migration re-applies both backfills with the correct paths via
 *       `witnessedContainer`. That shipping turned this test red — the
 *       two rows (`appearance.moveSuggestionsFadeMs`,
 *       `engine.katago.adaptiveReevaluate.valueBinding`) the clean
 *       migration now produces stopped being defaults-only — and the
 *       red was cleared by removing them from the pin below, the
 *       intended ratchet direction. No `[silent-no-op]` entries remain;
 *       the class is documented here as the closed precedent.
 */
const EXPECTED_DEFAULTS_ONLY_PATHS: string[] = [
  // [no-backfill] The 'fringe_first' deck shipped in defaults
  // without a backfill migration (21 → 22 backfilled the OTHER three
  // decks: centroid_coverage / main_line_first / balanced_overdue).
  'profile.cardSets.fringe_first.description',
  'profile.cardSets.fringe_first.hyperparameters',
  'profile.cardSets.fringe_first.id',
  'profile.cardSets.fringe_first.name',
  'profile.cardSets.fringe_first.pipeline',
  // [no-backfill] Mistake-finder threshold leaf + its KnobDecl —
  // no backfill migration exists for either.
  'profile.settings.appearance.mistakeFinderThresholdQuantile',
  'profile.settings.knobs.display.mistake-finder-threshold.domain',
  'profile.settings.knobs.display.mistake-finder-threshold.id',
  'profile.settings.knobs.display.mistake-finder-threshold.inputs',
  'profile.settings.knobs.display.mistake-finder-threshold.label',
  'profile.settings.knobs.display.mistake-finder-threshold.outputs',
  'profile.settings.knobs.display.mistake-finder-threshold.priority',
  // [no-backfill] Smart ownership's KnobDecl is default-registry seed data;
  // the 82 → 83 migration backfills the session scalar, while the registry
  // declaration is supplied by deepMerge just like the other default knobs.
  'profile.settings.knobs.display.ownership-delta-threshold.domain',
  'profile.settings.knobs.display.ownership-delta-threshold.id',
  'profile.settings.knobs.display.ownership-delta-threshold.inputs',
  'profile.settings.knobs.display.ownership-delta-threshold.label',
  'profile.settings.knobs.display.ownership-delta-threshold.outputs',
  'profile.settings.knobs.display.ownership-delta-threshold.priority',
  // [no-backfill] The stencil-threshold KnobDecl is part of the default
  // registry seed; its target setting leaf is backfilled by 78 → 79.
  'profile.settings.knobs.engine.stencil-truncation-threshold.domain',
  'profile.settings.knobs.engine.stencil-truncation-threshold.id',
  'profile.settings.knobs.engine.stencil-truncation-threshold.inputs',
  'profile.settings.knobs.engine.stencil-truncation-threshold.label',
  'profile.settings.knobs.engine.stencil-truncation-threshold.outputs',
  'profile.settings.knobs.engine.stencil-truncation-threshold.priority',
  // [no-backfill] The animation KnobDecl the 46 → 47 body deliberately
  // declined to inject (its inline comment defers to the defaults-side
  // seed for fresh profiles); persisted blobs see it only via the
  // deepMerge against defaults. (46 → 47 also seeded a sibling
  // `display.pv-fade-ms` decl here; that knob was removed outright by
  // the 73 → 74 strip migration — wiki2-pv-fade-knob — rather than
  // left as a defaults-only entry, so it no longer appears in this
  // pinned set.)
  'profile.settings.knobs.display.move-suggestions-fade-ms.domain',
  'profile.settings.knobs.display.move-suggestions-fade-ms.id',
  'profile.settings.knobs.display.move-suggestions-fade-ms.inputs',
  'profile.settings.knobs.display.move-suggestions-fade-ms.label',
  'profile.settings.knobs.display.move-suggestions-fade-ms.outputs',
  'profile.settings.knobs.display.move-suggestions-fade-ms.priority',
];

/**
 * Keys the clean migration carries that the round trip drops. At
 * HEAD this must be exactly:
 *
 *   - `_pendingMigrationMessages` — the designed transient: the
 *     11 → 12 curation migration queues SystemMessages on it (the
 *     fixture's `np.min` body triggers one) and `updateFromRemote`
 *     drains and deletes it post-apply.
 *   - the legacy `engine.*` subtree — `updateFromRemote` applies
 *     only boards / activeBoardIndex / profile / session, and
 *     `buildPersistencePayload` does not serialise `store.engine`;
 *     engine state is runtime-only at HEAD (old blobs carried it,
 *     which is why the 24 → 25 migration still re-keys it).
 */
const EXPECTED_DROPPED_BY_ROUNDTRIP: string[] = [
  '_pendingMigrationMessages',
  'engine.activeMode',
];

// ── Tests ───────────────────────────────────────────────────────────

beforeEach(() => {
  // Installs structuredClone'd defaults so deepMerge runs against a
  // pristine, per-test store (and the shared module-level default
  // objects are never the merge target).
  resetWorkspace();
});

describe('review-session v80 → v81 migration', () => {
  it('settles transient rows and fences visited queue slots after reload', () => {
    const blob = migrate(legacyV1Blob());
    blob.schemaVersion = 80;
    blob.session.reviews = {
      reviewBoard: {
        status: 'ANALYZING',
        queue: [11, 12, 13],
        currentIndex: 1,
        startingNodeId: null,
        userMovesCount: 2,
        userMoveScores: [0.4],
        persistence: { kind: 'pending' },
        reviewMode: { kind: 'standard' },
        grindReviewedCardIds: [],
        grindPendingCardIds: [],
        grindRound: 1,
        reviewAttemptId: 9,
        visitsOverride: null,
      },
      initialBoard: {
        status: 'LOADING',
        queue: [21],
        currentIndex: -1,
        persistence: { kind: 'idle' },
      },
      restoredBoard: {
        status: 'REVIEWED',
        queue: [31, 32, 33],
        currentIndex: 0,
        persistence: { kind: 'complete' },
      },
      finishedBoard: {
        status: 'FINISHED',
        queue: [41, 42],
        currentIndex: 0,
        persistence: { kind: 'complete' },
      },
    };

    const migrated = migrate(blob);
    expect(migrated.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migrated.session.reviews.reviewBoard.status).toBe('INTERRUPTED');
    expect(migrated.session.reviews.reviewBoard.visitedQueueIndices).toEqual([0, 1]);
    expect(migrated.session.reviews.reviewBoard.loadFailure).toBeNull();
    expect(migrated.session.reviews.reviewBoard.persistence).toEqual({
      kind: 'failed',
      detail: expect.stringContaining('outcome could not be confirmed'),
    });

    expect(migrated.session.reviews.initialBoard.status).toBe('IDLE');
    expect(migrated.session.reviews.initialBoard.visitedQueueIndices).toEqual([]);
    expect(migrated.session.reviews.initialBoard.loadFailure).toBeNull();

    // Older REVIEWED/FINISHED rows do not carry the old high-water mark.
    // Marking the whole queue visited is conservative: no slot may become
    // gradeable merely because its in-memory snapshot was lost.
    expect(migrated.session.reviews.restoredBoard.visitedQueueIndices).toEqual([0, 1, 2]);
    expect(migrated.session.reviews.finishedBoard.status).toBe('REVIEWED');
    expect(migrated.session.reviews.finishedBoard.visitedQueueIndices).toEqual([0, 1]);
  });
});

describe('rooted game-tree publication boundaries', () => {
  it('refuses an incoherent persisted root before replacing the workspace', () => {
    const invalidBoard = createInitialBoard();
    invalidBoard.nodes = {};
    const previousBoards = store.boards;
    const blob = legacyV1Blob();
    blob.boards = [invalidBoard];

    expect(() => updateFromRemote(blob)).toThrowError(
      expect.objectContaining({
        name: 'RootedGameTreeContractError',
        code: 'missing-root',
      }),
    );
    expect(store.boards).toBe(previousBoards);
  });

  it('refuses incoherent boards before add or replacement publication', () => {
    const invalidBoard = createInitialBoard();
    invalidBoard.nodes = {};
    const previousBoards = store.boards;

    expect(() => addBoard(invalidBoard)).toThrowError(
      expect.objectContaining({
        name: 'RootedGameTreeContractError',
        code: 'missing-root',
      }),
    );
    expect(store.boards).toBe(previousBoards);

    const validBoard = createInitialBoard();
    addBoard(validBoard);
    const index = store.boards.length - 1;
    const previousBoard = store.boards[index];
    const invalidReplacement = createInitialBoard();
    invalidReplacement.nodes = {};

    expect(() => updateBoardState(index, invalidReplacement)).toThrowError(
      expect.objectContaining({
        name: 'RootedGameTreeContractError',
        code: 'missing-root',
      }),
    );
    expect(store.boards[index]).toBe(previousBoard);
  });
});

describe('migration corpus ∘ updateFromRemote ∘ buildPersistencePayload', () => {
  it('stamps the saved payload at CURRENT_SCHEMA_VERSION', () => {
    updateFromRemote(legacyV1Blob());
    const payload = buildPersistencePayload();
    expect(payload.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
  });

  it('round-trips a legacy blob with no unexplained key drift vs a clean migration', () => {
    const clean = migrate(legacyV1Blob());

    updateFromRemote(legacyV1Blob());
    const payload = buildPersistencePayload();

    expect(clean.profile.settings.navigation.askBeforeCloseBoard).toBe(false);
    expect(payload.profile.settings.navigation.askBeforeCloseBoard).toBe(false);

    const cleanPaths = new Set(keyPaths(clean));
    const payloadPaths = new Set(keyPaths(payload));

    const payloadOnly = [...payloadPaths].filter(p => !cleanPaths.has(p)).sort();
    const cleanOnly = [...cleanPaths].filter(p => !payloadPaths.has(p)).sort();

    expect(cleanOnly).toEqual([...EXPECTED_DROPPED_BY_ROUNDTRIP].sort());
    expect(payloadOnly).toEqual([...EXPECTED_DEFAULTS_ONLY_PATHS].sort());
  });
});
