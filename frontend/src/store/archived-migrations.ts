/**
 * src/store/archived-migrations.ts
 * Older schemaVersion migrations, lifted out of `migrations.ts` to
 * keep the active maintenance file scoped to the latest two
 * migrations as style anchors. See `migrations.ts`'s rolling-archive
 * discipline docstring for the per-PR cadence.
 *
 * Scope as of 2026-12-20: migrations 1 → 2 through 83 → 84.
 * The allocation-family steps through 77 → 78 now live here; active
 * maintenance keeps only the two latest steps in migrations.ts. The first eight covered pre-v1.0.0 schema
 * evolution; the rest are the v1.0.x – v1.1.x active cycle, archived
 * in per-PR rolling fashion under the same archive contract.
 *
 * Note: the most recently archived bodies (57 → 58 onward) were
 * authored against the `witnessedContainer` helper and keep that call
 * verbatim — the archive imports the helper from `migration-witness.ts`
 * (see the import below). Pre-helper bodies keep their original inline
 * guards.
 *
 * Why preserved (not deleted): the migration framework's `migrate()`
 * function indexes a contiguous array — `migrations[i]` carries
 * `(i+1) → (i+2)` — and ADR-0002's fail-loudly posture leans on the
 * "any blob in the wild can deterministically migrate forward"
 * guarantee. Stubbing entries would break that property; lifting them
 * preserves it at the cost of one indirection. The bodies here are
 * frozen exactly as they shipped (a migration is a contract with the
 * persisted-blob population, not a refactor target).
 *
 * License: Public Domain (The Unlicense)
 */

import {
  rewriteSymbolBlock,
  rewriteGradingParameterAnalysisConfig,
} from '../engine/analysis-config-curation';
import { generateUUID } from '../lib/utils';
import {
  detectBrowserLocale,
  isSupportedLocale,
} from '../i18n/locales';
// Bodies that aged out of `migrations.ts` under the rolling-archive
// cadence keep their `witnessedContainer` calls verbatim. The helper
// lives in its own leaf module so the move stays a pure cut-and-paste
// without forcing a migrations ↔ archived module cycle. See
// `migration-witness.ts`'s header for the why.
import { witnessedContainer } from './migration-witness';
import {
  DEFAULT_OWNERSHIP_DELTA_THRESHOLD,
  OWNERSHIP_DELTA_THRESHOLD_RANGE,
  OWNERSHIP_SCOPES,
} from '../types/analysis';
import type { SystemMessage } from '../types';

export type Migration = (blob: any) => any;

// HMR opt-out — pair to the same guard in `migrations.ts`. A
// rolling-archive move is a migration edit; hot-swapping this
// module while a dev session is hydrated would silently shift
// migrations[i] indexing under a still-running walker. The
// accept-then-reload pattern intercepts the HMR update and forces
// a full page reload, mirroring how a production user will see
// the change. See `migrations.ts`'s "Dev-only hazard" header
// section for the failure mode and recovery recipe.
if (import.meta.hot) import.meta.hot.accept(() => location.reload());

export const archivedMigrations: Migration[] = [
  // 1 → 2: De-brand three identifiers in the persisted blob.
  // Theme: 'ebisu-dark' / 'ebisu-light' → 'dark' / 'light' in
  //   profile.settings.appearance.theme.
  // Card-set id: 'default_ebisu' → 'default' as the
  //   profile.cardSets key, the embedded `id` field, and any
  //   session.ui.activeCardSetId reference.
  // Palette formula symbol: 'ebisu_delta' → 'quality_delta' as
  //   the profile.settings.engine.katago.analysis_env.symbols
  //   key, plus any palettes[*].delta_fn reference.
  // Three collision-guards preserve user customizations that
  // happen to occupy the destination identifier — we never
  // overwrite a pre-existing 'default', 'quality_delta', or
  // user-customized delta_fn.
  (blob: any) => {
    const out = structuredClone(blob);

    const theme = out.profile?.settings?.appearance?.theme;
    if (theme === 'ebisu-dark') {
      out.profile.settings.appearance.theme = 'dark';
    } else if (theme === 'ebisu-light') {
      out.profile.settings.appearance.theme = 'light';
    }

    // Card-set id: always promote 'default_ebisu' to 'default'. If
    // a 'default' key already exists alongside (e.g., from a prior
    // hybrid-state hydrate where new-defaults seeded a fresh
    // template before this migration ran), it's an auto-generated
    // template — the user's actual customizations live at
    // 'default_ebisu' and take precedence. Earlier defensive
    // collision-guard turned out to preserve stale keys; honest
    // behavior is to always reconcile to the new identifier.
    const cardSets = out.profile?.cardSets;
    if (cardSets && cardSets.default_ebisu) {
      cardSets.default = cardSets.default_ebisu;
      cardSets.default.id = 'default';
      delete cardSets.default_ebisu;
    }
    if (out.session?.ui?.activeCardSetId === 'default_ebisu') {
      out.session.ui.activeCardSetId = 'default';
    }

    // Palette formula symbol: always promote 'ebisu_delta' to
    // 'quality_delta'. Same reasoning as above.
    const symbols = out.profile?.settings?.engine?.katago?.analysis_env?.symbols;
    if (symbols && 'ebisu_delta' in symbols) {
      symbols.quality_delta = symbols.ebisu_delta;
      delete symbols.ebisu_delta;
    }

    const palettes = out.profile?.settings?.engine?.katago?.analysis_env?.palettes;
    if (Array.isArray(palettes)) {
      for (const p of palettes) {
        if (p?.delta_fn === 'ebisu_delta') {
          p.delta_fn = 'quality_delta';
        }
      }
    }

    return out;
  },
  // 2 → 3: Introduce session.ui.overlayLayers, the multi-select set of
  // board-overlay metrics. Defaults to `{ ownership: false }`. Existing
  // blobs at v2 lack the field; absence is treated as opt-out (the user
  // must explicitly enable the overlay). Idempotent: leaves an
  // already-populated overlayLayers untouched, only fills in missing
  // sub-fields against the v3 default shape.
  (blob: any) => {
    const out = structuredClone(blob);
    if (out.session?.ui) {
      const existing = out.session.ui.overlayLayers;
      out.session.ui.overlayLayers = {
        ownership: typeof existing?.ownership === 'boolean' ? existing.ownership : false,
      };
    }
    return out;
  },
  // 3 → 4: Split ownership from a single boolean into three orthogonal
  // sub-modes (continuous / dots / liveness). v3 stored a single flag
  // covering "show ownership somehow"; v4 lets the user independently
  // toggle the continuous-fill territory view, the discrete confidence
  // dots, and the dead-stone liveness highlight. A v3 `true` maps to
  // `{ continuous: true, dots: false, liveness: false }` — the
  // continuous-fill style is the new canonical "ownership view," so
  // preserving the user's prior intent that way is the least surprising
  // forward path. False or missing maps to all-off.
  (blob: any) => {
    const out = structuredClone(blob);
    const layers = out.session?.ui?.overlayLayers;
    if (layers) {
      const prev = layers.ownership;
      if (typeof prev === 'boolean') {
        layers.ownership = {
          continuous: prev,
          dots: false,
          liveness: false,
        };
      } else if (prev && typeof prev === 'object') {
        layers.ownership = {
          continuous: !!prev.continuous,
          dots: !!prev.dots,
          liveness: !!prev.liveness,
        };
      } else {
        layers.ownership = { continuous: false, dots: false, liveness: false };
      }
    }
    return out;
  },
  // 4 → 5: Introduce profile.settings.appearance.intensityHueShift,
  // the user-tunable hue offset (in degrees) applied to the visit-
  // intensity gradient. Defaults to -43 — the prior hardcoded
  // constant, so nothing visually changes for users who don't
  // touch the slider. A pre-existing numeric value in the blob is
  // preserved (the user has already calibrated); anything else
  // (missing, wrong type) resets to the default.
  (blob: any) => {
    const out = structuredClone(blob);
    const appearance = out.profile?.settings?.appearance;
    if (appearance) {
      if (typeof appearance.intensityHueShift !== 'number') {
        appearance.intensityHueShift = -43;
      }
    }
    return out;
  },
  // 5 → 6: Introduce qEUBO calibration scaffolding. Three fields
  // seed alongside existing structures; v5 had no qEUBO concept,
  // so every blob arriving from v5 needs the seed:
  //
  //   - profile.settings.engine.katago.analysis_env.parameter_meta:
  //     per-parameter metadata (range + qeubo_controlled flag) read
  //     by the calibration loop. Empty dict = no parameter is yet
  //     under qEUBO control.
  //   - profile.qeuboPinnedBookmarks: user-pinned snapshots of
  //     analysis_env.parameters values. Empty list = nothing pinned.
  //   - session.ui.qeuboToolbarView: the toolbar cluster's current
  //     view. 'applied' is the only sensible default at migration
  //     time (no experiment exists yet).
  //
  // Each seed checks for "missing or malformed" rather than just
  // missing — the registry editor lets the user write arbitrary
  // values into the persisted blob, so a hand-edited corrupt value
  // is normalized here rather than crashing the consumer.
  (blob: any) => {
    const out = structuredClone(blob);

    const ae = out.profile?.settings?.engine?.katago?.analysis_env;
    if (ae) {
      const pm = ae.parameter_meta;
      if (pm === undefined || pm === null || typeof pm !== 'object' || Array.isArray(pm)) {
        ae.parameter_meta = {};
      }
    }

    if (out.profile && !Array.isArray(out.profile.qeuboPinnedBookmarks)) {
      out.profile.qeuboPinnedBookmarks = [];
    }

    if (out.session?.ui) {
      const view = out.session.ui.qeuboToolbarView;
      if (view !== 'applied' && view !== 'A' && view !== 'B') {
        out.session.ui.qeuboToolbarView = 'applied';
      }
    }

    return out;
  },
  // 6 → 7: Default-palette repair (release-scope item 5). Three
  // concerns, all under the discipline "preserve user customisations,
  // replace only the broken-seed literals." See
  // docs/dispatch/frontend-to-frontend-default-palette-metrics-spec.md
  // §6 for the rationale of every detection rule below.
  //
  //  (a) Symbol repair: the broken seed's `visit_ratio` referenced
  //      `uservisits` (the proxy stdlib provides `_uservisits`). The
  //      historical `quality_delta` referenced `spread`, which the
  //      seed defined with a heuristic-aware denominator. Both are
  //      replaced when their bodies match the broken-seed literals;
  //      user-customised bodies are left in place.
  //  (b) `spread` → `decisiveness` rename: if the symbol named
  //      `spread` matches the broken seed, rename it to `decisiveness`
  //      with the heuristic-oblivious formula. Update any formula
  //      body referencing `spread(` to `decisiveness(` IN THE SAME
  //      PASS — but only if `spread` actually got renamed (we never
  //      rewrite bodies referencing a user-customised `spread`).
  //  (c) Seed expansion: add the new symbols (`complexity`,
  //      `score_volatility`, `nn_uncertainty`, `mean_summary`, plus
  //      the engine-recommendation-axis symbols) only when absent;
  //      add the new palettes (`quality`, `score`, `rank`) only when
  //      absent. If `activePaletteId === 'default'` and we just
  //      replaced the broken default's body, promote to `'quality'`.
  //
  // The `alpha` parameter is preserved if numeric; defaulted to 0.25
  // otherwise.
  (blob: any) => {
    const out = structuredClone(blob);
    const ae = out.profile?.settings?.engine?.katago?.analysis_env;
    if (!ae || typeof ae !== 'object') return out;

    // Broken-seed literals — exact string match required to overwrite.
    const BROKEN_VISIT_RATIO = 'uservisits(x[0]) / x[0]["rootInfo"]["visits"]';
    const BROKEN_SPREAD      = 'x[0]["moveInfos"][0]["visits"] / x[0]["rootInfo"]["visits"]';
    const HISTORICAL_QUALITY = 'visit_ratio(x)**(spread(x)**alpha)';

    // New definitions.
    const NEW_VISIT_RATIO   = '_uservisits(x[0]) / _maxvisits(x[0])';
    const NEW_DECISIVENESS  = '_maxvisits(x) / x["rootInfo"]["visits"]';
    const NEW_QUALITY_DELTA = 'visit_ratio(x) ** (decisiveness(x[0]) ** alpha)';

    const symbols = ae.symbols && typeof ae.symbols === 'object' ? ae.symbols : (ae.symbols = {});

    // (a) Repair `visit_ratio` if it matches the broken literal.
    if (symbols.visit_ratio === BROKEN_VISIT_RATIO) {
      symbols.visit_ratio = NEW_VISIT_RATIO;
    }

    // (b) `spread` → `decisiveness` rename, with body-rewrite tracking.
    let renamedSpread = false;
    if (symbols.spread === BROKEN_SPREAD) {
      symbols.decisiveness = symbols.decisiveness ?? NEW_DECISIVENESS;
      delete symbols.spread;
      renamedSpread = true;
    } else if (symbols.spread !== undefined && symbols.decisiveness === undefined) {
      // User has a custom `spread` symbol AND no `decisiveness`. Add
      // `decisiveness` alongside; leave their `spread` untouched.
      symbols.decisiveness = NEW_DECISIVENESS;
    }

    // Repair `quality_delta` if it matches the historical literal.
    // The historical body referenced `spread(x)`; if we just renamed
    // `spread` → `decisiveness`, the body's `spread(` substring needs
    // updating. The new body also moves to `x[0]` indexing for the
    // smoother input (per spec §2). Both edits land via outright
    // replacement when the body matches the historical literal.
    if (symbols.quality_delta === HISTORICAL_QUALITY) {
      symbols.quality_delta = NEW_QUALITY_DELTA;
    } else if (renamedSpread && typeof symbols.quality_delta === 'string') {
      // User-customised `quality_delta` body — rewrite `spread(` to
      // `decisiveness(` so the rename doesn't break their formula.
      symbols.quality_delta = symbols.quality_delta.replace(/\bspread\(/g, 'decisiveness(');
    }

    // If we renamed `spread`, also rewrite any other user symbol
    // bodies that reference it. Bodies that DIDN'T reference the
    // renamed `spread` (i.e., the user kept their custom `spread`)
    // are left alone — that branch hit the `else if` above.
    if (renamedSpread) {
      for (const key of Object.keys(symbols)) {
        if (typeof symbols[key] === 'string' && key !== 'quality_delta') {
          symbols[key] = symbols[key].replace(/\bspread\(/g, 'decisiveness(');
        }
      }
    }

    // (c) Seed expansion — add only if absent. Order intentionally
    // mirrors defaults.ts for diff-readability.
    const NEW_SYMBOLS: Record<string, string> = {
      complexity:               'safe(_visit_entropy(x) / _uniform_entropy(len(x["moveInfos"])))',
      score_volatility:         'x["rootInfo"]["scoreStdev"]',
      nn_uncertainty:           'x["rootInfo"]["rawStWrError"]',
      scoreLead_delta:          'x[1]["rootInfo"]["scoreLead"] - x[0]["rootInfo"]["scoreLead"]',
      winrate_loss_topvsuser:
        '(x[0]["moveInfos"][0]["winrate"] - x[0]["userMoveInfo"]["winrate"]) if x[0]["userMoveInfo"] else 0',
      scoreLead_loss_topvsuser:
        '(x[0]["moveInfos"][0]["scoreLead"] - x[0]["userMoveInfo"]["scoreLead"]) if x[0]["userMoveInfo"] else 0',
      user_order:               'x[0]["userMoveInfo"]["order"] if x[0]["userMoveInfo"] else 999',
      policy_loss:              'x[0]["moveInfos"][0]["prior"] - (x[0]["userMoveInfo"]["prior"] if x[0]["userMoveInfo"] else 0)',
      risk_adjusted_score_loss:
        'safe((x[0]["moveInfos"][0]["scoreLead"] - (x[0]["userMoveInfo"]["scoreLead"] if x[0]["userMoveInfo"] else x[0]["moveInfos"][0]["scoreLead"])) / x[0]["rootInfo"]["scoreStdev"])',
      rank_quality:             '1.0 / (1 + (x[0]["userMoveInfo"]["order"] if x[0]["userMoveInfo"] else 999))',
      mean_summary:             'float(np.mean(x))',
    };
    for (const [name, body] of Object.entries(NEW_SYMBOLS)) {
      if (symbols[name] === undefined) symbols[name] = body;
    }

    // (c) Palette additions. Detect whether the historical 'default'
    // palette body matched the broken seed; if so, repair its
    // state_fns to the new shape and remember to repoint
    // activePaletteId. User-customised 'default' palettes (different
    // delta_fn / summary_fn / state_fns mapping) stay untouched —
    // we never overwrite a customised palette.
    const palettes = Array.isArray(ae.palettes) ? ae.palettes : (ae.palettes = []);
    let defaultWasBrokenSeed = false;
    const defaultPalette = palettes.find((p: any) => p?.id === 'default');
    if (defaultPalette) {
      const sf = defaultPalette.state_fns ?? {};
      const matchesBrokenSeed =
        defaultPalette.delta_fn === 'quality_delta' &&
        defaultPalette.summary_fn === 'min_summary' &&
        sf['Complexity'] === 'visit_entropy' &&
        sf['Win Probability'] === 'winrate' &&
        sf['Score Advantage'] === 'score_lead';
      if (matchesBrokenSeed) {
        defaultPalette.state_fns = {
          'Complexity':      'complexity',
          'Win Probability': 'winrate',
          'Score Advantage': 'score_lead',
        };
        defaultWasBrokenSeed = true;
      }
    }

    // Add the three new palettes only if their ids aren't already
    // present.
    const NEW_PALETTES = [
      {
        id: 'quality',
        name: 'Quality (Robust-Child Calibrated)',
        delta_fn: 'quality_delta',
        summary_fn: 'min_summary',
        state_fns: {
          'Complexity':      'complexity',
          'Win Probability': 'winrate',
          'Score Advantage': 'score_lead',
        }
      },
      {
        id: 'score',
        name: 'Score Loss',
        delta_fn: 'scoreLead_loss_topvsuser',
        summary_fn: 'mean_summary',
        state_fns: {
          'Volatility':      'score_volatility',
          'Win Probability': 'winrate',
          'Score Advantage': 'score_lead',
        }
      },
      {
        id: 'rank',
        name: 'Engine Rank',
        delta_fn: 'rank_quality',
        summary_fn: 'mean_summary',
        state_fns: {
          'Complexity':      'complexity',
          'Win Probability': 'winrate',
        }
      },
    ];
    const existingIds = new Set(palettes.map((p: any) => p?.id));
    for (const p of NEW_PALETTES) {
      if (!existingIds.has(p.id)) palettes.push(p);
    }

    // activePaletteId promotion: only when the user was on 'default'
    // AND that 'default' was the broken seed (we just repaired it).
    // Customised-default users keep their selection.
    if (defaultWasBrokenSeed && ae.activePaletteId === 'default') {
      ae.activePaletteId = 'quality';
    }

    // alpha parameter: preserve if numeric, default otherwise.
    const params = ae.parameters && typeof ae.parameters === 'object'
      ? ae.parameters
      : (ae.parameters = {});
    if (typeof params.alpha !== 'number') params.alpha = 0.25;

    return out;
  },
  // 7 → 8: Add `player_sign` (SIDETOMOVE → black-perspective sign
  // factor) to the symbol library, and rebase `scoreLead_loss_topvsuser`
  // onto it. The v7 seed's body computed top-vs-user score-points loss
  // from the engine's recommendation but didn't normalise the
  // SIDETOMOVE perspective; under that frame the sign of the value
  // alternates by mover. Multiplying by `player_sign(x[0])` normalises
  // to a black-perspective sign that's stable across the move
  // boundary.
  //
  // Detection rule (preserve user customisations): replace
  // `scoreLead_loss_topvsuser` only when its body matches the v7 seed
  // literal verbatim. Add `player_sign` only when absent.
  (blob: any) => {
    const out = structuredClone(blob);
    const ae = out.profile?.settings?.engine?.katago?.analysis_env;
    if (!ae || typeof ae !== 'object') return out;

    const symbols = ae.symbols && typeof ae.symbols === 'object'
      ? ae.symbols
      : (ae.symbols = {});

    const V7_SCORELEAD_LOSS =
      '(x[0]["moveInfos"][0]["scoreLead"] - x[0]["userMoveInfo"]["scoreLead"]) if x[0]["userMoveInfo"] else 0';
    const NEW_SCORELEAD_LOSS =
      'player_sign(x[0]) * ((x[0]["rootInfo"]["scoreLead"] - x[0]["userMoveInfo"]["scoreLead"]) if x[0]["userMoveInfo"] else 0)';
    const NEW_PLAYER_SIGN =
      '1.0 if x["rootInfo"]["currentPlayer"] == "B" else -1.0';

    if (symbols.player_sign === undefined) {
      symbols.player_sign = NEW_PLAYER_SIGN;
    }

    if (symbols.scoreLead_loss_topvsuser === V7_SCORELEAD_LOSS) {
      symbols.scoreLead_loss_topvsuser = NEW_SCORELEAD_LOSS;
    }

    return out;
  },
  // 8 → 9: Flip `systemLogExpanded` default from true to false.
  // The system-log bar's 30px vertical footprint eats space the
  // analysis dashboard would rather have, and the bar is a debugging
  // surface that few users actively read. Users on `true` are almost
  // certainly there because of the prior default rather than an
  // explicit choice (the toggle lives in the Session-UI registry,
  // not on the main UI), so unconditional flip is the right move; a
  // user who genuinely wants it visible can re-enable in one click.
  // Idempotent: if the field is missing or non-boolean (corrupt or
  // hand-edited), normalises to false.
  (blob: any) => {
    const out = structuredClone(blob);
    if (out.session?.ui) {
      out.session.ui.systemLogExpanded = false;
    }
    return out;
  },
  // 9 → 10: Surface PV-preview animation knobs in the registry. v9 had
  // no `session.ui.pvAnimation` field; the prop on `MoveSuggestions.vue`
  // was wired but no caller ever populated it, so the composable
  // always fell back to its hard-coded defaults. v10 introduces
  // `session.ui.pvAnimation` carrying the full PvAnimationSettings
  // shape; the registry editor renders it automatically. Defaults
  // mirror `composables/use-pv-animation.ts::PV_DEFAULTS` and
  // `defaults.ts::defaultSessionUI.pvAnimation` (three sources of
  // truth that must agree). Idempotent: each field is normalised
  // individually, so a partial or hand-edited blob is filled in
  // without overwriting valid user values.
  (blob: any) => {
    const out = structuredClone(blob);
    if (out.session?.ui) {
      const e = out.session.ui.pvAnimation;
      const validMode = (v: unknown): v is 'instant' | 'sequential' | 'window' =>
        v === 'instant' || v === 'sequential' || v === 'window';
      const validAnnotation = (v: unknown): v is 'none' | 'from1' | 'fromCurrent' =>
        v === 'none' || v === 'from1' || v === 'fromCurrent';
      out.session.ui.pvAnimation = {
        mode:             validMode(e?.mode) ? e.mode : 'instant',
        stepDelayMs:      typeof e?.stepDelayMs      === 'number'  ? e.stepDelayMs      : 350,
        windowDurationMs: typeof e?.windowDurationMs === 'number'  ? e.windowDurationMs : 600,
        fadeDurationMs:   typeof e?.fadeDurationMs   === 'number'  ? e.fadeDurationMs   : 0,
        cycle:            typeof e?.cycle            === 'boolean' ? e.cycle            : false,
        pvOpacity:        typeof e?.pvOpacity        === 'number'  ? e.pvOpacity        : 1,
        annotation:       validAnnotation(e?.annotation) ? e.annotation : 'from1',
      };
    }
    return out;
  },
  // 10 → 11: Card-set context-id repotting (per-tab ephemeral context).
  // The pipeline DSL is "a strategy parameterised by context"; baking
  // `contextIds` into the CardSet itself conflated argument with
  // declaration. v11 drops `contextIds` from each `cardSets[*]` and
  // seeds two new per-tab fields:
  //
  //   session.ui.srContextIds       — used by the SR tab
  //   session.ui.databaseContextIds — used by the Database "Decks" panel
  //
  // Seeding rule: prefer the active CardSet's prior `contextIds` (best-
  // guess preservation of the user's setup); fall back to any CardSet's
  // `contextIds`; fall back to `[3]` (matches the prior hardcoded
  // default in defaults.ts). Idempotent: an existing valid array on
  // either per-tab field is preserved.
  (blob: any) => {
    const out = structuredClone(blob);

    // Determine the seed value before mutating.
    const cardSets = out.profile?.cardSets;
    const activeId = out.session?.ui?.activeCardSetId;
    let seed: number[] = [3];
    if (cardSets && typeof cardSets === 'object') {
      const cleanArray = (v: unknown): number[] | null =>
        Array.isArray(v) && v.every(n => typeof n === 'number') && v.length > 0
          ? (v as number[])
          : null;

      const fromActive = activeId ? cleanArray(cardSets[activeId]?.contextIds) : null;
      if (fromActive) {
        seed = fromActive;
      } else {
        for (const key of Object.keys(cardSets)) {
          const fromAny = cleanArray(cardSets[key]?.contextIds);
          if (fromAny) { seed = fromAny; break; }
        }
      }
    }

    // Drop contextIds from each card set.
    if (cardSets && typeof cardSets === 'object') {
      for (const key of Object.keys(cardSets)) {
        const cs = cardSets[key];
        if (cs && typeof cs === 'object' && 'contextIds' in cs) {
          delete cs.contextIds;
        }
      }
    }

    // Seed per-tab fields, preserving any pre-existing valid array.
    if (out.session?.ui) {
      const validArr = (v: unknown): v is number[] =>
        Array.isArray(v) && v.every(n => typeof n === 'number');
      if (!validArr(out.session.ui.srContextIds)) {
        out.session.ui.srContextIds = [...seed];
      }
      if (!validArr(out.session.ui.databaseContextIds)) {
        out.session.ui.databaseContextIds = [...seed];
      }
    }

    return out;
  },
  // 11 → 12: `analysis_config` curation alignment per proxy v1.0.3.
  // Walks the live profile's symbol library AND any cards persisted in
  // active review queues; rewrites `np.<fn>(` → `<fn>(` whenever
  // `<fn>` is one of the curated stdlib names AND the call-site is a
  // direct invocation (not an attribute walk like `np.linalg.<fn>(`).
  // Bit-equivalent under the wrapper contract for the kwarg-free
  // positional case (the case the project's defaults satisfy).
  // Residue (anything `np.*` left after the rewrite) is named in a
  // SystemMessage at startup; the proxy's call-time `NameError`
  // remains the authoritative diagnostic for those bodies. See
  // `src/engine/analysis-config-curation.ts` for the rewriter and
  // its bit-equivalence rationale. The audit-trail SystemMessage is
  // queued via the transient `_pendingMigrationMessages` field on the
  // blob; `store/index.ts::updateFromRemote` drains it post-apply.
  (blob: any) => {
    const out = structuredClone(blob);
    let totalRewrites = 0;
    const residueLocations: string[] = [];

    // (a) Live profile's symbol library.
    const liveSymbols = out.profile?.settings?.engine?.katago?.analysis_env?.symbols;
    if (liveSymbols && typeof liveSymbols === 'object') {
      const result = rewriteSymbolBlock(liveSymbols as Record<string, unknown>);
      if (result.rewriteCount > 0) {
        out.profile.settings.engine.katago.analysis_env.symbols = result.symbols;
        totalRewrites += result.rewriteCount;
      }
      for (const r of result.residue) {
        residueLocations.push(`profile.symbols.${r.name}`);
      }
    }

    // (b) Cards persisted in active review queues, if any are in
    // flight at migration time. Defensive — most users will have no
    // active session when this runs, but the migration must handle
    // the case where a session straddles the upgrade.
    const reviews = out.session?.reviews;
    if (reviews && typeof reviews === 'object') {
      for (const [boardId, sessionData] of Object.entries(reviews as Record<string, unknown>)) {
        if (!sessionData || typeof sessionData !== 'object') continue;
        const queue = (sessionData as { queue?: unknown }).queue;
        if (!Array.isArray(queue)) continue;
        for (let cardIdx = 0; cardIdx < queue.length; cardIdx++) {
          const card = queue[cardIdx];
          if (!card || typeof card !== 'object') continue;
          const result = rewriteGradingParameterAnalysisConfig(
            (card as { gradingParameter?: unknown }).gradingParameter
          );
          if (result.rewriteCount > 0) {
            (card as { gradingParameter?: unknown }).gradingParameter = result.gradingParameter;
            totalRewrites += result.rewriteCount;
          }
          for (const r of result.residue) {
            residueLocations.push(
              `session.reviews.${boardId}.queue[${cardIdx}].symbols.${r.name}`
            );
          }
        }
      }
    }

    // (c) Audit-trail SystemMessages, queued for post-apply drain.
    const messages: { type: SystemMessage['type']; text: string }[] = [];
    if (totalRewrites > 0) {
      messages.push({
        type: 'info',
        text:
          `v1.0.3 curation alignment: rewrote ${totalRewrites} symbol body` +
          `${totalRewrites === 1 ? '' : ' instances'} (np.<fn> → <fn>) ` +
          `in persisted state. Bit-equivalent under the curated proxy ` +
          `stdlib; recall trajectories preserved.`,
      });
    }
    if (residueLocations.length > 0) {
      const head = residueLocations.slice(0, 5).join(', ');
      const tail = residueLocations.length > 5
        ? `, … and ${residueLocations.length - 5} more`
        : '';
      messages.push({
        type: 'warning',
        text:
          `v1.0.3 curation alignment: ${residueLocations.length} symbol ` +
          `body${residueLocations.length === 1 ? '' : ' instances'} reference ` +
          `numpy functions outside the curated stdlib (${head}${tail}). ` +
          `These will fail at review time with a proxy NameError; ` +
          `hand-edit to use the curated wrappers.`,
      });
    }
    if (messages.length > 0) {
      const existing = Array.isArray(out._pendingMigrationMessages)
        ? out._pendingMigrationMessages
        : [];
      out._pendingMigrationMessages = existing.concat(messages);
    }

    return out;
  },
  // 12 → 13: Surface mint-time γ control in MintingSettings. v12 had
  // no `profile.settings.minting.defaultGamma` field; gamma was only
  // ever written to a card's `grading_parameter.data.gamma` if the
  // backend or some external tool put it there, and the frontend's
  // `mapToReviewCard` read it via `?? 0.9` fallback. v13 introduces
  // `defaultGamma: 0.9` in MintingSettings; the MintCardModal opens
  // with this value and writes the user-edited value into each new
  // card's `grading_parameter.data.gamma`. Idempotent: a pre-existing
  // numeric value is preserved (a hand-edited blob with a custom
  // default isn't clobbered); non-numeric or missing field gets the
  // 0.9 default. The 0.9 matches the read-side fallback in
  // backend-service.ts so the user-facing semantics are unchanged
  // for legacy cards that lack the field.
  (blob: any) => {
    const out = structuredClone(blob);
    const minting = out.profile?.settings?.minting;
    if (minting && typeof minting === 'object') {
      if (typeof minting.defaultGamma !== 'number') {
        minting.defaultGamma = 0.9;
      }
    }
    return out;
  },
  // 13 → 14: Surface proxy replay-cache flags in engine.katago. v13
  // had no `cache` / `lookup_cache` / `replay_final_only` fields on
  // `profile.settings.engine.katago`; the analyze* call sites in
  // `services/analysis-service.ts` either hard-coded `false`
  // (`analyzeRange`'s `cache` / `lookup_cache`) or omitted the fields
  // entirely (`analyzeActiveNode`'s `cache` / `lookup_cache`, and
  // `replay_final_only` everywhere — the proxy's wire-default `false`
  // produced the same effective behavior). v14 introduces all three
  // as user-editable booleans defaulting `false`, preserving the
  // pre-surfacing behavior; the registry editor renders them
  // automatically as checkboxes. Idempotent: pre-existing boolean
  // values are preserved (a hand-edited blob isn't clobbered);
  // non-boolean or missing fields get `false`. The flags' wire-protocol
  // semantics are documented on `KataGoAnalysisQuery` in
  // `engine/katago/types.ts`.
  (blob: any) => {
    const out = structuredClone(blob);
    const katago = out.profile?.settings?.engine?.katago;
    if (katago && typeof katago === 'object') {
      if (typeof katago.cache !== 'boolean') {
        katago.cache = false;
      }
      if (typeof katago.lookup_cache !== 'boolean') {
        katago.lookup_cache = false;
      }
      if (typeof katago.replay_final_only !== 'boolean') {
        katago.replay_final_only = false;
      }
    }
    return out;
  },
  // 14 → 15: Retire the never-wired `'light'` theme value, introduce
  // the `'cluster'` theme variant, flip the default to `'cluster'`.
  // v14 had `appearance.theme: 'dark' | 'light'` declared on the
  // type union and selectable in the RegistryEditor dropdown, but
  // `'light'` had never been wired to anything (theme.css had a
  // single `:root` block with the dark values; no
  // `[data-theme="light"]` ever existed). v15 introduces the
  // data-theme wiring for the first time, narrows the type union to
  // `'dark' | 'cluster'`, ships `[data-theme="cluster"]` as a real
  // second theme, and flips the new-install default to `'cluster'`.
  //
  // Migration coerces any non-{'dark','cluster'} value to the new
  // default `'cluster'`. The most likely such case is a v14 blob
  // with the never-effective `'light'` value — those users land on
  // `'cluster'` (the new default) rather than `'dark'` (the de-facto
  // value they were seeing) because the old default was a vestigial
  // wiring artifact, not an active choice. Idempotent: a
  // pre-existing `'dark'` or `'cluster'` value is preserved.
  //
  // Existing users with `theme: 'dark'` (the de-branding-migrated
  // majority) keep their `'dark'`. The `'dark' → 'cluster'`
  // transition for those users is intentionally manual: flip the
  // registry dropdown. Reasoning: silently inverting an active-
  // looking choice during an upgrade is the failure mode that
  // produces "my app suddenly looks different" surprises; we do
  // that for `'light'` only because `'light'` was demonstrably
  // never an effective choice.
  (blob: any) => {
    const out = structuredClone(blob);
    const appearance = out.profile?.settings?.appearance;
    if (appearance && typeof appearance === 'object') {
      const valid = appearance.theme === 'dark' || appearance.theme === 'cluster';
      if (!valid) {
        appearance.theme = 'cluster';
      }
    }
    return out;
  },
  // 15 → 16: Collapse per-tab deck contexts into a single field.
  // v15 had `session.ui.srContextIds` and `session.ui.databaseContextIds`
  // — the SR tab and the Database tab each carried their own ephemeral
  // root-id list for the deck pipeline. The cards-tab-merge arc
  // (`docs/notes/cards-tab-merge-plan.md`) merges the two tabs into a
  // single Cards tab, so the per-tab split no longer corresponds to
  // anything in the UI. v16 introduces `session.ui.cardsContextIds`
  // and drops both old fields.
  //
  // Seeding rule: prefer `databaseContextIds` (the form most users
  // were using once they realized the database tab gave them the same
  // pipeline pre-execution preview), fall back to `srContextIds`,
  // fall back to `[3]`. Idempotent: a pre-existing valid
  // `cardsContextIds` array is preserved.
  //
  // The activeTab field is intentionally NOT rewritten in this
  // migration — the tab restructure that introduces the `'cards'`
  // tab id ships separately, and rewriting `activeTab` here would
  // leave users on a tab id with no matching tab if they hydrated
  // between this migration and the UI restructure shipping.
  (blob: any) => {
    const out = structuredClone(blob);
    const ui = out.session?.ui;
    if (ui && typeof ui === 'object') {
      const validArr = (v: unknown): v is number[] =>
        Array.isArray(v) && v.every(n => typeof n === 'number');
      if (!validArr(ui.cardsContextIds)) {
        if (validArr(ui.databaseContextIds) && ui.databaseContextIds.length > 0) {
          ui.cardsContextIds = [...ui.databaseContextIds];
        } else if (validArr(ui.srContextIds) && ui.srContextIds.length > 0) {
          ui.cardsContextIds = [...ui.srContextIds];
        } else {
          ui.cardsContextIds = [3];
        }
      }
      delete ui.srContextIds;
      delete ui.databaseContextIds;
    }
    return out;
  },
  // 16 → 17: Rewrite `activeTab` for the cards-tab-merge UI restructure.
  // PR 2 of the cards-tab-merge arc collapses the SR and Database tabs
  // into a single Cards tab; users on `activeTab: 'sr'` or 'database'
  // would land on a tab id with no matching tab. Both legacy values
  // rewrite to `'cards'`. Other values (settings, analysis, other) pass
  // through unchanged. Idempotent: an already-`'cards'` blob is a no-op.
  //
  // The migration is paired with the controlTabs / template restructure
  // in the same PR — the `'cards'` tab id appears in App.vue at the same
  // commit as this migration ships, so a user hydrating against the new
  // bundle lands cleanly regardless of where their pre-PR `activeTab`
  // pointed. The split from migration 15 → 16 is deliberate: the field
  // rename had to land first so users on the intermediate state had
  // working SR/Database tabs against the merged cardsContextIds field.
  (blob: any) => {
    const out = structuredClone(blob);
    const ui = out.session?.ui;
    if (ui && typeof ui === 'object') {
      if (ui.activeTab === 'sr' || ui.activeTab === 'database') {
        ui.activeTab = 'cards';
      }
    }
    return out;
  },
  // 17 → 18: Surface the board-variations overlay setting in
  // `session.ui.boardVariations`. Renders sibling variations from
  // the current node (colored rings or A/B/C letters) directly on
  // the board, controlled by a single tri-state field. Backfills
  // with `'circles'` (the common GUI default per Lizzie / Sabaki /
  // KaTrain) so existing users land on a sensible visual default
  // rather than `'off'`, which would gate the new feature behind a
  // discovery step. Idempotent: a pre-existing valid value
  // (`'off'`, `'circles'`, or `'letters'`) is preserved; any other
  // value (or absent field) gets the default.
  (blob: any) => {
    const out = structuredClone(blob);
    const ui = out.session?.ui;
    if (ui && typeof ui === 'object') {
      const v = ui.boardVariations;
      const valid = v === 'off' || v === 'circles' || v === 'letters';
      if (!valid) {
        ui.boardVariations = 'circles';
      }
    }
    return out;
  },
  // 18 → 19: Surface the active-next-move hint toggle in
  // `session.ui.showActiveNextMove`. Independent of
  // `boardVariations` per its docstring — the user can have
  // variations on without the active marker, or vice versa, or
  // both, or neither. Backfills with `true` (common GUI posture);
  // users who find the marker noisy disable it via the Session
  // (UI) registry. Idempotent: a pre-existing boolean value is
  // preserved; non-boolean or absent gets `true`.
  (blob: any) => {
    const out = structuredClone(blob);
    const ui = out.session?.ui;
    if (ui && typeof ui === 'object') {
      if (typeof ui.showActiveNextMove !== 'boolean') {
        ui.showActiveNextMove = true;
      }
    }
    return out;
  },
  // 19 → 20: Surface the transposition-ring toggle in
  // `session.ui.showTranspositionRings`. Pre-feature, the cluster
  // ring on `MoveSuggestions` rendered unconditionally whenever a
  // move was part of a multi-tenant cluster. v20 adds an explicit
  // user toggle; default `true` preserves the pre-feature
  // behaviour. Idempotent: a pre-existing boolean value is
  // preserved; non-boolean or absent gets `true`.
  (blob: any) => {
    const out = structuredClone(blob);
    const ui = out.session?.ui;
    if (ui && typeof ui === 'object') {
      if (typeof ui.showTranspositionRings !== 'boolean') {
        ui.showTranspositionRings = true;
      }
    }
    return out;
  },
  // 20 → 21: Surface the Forest Directory navigator state in
  // `session.ui.forestNav`. The navigator presents game_sources →
  // roots as a file-manager hierarchy (PR 1 of the redesign arc);
  // expanded-set and current selection persist across reloads to
  // match the file-manager idiom. Defaults: empty expanded array,
  // null selection — fresh users land on a fully-collapsed tree
  // until they click. Idempotent: a pre-existing well-shaped
  // `forestNav` (object with `expanded: array` and a `selection`
  // key) is preserved; missing or malformed gets the empty defaults.
  // Stricter validation of `expanded` entries (NavNodeId format)
  // and `selection` shape is deliberately not done here — bogus
  // entries are dead in the renderer (Set lookup never matches,
  // selection doesn't drive the right pane), and `useForestNavigation`'s
  // mutators only ever write well-shaped values forward.
  (blob: any) => {
    const out = structuredClone(blob);
    const ui = out.session?.ui;
    if (ui && typeof ui === 'object') {
      const nav = ui.forestNav;
      const valid =
        nav && typeof nav === 'object' &&
        Array.isArray(nav.expanded) &&
        'selection' in nav;
      if (!valid) {
        ui.forestNav = { expanded: [], selection: null };
      }
    }
    return out;
  },
  // 21 → 22: Three new default deck strategies showcasing distinctive
  // pipeline-DSL primitives — Centroid Coverage (centroid_order
  // structural balance), Main Line First (heavy-path DFS via the
  // main_line_first preset, no final shuffle so the deck plays in
  // narrative order), and Balanced Overdue (centroid pool → Ebisu
  // filter combo, distinct from Standard's shallow-biased BFS pool).
  // Backfilled for existing users so the new vocabulary appears in
  // their workspace; user customisations preserved (each new deck is
  // added only if its id isn't already present, so a deliberately-
  // edited entry under one of these ids is left alone).
  //
  // Deck definitions are inlined here per the append-only migration
  // discipline — `defaults.ts` may evolve later without retro-
  // affecting blobs already migrated through this step. Idempotent:
  // running on a blob that already has the three ids is a no-op.
  (blob: any) => {
    const out = structuredClone(blob);
    const cardSets = out.profile?.cardSets;
    if (!cardSets || typeof cardSets !== 'object') return out;
    if (!cardSets['centroid_coverage']) {
      cardSets['centroid_coverage'] = {
        id: 'centroid_coverage',
        name: 'Centroid Coverage',
        description: 'Balanced subtree coverage via centroid decomposition — each card is a structurally informative sample of the tree (deep nodes and shallow nodes both surface). Pure structural; no SR weighting. Good for getting acquainted with a new game where the SR scheduler hasn\'t yet learned what to prioritize.',
        pipeline: [
          {
            stage: 'select',
            selection: { type: 'SubtreeSelection', n: 0 },
            ordering:  { type: 'centroid_order' },
          },
          { stage: 'take', n: 20 },
          { stage: 'shuffle' },
        ],
      };
    }
    if (!cardSets['main_line_first']) {
      cardSets['main_line_first'] = {
        id: 'main_line_first',
        name: 'Main Line First',
        description: 'Heavy-path DFS — principal variation before sidelines, with least-reviewed lines as tiebreak. No final shuffle, so the deck plays in narrative order: study the game as a game, not as scattered flashcards.',
        pipeline: [
          {
            stage: 'select',
            selection: { type: 'SubtreeSelection', n: 0 },
            ordering:  { type: 'main_line_first' },
          },
          { stage: 'take', n: 20 },
        ],
      };
    }
    if (!cardSets['balanced_overdue']) {
      cardSets['balanced_overdue'] = {
        id: 'balanced_overdue',
        name: 'Balanced Overdue',
        description: 'Pool by centroid coverage (structurally balanced sample of the tree), then filter to the most overdue. Distinct from Standard, which BFS-pools (shallow bias) before Ebisu — this gives exposure to deep parts of the tree where SR has flagged attention needed, instead of repeatedly drilling the opening.',
        pipeline: [
          {
            stage: 'select',
            selection: { type: 'SubtreeSelection', n: 0 },
            ordering:  { type: 'centroid_order' },
          },
          { stage: 'take', n: 30 },
          { stage: 'order', ordering: { type: 'EbisuRecallKey' } },
          { stage: 'take', n: 10 },
          { stage: 'shuffle' },
        ],
      };
    }
    return out;
  },
  // 22 → 23: Surface `clientGameId` on BoardState for game-source
  // dedup. v22 had no client-side game identifier; the backend
  // unconditionally inserted a new game_source row on every mint
  // with `game_metadata`, so two mints from positions A and B on one
  // loaded SGF surfaced in the Forest Directory as two distinct
  // "Untitled Game" entries with one root each.
  //
  // v23 introduces an opaque RFC4122 v4 UUID per BoardState; the
  // mint flow sends it as `game_metadata.client_game_id` on every
  // root-mint from that board's lifetime. Backend's get-or-create
  // on `(user_id, client_game_id)` resolves subsequent mints to
  // the same game_source row, with first-mint-wins on the recorded
  // metadata. Wire change shipped on the backend's
  // `backend/game-source-dedup` PR; rationale at
  // `docs/dispatch/backend-to-frontend-game-source-dedup-status.md`.
  //
  // Backfill rule: each existing board gets its own fresh UUID. No
  // retroactive grouping — pre-rollout game_sources were created
  // with NULL client_game_id on the backend (the partial unique
  // index ignores them), and pre-rollout BoardStates have no way
  // to reconstruct which mints came from which board's lifetime.
  // The two halves match: legacy state stays isolated; new state
  // groups correctly.
  //
  // Idempotent: a pre-existing string clientGameId is preserved
  // (a hand-edited blob isn't clobbered); missing or non-string
  // gets a fresh UUID. The `Array.isArray(out.boards)` guard is
  // belt-and-braces — every prior migration has assumed
  // `out.boards` is array-shaped, but the migration ledger is the
  // load-bearing append-only invariant; defensiveness is cheap
  // here.
  (blob: any) => {
    const out = structuredClone(blob);
    if (Array.isArray(out.boards)) {
      for (const b of out.boards) {
        if (b && typeof b === 'object' && typeof b.clientGameId !== 'string') {
          b.clientGameId = generateUUID();
        }
      }
    }
    return out;
  },
  // 23 → 24: Surface UI locale in `appearance.locale`. v23 had no
  // locale field; the SPA was English-only. v24 introduces vue-i18n
  // and the per-user locale preference. Backfills existing users
  // with their user-agent's preferred locale via
  // `detectBrowserLocale()` — first-encounter rule from
  // docs/archive/notes/i18n-plan.md ("browser-detect at first run, store in
  // user's profile thereafter"). The migration is the natural place
  // for the one-time detection: it fires exactly once per
  // workspace blob (subsequent loads see the persisted value and
  // skip the detection).
  //
  // Idempotent: pre-existing valid SupportedLocale value preserved
  // (a hand-edited blob isn't clobbered); missing or unsupported
  // value gets the browser-detected one. New fresh installs land on
  // 'en' from defaults.ts, not on the migration's detection
  // (defaults.ts runs on the in-memory store; the migration runs on
  // hydration of a stored blob); fresh-install browser-detection
  // could be added at composable cold-start if it turns out to
  // matter, but bias is to keep new installs predictable rather
  // than locale-shifting silently.
  //
  // Slot was originally authored as 22 → 23 on the parked i18n PR1
  // branch; renumbered to 23 → 24 at rebase time after the
  // game-source dedup migration took the 22 → 23 slot during the
  // arc that landed first. Append-only invariant honored at the
  // ledger level — both migrations land in their committed-to
  // positions; the renumber is purely an authoring-time
  // pre-merge fix-up.
  (blob: any) => {
    const out = structuredClone(blob);
    const appearance = out.profile?.settings?.appearance;
    if (appearance && typeof appearance === 'object') {
      if (!isSupportedLocale(appearance.locale)) {
        appearance.locale = detectBrowserLocale();
      }
    }
    return out;
  },
  // 24 → 25: Migrate BoardId from short base-36 string (~7 chars,
  // produced by `Math.random().toString(36).substring(2, 9)` in
  // `store/board-factory.ts`) to RFC4122 v4 UUID. The original
  // short-id rationale ("intra-frontend handle, per-session
  // collision risk, human-readable in DevTools") was correct while
  // BoardIds never crossed the wire; the analysis-persistence
  // feature lands BoardId as backend's UUID-typed
  // `analysis_bundles.board_id` primary-key column (per
  // `docs/dispatch/frontend-to-backend-analysis-persistence.md`
  // and the status reply on the same dispatch), and a tighter
  // column type beats DevTools friendliness at that boundary.
  // NodeIds stay short — they're board-scoped, opaque to the
  // backend, and don't participate in the new persistence shape.
  //
  // Walks `out.boards` and assigns each board a fresh UUID,
  // building an old→new map. Re-keys the two persisted
  // `Partial<Record<BoardId, _>>` dictionaries through the map:
  // `session.reviews` and `engine.activeMode`. Entries whose key
  // isn't in the map are orphans (a delete that crashed before
  // the dictionary was cleaned up); they're dropped here rather
  // than carried forward with a stale key, since the owning board
  // no longer exists.
  //
  // Non-idempotent in the technical sense (re-running would
  // re-randomise the IDs), but the schema-version increment
  // guarantees it runs exactly once per blob — the migration
  // ledger's append-only contract is what makes the
  // non-idempotency safe at the system level.
  //
  // Runtime-only state (AnalysisService.activeSubscriptions /
  // activeQueryIds / restartCallbacks, board-card-trees module-
  // scope Map, useReviewSession's pendingAnalysisAborts) is not
  // migrated — those Maps are populated post-hydrate from the
  // now-UUID'd `store.boards` and never see the old IDs.
  (blob: any) => {
    const out = structuredClone(blob);
    if (!Array.isArray(out.boards)) return out;

    const idMap = new Map<string, string>();
    for (const b of out.boards) {
      if (b && typeof b === 'object' && typeof b.id === 'string') {
        const newId = generateUUID();
        idMap.set(b.id, newId);
        b.id = newId;
      }
    }

    const reKey = <T>(dict: Record<string, T> | undefined): Record<string, T> => {
      if (!dict || typeof dict !== 'object') return {};
      const next: Record<string, T> = {};
      for (const [k, v] of Object.entries(dict)) {
        const mapped = idMap.get(k);
        if (mapped !== undefined) next[mapped] = v;
        // else: orphan — drop.
      }
      return next;
    };

    if (out.session && typeof out.session === 'object') {
      out.session.reviews = reKey(out.session.reviews);
    }
    if (out.engine && typeof out.engine === 'object') {
      out.engine.activeMode = reKey(out.engine.activeMode);
    }

    return out;
  },
  // 25 → 26: Surface the experimental analysis-persistence panel
  // visibility toggle in `engine.katago.analysisStorageEnabled`.
  // The persistence feature is in early testing; the panel carries
  // an "experimental" tag and an inline tooltip explaining the
  // storage semantics, so users discover the feature naturally
  // rather than via the registry editor (which is itself hard to
  // navigate as the settings tree grows).
  //
  // Default `true` for v25 blobs — surfaces the panel in
  // AnalysisControls.vue. Idempotent: a pre-existing boolean is
  // preserved (a hand-edited blob's deliberate `false` survives
  // this migration); non-boolean or missing field gets `true`.
  //
  // The toggle controls panel visibility only; the save action
  // itself remains manual regardless. Whether saving ever becomes
  // transparent (auto-save) is a future decision contingent on
  // operational evidence from the manual-test phase.
  (blob: any) => {
    const out = structuredClone(blob);
    const katago = out.profile?.settings?.engine?.katago;
    if (katago && typeof katago === 'object') {
      if (typeof katago.analysisStorageEnabled !== 'boolean') {
        katago.analysisStorageEnabled = true;
      }
    }
    return out;
  },
  // 26 → 27: Repair non-UUID BoardIds that the SGF-load path
  // continued to mint after migration 24 → 25 shipped. The 24 → 25
  // migration moved BoardId to RFC4122 UUID across the persisted
  // blob and `createInitialBoard()`, but missed
  // `engine/sgf-loader.ts`, which kept emitting `'sgf-' + uuid()`
  // five-character slugs. Any board the user loaded from an SGF
  // after 24 → 25 ran seeded a slug-shaped id into a v25/v26 blob,
  // where it stayed indefinitely and crashed the analysis-bundle
  // PUT path with a 422 (FastAPI types `board_id` as a UUID).
  //
  // Walks `out.boards` and assigns a fresh UUID to any `b.id` that
  // doesn't match the UUID shape. Re-keys the two persisted
  // `Partial<Record<BoardId, _>>` dictionaries (`session.reviews`
  // and `engine.activeMode`) through the slug→UUID map; entries
  // whose key is already UUID-shaped pass through unchanged. This
  // differs from 24 → 25's "drop orphans" semantics because here
  // most existing dictionary keys are UUIDs that should be
  // preserved verbatim — only the slug-shaped keys need re-keying.
  //
  // The loader fix that prevents new occurrences ships in the
  // same change as this migration.
  (blob: any) => {
    const out = structuredClone(blob);
    if (!Array.isArray(out.boards)) return out;

    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const idMap = new Map<string, string>();
    for (const b of out.boards) {
      if (b && typeof b === 'object' && typeof b.id === 'string' && !UUID_RE.test(b.id)) {
        const newId = generateUUID();
        idMap.set(b.id, newId);
        b.id = newId;
      }
    }

    if (idMap.size === 0) return out;

    const reKey = <T>(dict: Record<string, T> | undefined): Record<string, T> => {
      if (!dict || typeof dict !== 'object') return dict ?? {};
      const next: Record<string, T> = {};
      for (const [k, v] of Object.entries(dict)) {
        const mapped = idMap.get(k);
        next[mapped ?? k] = v;
      }
      return next;
    };

    if (out.session && typeof out.session === 'object') {
      out.session.reviews = reKey(out.session.reviews);
    }
    if (out.engine && typeof out.engine === 'object') {
      out.engine.activeMode = reKey(out.engine.activeMode);
    }

    return out;
  },
  // 27 → 28: Surface KataGo engine-side runtime overrides in
  // `engine.katago.overrideSettings`. v27 had no field; the analyze
  // call sites in `services/analysis-service.ts` did not send an
  // `overrideSettings` block at all, so KataGo used whatever
  // values its config file declared (typically the upstream
  // defaults — `reportAnalysisWinratesAs: 'SIDETOMOVE'`,
  // `rootNumSymmetriesToSample: 1`, no root noise). v28 introduces
  // the field with a non-empty seed:
  //   reportAnalysisWinratesAs: 'WHITE'      (stable framing)
  //   rootNumSymmetriesToSample: 8           (eight-symmetry average)
  //   wideRootNoise: 0.02                    (small Dirichlet noise)
  // The seed is a sensible default analysis posture for the SR
  // study workflow; users can extend / replace via the registry
  // editor (the path is whitelisted as a dynamic node).
  //
  // Idempotent: an existing object value is preserved verbatim
  // (a hand-edited blob's deliberate choices survive); a missing
  // or non-object field gets the seed. The non-empty default is
  // a deliberate choice — it does mean existing users see a
  // behavior change at upgrade time (their KataGo will start
  // using the eight-symmetry average instead of the single
  // symmetry, etc.). The change is small in the limit (a slightly
  // more stable evaluation) and reversible by clearing the keys
  // through the registry editor; the alternative — seeding empty
  // and only honouring the request for new installs — splits the
  // field's behaviour between cohorts in a way that drifts the
  // user-visible analysis posture without recourse.
  //
  // Wire-shape semantics documented on
  // `KataGoAnalysisQuery.overrideSettings` in
  // `engine/katago/types.ts`; type-shape on
  // `AppSettings.engine.katago.overrideSettings` in `types.ts`.
  (blob: any) => {
    const out = structuredClone(blob);
    const katago = out.profile?.settings?.engine?.katago;
    if (katago && typeof katago === 'object') {
      const existing = katago.overrideSettings;
      const isPlainObject =
        existing !== null &&
        typeof existing === 'object' &&
        !Array.isArray(existing);
      if (!isPlainObject) {
        katago.overrideSettings = {
          reportAnalysisWinratesAs: 'WHITE',
          rootNumSymmetriesToSample: 8,
          wideRootNoise: 0.02,
        };
      }
    }
    return out;
  },
  // 28 → 29: Surface the wire-request gate for the `transposition`
  // capability under the proxy v1.0.14+ capability-negotiation
  // contract. v28 had no field; the analysis-service unconditionally
  // omitted any per-query `capabilities` opt-in, falling through to
  // the proxy's legacy auto-engage path (every wired Transformer
  // engaged on every query). v29 introduces an explicit
  // `engine.katago.useTransposition: boolean` toggle that gates
  // whether the SPA injects `transposition: {}` into the per-query
  // capabilities dict.
  //
  // Default `true` preserves pre-v29 behaviour: clients hitting a
  // v1.0.14+ proxy with `PROXY_ADVERTISE_CAPABILITIES=true` will
  // continue to receive transposition-enriched packets (the
  // `clusterId` field on `KataMoveInfo` consumed by the cluster-rings
  // overlay). Users can flip via the registry editor to skip the
  // Python↔C++ boundary cost when they don't render rings.
  //
  // Idempotent: an existing boolean value is preserved verbatim
  // (a hand-edited blob's deliberate choice survives); a missing or
  // non-boolean field gets the `true` default.
  //
  // Wire-shape semantics documented on
  // `KataGoAnalysisQuery.capabilities` in `engine/katago/types.ts`;
  // type-shape on `AppSettings.engine.katago.useTransposition` in
  // `types.ts`.
  (blob: any) => {
    const out = structuredClone(blob);
    const katago = out.profile?.settings?.engine?.katago;
    if (katago && typeof katago === 'object') {
      if (typeof katago.useTransposition !== 'boolean') {
        katago.useTransposition = true;
      }
    }
    return out;
  },
  // 29 → 30: Surface user-controlled opt-in + metadata for the
  // proxy's adaptive_reevaluate middleware (proxy v1.0.14+
  // capability). v29 had no field; the SPA's wire payload either
  // omitted adaptive_reevaluate (when capabilities advertised) or
  // fell through to legacy auto-engage (when not advertised). v30
  // introduces explicit user control:
  //   - enabled (boolean, default false)
  //   - worstQuantile (number, default 0.05; proxy default is 0.25)
  //   - extraVisits (number, default 800; matches proxy default)
  //
  // Default `enabled: false` because adaptive's deeper-analysis
  // follow-ups change the visit count of resulting packets, which
  // is a surprise unless the user opts in deliberately. The UI
  // surfaces a checkbox in the analysis tab when the proxy
  // advertises adaptive_reevaluate; checking it reveals the two
  // number inputs.
  //
  // Idempotent: an existing object value is preserved verbatim
  // with per-key fallback (a hand-edited blob's deliberate choices
  // survive); missing or non-object value gets the full default.
  //
  // Wire-shape semantics documented on
  // `KataGoAnalysisQuery.capabilities` in `engine/katago/types.ts`;
  // type-shape on `AppSettings.engine.katago.adaptiveReevaluate` in
  // `types.ts`. Proxy-side metadata schema documented in
  // `proxy/middleware/adaptive_reevaluate.py`.
  (blob: any) => {
    const out = structuredClone(blob);
    const katago = out.profile?.settings?.engine?.katago;
    if (katago && typeof katago === 'object') {
      const existing = katago.adaptiveReevaluate;
      const isPlainObject =
        existing !== null &&
        typeof existing === 'object' &&
        !Array.isArray(existing);
      if (!isPlainObject) {
        katago.adaptiveReevaluate = {
          enabled: false,
          worstQuantile: 0.05,
          extraVisits: 800,
        };
      } else {
        if (typeof existing.enabled !== 'boolean') existing.enabled = false;
        if (typeof existing.worstQuantile !== 'number') existing.worstQuantile = 0.05;
        if (typeof existing.extraVisits !== 'number') existing.extraVisits = 800;
      }
    }
    return out;
  },

  // 30 → 31: Surface ponder-mode maxVisits ceiling as a user-tunable
  // registry setting. v30 hardcoded 100,000 via the `PONDER_MAX_VISITS`
  // constant in `engine/constants.ts`; on weak networks / CPU-only
  // setups the cap was hit in seconds, surprising users who expected
  // ponder to keep accumulating. v31 introduces
  // `engine.katago.ponderMaxVisits` (default 2,000,000), read by
  // `analyzeActiveNode(mode='ponder')` in the analysis service, by
  // `AnalysisTimelinePanel.vue`'s visits-input cap, and by
  // `BoardTab.vue`'s rugplot intensity-gradient floor — the same
  // three consumer sites the removed constant served.
  //
  // Idempotent: a non-number existing value is replaced; an existing
  // numeric value is preserved.
  (blob: any) => {
    const out = structuredClone(blob);
    const katago = out.profile?.settings?.engine?.katago;
    if (katago && typeof katago === 'object') {
      if (typeof katago.ponderMaxVisits !== 'number') {
        katago.ponderMaxVisits = 2_000_000;
      }
    }
    return out;
  },
  // 31 → 32: Surface the per-stone move-number annotation toggle in
  // `session.ui.showStoneMoveNumbers`. Pre-feature, the board never
  // rendered move numbers on placed stones; users wanting that
  // affordance (common in SGF viewers when reviewing a game) had no
  // surface for it. v32 adds the boolean toggle, rendered as a "#"
  // button in StatusBar; default `false` preserves the pre-feature
  // visual (no annotation). Idempotent: a pre-existing boolean
  // value is preserved; non-boolean or absent gets `false`.
  (blob: any) => {
    const out = structuredClone(blob);
    const ui = out.session?.ui;
    if (ui && typeof ui === 'object') {
      if (typeof ui.showStoneMoveNumbers !== 'boolean') {
        ui.showStoneMoveNumbers = false;
      }
    }
    return out;
  },
  // 32 → 33: CardSet hyperparameter-harness scaffolding. Every deck
  // gains `hyperparameters: HyperparamDecl[]` alongside its existing
  // `pipeline`. Decks with no holes (the universal pre-v33 case)
  // type-check identically post-migration because `pipeline:
  // PipelineStageWithHoles[]` is a supertype of `PipelineStage[]`.
  // The harness modal opens at runtime only when the array is non-
  // empty; legacy decks therefore behave unchanged.
  //
  // Idempotent: an existing array on each card-set is preserved
  // unchanged; missing / non-array gets `[]`. See
  // `docs/archive/notes/dsl-hyperparameter-harness-plan.md` for the design.
  (blob: any) => {
    const out = structuredClone(blob);
    const cardSets = out.profile?.cardSets;
    if (cardSets && typeof cardSets === 'object') {
      for (const key of Object.keys(cardSets)) {
        const cs = cardSets[key];
        if (cs && typeof cs === 'object' && !Array.isArray(cs.hyperparameters)) {
          cs.hyperparameters = [];
        }
      }
    }
    return out;
  },
  // 33 → 34: Watchdog dot colour-transition toggle. Backfills the
  // new `session.ui.watchdogColorTransition` field with `false`
  // for existing blobs (matching the fresh-install default in
  // `store/defaults.ts`). The ping-tandem animation is opt-in;
  // existing users keep the historical sample-driven behaviour
  // until they flip the toggle. Pure UI preference — engine
  // behaviour unchanged. See
  // `AppSettings.session.ui.watchdogColorTransition` in `types.ts`
  // for the field's full doc.
  //
  // Idempotent: an existing boolean is preserved unchanged.
  (blob: any) => {
    const out = structuredClone(blob);
    const ui = out.session?.ui;
    if (ui && typeof ui === 'object') {
      if (typeof ui.watchdogColorTransition !== 'boolean') {
        ui.watchdogColorTransition = false;
      }
    }
    return out;
  },
  // 34 → 35: Card-metadata inline-edit arc 1 backfill on persisted
  // review queues. Cards fetched FRESH from the backend always
  // carry `tags: string[]` (the ACL coerces `undefined → []` at the
  // boundary), but cards persisted in `session.reviews[boardId].queue`
  // pre-date the arc-1 wire-shape addition and lack the field
  // entirely. The inline-edit panel (arc 2 consumer) crashes on
  // `[...card.tags]` when iterating undefined — runtime symptom:
  // "can't access property Symbol.iterator, props.card.tags is
  // undefined" caught by `RootErrorBoundary` after starting a
  // review session against a pre-arc-1 persisted queue.
  //
  // Backfill: walk every active review queue's cards and set
  // `tags: []` on any card missing the field. Idempotent — an
  // existing array is preserved unchanged. Matches the ACL's
  // empty-default semantic (the card simply has no tags, which
  // is what `tags: []` says on the wire).
  (blob: any) => {
    const out = structuredClone(blob);
    const reviews = out.session?.reviews;
    if (reviews && typeof reviews === 'object') {
      for (const sessionData of Object.values(reviews as Record<string, unknown>)) {
        if (!sessionData || typeof sessionData !== 'object') continue;
        const queue = (sessionData as { queue?: unknown }).queue;
        if (!Array.isArray(queue)) continue;
        for (const card of queue) {
          if (!card || typeof card !== 'object') continue;
          if (!Array.isArray((card as { tags?: unknown }).tags)) {
            (card as { tags?: unknown }).tags = [];
          }
        }
      }
    }
    return out;
  },
  // 35 → 36: Knob-registry substrate seed (knob-registry-plan Phase 1).
  // Backfills the new `profile.settings.knobs` field with an empty
  // object on existing blobs (matching the fresh-install default in
  // `store/defaults.ts`). The substrate is the SSOT for user-
  // controllable variables — Phase 1 ships the empty registry plus
  // the type vocabulary and path-walk accessors in `src/lib/knobs.ts`;
  // Phase 3+ promotions populate the registry as scalars lift off of
  // inline literals. No consumer side-effects until then. See
  // `AppSettings.knobs` in `types.ts` and
  // `docs/notes/knob-registry-plan.md` for the design.
  //
  // Idempotent: an existing plain-object value is preserved
  // unchanged; missing / non-object gets `{}`.
  (blob: any) => {
    const out = structuredClone(blob);
    const settings = out.profile?.settings;
    if (settings && typeof settings === 'object') {
      const existing = (settings as { knobs?: unknown }).knobs;
      const isPlainObject =
        existing !== null &&
        typeof existing === 'object' &&
        !Array.isArray(existing);
      if (!isPlainObject) {
        (settings as { knobs?: unknown }).knobs = {};
      }
    }
    return out;
  },
  // 36 → 37: Knob-registry Phase 3a — motivating-scalar promotions.
  // Two halves:
  //
  //  (1) Lift two new leaves that were previously hardcoded inline:
  //      - `profile.settings.appearance.ownershipOpacityCeiling`
  //        (default 0.55, matches the prior BoardWidget.vue literal)
  //      - `profile.settings.engine.katago.watchdogAnimationMs`
  //        (default 500, matches the prior Toolbar.vue keyframe).
  //
  //  (2) Seed four KnobDecls into `profile.settings.knobs` pointing
  //      at the lifted leaves plus two existing leaves already on
  //      the profile (`appearance.intensityHueShift` and
  //      `session.ui.moveFilterThreshold`):
  //      - 'display.ownership-opacity-ceiling'
  //      - 'display.move-filter-threshold'
  //      - 'display.hue-offset'
  //      - 'engine.watchdog-animation-ms'
  //
  // Decl shapes mirror the fresh-install seed in `store/defaults.ts`
  // verbatim. Each KnobDecl seed is idempotent — a pre-existing
  // entry under the same key is preserved unchanged (the user may
  // have edited it through a future editor surface).
  //
  // See `docs/notes/knob-registry-plan.md` §11 Phase 3 for the
  // promotion rationale; `BoardWidget.vue::ownershipColor` and
  // `Toolbar.vue::.watchdog-pinging` are the corresponding consumer
  // retargets in the same PR.
  (blob: any) => {
    const out = structuredClone(blob);
    const settings = out.profile?.settings;
    if (settings && typeof settings === 'object') {
      // 1a. Ownership opacity ceiling.
      const appearance = (settings as { appearance?: unknown }).appearance;
      if (appearance && typeof appearance === 'object') {
        if (typeof (appearance as { ownershipOpacityCeiling?: unknown }).ownershipOpacityCeiling !== 'number') {
          (appearance as { ownershipOpacityCeiling?: unknown }).ownershipOpacityCeiling = 0.55;
        }
      }
      // 1b. Watchdog animation duration (ms).
      const katago = (settings as { engine?: { katago?: unknown } }).engine?.katago;
      if (katago && typeof katago === 'object') {
        if (typeof (katago as { watchdogAnimationMs?: unknown }).watchdogAnimationMs !== 'number') {
          (katago as { watchdogAnimationMs?: unknown }).watchdogAnimationMs = 500;
        }
      }
      // 2. KnobDecl seeds. `knobs` is `{}` after the 35 → 36
      //    migration; idempotent on a partially-populated map.
      const knobs = (settings as { knobs?: unknown }).knobs;
      if (knobs && typeof knobs === 'object' && !Array.isArray(knobs)) {
        const seeds: Record<string, unknown> = {
          'display.ownership-opacity-ceiling': {
            id: 'display.ownership-opacity-ceiling',
            label: 'Ownership overlay opacity',
            domain: 'display',
            inputs: [{ range: [0, 1] }],
            outputs: [{ path: 'profile.settings.appearance.ownershipOpacityCeiling' }],
          },
          'display.move-filter-threshold': {
            id: 'display.move-filter-threshold',
            label: 'Move-suggestion filter threshold',
            domain: 'display',
            inputs: [{ range: [0, 1] }],
            outputs: [{ path: 'session.ui.moveFilterThreshold' }],
          },
          'display.hue-offset': {
            id: 'display.hue-offset',
            label: 'Hue offset',
            domain: 'display',
            inputs: [{ range: [-180, 180] }],
            outputs: [{ path: 'profile.settings.appearance.intensityHueShift' }],
          },
          'engine.watchdog-animation-ms': {
            id: 'engine.watchdog-animation-ms',
            label: 'Watchdog animation duration (ms)',
            domain: 'engine',
            inputs: [{ range: [50, 5000] }],
            outputs: [{ path: 'profile.settings.engine.katago.watchdogAnimationMs' }],
          },
        };
        const target = knobs as Record<string, unknown>;
        for (const key of Object.keys(seeds)) {
          if (!(key in target)) {
            target[key] = seeds[key];
          }
        }
      }
    }
    return out;
  },
  // 37 → 38: Knob-registry Phase 5 — qEUBO consumer migration. Seeds
  // a KnobDecl `qeubo.<name>` for every entry in
  // `profile.settings.engine.katago.analysis_env.parameter_meta`
  // that declares a valid `[lo, hi]` range. The seeded decl:
  //
  //   - id:           `qeubo.<name>`
  //   - label:        the param name verbatim
  //   - domain:       `'qeubo'`
  //   - inputs:       `[{ range: parameter_meta[name].range }]`
  //   - outputs:      `[{ path: 'profile.settings.engine.katago.analysis_env.parameters.<name>' }]`
  //   - transform:    omitted (defaults to `identity`; N=K=1)
  //   - qeuboControlled: mirrors `parameter_meta[name].qeubo_controlled`
  //                   (the user's current intent, preserved verbatim).
  //
  // Entries without a range are skipped — the predecessor system
  // requires a range to be qEUBO-controllable, and the new substrate
  // requires a range to validate the input vector. Skipping keeps the
  // migration honest: a parameter that wasn't reachable for qEUBO
  // control before this migration stays unreachable after.
  //
  // Idempotent: an existing entry under the same key is preserved
  // unchanged. This both protects user-customised decl metadata
  // (a future editor surface lets them rename labels, retune ranges)
  // and makes the migration safe to run repeatedly across replay
  // scenarios.
  //
  // See `useQeubo`'s `startNewExperiment` / `abortExperiment` for the
  // claim-side counterpart that exercises these decls at experiment
  // lifecycle.
  (blob: any) => {
    const out = structuredClone(blob);
    const analysisEnv =
      out.profile?.settings?.engine?.katago?.analysis_env;
    const knobs = out.profile?.settings?.knobs;
    if (
      analysisEnv &&
      typeof analysisEnv === 'object' &&
      knobs &&
      typeof knobs === 'object' &&
      !Array.isArray(knobs)
    ) {
      const parameterMeta =
        (analysisEnv as { parameter_meta?: unknown }).parameter_meta;
      if (parameterMeta && typeof parameterMeta === 'object' && !Array.isArray(parameterMeta)) {
        const meta = parameterMeta as Record<string, unknown>;
        const target = knobs as Record<string, unknown>;
        for (const name of Object.keys(meta)) {
          const knobId = `qeubo.${name}`;
          if (knobId in target) continue;
          const entry = meta[name];
          if (!entry || typeof entry !== 'object') continue;
          const range = (entry as { range?: unknown }).range;
          if (
            !Array.isArray(range) ||
            range.length !== 2 ||
            typeof range[0] !== 'number' ||
            typeof range[1] !== 'number' ||
            !Number.isFinite(range[0]) ||
            !Number.isFinite(range[1]) ||
            range[0] >= range[1]
          ) {
            continue;
          }
          const qeuboControlled =
            (entry as { qeubo_controlled?: unknown }).qeubo_controlled === true;
          target[knobId] = {
            id: knobId,
            label: name,
            domain: 'qeubo',
            inputs: [{ range: [range[0], range[1]] }],
            outputs: [{ path: `profile.settings.engine.katago.analysis_env.parameters.${name}` }],
            qeuboControlled,
          };
        }
      }
    }
    return out;
  },
  // 38 → 39: Knob-registry domain re-categorisation
  // (knob-registry-postmortem remediation). The 37 → 38 migration
  // shipped with `domain: 'qeubo'` on every analysis-env-derived
  // KnobDecl. That was a category error documented at
  // `docs/notes/postmortem-knob-registry-qeubo-domain-2026-05.md`:
  // `KnobDomain` is a UX taxonomy ("where does this knob live in
  // the user's mental model"); `'qeubo'` named a consumer identity,
  // which belongs to `ConsumerClaim.consumerId` and the
  // `KnobDecl.qeuboControlled` flag. The corrected enum drops
  // `'qeubo'` and adds `'palette'`.
  //
  // This migration rewrites the `domain` field on every
  // `qeubo.*`-prefixed KnobDecl from `'qeubo'` to `'palette'`. The
  // KnobDecl IDs themselves keep the `qeubo.` prefix — that's the
  // naming convention `useQeubo.knobIdForParam` builds, and the
  // claim machinery already keys on those strings; renaming would
  // require coordinated rewrites across `ensureKnobDecl`,
  // `reconcileQeuboKnobs`, `acquireExperimentClaims`, and the
  // claim Map's keys. The fix is the domain (the UX-presentation
  // axis), not the id (the substrate-internal handle).
  //
  // Idempotent: a decl already at `domain: 'palette'` (or any
  // non-`'qeubo'` value) is preserved unchanged. Per the
  // append-only invariant the 37 → 38 migration above is left
  // frozen as it shipped — the corrected state is reached by
  // walking forward through this migration, not by retroactively
  // editing the prior step.
  (blob: any) => {
    const out = structuredClone(blob);
    const knobs = out.profile?.settings?.knobs;
    if (knobs && typeof knobs === 'object' && !Array.isArray(knobs)) {
      const target = knobs as Record<string, unknown>;
      for (const knobId of Object.keys(target)) {
        if (!knobId.startsWith('qeubo.')) continue;
        const decl = target[knobId];
        if (!decl || typeof decl !== 'object') continue;
        if ((decl as { domain?: unknown }).domain === 'qeubo') {
          (decl as { domain?: unknown }).domain = 'palette';
        }
      }
    }
    return out;
  },
  // 39 → 40: Knob-registry Phase 6 magic-literals sweep. Three new
  // preference-flavoured leaves promoted from inline literals:
  //
  //   (1) `profile.settings.appearance.ownershipDeadbandThreshold`
  //       default 0.05 — was a `0.05` inline literal in
  //       BoardWidget.vue's `ownershipColor`. Below this magnitude,
  //       the territory overlay paints transparent to prevent
  //       flicker.
  //   (2) `profile.settings.appearance.livenessThreshold`
  //       default 0.3 — was `LIVENESS_THRESHOLD = 0.3` const in
  //       BoardWidget.vue. Stones with engine-disagreement below
  //       this aren't flagged as dead.
  //   (3) `profile.settings.engine.katago.watchdogLatencyThresholdMs`
  //       default 500 — was `WATCHDOG_LATENCY_THRESHOLD_MS = 500`
  //       const in Toolbar.vue. Latency cutoff for the un-animated
  //       watchdog's color flip.
  //
  // Seeds three corresponding KnobDecls mirroring the defaults-side
  // fresh-install seed verbatim (display.ownership-deadband-threshold,
  // display.liveness-threshold, engine.watchdog-latency-threshold-ms).
  //
  // Idempotent: each leaf-backfill preserves a pre-existing number;
  // each KnobDecl seed preserves a pre-existing entry under the
  // same key (matching the 36 → 37 motivating-scalars migration's
  // discipline so user-customised label / range edits survive).
  (blob: any) => {
    const out = structuredClone(blob);
    const settings = out.profile?.settings;
    if (settings && typeof settings === 'object') {
      const appearance = (settings as { appearance?: unknown }).appearance;
      if (appearance && typeof appearance === 'object') {
        const a = appearance as { ownershipDeadbandThreshold?: unknown; livenessThreshold?: unknown };
        if (typeof a.ownershipDeadbandThreshold !== 'number') {
          a.ownershipDeadbandThreshold = 0.05;
        }
        if (typeof a.livenessThreshold !== 'number') {
          a.livenessThreshold = 0.3;
        }
      }
      const katago = (settings as { engine?: { katago?: unknown } }).engine?.katago;
      if (katago && typeof katago === 'object') {
        const k = katago as { watchdogLatencyThresholdMs?: unknown };
        if (typeof k.watchdogLatencyThresholdMs !== 'number') {
          k.watchdogLatencyThresholdMs = 500;
        }
      }
      const knobs = (settings as { knobs?: unknown }).knobs;
      if (knobs && typeof knobs === 'object' && !Array.isArray(knobs)) {
        const seeds: Record<string, unknown> = {
          'display.ownership-deadband-threshold': {
            id: 'display.ownership-deadband-threshold',
            label: 'Ownership overlay dead-band',
            domain: 'display',
            inputs: [{ range: [0, 1] }],
            outputs: [{ path: 'profile.settings.appearance.ownershipDeadbandThreshold' }],
          },
          'display.liveness-threshold': {
            id: 'display.liveness-threshold',
            label: 'Liveness marker threshold',
            domain: 'display',
            inputs: [{ range: [0, 1] }],
            outputs: [{ path: 'profile.settings.appearance.livenessThreshold' }],
          },
          'engine.watchdog-latency-threshold-ms': {
            id: 'engine.watchdog-latency-threshold-ms',
            label: 'Watchdog latency threshold (ms)',
            domain: 'engine',
            inputs: [{ range: [50, 5000] }],
            outputs: [{ path: 'profile.settings.engine.katago.watchdogLatencyThresholdMs' }],
          },
        };
        const target = knobs as Record<string, unknown>;
        for (const key of Object.keys(seeds)) {
          if (!(key in target)) {
            target[key] = seeds[key];
          }
        }
      }
    }
    return out;
  },
  // 40 → 41: Knob-registry priority backfill (toolbar-popover
  // quick-access ask, 2026-05-14). The `KnobDecl.priority?: number`
  // field was added in the same arc so editor surfaces can sort
  // sliders by ascending render-order. This migration backfills
  // priorities on the seven seeded decls to match the values
  // `store/defaults.ts` ships for fresh installs:
  //
  //   display.move-filter-threshold       — 0  (most-likely-used)
  //   display.ownership-opacity-ceiling   — 10
  //   display.ownership-deadband-threshold — 20
  //   display.liveness-threshold          — 30
  //   display.hue-offset                  — 40
  //   engine.watchdog-animation-ms        — 50
  //   engine.watchdog-latency-threshold-ms — 60
  //
  // Idempotent: a decl whose `priority` is already a finite number
  // is preserved unchanged (a future preference-learning surface,
  // or a user who hand-tunes via a future editor, may already have
  // written a different value). Decls without a registered priority
  // here are left alone — runtime-added knobs (e.g. `qeubo.<name>`
  // for analysis-env parameters) will simply sort last via the
  // editor's `undefined → Infinity` fallback until something
  // assigns them a priority.
  //
  // See `docs/notes/knob-registry-plan.md` and the
  // KnobRegistryEditor / ToolbarSliderPopover for the consumer
  // surfaces that act on this field.
  //
  // Moved from active body to archive 2026-05-15 per the rolling-
  // archive cadence (`migrations.ts` keeps the latest two; this
  // migration was the older of two when the 42 → 43 first-report-
  // after floor migration landed).
  (blob: any) => {
    const out = structuredClone(blob);
    const knobs = out.profile?.settings?.knobs;
    if (knobs && typeof knobs === 'object' && !Array.isArray(knobs)) {
      const priorities: Record<string, number> = {
        'display.move-filter-threshold': 0,
        'display.ownership-opacity-ceiling': 10,
        'display.ownership-deadband-threshold': 20,
        'display.liveness-threshold': 30,
        'display.hue-offset': 40,
        'engine.watchdog-animation-ms': 50,
        'engine.watchdog-latency-threshold-ms': 60,
      };
      const target = knobs as Record<string, unknown>;
      for (const [knobId, defaultPriority] of Object.entries(priorities)) {
        const decl = target[knobId];
        if (!decl || typeof decl !== 'object') continue;
        const current = (decl as { priority?: unknown }).priority;
        if (typeof current === 'number' && Number.isFinite(current)) continue;
        (decl as { priority?: unknown }).priority = defaultPriority;
      }
    }
    return out;
  },
  // 41 → 42: KataGo report-cadence registry promotion. Two new
  // preference-flavoured leaves under `engine.katago`, paired with
  // two new KnobDecls under the `engine` domain:
  //
  //   (1) `profile.settings.engine.katago.reportDuringSearchEvery`
  //       default 0.15 — replaces the prior hardcoded 0.15 (ponder)
  //       / 0.5 (analyze) literals in `analysis-service.ts`. Single
  //       value applies to both modes per the simplification choice
  //       recorded with the user 2026-05-15.
  //   (2) `profile.settings.engine.katago.firstReportDuringSearchAfter`
  //       default 0.05 — new wire field on `KataGoAnalysisQuery`;
  //       small default closes the perceived first-paint delay on
  //       fresh ponder / analyze queries. Bounded above by the
  //       cadence above at the registry widget level
  //       (`KnobInputDecl.maxFromKnob`) and at the wire layer
  //       (clamped in `analysis-service.ts`'s query-construction
  //       sites).
  //
  // Seeds the two KnobDecls (`engine.report-during-search-every`
  // priority 70; `engine.first-report-during-search-after`
  // priority 80) mirroring the defaults-side fresh-install seed
  // verbatim. The first-after decl's `inputs[0].maxFromKnob`
  // references the cadence knob's id; `validateRegistry` (in
  // `lib/knobs.ts`) checks the reference resolves at startup per
  // ADR-0002.
  //
  // Idempotent: each leaf-backfill preserves a pre-existing
  // number; each KnobDecl seed preserves a pre-existing entry
  // under the same key (matching the 36 → 37 motivating-scalars
  // migration's discipline so user-customised label / range edits
  // survive).
  //
  // See `analysis-service.ts::analyzeRange` and `::analyzeActiveNode`
  // for the consumer-site retargets that read these leaves and
  // apply the wire-side `min(first, cadence)` clamp; see
  // `docs/worklog/2026-05-15-katago-cadence-knobs.md` for the
  // arc record including the substrate addition of
  // `KnobInputDecl.maxFromKnob`.
  //
  // Moved from active body to archive 2026-05-15 per the rolling-
  // archive cadence (`migrations.ts` keeps the latest two; this
  // migration was the older of two when the 43 → 44 SGF-load-at-
  // last-node session-flag migration landed).
  (blob: any) => {
    const out = structuredClone(blob);
    const settings = out.profile?.settings;
    if (settings && typeof settings === 'object') {
      const katago = (settings as { engine?: { katago?: unknown } }).engine?.katago;
      if (katago && typeof katago === 'object') {
        const k = katago as {
          reportDuringSearchEvery?: unknown;
          firstReportDuringSearchAfter?: unknown;
        };
        if (typeof k.reportDuringSearchEvery !== 'number') {
          k.reportDuringSearchEvery = 0.15;
        }
        if (typeof k.firstReportDuringSearchAfter !== 'number') {
          k.firstReportDuringSearchAfter = 0.05;
        }
      }
      const knobs = (settings as { knobs?: unknown }).knobs;
      if (knobs && typeof knobs === 'object' && !Array.isArray(knobs)) {
        const seeds: Record<string, unknown> = {
          'engine.report-during-search-every': {
            id: 'engine.report-during-search-every',
            label: 'Report cadence (s)',
            domain: 'engine',
            inputs: [{ range: [0.01, 4.0] }],
            outputs: [{ path: 'profile.settings.engine.katago.reportDuringSearchEvery' }],
            priority: 70,
          },
          'engine.first-report-during-search-after': {
            id: 'engine.first-report-during-search-after',
            label: 'First report after (s)',
            domain: 'engine',
            inputs: [{
              range: [0.01, 4.0],
              maxFromKnob: 'engine.report-during-search-every',
            }],
            outputs: [{ path: 'profile.settings.engine.katago.firstReportDuringSearchAfter' }],
            priority: 80,
          },
        };
        const target = knobs as Record<string, unknown>;
        for (const key of Object.keys(seeds)) {
          if (!(key in target)) {
            target[key] = seeds[key];
          }
        }
      }
    }
    return out;
  },
  // 42 → 43: KataGo first-report-after upstream-cliff floor. Adds
  // `inputs[0].minFloor = 0.035` to the persisted
  // `engine.first-report-during-search-after` KnobDecl so existing
  // users' slider widget enforces the floor exactly as fresh
  // installs do. Companion to the wire-side clamp in
  // `services/analysis-service.ts` that reads
  // `KATAGO_FIRST_REPORT_FLOOR_S` from `engine/katago/limits.ts`.
  //
  // The floor is the empirically-characterised SPA-side workaround
  // for an upstream KataGo cliff at ~25 ms — KataGo silently
  // substitutes the cadence value for sub-floor first-report
  // timings. Diagnosis arc and reproducers are staged at
  // `~/katago_bugreport`; the umbrella worklog at
  // `docs/worklog/2026-05-15-katago-first-report-cliff-diagnosis.md`
  // names the upstream-bug filing trigger that would let this
  // floor (and this migration's annotation) retire.
  //
  // Idempotent: a decl whose `inputs[0].minFloor` is already a
  // finite number is preserved unchanged (a user-tuned value, or
  // a forward-compat install where this migration has already
  // run). A decl whose `inputs[0]` shape doesn't match what the
  // cadence-knobs migration seeded is left alone — defensive
  // against hand-edited blobs.
  //
  // Hardcodes 0.035 (the value of `KATAGO_FIRST_REPORT_FLOOR_S`
  // at the time of authoring) rather than importing the
  // constant, per migrations.ts's append-only invariant: a
  // shipped migration's behaviour is frozen, and importing a
  // mutable constant would let a future change silently retroactively
  // alter what blobs in the wild were migrated to.
  //
  // Moved from active body to archive 2026-05-17 per the rolling-
  // archive cadence (`migrations.ts` keeps the latest two; this
  // migration was the older of two when the 44 → 45 cardTreeNav
  // session-flag migration landed).
  (blob: any) => {
    const out = structuredClone(blob);
    const knobs = out.profile?.settings?.knobs;
    if (knobs && typeof knobs === 'object' && !Array.isArray(knobs)) {
      const decl = (knobs as Record<string, unknown>)['engine.first-report-during-search-after'];
      if (decl && typeof decl === 'object') {
        const inputs = (decl as { inputs?: unknown }).inputs;
        if (Array.isArray(inputs) && inputs.length > 0) {
          const first = inputs[0];
          if (first && typeof first === 'object') {
            const f = (first as { minFloor?: unknown }).minFloor;
            if (typeof f !== 'number' || !Number.isFinite(f)) {
              (first as { minFloor?: unknown }).minFloor = 0.035;
            }
          }
        }
      }
    }
    return out;
  },
  // 43 → 44: backfill `session.ui.loadSgfAtLastNode` (boolean,
  // default false). The flag opts the user into a post-load walk
  // to the active variation's leaf in `useSgfLoader.loadFile` —
  // SGF file uploads land on the final mainline position instead
  // of the root. Defaults to false on existing blobs to preserve
  // the historical "land on root after SGF upload" behaviour.
  //
  // Idempotent: a pre-existing boolean is preserved unchanged (a
  // user who toggled the setting via the Settings registry and
  // then somehow ran a hand-edited blob through this migration
  // keeps their choice).
  (blob: any) => {
    const out = structuredClone(blob);
    const ui = out.session?.ui;
    if (ui && typeof ui === 'object') {
      const u = ui as { loadSgfAtLastNode?: unknown };
      if (typeof u.loadSgfAtLastNode !== 'boolean') {
        u.loadSgfAtLastNode = false;
      }
    }
    return out;
  },
  // 44 → 45: backfill `session.ui.cardTreeNav` (Partial<Record<BoardId,
  // CardTreeNavState>>, default {}). The field persists the
  // `CardTreeWidget`'s manual-expand axis per board so a board re-
  // opened mid-session (or after a browser reload) restores the
  // user's exploration path through the card forest. Item 1 of the
  // post-v1.1.0 follow-up list — previously the expand state lived
  // in a per-mount `ref<Set<string>>` and was lost on every
  // navigation.
  //
  // Idempotent: a pre-existing plain-object value is preserved
  // unchanged (so users who already have entries from a hand-edited
  // blob or a prior forward-compat install keep them). A
  // non-object / null / array value is replaced with `{}` — the
  // shape contract is strict.
  (blob: any) => {
    const out = structuredClone(blob);
    const ui = out.session?.ui;
    if (ui && typeof ui === 'object') {
      const u = ui as { cardTreeNav?: unknown };
      const cur = u.cardTreeNav;
      const isPlainObject =
        cur !== null && cur !== undefined &&
        typeof cur === 'object' && !Array.isArray(cur);
      if (!isPlainObject) {
        u.cardTreeNav = {};
      }
    }
    return out;
  },
  // 45 → 46: backfill `engine.katago.adaptiveReevaluate.valueBinding`
  // (string, default ''). v1.0.26 of the proxy ships a learned
  // value function (the Phase 3.5 LightGBM-supervised regressor)
  // selectable via this field. Empty string `''` (the default)
  // means "use the proxy's built-in v1.0.24 worst-quantile
  // allocation; do NOT send the Phase 3 fields." A `learned_*`
  // string opts into the proxy-hosted predictor by version name
  // (e.g. `'learned_v1'`); the capability-injection layer
  // verifies the name appears in the proxy's
  // `adaptive_reevaluate.available_value_bindings` advertisement
  // before sending it on the wire.
  //
  // Idempotent: a pre-existing string is preserved unchanged.
  (blob: any) => {
    const out = structuredClone(blob);
    const katago = out.settings?.engine?.katago;
    if (katago && typeof katago === 'object') {
      const adaptive = (katago as { adaptiveReevaluate?: unknown }).adaptiveReevaluate;
      if (adaptive && typeof adaptive === 'object') {
        const a = adaptive as { valueBinding?: unknown };
        if (typeof a.valueBinding !== 'string') {
          a.valueBinding = '';
        }
      }
    }
    return out;
  },
  // 46 → 47: backfill `profile.settings.appearance.moveSuggestionsFadeMs`
  // (number, default 60) and register the two new display-domain
  // animation knobs (`display.move-suggestions-fade-ms` and
  // `display.pv-fade-ms`) in the persisted knob-priorities block.
  // The new appearance field promotes the prior hardcoded inline
  // `transition: opacity 60ms ease` in MoveSuggestions.vue to a
  // user-controlled knob; the PV-fade knob just registers an entry
  // for the pre-existing `session.ui.pvAnimation.fadeDurationMs`
  // field so it surfaces in the toolbar slider popover alongside
  // the new one.
  //
  // Idempotent: pre-existing values (the appearance field, or the
  // priority entries in the knobs block) are preserved unchanged.
  // The default 60 reproduces the historical inline behaviour;
  // setting it to 0 disables the suggestion-ring/disk fade.
  (blob: any) => {
    const out = structuredClone(blob);
    const appearance = out.settings?.appearance;
    if (appearance && typeof appearance === 'object') {
      const a = appearance as { moveSuggestionsFadeMs?: unknown };
      if (typeof a.moveSuggestionsFadeMs !== 'number') {
        a.moveSuggestionsFadeMs = 60;
      }
    }
    // The knobs block in defaults.ts seeds the two new KnobDecls
    // for fresh profiles; here we only need to ensure persisted
    // priority overrides (if any) don't drop the new ids. If the
    // user has a custom priorities map under
    // `session.knobPriorityOverrides` (or similar), the registry
    // validator will accept missing ids as "use the decl's default";
    // we don't have to inject anything.
    return out;
  },
  // 47 → 48: retire the KataGo F-optimizer cohort. The optimizer
  // was an SPA-side workaround for `lightvector/KataGo#1197` — the
  // engine refusing to ship the first during-search report until
  // a cadence-aligned eval-completion tick. The bug was fixed
  // upstream against KataGo 1.16.5; this migration walks
  // pre-fix workspaces forward by:
  //
  //   1. Rewriting the persisted
  //      `engine.first-report-during-search-after` decl's
  //      `inputs[0].minFloor` from the workaround value 0.035 down
  //      to the KataGo protocol-documented minimum 0.001 (the
  //      KATAGO_FIRST_REPORT_FLOOR_S constant's current value).
  //      Idempotent — already-0.001 leaves and absent fields pass
  //      through.
  //
  //   2. Clearing the orphan `lengyue.fOptimizerCache.v1`
  //      localStorage key (per-machine cache of optimizer results;
  //      no longer read by any code path). Side-effect departure
  //      from the migration ledger's normal blob-only discipline,
  //      taken once at this retirement point. `removeItem` is
  //      idempotent and a no-op when the key is absent.
  //
  // See `docs/notes/retrospective-katago-f-optimizer-2026-05.md`
  // and `docs/worklog/2026-05-25-katago-f-optimizer-retirement.md`
  // for the arc.
  (blob: any) => {
    const out = structuredClone(blob);
    const knobs = out.profile?.settings?.knobs;
    if (knobs && typeof knobs === 'object' && !Array.isArray(knobs)) {
      const decl = (knobs as Record<string, unknown>)['engine.first-report-during-search-after'];
      if (decl && typeof decl === 'object') {
        const inputs = (decl as { inputs?: unknown }).inputs;
        if (Array.isArray(inputs) && inputs.length > 0) {
          const first = inputs[0];
          if (first && typeof first === 'object') {
            const f = (first as { minFloor?: unknown }).minFloor;
            if (typeof f === 'number' && f > 0.001) {
              (first as { minFloor?: unknown }).minFloor = 0.001;
            }
          }
        }
      }
    }
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem('lengyue.fOptimizerCache.v1');
      }
    } catch {
      // localStorage may be disabled by the browser or unavailable
      // in non-browser environments (tests, SSR). The orphan key
      // is cosmetic — not clearing it is harmless once nothing
      // reads it — so swallow the failure here.
    }
    return out;
  },
  // 48 → 49: corrective for the 47 → 48 above. The first attempt
  // at the F-optimizer-retirement migration walked
  // `out.settings?.knobs` instead of the correct
  // `out.profile?.settings?.knobs` and silently did nothing on
  // every blob, stamping to v48 without rewriting the persisted
  // `minFloor`. Caught locally by the project author before the
  // arc shipped beyond the dev branch; the in-place fix above
  // restores the v47 → v48 path for any blob still at v47, and
  // this migration catches up any v48 blob the broken version
  // ran against.
  //
  // Body is the same `minFloor: > 0.001 → 0.001` rewrite as 47 →
  // 48 above, with the correct path. localStorage cleanup is
  // not repeated — it was the one side-effect of the 47 → 48
  // migration's body that worked correctly (no path dependency),
  // and `removeItem` had already cleared the orphan cache key
  // when the v48 stamp landed.
  //
  // Idempotent: a v48 blob that was created by a fresh install
  // (i.e. populated from defaults.ts at v48, with `minFloor`
  // already at 0.001) passes through unchanged.
  (blob: any) => {
    const out = structuredClone(blob);
    const knobs = out.profile?.settings?.knobs;
    if (knobs && typeof knobs === 'object' && !Array.isArray(knobs)) {
      const decl = (knobs as Record<string, unknown>)['engine.first-report-during-search-after'];
      if (decl && typeof decl === 'object') {
        const inputs = (decl as { inputs?: unknown }).inputs;
        if (Array.isArray(inputs) && inputs.length > 0) {
          const first = inputs[0];
          if (first && typeof first === 'object') {
            const f = (first as { minFloor?: unknown }).minFloor;
            if (typeof f === 'number' && f > 0.001) {
              (first as { minFloor?: unknown }).minFloor = 0.001;
            }
          }
        }
      }
    }
    return out;
  },
  // 49 → 50: backfill `profile.settings.engine.katago.analysisAutoSave`
  // (boolean, default false). The auto-save policy for the
  // experimental analysis-persistence feature lands as an opt-in
  // toggle in the registry editor under engine → katago, gated on
  // the parent `analysisStorageEnabled`. See
  // `composables/useAutoSaveAnalyses.ts` for the policy and
  // `AppSettings.engine.katago.analysisAutoSave` in `types.ts` for
  // the contract.
  //
  // Idempotent: a pre-existing boolean is preserved unchanged so a
  // forward-compat install that already flipped the toggle keeps
  // its choice.
  (blob: any) => {
    const out = structuredClone(blob);
    const katago = out.profile?.settings?.engine?.katago;
    if (katago && typeof katago === 'object') {
      const k = katago as { analysisAutoSave?: unknown };
      if (typeof k.analysisAutoSave !== 'boolean') {
        k.analysisAutoSave = false;
      }
    }
    return out;
  },
  // 50 → 51: backfill
  // `profile.settings.engine.katago.bundleCompressionScheme`
  // (string enum from `BUNDLE_COMPRESSION_SCHEMES` in types.ts,
  // default 'v1'). The wire-format choice for analysis-bundle
  // persistence — the cross/analysis-bundle-compression-v2 arc's
  // lossless + lossy leaves. Default 'v1' preserves the
  // historical wire shape; users opt into 'v2-projected' (the
  // lossless projection win) or 'v2-quantized' (projection +
  // Q4 ownership + Q8-factored policy, the leader from the
  // research arc) via the registry editor. See
  // AppSettings.engine.katago.bundleCompressionScheme in
  // types.ts for the contract.
  //
  // Transition mapping the body handles (this migration is still
  // pre-merge on the cross/ branch; values weren't user-visible
  // before the dropdown landed, so an in-place body edit is
  // acceptable here rather than a sibling correction migration):
  //   - Pre-existing branch-test value 'v1-json' → 'v1'.
  //   - Pre-existing branch-test value 'json-projected-v1' →
  //     'v2-projected'.
  //   - Already-valid current values ('v1' / 'v2-projected' /
  //     'v2-quantized') → preserved unchanged.
  //   - Anything else (typo, hand-edited blob, future scheme
  //     downgraded into a present client) → reset to 'v1' (the
  //     safe default: the SPA never tries to write a wire shape
  //     it can't construct). This is the silent-default
  //     exception ADR-0002 names for non-load-bearing config
  //     drift — the user-visible effect is "your saves go via
  //     v1 instead of v2"; data integrity is preserved.
  (blob: any) => {
    const out = structuredClone(blob);
    const katago = out.profile?.settings?.engine?.katago;
    if (katago && typeof katago === 'object') {
      const k = katago as { bundleCompressionScheme?: unknown };
      const v = k.bundleCompressionScheme;
      if (v === 'v1' || v === 'v2-projected' || v === 'v2-quantized') {
        // already valid
      } else if (v === 'v1-json') {
        k.bundleCompressionScheme = 'v1';
      } else if (v === 'json-projected-v1') {
        k.bundleCompressionScheme = 'v2-projected';
      } else {
        k.bundleCompressionScheme = 'v1';
      }
    }
    return out;
  },
  // 51 → 52: backfill `BoardState.games` (per-board "play vs
  // engine" game-root annotations, keyed by `NodeId`). New
  // BoardState field introduced by the "play vs engine /
  // game-roots" feature: each entry on a board is a game-root
  // node mapped to its engine config (user color, engine model,
  // max visits); the engine responds when the user navigates
  // within the game-root's descendant tree at a position where
  // it's the engine's color's turn. See the `games` field's doc
  // on `BoardState` in `types.ts` for the full contract, and
  // `useEngineResponder` for the trigger semantics.
  //
  // Idempotent: a pre-existing `games` object is preserved
  // unchanged so a forward-compat install that already wrote
  // game-roots keeps them.
  (blob: any) => {
    const out = structuredClone(blob);
    if (Array.isArray(out.boards)) {
      for (const board of out.boards) {
        if (board && typeof board === 'object' && !board.games) {
          board.games = {};
        }
      }
    }
    return out;
  },
  // 52 → 53: backfill `profile.settings.keybindings` (sparse map
  // keyed by `KeybindingActionId`, default `{}` meaning "use
  // registry defaults for all actions"). Phase 1 of the
  // keybindings substrate (`docs/notes/keybindings-plan.md`):
  // the field is defined and persisted but `useUserIORegistry`
  // doesn't yet consume it — substrate-only landing.
  //
  // Idempotent: a pre-existing object is preserved unchanged so
  // a forward-compat install that already wrote overrides keeps
  // them.
  (blob: any) => {
    const out = structuredClone(blob);
    const settings = out.profile?.settings;
    if (settings && typeof settings === 'object') {
      const s = settings as { keybindings?: unknown };
      if (typeof s.keybindings !== 'object' || s.keybindings === null || Array.isArray(s.keybindings)) {
        s.keybindings = {};
      }
    }
    return out;
  },
  // 53 → 54: backfill `delta_ordering` on every analysis palette.
  // Mistake-finder substrate (`docs/notes/mistake-finder-design-space.md`
  // §Option α): each palette declares which direction of its
  // `delta_fn`'s output counts as a mistake. Consumer-side flag;
  // no proxy-side or wire change.
  //
  // Per-id backfill for the four seeded palettes:
  //   - 'score'   → 'higher_is_worse' (scoreLead_loss_topvsuser:
  //                  positive = points lost)
  //   - 'default' / 'quality' / 'rank' → 'lower_is_worse'
  //                  (quality_delta in [0,1] and rank_quality in
  //                  (0,1] are both higher-is-better).
  // User-customized palettes (unknown id) default to
  // 'lower_is_worse' — the project-author-canonical robust-child
  // convention. The user can override in the PaletteEditor.
  //
  // Idempotent: a pre-existing valid `delta_ordering` is preserved.
  (blob: any) => {
    const out = structuredClone(blob);
    const env = out.profile?.settings?.engine?.katago?.analysis_env;
    if (env && Array.isArray(env.palettes)) {
      for (const p of env.palettes) {
        if (!p || typeof p !== 'object') continue;
        const existing = (p as { delta_ordering?: unknown }).delta_ordering;
        if (existing === 'lower_is_worse' || existing === 'higher_is_worse') continue;
        p.delta_ordering = p.id === 'score' ? 'higher_is_worse' : 'lower_is_worse';
      }
    }
    return out;
  },
  // 54 → 55: backfill `profile.settings.analysisTabs` — the Analysis-tab
  // layout (an ordered list of tabs, each a named subset of the panel
  // registry). Phase 2 of the analysis-panel refactor. The default is the
  // four-tab Basic / Distributions / Stability / Multiresolution split.
  //
  // FROZEN literal (do NOT edit to track a future re-default — that is a
  // new migration): panel ids are the frozen registry values
  // (`components/charts/panel-ids.ts`); the persisted blob is plain JSON,
  // so no branding is applied here.
  //
  // Idempotent: a pre-existing non-empty `analysisTabs` array is preserved.
  (blob: any) => {
    const out = structuredClone(blob);
    const settings = out.profile?.settings;
    if (settings && typeof settings === 'object') {
      const s = settings as { analysisTabs?: unknown };
      if (!Array.isArray(s.analysisTabs) || s.analysisTabs.length === 0) {
        s.analysisTabs = [
          { id: 'basic', label: 'Basic', panelIds: ['score-lead', 'merged-delta'] },
          { id: 'distributions', label: 'Distributions', panelIds: ['delta-distribution', 'mistake-gap'] },
          { id: 'stability', label: 'Stability', panelIds: ['stability', 'stability-cross-correlation'] },
          { id: 'multiresolution', label: 'Multiresolution', panelIds: ['multiresolution-interval'] },
        ];
      }
    }
    return out;
  },
  // 55 → 56: backfill `profile.settings.appearance.miniBoardRenderer` — the
  // MiniBoard thumbnail renderer choice (SVG vs canvas; AppSettings.appearance).
  // Default 'svg' preserves the pre-split behaviour; the canvas renderer is
  // opt-in via the RegistryEditor. Consumer-side display preference; no wire or
  // proxy change.
  //
  // Idempotent: a pre-existing 'svg' | 'canvas' value is preserved.
  (blob: any) => {
    const out = structuredClone(blob);
    const appearance = out.profile?.settings?.appearance;
    if (appearance && typeof appearance === 'object') {
      const a = appearance as { miniBoardRenderer?: unknown };
      if (a.miniBoardRenderer !== 'svg' && a.miniBoardRenderer !== 'canvas') {
        a.miniBoardRenderer = 'svg';
      }
    }
    return out;
  },
  // 56 → 57: reshape `profile.qeuboPinnedBookmarks[].parameters` from the
  // flat `Record<string, number>` (bare analysis_env param name → scalar)
  // to the knob-registry-native `Record<KnobId, number[]>` (`qeubo.<name>`
  // key → value vector). Aligns the bookmark with the substrate so
  // `applyBookmark` hands the vector straight to `writeKnobValue`. qEUBO
  // params are scalar knobs, so each migrated vector is length 1.
  //
  // FROZEN literal (do NOT edit to track a future prefix change — that is
  // a new migration): the `qeubo.` namespace prefix is frozen here as the
  // value it carried when this migration shipped (the runtime SSOT is
  // `useQeubo.ts`'s `QEUBO_KNOB_PREFIX`, but a migration must not import a
  // mutable constant). The blob is plain JSON; no branding is applied (the
  // runtime re-brands the keys on read).
  //
  // Idempotent: an entry whose value is already an array is preserved
  // verbatim (already-reshaped key kept as-is), so a re-run is a no-op.
  (blob: any) => {
    const out = structuredClone(blob);
    const list = out.profile?.qeuboPinnedBookmarks;
    if (Array.isArray(list)) {
      for (const bm of list) {
        const params = bm?.parameters;
        if (!params || typeof params !== 'object') continue;
        const reshaped: Record<string, number[]> = {};
        for (const [key, value] of Object.entries(params)) {
          if (Array.isArray(value)) {
            reshaped[key] = value as number[];
          } else if (typeof value === 'number') {
            reshaped[`qeubo.${key}`] = [value];
          }
        }
        bm.parameters = reshaped;
      }
    }
    return out;
  },
  // 57 → 58: strip the now-stale `profile.knownTags` from persisted blobs.
  // knownTags moved out of the persisted profile to a non-persisted
  // top-level `GlobalStore` field (it's a server-derived cache re-fetched
  // every boot — see the ProfileState invariant; closes the
  // tags-fetch-hydration-race). Without this strip, an old blob's
  // `profile.knownTags` would survive `updateFromRemote`'s deepMerge as a
  // stray runtime key on `store.profile` and get re-persisted forever —
  // half-defeating the move. No value is carried forward (the boot fetch
  // repopulates the new field); we just delete the dead key.
  //
  // Idempotent: `delete` is a no-op when the key is already absent.
  //
  // Container access goes through `witnessedContainer` (semantics-
  // preserving retrofit; see the helper's docstring): 'profile' is
  // witnessed against the runtime shape, and the blob-side resolution
  // keeps the prior `out.profile && typeof out.profile === 'object'`
  // tolerance.
  (blob: any) => {
    const out = structuredClone(blob);
    const profile = witnessedContainer(out, 'profile');
    if (profile) {
      delete (profile as { knownTags?: unknown }).knownTags;
    }
    return out;
  },
  // 58 → 59: re-scope `session.ui.forestNav.selection` from a single
  // workspace-global `NavSelection | null` to a per-board map
  // (`PerBoard<NavSelection>`), so a null/absent selection on one board can no
  // longer drive (or clear) the right pane of another (board-scope audit P0;
  // see `frontend/docs/notes/board-scope.md`). `forestNav.expanded` stays
  // global — the navigator tree is the user's whole library. The prior global
  // selection is transient navigator state, not user data, so it is dropped
  // rather than re-homed under a guessed active board.
  //
  // Detection: the already-migrated shape is a plain board-keyed map (object,
  // non-null, no top-level `kind`; keys are BoardId UUIDs, never `kind`). The
  // old shape is `null` or a discriminated `NavSelection` (carries `kind`).
  // Reset anything that is not already the new shape; idempotent on it.
  //
  // Container access goes through `witnessedContainer` (semantics-
  // preserving retrofit; see the helper's docstring): the
  // 'session.ui.forestNav' path is witnessed against the runtime
  // shape, and the blob-side resolution keeps the prior
  // `out.session?.ui?.forestNav` + non-null-object tolerance.
  (blob: any) => {
    const out = structuredClone(blob);
    const nav = witnessedContainer(out, 'session.ui.forestNav');
    if (nav) {
      const sel = (nav as { selection?: unknown }).selection;
      const alreadyPerBoard =
        typeof sel === 'object' && sel !== null && !('kind' in (sel as object));
      if (!alreadyPerBoard) {
        (nav as { selection: unknown }).selection = {};
      }
    }
    return out;
  },
  // 59 → 60: re-apply the two backfills the archived 45 → 46 and
  // 46 → 47 bodies were meant to perform but silently no-oped on. Both
  // walked `out.settings?.…` instead of `out.profile?.settings?.…` —
  // the exact 47 → 48 wrong-path class, but never themselves corrected
  // — so `adaptiveReevaluate.valueBinding` (string, default '') and
  // `appearance.moveSuggestionsFadeMs` (number, default 60) were never
  // written onto persisted blobs. The defect was masked at runtime by
  // `updateFromRemote`'s deepMerge against defaults (which is why no
  // user-visible symptom surfaced); the composition test
  // (`tests/integration/migration-store-roundtrip.test.ts`) surfaced
  // both as `[silent-no-op]` defaults-only keys on 2026-06-10. Found by
  // PR #370 (item `migration-leaf-assertion-and-composition-test`);
  // corrective item `archived-migration-wrong-path-corrective`.
  //
  // Archived bodies are frozen (append-only invariant), so the fix is a
  // NEW migration with the CORRECT paths via `witnessedContainer` — a
  // typo here fails loudly at the runtime-shape witness instead of
  // no-oping and stamping the version. Both containers are witnessed
  // (`profile.settings.engine.katago.adaptiveReevaluate` exists from the
  // 29 → 30 seed; `profile.settings.appearance` is present from v1), and
  // the blob-side resolution keeps the prior bodies' inline
  // non-null-object tolerance: a partial / legacy blob whose container is
  // absent no-ops exactly as the broken bodies intended.
  //
  // Idempotent: a pre-existing string `valueBinding` / numeric
  // `moveSuggestionsFadeMs` is preserved unchanged (a hand-edited or
  // forward-compat blob keeps its value); only a missing / wrong-typed
  // leaf is backfilled to the default. The two new display-domain
  // animation KnobDecls the 46 → 47 body deliberately declined to inject
  // are NOT re-applied here — that body's choice to defer to the
  // defaults-side seed for fresh profiles is correct and remains the
  // `[no-backfill]` posture pinned in the composition test.
  (blob: any) => {
    const out = structuredClone(blob);
    const adaptive = witnessedContainer(
      out,
      'profile.settings.engine.katago.adaptiveReevaluate',
    );
    if (adaptive) {
      const a = adaptive as { valueBinding?: unknown };
      if (typeof a.valueBinding !== 'string') {
        a.valueBinding = '';
      }
    }
    const appearance = witnessedContainer(out, 'profile.settings.appearance');
    if (appearance) {
      const ap = appearance as { moveSuggestionsFadeMs?: unknown };
      if (typeof ap.moveSuggestionsFadeMs !== 'number') {
        ap.moveSuggestionsFadeMs = 60;
      }
    }
    return out;
  },
  // 60 → 61: backfill `profile.settings.engine.katago.calibrationVisits`
  // (number, default 1000) — the new default visit budget for the opt-in
  // mint-time komi-calibration feature. The leaf is read by
  // `MintCardModal` (prefills the per-mint visits input when the
  // "calibrate komi" checkbox is shown) and seeded in `defaults.ts`; a
  // persisted blob predating this field would otherwise carry no value
  // and rely on `updateFromRemote`'s deepMerge to surface the default.
  // Backfilling explicitly keeps the persisted shape honest (the
  // composition test pins it) rather than leaning on the merge.
  //
  // Container witnessed against the runtime shape (`witnessedContainer`,
  // per step 3 of the add-a-migration recipe): the
  // `profile.settings.engine.katago` container exists from the original
  // settings seed, so a typo'd path fails loudly here rather than
  // no-oping and stamping the version. The blob-side resolution keeps the
  // sibling bodies' non-null-object tolerance: a partial / legacy blob
  // whose container is absent no-ops.
  //
  // Idempotent: a pre-existing numeric `calibrationVisits` is preserved
  // unchanged (a hand-edited or forward-compat blob keeps its value);
  // only a missing / wrong-typed leaf is backfilled to the default.
  (blob: any) => {
    const out = structuredClone(blob);
    const katago = witnessedContainer(out, 'profile.settings.engine.katago');
    if (katago) {
      const k = katago as { calibrationVisits?: unknown };
      if (typeof k.calibrationVisits !== 'number') {
        k.calibrationVisits = 1000;
      }
    }
    return out;
  },
  // 61 → 62: reshape `boards[*].analysisRange` (single per-board slot,
  // `[startPly, endPly]`) into `boards[*].analysisRanges` (keyed per
  // branch-stem `BranchRangeKey` — `composables/analysis/branch-range-
  // key.ts`). Design proposal §1 Candidate C; commissioner adjudication
  // (ledger rows 112/119) also overrules the design's proposed 32-entry
  // LRU eviction — the new map is deliberately UNCAPPED (see the field's
  // doc comment on `BoardState.analysisRanges` in `types/game.ts`).
  //
  // Carry-over, not drop (commissioner-adjudicated, same rows: a real
  // user-visible behavior difference — "my range survives the upgrade"
  // vs "my range resets once" — decided in favor of survives). A
  // pre-existing `analysisRange` is converted into a single entry under
  // the branch key computed from the board's CURRENT active-variation
  // path at migration time — the only key computable from a frozen
  // blob; a board visited on a *different* branch after this migration
  // runs seeds its own fresh default the normal way
  // (`useAnalysisTimeline`'s reseed-on-key-change path), same as any
  // other never-before-visited branch.
  //
  // The active-path walk (root → leaf via `activeChildIndex`) and the
  // branch-key derivation are INLINED here rather than imported from
  // `getActiveVariationPath` / `deriveBranchRangeKey` — deliberately, so
  // this migration body stays self-contained and frozen (append-only
  // invariant) independent of those modules' future evolution. The
  // algorithm mirrors both exactly: walk from `rootNodeId`, following
  // `children[activeChildIndex]` until a childless node; a node
  // contributes `${nodeId}:${chosenChildId}` to the key iff it has more
  // than one child.
  //
  // Idempotent: a board that already carries `analysisRanges` (re-run,
  // or a forward-compat blob) is left untouched. A board with neither
  // field, or a malformed `analysisRange` (not a 2-tuple), is a no-op —
  // no reason to synthesize a range nothing asked for. `boards`
  // absent/non-array is a no-op (very-legacy or partial blob).
  (blob: any) => {
    const out = structuredClone(blob);
    if (Array.isArray(out.boards)) {
      for (const board of out.boards) {
        if (!board || typeof board !== 'object') continue;
        if (board.analysisRanges !== undefined) continue;
        const legacyRange = board.analysisRange;
        if (!Array.isArray(legacyRange) || legacyRange.length !== 2) continue;

        const nodes = board.nodes && typeof board.nodes === 'object' ? board.nodes : {};
        const path: string[] = [];
        let cur = board.rootNodeId;
        const seen = new Set<string>();
        while (typeof cur === 'string' && nodes[cur] && !seen.has(cur)) {
          seen.add(cur);
          path.push(cur);
          const node = nodes[cur];
          const children = Array.isArray(node.children) ? node.children : [];
          if (children.length === 0) break;
          const idx = typeof node.activeChildIndex === 'number' ? node.activeChildIndex : 0;
          cur = children[idx] ?? children[0];
        }

        const legs: string[] = [];
        for (let i = 0; i < path.length - 1; i++) {
          const node = nodes[path[i]];
          if (node && Array.isArray(node.children) && node.children.length > 1) {
            legs.push(`${path[i]}:${path[i + 1]}`);
          }
        }
        const branchKey = legs.join('|');

        board.analysisRanges = { [branchKey]: legacyRange };
        delete board.analysisRange;
      }
    }
    return out;
  },
  // 62 → 63: backfill `profile.settings.appearance.highContrastText`
  // (boolean, default false) — the opt-in text/glyph-contrast override
  // for the `cluster` theme (ADR-0019 audit §S4 corrective; see the
  // field's doc comment on `AppSettings.appearance.highContrastText` in
  // `schema.ts` for the full rationale). A persisted blob predating this
  // field would otherwise carry no value and rely on
  // `updateFromRemote`'s deepMerge to surface the default; backfilling
  // explicitly keeps the persisted shape honest (the composition test
  // pins it) rather than leaning on the merge. Default `false` also
  // preserves the OFF-by-default / byte-identical-to-today contract for
  // every pre-existing workspace blob, the same guarantee a fresh
  // install gets from `defaults.ts`.
  //
  // Container witnessed against the runtime shape (`witnessedContainer`,
  // per step 3 of the add-a-migration recipe): `profile.settings.
  // appearance` is present from v1, so a typo'd path fails loudly here
  // rather than no-oping and stamping the version. The blob-side
  // resolution keeps the sibling bodies' non-null-object tolerance: a
  // partial / legacy blob whose container is absent no-ops.
  //
  // Idempotent: a pre-existing boolean `highContrastText` is preserved
  // unchanged (a hand-edited or forward-compat blob keeps its value);
  // only a missing / wrong-typed leaf is backfilled to the default.
  (blob: any) => {
    const out = structuredClone(blob);
    const appearance = witnessedContainer(out, 'profile.settings.appearance');
    if (appearance) {
      const ap = appearance as { highContrastText?: unknown };
      if (typeof ap.highContrastText !== 'boolean') {
        ap.highContrastText = false;
      }
    }
    return out;
  },
  // 63 → 64: backfill `session.ui.deltaViewMode` ('shared' | 'black' |
  // 'white', default 'shared') — the delta-analysis panel's three-mode
  // view cycle (ledger row 418; see the field's doc comment on
  // `UISession.deltaViewMode` in `schema.ts`, and
  // `composables/analysis/useDeltaViewMode.ts` for the full rationale).
  // A persisted blob predating this field would otherwise carry no
  // value; `defaultSessionUI` already seeds fresh installs, and the
  // panel's own read site falls back to `?? 'shared'`, so this backfill
  // is belt-and-suspenders (matches the `qeuboToolbarView` / 5 → 6
  // precedent in `archived-migrations.ts`) rather than load-bearing —
  // it keeps the persisted shape honest instead of leaning on the
  // read-site fallback. 'shared' is the only sensible default: it is
  // the view every pre-existing workspace already had (the feature
  // introduces two ADDITIONAL views, not a replacement one), so this
  // migration is a pure additive seed with no behavior change.
  //
  // Container witnessed against the runtime shape: `session.ui` is
  // present from v1, so a typo'd path fails loudly here rather than
  // no-oping and stamping the version.
  //
  // Idempotent: a pre-existing valid mode value is preserved unchanged
  // (a hand-edited or forward-compat blob keeps its value); only a
  // missing / malformed value is backfilled to 'shared'.
  (blob: any) => {
    const out = structuredClone(blob);
    const ui = witnessedContainer(out, 'session.ui');
    if (ui) {
      const u = ui as { deltaViewMode?: unknown };
      if (u.deltaViewMode !== 'shared' && u.deltaViewMode !== 'black' && u.deltaViewMode !== 'white') {
        u.deltaViewMode = 'shared';
      }
    }
    return out;
  },
  // 64 → 65: clear `session.ui.forestNav.selection` for every board
  // (browse-leak-fix, ledger rows 417/423). `NavSelection`'s two
  // variants both changed brand/semantics on this pass:
  //   - `{ kind: 'root', rootCardId }` — was the raw internal card PK
  //     (`CardId`, a number); now `CardPublicId` (a UUID string). A
  //     persisted numeric value is simply the wrong shape.
  //   - `{ kind: 'game', gameSourceId }` — was the raw internal
  //     game_source PK (`GameSourceId`); now `GameDisplayOrdinal`, the
  //     per-user display ordinal. Still a `number`, so a stale
  //     persisted value would NOT fail loudly at the type level — it
  //     would silently select whichever game/root happens to carry
  //     that number under the NEW per-user-ordinal numbering, which
  //     is almost certainly not what the user last had selected. Per
  //     ADR-0002, a silent wrong-selection is worse than a cleared
  //     one, so both variants are cleared uniformly rather than only
  //     the type-incompatible one.
  //
  // This mirrors the reset-a-stale-slot posture `useCardTreeData::
  // reset`'s own doc comment describes for the sibling case (a
  // forest reload whose card set no longer matches the persisted
  // manual-expand keys) — the safe response to a meaning change is
  // to drop the now-untrustworthy persisted value, not attempt to
  // reinterpret it.
  //
  // Container witnessed against the runtime shape: `session.ui.
  // forestNav` is present from schema-version 21, so a typo'd path
  // fails loudly here rather than no-oping and stamping the version.
  //
  // Idempotent: a blob with no `forestNav.selection` entries, or a
  // `forestNav.selection` that's already `{}`, is a no-op.
  (blob: any) => {
    const out = structuredClone(blob);
    const forestNav = witnessedContainer(out, 'session.ui.forestNav');
    if (forestNav) {
      (forestNav as { selection?: unknown }).selection = {};
    }
    return out;
  },
  // 65 → 66: resizer-rearch — strip the two pre-rearch split-workspace
  // resizer homes. The current-model fields this rearch settled on
  // (`session.ui.treePanelWidthPx`, `session.ui.treeControlRegionWidthPx`
  // — nested-splitter amendment, ledger rows 391/414; see schema.ts)
  // are both purely additive/optional and never shipped under a prior
  // name, so this migration only needs to strip, never rename. Strips:
  //
  //   - `session.ui.boardSquareMaxWidthPx` — the pre-rearch board-
  //     width cap the resizer drag used to write (ADR-0019 audit
  //     `.claude/dispatch-reports/adr19-audit.md` S2: two writers for
  //     one conceptual fact, a discontinuous drag-start clobber, and
  //     — because it has no reliable visible effect past the board's
  //     own aspect-ratio saturation point — the persisted slot with
  //     no visible effect on reload).
  //   - `session.ui.controlPanelWidth` — a dead, never-read zombie
  //     field (ADR-0019 audit S9: "a control wired to nothing";
  //     `grep -rn "controlPanelWidth\b" src/` before this migration
  //     returned exactly the schema declaration and the default).
  //     Removed in the same migration as the board-width cap so
  //     neither pre-rearch field survives into a freshly-migrated
  //     blob, which would otherwise recreate the exact "one fact, two
  //     homes" defect class (Rule 3 / C1) this rearch exists to close.
  //
  // No value is carried forward to either current-model field.
  // `boardSquareMaxWidthPx` (a board-width cap) has no principled
  // conversion to either `treePanelWidthPx` or
  // `treeControlRegionWidthPx` without live viewport geometry — the
  // row's actual pixel width, the tree panel's current visibility,
  // the board's current height — none of which a migration body (a
  // pure function over the persisted blob, no DOM) has access to.
  // Backfilling a guessed value would be exactly the silent-narrowing
  // this codebase's ADR-0002 posture forbids; leaving both new fields
  // `undefined` (their documented default: no drag yet, natural
  // layout) is the honest choice — the user re-drags once, same as
  // any migration that resets a runtime/session-shaped preference
  // rather than fabricating a translation for it.
  //
  // Idempotent: deleting an already-absent key is a no-op.
  //
  // Container access goes through `witnessedContainer` (per step 3 of
  // the add-a-migration recipe): `session.ui` is witnessed against the
  // runtime shape, so a typo'd path fails loudly here rather than
  // no-oping and stamping the version. The blob-side resolution keeps
  // the sibling bodies' non-null-object tolerance: a partial / legacy
  // blob whose container is absent no-ops.
  (blob: any) => {
    const out = structuredClone(blob);
    const ui = witnessedContainer(out, 'session.ui');
    if (ui) {
      const u = ui as { boardSquareMaxWidthPx?: unknown; controlPanelWidth?: unknown };
      delete u.boardSquareMaxWidthPx;
      delete u.controlPanelWidth;
    }
    return out;
  },
  // 66 → 67: backfill `session.ui.cardsContextGameSourceOrdinals = []`
  // (macro-public-id-tokens, ledger row 456 — restoring the Cards-tab
  // `${gameSourceId}` macro after browse-leak-fix broke it). New
  // field, additive: a persisted blob predating it simply lacks the
  // key. `defaultSessionUI` already seeds `[]` for fresh installs;
  // this backfill keeps the persisted shape honest for existing
  // workspaces rather than leaning on `updateFromRemote`'s deepMerge
  // to paper over the missing key (matches the `deltaViewMode` /
  // 63 → 64 and `highContrastText` precedents' belt-and-suspenders
  // posture — see the archived body's comment).
  //
  // Container witnessed against the runtime shape: `session.ui` is
  // present from v1, so a typo'd path fails loudly here rather than
  // no-oping and stamping the version.
  //
  // Idempotent: a pre-existing array value (of any length, including
  // empty) is preserved unchanged; only a missing / wrong-typed leaf
  // is backfilled to `[]`.
  (blob: any) => {
    const out = structuredClone(blob);
    const ui = witnessedContainer(out, 'session.ui');
    if (ui) {
      const u = ui as { cardsContextGameSourceOrdinals?: unknown };
      if (!Array.isArray(u.cardsContextGameSourceOrdinals)) {
        u.cardsContextGameSourceOrdinals = [];
      }
    }
    return out;
  },
  // 67 → 68: insert the `interval-summary` panel id (wiki Wanted feature
  // #6, `PANEL_ID.intervalSummary`) at the front of the persisted 'basic'
  // analysisTab's `panelIds`, so the on-by-default placement in
  // `defaults.ts` also reaches users who already have a persisted
  // `analysisTabs` array from migration 54 → 55 (a fresh-install default
  // change alone does not reach an existing blob — the same reason 55 → 56
  // through 61 stayed additive per-leaf backfills rather than re-defaulting
  // whole containers).
  //
  // Scoped to the tab literally id'd 'basic' — a user who renamed or
  // deleted that tab in the Phase-3 Settings editor keeps their layout
  // untouched; this migration only ever adds a panel id, never removes or
  // reorders the others in that tab.
  //
  // Idempotent: a 'basic' tab whose panelIds already contains
  // 'interval-summary' is left unchanged (guards a blob that was already
  // migrated, or one a forward-compat client already wrote the id onto).
  (blob: any) => {
    const out = structuredClone(blob);
    const settings = out.profile?.settings;
    if (settings && typeof settings === 'object' && Array.isArray(settings.analysisTabs)) {
      for (const tab of settings.analysisTabs) {
        if (!tab || typeof tab !== 'object' || tab.id !== 'basic') continue;
        if (!Array.isArray(tab.panelIds)) continue;
        if (!tab.panelIds.includes('interval-summary')) {
          tab.panelIds = ['interval-summary', ...tab.panelIds];
        }
      }
    }
    return out;
  },
  // 68 → 69: backfill `session.ui.moveDeltaAnnotation` (string enum
  // 'off' | 'deltaVisits' | 'perPlayer', default 'off') — the new
  // board-overlay toggle for the just-played move's delta + visit-count
  // annotation (wiki Wanted #7 / #7.1; see the field's doc comment on
  // `UISession` in `schema.ts` and `composables/board/useMoveDeltaAnnotation.ts`
  // for the derivation). The leaf is read by `BoardWidget` (gates whether
  // `BoardDeltaAnnotation` mounts) and by `RegistryEditor`'s `PATH_ENUMS`
  // table (renders the three-way dropdown); a persisted blob predating
  // this field would otherwise carry no value and rely on
  // `updateFromRemote`'s deepMerge to surface the default. Backfilling
  // explicitly keeps the persisted shape honest (the composition test
  // pins it) rather than leaning on the merge.
  //
  // Container witnessed against the runtime shape (`witnessedContainer`,
  // per step 3 of the add-a-migration recipe): `session.ui` exists from
  // the framework's introduction, so a typo'd path fails loudly here
  // rather than no-oping and stamping the version. The blob-side
  // resolution keeps the sibling bodies' non-null-object tolerance: a
  // partial / legacy blob whose container is absent no-ops.
  //
  // Idempotent: a pre-existing valid `moveDeltaAnnotation` is preserved
  // unchanged (a hand-edited or forward-compat blob keeps its value);
  // only a missing / wrong-typed / out-of-enum leaf is backfilled to the
  // default.
  (blob: any) => {
    const out = structuredClone(blob);
    const ui = witnessedContainer(out, 'session.ui');
    if (ui) {
      const u = ui as { moveDeltaAnnotation?: unknown };
      const valid = ['off', 'deltaVisits', 'perPlayer'];
      if (typeof u.moveDeltaAnnotation !== 'string' || !valid.includes(u.moveDeltaAnnotation)) {
        u.moveDeltaAnnotation = 'off';
      }
    }
    return out;
  },
  // 69 → 70: backfill `profile.settings.onboarding.completed = true`
  // (ledger slug swz-setup-wizard) — the first-run setup wizard's
  // "has this profile already been onboarded" flag. A blob reaching
  // this migration necessarily existed before the wizard shipped, so
  // it is by definition not a fresh profile; backfilling `true` here
  // is what keeps an existing user from seeing the wizard pop up
  // unbidden on their next load. A genuinely fresh profile never
  // walks this migration — `defaultAppSettings()` seeds
  // `onboarding.completed: false` directly (see `defaults.ts`), which
  // is the wizard's actual trigger condition (`useSetupWizard.ts`).
  //
  // Container witnessed against the runtime shape: `profile.settings`
  // exists from v1, so a typo'd path fails loudly here rather than
  // no-oping and stamping the version.
  //
  // Idempotent: a pre-existing boolean `completed` value (true or
  // false) is preserved unchanged; only a missing / wrong-typed leaf
  // is backfilled to `true`.
  (blob: any) => {
    const out = structuredClone(blob);
    const settings = witnessedContainer(out, 'profile.settings');
    if (settings) {
      const s = settings as { onboarding?: unknown };
      const existing = s.onboarding && typeof s.onboarding === 'object'
        ? (s.onboarding as { completed?: unknown })
        : undefined;
      if (!existing || typeof existing.completed !== 'boolean') {
        s.onboarding = { completed: true };
      }
    }
    return out;
  },
  // 70 → 71: median-summary symbol (ledger rows 1204/1213/1229,
  // commissioner-defined) — two concerns under the discipline "add the
  // new capability, repoint only what nobody has customised away."
  //
  //  (a) Seed expansion: add the `median_summary` symbol
  //      (`float(median(x))`) to `analysis_env.symbols` only when
  //      absent — same add-if-absent shape as the 6 → 7 archived
  //      body's `mean_summary` seed-expansion precedent
  //      (`archived-migrations.ts`'s `NEW_SYMBOLS` table). `median` is
  //      curated stdlib on both sides of the bit-equivalence contract
  //      (see the doc comment above `defaults.ts`'s summary-functions
  //      block; verified against `engine/analysis-config-curation.ts`'s
  //      curated-name list), so the body is a direct `min_summary` /
  //      `mean_summary` sibling, not a bespoke formula. Add-if-absent is
  //      BY KEY, never by inferred intent (commissioner clarification,
  //      ledger row 1235): a profile that already carries a
  //      `median_summary` key — even a hand-authored one with a
  //      different body — keeps that body verbatim; a hand-written
  //      median under any OTHER key (e.g. `my_median`) simply coexists
  //      with the newly-seeded `median_summary` default, untouched and
  //      unmerged.
  //
  //  (b) Conditional repoint: the `quality` palette's `summary_fn`
  //      moves from `min_summary` to `median_summary` ONLY when it
  //      still reads exactly `min_summary` — a user who customised
  //      that palette's summary function keeps their choice untouched.
  //      Same by-id-lookup-then-conditional-field shape as the 6 → 7
  //      archived body's broken-seed detection
  //      (`archived-migrations.ts`'s `defaultPalette.summary_fn ===
  //      'min_summary'` check), scoped here to the `quality` id instead
  //      of `default`.
  //
  //  `activePaletteId` is deliberately NOT touched here: existing users
  //  keep whatever palette they're on. The default-for-fresh-profiles
  //  change (`quality` → `score`) lives only in `defaults.ts` and reaches
  //  new profiles through `defaultAppSettings()`, per the "wizard binds
  //  this cell for fresh profiles only" ratified design.
  //
  // Container witnessed against the runtime shape:
  // `profile.settings.engine.katago.analysis_env` exists from the
  // framework's introduction, so a typo'd path fails loudly here rather
  // than no-oping and stamping the version.
  //
  // Idempotent: a pre-existing `median_summary` symbol is preserved
  // unchanged; a `quality` palette whose `summary_fn` is anything other
  // than the exact string `min_summary` (including an already-repointed
  // `median_summary`, or a user's own customisation such as
  // `mean_summary`) is left untouched.
  (blob: any) => {
    const out = structuredClone(blob);
    const ae = witnessedContainer(out, 'profile.settings.engine.katago.analysis_env');
    if (ae) {
      const a = ae as { symbols?: unknown; palettes?: unknown };

      // (a) Seed expansion — add only if absent.
      if (a.symbols && typeof a.symbols === 'object') {
        const symbols = a.symbols as Record<string, unknown>;
        if (symbols.median_summary === undefined) {
          symbols.median_summary = 'float(median(x))';
        }
      }

      // (b) Conditional repoint of the `quality` palette's `summary_fn`.
      if (Array.isArray(a.palettes)) {
        const qualityPalette = a.palettes.find(
          (p: any) => p && typeof p === 'object' && p.id === 'quality',
        );
        if (qualityPalette && qualityPalette.summary_fn === 'min_summary') {
          qualityPalette.summary_fn = 'median_summary';
        }
      }
    }
    return out;
  },
  // 71 → 72: root-delta score loss (ledger rows 1380/1381/1383/1378,
  // commissioner-defined) — the same two-concern shape as 70 → 71
  // immediately above: "add the new capability, repoint only what
  // nobody has customised away."
  //
  //  (a) Seed expansion: add the `scoreLead_root_loss` symbol
  //      (`store/defaults.ts`'s derivation comment on the symbol has
  //      the full perspective derivation) to `analysis_env.symbols`
  //      only when absent — same add-if-absent-BY-KEY shape as
  //      70 → 71's `median_summary` seed (commissioner clarification,
  //      ledger row 1235, applies identically here): a profile that
  //      already carries a `scoreLead_root_loss` key — even a
  //      hand-authored one with a different body — keeps that body
  //      verbatim.
  //
  //  (b) Conditional repoint: the `score` palette's `delta_fn` moves
  //      from `scoreLead_loss_topvsuser` to `scoreLead_root_loss`
  //      ONLY when it still reads exactly `scoreLead_loss_topvsuser`
  //      — a user who repointed that palette's `delta_fn` elsewhere
  //      (via PaletteEditor) keeps their choice untouched. Same
  //      by-id-lookup-then-conditional-field shape as 70 → 71's
  //      `quality`/`summary_fn` repoint, scoped here to the `score`
  //      id and the `delta_fn` field.
  //
  //  `delta_ordering` is deliberately NOT touched: `scoreLead_root_loss`
  //  is a higher-is-worse loss form exactly like the symbol it
  //  replaces (see the derivation comment), so the `score` palette's
  //  existing `delta_ordering: 'higher_is_worse'` stays correct
  //  as-is — no migration action needed for that field.
  //
  // Container witnessed against the runtime shape:
  // `profile.settings.engine.katago.analysis_env` exists from the
  // framework's introduction, so a typo'd path fails loudly here rather
  // than no-oping and stamping the version.
  //
  // Idempotent: a pre-existing `scoreLead_root_loss` symbol is
  // preserved unchanged; a `score` palette whose `delta_fn` is
  // anything other than the exact string `scoreLead_loss_topvsuser`
  // (including an already-repointed `scoreLead_root_loss`, or a
  // user's own customisation) is left untouched.
  (blob: any) => {
    const out = structuredClone(blob);
    const ae = witnessedContainer(out, 'profile.settings.engine.katago.analysis_env');
    if (ae) {
      const a = ae as { symbols?: unknown; palettes?: unknown };

      // (a) Seed expansion — add only if absent.
      if (a.symbols && typeof a.symbols === 'object') {
        const symbols = a.symbols as Record<string, unknown>;
        if (symbols.scoreLead_root_loss === undefined) {
          symbols.scoreLead_root_loss =
            'player_sign(x[0]) * (x[1]["rootInfo"]["scoreLead"] - x[0]["rootInfo"]["scoreLead"])';
        }
      }

      // (b) Conditional repoint of the `score` palette's `delta_fn`.
      if (Array.isArray(a.palettes)) {
        const scorePalette = a.palettes.find(
          (p: any) => p && typeof p === 'object' && p.id === 'score',
        );
        if (scorePalette && scorePalette.delta_fn === 'scoreLead_loss_topvsuser') {
          scorePalette.delta_fn = 'scoreLead_root_loss';
        }
      }
    }
    return out;
  },
  // 72 → 73: backfill `session.ui.settingsTabsOrientation` (string enum
  // 'horizontal' | 'vertical', default 'horizontal') — ledger rows
  // 1505/1509/1515/1516. The Settings sub-tab strip's vertical
  // right-rail (TabWidget.vue orientation="vertical") was first
  // shipped hardcoded on; the commissioner's ruling keeps it as a
  // quiet opt-in instead, defaulting existing and fresh users alike
  // back to the horizontal strip until they flip the Session (UI)
  // pane's "Settings tabs layout" select. Same shape as the 68 → 69
  // archived body's `moveDeltaAnnotation` backfill (`session.ui`
  // string-enum leaf, default on absence or bad type) — see that
  // migration's comment for the identical rationale ("a persisted
  // blob predating this field would otherwise carry no value and
  // rely on `updateFromRemote`'s deepMerge to surface the default;
  // backfilling explicitly keeps the persisted shape honest").
  //
  // Container witnessed against the runtime shape: `session.ui`
  // exists from the framework's introduction, so a typo'd path fails
  // loudly here rather than no-oping and stamping the version.
  //
  // Idempotent: a pre-existing valid `settingsTabsOrientation` is
  // preserved unchanged; only a missing / wrong-typed / out-of-enum
  // leaf is backfilled to `'horizontal'`.
  (blob: any) => {
    const out = structuredClone(blob);
    const ui = witnessedContainer(out, 'session.ui');
    if (ui) {
      const u = ui as { settingsTabsOrientation?: unknown };
      const valid = ['horizontal', 'vertical'];
      if (typeof u.settingsTabsOrientation !== 'string' || !valid.includes(u.settingsTabsOrientation)) {
        u.settingsTabsOrientation = 'horizontal';
      }
    }
    return out;
  },
  // 73 → 74: strip the dead PV-fade knob (wiki2-pv-fade-knob). CSS
  // transitions were banned and purged from `frontend/src`, which left
  // `display.pv-fade-ms` — a `KnobDecl` registered under
  // `profile.settings.knobs` targeting `session.ui.pvAnimation.fadeDurationMs`
  // — controlling only inert JS-scheduling padding with no observable
  // effect (see `use-pv-animation.ts`'s file header for the full
  // account). Both the knob's registered decl and the field it wrote
  // are removed from the persisted blob:
  //
  //   (a) `profile.settings.knobs['display.pv-fade-ms']` — the
  //       registered decl. Without this strip, a pre-existing blob's
  //       decl would survive `updateFromRemote`'s deepMerge as a stray
  //       runtime key (defaults.ts no longer seeds it), and keep
  //       getting re-persisted forever — the same "half-defeating the
  //       move" failure the 57 → 58 archived body's `knownTags` strip
  //       named for a different field.
  //
  //   (b) `session.ui.pvAnimation.fadeDurationMs` — the persisted
  //       value the knob used to write. `defaults.ts`'s `pvAnimation`
  //       default object no longer carries this leaf either, so
  //       leaving it in old blobs would be a stray key the runtime
  //       type (`PvAnimationSettings`, now without `fadeDurationMs`)
  //       doesn't describe.
  //
  // No value is carried forward from either field — there is nothing
  // downstream to migrate a fadeDurationMs number INTO now that the
  // knob and the field are both gone; we just delete the dead keys.
  //
  // Idempotent: `delete` is a no-op when a key is already absent.
  //
  // Container access goes through `witnessedContainer`: both
  // `profile.settings.knobs` and `session.ui.pvAnimation` exist from
  // well before this migration (the former seeded at the framework's
  // knob-registry introduction, the latter backfilled by the archived
  // 9 → 10 body), so a typo'd path fails loudly here rather than
  // no-oping and stamping the version.
  (blob: any) => {
    const out = structuredClone(blob);
    const knobs = witnessedContainer(out, 'profile.settings.knobs');
    if (knobs) {
      delete (knobs as Record<string, unknown>)['display.pv-fade-ms'];
    }
    const pvAnimation = witnessedContainer(out, 'session.ui.pvAnimation');
    if (pvAnimation) {
      delete (pvAnimation as { fadeDurationMs?: unknown }).fadeDurationMs;
    }
    return out;
  },
  // 74 → 75: backfill `session.ui.showGhostStone` (boolean, default
  // true) — the new toggle for the ghost-stone hover preview
  // (wiki2-ghost-stone). The leaf is read by `BoardWidget` (threaded
  // into `BoardDisplay`'s `ghost-stone-enabled` prop) and seeded in
  // `defaults.ts`; a persisted blob predating this field would
  // otherwise carry no value and rely on `updateFromRemote`'s
  // deepMerge to surface the default. Backfilling explicitly keeps
  // the persisted shape honest (the composition test pins it) rather
  // than leaning on the merge. Exposed only through the Session (UI)
  // `RegistryEditor` — see the field's doc comment on `UISession` in
  // `schema.ts` for why this toggle has no dedicated StatusBar button.
  //
  // Container witnessed against the runtime shape (`witnessedContainer`,
  // per step 3 of the add-a-migration recipe): `session.ui` exists
  // from the original UISession seed (v1), so a typo'd path fails
  // loudly here rather than no-oping and stamping the version. The
  // blob-side resolution keeps the sibling bodies' non-null-object
  // tolerance: a partial / legacy blob whose container is absent
  // no-ops.
  //
  // Idempotent: a pre-existing boolean `showGhostStone` is preserved
  // unchanged (a hand-edited or forward-compat blob keeps its value);
  // only a missing / wrong-typed leaf is backfilled to the default.
  (blob: any) => {
    const out = structuredClone(blob);
    const ui = witnessedContainer(out, 'session.ui');
    if (ui) {
      const u = ui as { showGhostStone?: unknown };
      if (typeof u.showGhostStone !== 'boolean') {
        u.showGhostStone = true;
      }
    }
    return out;
  },
  // 75 → 76: LYT corner presence-menu state migration (W2,
  // `.claude/dispatch-reports/lyt-vue-realization-roadmap.md` §5 +
  // ledger row 1743). Introduces `session.ui.lytPresence` (per-widget-id
  // boolean map) and `session.ui.railStyle` ('slot' | 'popover'),
  // superseding three of the five pre-LYT-rework `*Expanded` toggles:
  //
  //   - `sidebarExpanded`  -> `lytPresence.boardRail`   (value carried
  //     forward when boolean; the boardRail LYT leaf's own registration
  //     default, `false`, otherwise — see schema.ts's own doc comment).
  //   - `controlsExpanded` -> `lytPresence.controlPanel` (same carry-
  //     forward rule; registration default `true`).
  //   - `boardExpanded` retires outright, no successor — the board
  //     composite is architecturally always-mounted (roadmap §5); no
  //     value is carried forward anywhere, matching the 65 → 66 archived
  //     body's own "strip with no successor" precedent for a dead field.
  //   - `lytPresence.previewBoard` is a genuinely NEW target (no
  //     pre-LYT-rework predecessor) — backfilled straight to its own
  //     registration default, `false`.
  //   - `railStyle` is likewise new — backfilled to `'slot'` (roadmap §7
  //     ruling 2's own default; the user flips it explicitly).
  //
  // `sidebarExpanded` / `controlsExpanded` / `boardExpanded` are then
  // deleted — the runtime `UISession` type (schema.ts) no longer
  // describes them, so leaving any of the three in a migrated blob
  // would be a stray key.
  //
  // DELIBERATELY NOT migrated: `treeExpanded` (untouched, still a real
  // schema field — see schema.ts's own doc comment on why: blind-
  // review-mode's unrelated, load-bearing reuse of that field name,
  // outside W2's scope to touch) and `systemLogExpanded` (W4's overlay-
  // stratum ruling owns that field's eventual home, per the roadmap's
  // own commission text — untouched here).
  //
  // Container access goes through `witnessedContainer` (step 3 of the
  // add-a-migration recipe): `session.ui` is witnessed against the
  // runtime shape, so a typo'd path fails loudly here rather than
  // no-oping and stamping the version. The blob-side resolution keeps
  // the sibling bodies' non-null-object tolerance: a partial / legacy
  // blob whose container is absent no-ops (both new fields stay
  // unset — `updateFromRemote`'s deepMerge against `defaultSessionUI`
  // supplies them on the next hydrate, same fallback every other
  // additive field in this file relies on).
  //
  // Idempotent: re-running against an already-migrated blob (no
  // `sidebarExpanded`/`controlsExpanded`/`boardExpanded` keys present,
  // `lytPresence`/`railStyle` already set) leaves both new fields
  // untouched — the boolean/string-typed guards below only backfill a
  // MISSING or wrong-typed leaf, never overwrite a valid one.
  (blob: any) => {
    const out = structuredClone(blob);
    const ui = witnessedContainer(out, 'session.ui');
    if (ui) {
      const u = ui as {
        sidebarExpanded?: unknown;
        controlsExpanded?: unknown;
        boardExpanded?: unknown;
        lytPresence?: unknown;
        railStyle?: unknown;
      };
      const presence: Record<string, boolean> =
        typeof u.lytPresence === 'object' && u.lytPresence !== null
          ? { ...(u.lytPresence as Record<string, unknown>) } as Record<string, boolean>
          : {};
      if (typeof presence.boardRail !== 'boolean') {
        presence.boardRail = typeof u.sidebarExpanded === 'boolean' ? u.sidebarExpanded : false;
      }
      if (typeof presence.controlPanel !== 'boolean') {
        presence.controlPanel = typeof u.controlsExpanded === 'boolean' ? u.controlsExpanded : true;
      }
      if (typeof presence.previewBoard !== 'boolean') {
        presence.previewBoard = false;
      }
      u.lytPresence = presence;
      if (u.railStyle !== 'slot' && u.railStyle !== 'popover') {
        u.railStyle = 'slot';
      }
      delete u.sidebarExpanded;
      delete u.controlsExpanded;
      delete u.boardExpanded;
    }
    return out;
  },
  // 76 → 77: compensating fix for a bug the 75 → 76 body (now archived,
  // see archived-migrations.ts) shipped with (LYT presence arc P2b,
  // `.claude/dispatch-reports/lyt-p2b-presence-realization.md` — "the
  // schema decision, and why"). Per this file's own header ("bugs in
  // a shipped migration are addressed by adding a NEW migration later
  // that compensates"), NOT by editing the frozen 75 → 76 body.
  //
  // THE BUG: 75 → 76's own `presence.controlPanel = typeof
  // u.controlsExpanded === 'boolean' ? u.controlsExpanded : true` wrote a
  // LITERAL `true` for every blob whose legacy `controlsExpanded` was
  // absent/non-boolean — indistinguishable, from that point forward, from
  // a genuine user choice (`session.ui.lytPresence`'s own schema.ts doc:
  // "a key's ABSENCE is not a distinct state... every reader falls back
  // to that widget's own default" — but `controlPanel` was never left
  // absent post-76, so that fallback path was dead for every migrated
  // blob). This only mattered once the control panel's own compiled
  // default became SCREEN-CLASS-DEPENDENT (P2a: portrait's own
  // `presenceDefaultVisible` flipped to `false` — the whole reason
  // repetition-first portrait needs the panel absent by default) — every
  // already-migrated blob's explicit `true` permanently shadows that
  // class-aware default, on EVERY screen class, regardless of the user
  // ever having expressed a preference.
  //
  // THE COMPENSATION, disclosed and bounded (per this arc's own "the
  // migration must not fabricate a user-chose state from an old
  // default" instruction): `presence.controlPanel === false` is an
  // UNAMBIGUOUS real signal — no migration or default path ever writes
  // `false` here except a genuine legacy `controlsExpanded === false`
  // (itself carried forward from a real pre-LYT-rework toggle) or an
  // explicit post-76 presence-menu uncheck — so a `false` value is left
  // completely untouched, sovereign as always. `presence.controlPanel
  // === true`, by contrast, is IRRECOVERABLY AMBIGUOUS (see "THE BUG"
  // above — it is written identically whether the user actively wanted
  // it or never touched the setting at all); this migration cannot
  // recover which case a given blob is, so it does not try — it DELETES
  // the key when true, restoring the "never chose" absent-key state, and
  // accepts the small, disclosed cost that a genuine minority who had
  // explicitly re-toggled the panel back ON now needs one more toggle in
  // portrait to get it in-grid again (a mild regression for that
  // minority, in exchange for the class-aware default reaching the
  // overwhelming common case — the many users who never touched this
  // control at all). `A_setup` needs no parallel treatment: it was never
  // seeded by ANY migration or `defaults.ts` version (its own always-on
  // App.vue-level force-override — M2 stage boot-restoration, `.claude/
  // dispatch-reports/lyt-boot-restoration.md` — lived entirely OUTSIDE
  // `session.ui.lytPresence`), so no persisted blob anywhere carries a
  // fabricated `A_setup` key to compensate for.
  //
  // Idempotent: re-running finds no `true` to delete (either already
  // deleted, or a real `false` untouched either way) and no-ops on a
  // second pass.
  (blob: any) => {
    const out = structuredClone(blob);
    const ui = witnessedContainer(out, 'session.ui');
    if (ui) {
      const u = ui as { lytPresence?: unknown };
      if (typeof u.lytPresence === 'object' && u.lytPresence !== null) {
        const presence = u.lytPresence as Record<string, unknown>;
        if (presence.controlPanel === true) {
          delete presence.controlPanel;
        }
      }
    }
    return out;
  },
  // 77 → 78: allocation-family closing arc, item 1 — card-tree
  // orientation now auto-derives from the tree/card-editor container's
  // aspect ratio (`ForestDirectory.vue`); the panel-header toggle
  // becomes an override of that derived value rather than the sole
  // source of truth. Introduces `session.ui.cardTreeOrientationOverride`
  // ('horizontal' | 'vertical' | null); see the field's doc comment on
  // `UISession` in schema.ts for the auto-vs-override contract.
  //
  // No legacy predecessor to carry forward — the pre-78 orientation
  // toggle was component-local (`ForestDirectory.vue`'s own `ref`, not
  // persisted at all), so every existing blob simply gets the field
  // backfilled to its registration default (`null`, i.e. "auto").
  //
  // Container witnessed against the runtime shape (`witnessedContainer`,
  // step 3 of the add-a-migration recipe): `session.ui` exists from the
  // original UISession seed (v1), so a typo'd path fails loudly here
  // rather than no-oping and stamping the version.
  //
  // Idempotent: a pre-existing valid value ('horizontal' | 'vertical' |
  // null) is preserved unchanged; only a missing / wrong-typed leaf is
  // backfilled to `null`.
  (blob: any) => {
    const out = structuredClone(blob);
    const ui = witnessedContainer(out, 'session.ui');
    if (ui) {
      const u = ui as { cardTreeOrientationOverride?: unknown };
      if (
        u.cardTreeOrientationOverride !== 'horizontal' &&
        u.cardTreeOrientationOverride !== 'vertical' &&
        u.cardTreeOrientationOverride !== null
      ) {
        u.cardTreeOrientationOverride = null;
      }
    }
    return out;
  },

  // 78 → 79: independent stencil-cover configuration and display state.
  // The profile-level fields control proxy computation and its truncation
  // cutoff; the session-level field controls only whether the board paints
  // the returned geometry. Keeping both sides independent is intentional:
  // compute may be enabled while the overlay is hidden, and presentation
  // does not imply that a query has requested cover data.
  //
  // Both containers are witnessed against the live persisted shape. Valid
  // pre-existing values survive unchanged; missing or wrong-typed leaves
  // receive the registration defaults. The defaults/slider range are
  // provisional until the proxy wire contract is introduced.
  (blob: any) => {
    const out = structuredClone(blob);
    const katago = witnessedContainer(out, 'profile.settings.engine.katago');
    if (katago) {
      const k = katago as {
        useStencilCover?: unknown;
        stencilTruncationThreshold?: unknown;
      };
      if (typeof k.useStencilCover !== 'boolean') {
        k.useStencilCover = false;
      }
      if (
        typeof k.stencilTruncationThreshold !== 'number' ||
        !Number.isFinite(k.stencilTruncationThreshold)
      ) {
        k.stencilTruncationThreshold = 0;
      }
    }
    const ownership = witnessedContainer(out, 'session.ui.overlayLayers.ownership');
    if (ownership) {
      const o = ownership as { stencilCover?: unknown };
      if (typeof o.stencilCover !== 'boolean') {
        o.stencilCover = false;
      }
    }
    return out;
  },


  // 79 → 80: persist review-queue identities, not ReviewCard snapshots.
  // Card records are now owned once by the workspace-scoped
  // `state/card-records.ts` map; the queue carries only CardIds and the
  // per-board tree projection carries only those same identities. Translate
  // every historical queue entry at the persistence boundary so metadata has
  // one in-memory authority after hydrate.
  //
  // Numeric entries are already migrated and are preserved, making the
  // transformation idempotent. Object entries must contain a positive safe
  // integer `id`; malformed entries fail rather than producing a plausible
  // but unusable queue identity.
  (blob: any) => {
    const out = structuredClone(blob);
    const reviews = witnessedContainer(out, 'session.reviews');
    if (reviews) {
      for (const [boardId, rawReview] of Object.entries(reviews)) {
        if (typeof rawReview !== 'object' || rawReview === null || Array.isArray(rawReview)) {
          throw new TypeError(`79 → 80: review row for board ${boardId} must be an object.`);
        }
        // The guard above proves a non-null, non-array object; the assertion
        // supplies the string-keyed view needed to validate its queue leaf.
        const review = rawReview as Record<string, unknown>;
        if (review.queue === undefined) continue;
        if (!Array.isArray(review.queue)) {
          throw new TypeError(`79 → 80: review queue for board ${boardId} must be an array.`);
        }
        review.queue = review.queue.map((entry: unknown, index: number) => {
          const id = typeof entry === 'number'
            ? entry
            : typeof entry === 'object' && entry !== null && !Array.isArray(entry)
              // This branch has established a non-null, non-array object;
              // the assertion exposes its unknown-valued id property.
              ? (entry as Record<string, unknown>).id
              : undefined;
          if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) {
            throw new TypeError(
              `79 → 80: review queue entry ${index} for board ${boardId} must carry a positive safe-integer CardId.`,
            );
          }
          return id;
        });
      }
    }
    return out;
  },

  // 80 → 81: review-session persistence distinguishes settled state
  // from runtime-only work. An older LOADING row either had not begun its
  // first attempt (currentIndex < 0) or was interrupted while changing slots;
  // ANALYZING is always interrupted on reload. Neither transient value is
  // allowed to survive this boundary. FINISHED becomes REVIEWED: after a
  // process restart the in-memory visit snapshot is gone, so the prior
  // intermission must be view-only rather than gradeable/free-play state.
  // A persisted pending submission has an unknown outcome and must not be
  // retried implicitly after restart.
  //
  // visitedQueueIndices records prior slot entry. For ordinary rows, every
  // index through currentIndex was entered. REVIEWED means navigation returned
  // to a completed slot; since older rows have no high-water mark, fencing
  // the whole queue is the conservative no-double-submit migration.
  //
  // The container and every discriminator are validated at this boundary;
  // malformed persisted state is refused, not silently coerced.
  (blob: any) => {
    const out = structuredClone(blob);
    const reviews = witnessedContainer(out, 'session.reviews');
    if (reviews) {
      for (const [boardId, rawReview] of Object.entries(reviews)) {
        if (typeof rawReview !== 'object' || rawReview === null || Array.isArray(rawReview)) {
          throw new TypeError(`80 → 81: review row for board ${boardId} must be an object.`);
        }
        const review = rawReview as Record<string, unknown>;
        const queue = review.queue;
        if (!Array.isArray(queue)) {
          throw new TypeError(`80 → 81: review queue for board ${boardId} must be an array.`);
        }
        const currentIndex = typeof review.currentIndex === 'number'
          && Number.isSafeInteger(review.currentIndex)
          ? review.currentIndex
          : -1;
        const priorStatus = review.status;
        if (priorStatus === 'LOADING') {
          review.status = currentIndex < 0 ? 'IDLE' : 'INTERRUPTED';
        } else if (priorStatus === 'ANALYZING') {
          review.status = 'INTERRUPTED';
        } else if (priorStatus === 'FINISHED') {
          review.status = 'REVIEWED';
        } else if (priorStatus === undefined) {
          review.status = 'IDLE';
        } else if (!['IDLE', 'AWAITING_MOVE', 'REVIEWED', 'INTERRUPTED'].includes(String(priorStatus))) {
          throw new TypeError(`80 → 81: unknown review status for board ${boardId}: ${String(priorStatus)}.`);
        }

        const persistence = review.persistence;
        if (persistence === undefined || persistence === null) {
          review.persistence = { kind: 'idle' };
        } else if (typeof persistence === 'object' && !Array.isArray(persistence)) {
          const persisted = persistence as Record<string, unknown>;
          if (persisted.kind === 'pending') {
            review.persistence = {
              kind: 'failed',
              detail: 'The application restarted while the review submission was in flight; its outcome could not be confirmed.',
            };
          } else if (!['idle', 'complete', 'failed'].includes(String(persisted.kind))) {
            throw new TypeError(`80 → 81: unknown review persistence state for board ${boardId}.`);
          }
        } else {
          throw new TypeError(`80 → 81: review persistence for board ${boardId} must be an object.`);
        }

        const visited = new Set<number>();
        if (Array.isArray(review.visitedQueueIndices)) {
          for (const index of review.visitedQueueIndices) {
            if (typeof index !== 'number' || !Number.isSafeInteger(index) || index < 0 || index >= queue.length) {
              throw new TypeError(`80 → 81: invalid visited queue index for board ${boardId}.`);
            }
            visited.add(index);
          }
        } else {
          for (let index = 0; index <= currentIndex && index < queue.length; index += 1) {
            if (index >= 0) visited.add(index);
          }
          if (priorStatus === 'REVIEWED' || priorStatus === 'FINISHED') {
            for (let index = 0; index < queue.length; index += 1) visited.add(index);
          }
        }
        review.visitedQueueIndices = [...visited].sort((a, b) => a - b);
        review.loadFailure = null;
      }
    }
    return out;
  },

  // 81 → 82: add an explicit ownership-map facet selector. Legacy sessions
  // must retain the absolute ownership-map behaviour until the user chooses
  // one of the reactive comparison scopes.
  (blob: any) => {
    const out = structuredClone(blob);
    const ui = witnessedContainer(out, 'session.ui');
    if (ui) {
      // witnessedContainer has established the session.ui object; this structural view exposes only the leaf validated below.
      const u = ui as { ownershipScope?: unknown };
      if (u.ownershipScope !== 'none'
        && u.ownershipScope !== 'last-move'
        && u.ownershipScope !== 'reference') {
        u.ownershipScope = 'none';
      }
    }
    return out;
  },

  // 82 → 83: add Smart ownership scope and its bounded raw-delta cutoff.
  // Existing sessions preserve their prior facet when it remains valid;
  // missing/unknown facets return to the backwards-compatible absolute map.
  // The scalar defaults to five percentage points in normalized ownership
  // (0.1 raw difference), and malformed/out-of-range persisted values are
  // reset to the same value. The knob declaration uses the identical range
  // constant, so its slider and migration share one domain.
  (blob: any) => {
    const out = structuredClone(blob);
    const ui = witnessedContainer(out, 'session.ui');
    if (ui) {
      const u = ui as { ownershipScope?: unknown; ownershipDeltaThreshold?: unknown };
      if (!OWNERSHIP_SCOPES.some(scope => scope === u.ownershipScope)) {
        u.ownershipScope = 'none';
      }
      const [minimum, maximum] = OWNERSHIP_DELTA_THRESHOLD_RANGE;
      if (
        typeof u.ownershipDeltaThreshold !== 'number'
        || !Number.isFinite(u.ownershipDeltaThreshold)
        || u.ownershipDeltaThreshold < minimum
        || u.ownershipDeltaThreshold > maximum
      ) {
        u.ownershipDeltaThreshold = DEFAULT_OWNERSHIP_DELTA_THRESHOLD;
      }
    }
    return out;
  },

  // 83 → 84: add the opt-in Conservative delta direction gate.
  // Existing sessions preserve their historical unrestricted delta rendering.
  // Missing or malformed values backfill to false; valid user choices survive.
  (blob: any) => {
    const out = structuredClone(blob);
    const ui = witnessedContainer(out, 'session.ui');
    if (ui) {
      const u = ui as { conservativeDelta?: unknown };
      if (typeof u.conservativeDelta !== 'boolean') {
        u.conservativeDelta = false;
      }
    }
    return out;
  },
];
