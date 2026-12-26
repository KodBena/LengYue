/**
 * tests/unit/mint-card-form.test.ts
 *
 * Pure witnesses for the card-mint form's closed selection, numeric
 * admission, palette projection, and tag normalization contracts.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import type { AnalysisEnvironment, AnalysisPalette } from '../../src/types/analysis-env';
import { nodeIdForTest } from '../helpers/node-id';
import {
  buildMintGradingParameter,
  mintPaletteChoiceFromOption,
  validateMintCardNumbers,
  type MintGradingParameterConfig,
} from '../../src/composables/cards/mint-card-form';
import {
  mintTargetSelectionCount,
  mintTargetSelectionToSet,
  resolveMintTargetSelection,
} from '../../src/composables/cards/mint-card-selection';
import {
  appendMintTag,
  filterMintTagSuggestions,
} from '../../src/composables/cards/mint-card-tags';

describe('mint card form contracts', () => {
  it('resolves an empty selection to exactly the current node', () => {
    const current = nodeIdForTest('current');
    const selection = resolveMintTargetSelection(new Set(), current);

    expect(selection).toEqual({ kind: 'single', nodeId: current });
    expect(mintTargetSelectionToSet(selection)).toEqual(new Set([current]));
    expect(mintTargetSelectionCount(selection)).toBe(1);
  });

  it('represents a multi-node selection as a non-empty batch', () => {
    const first = nodeIdForTest('first');
    const second = nodeIdForTest('second');
    const selection = resolveMintTargetSelection(new Set([first, second]), nodeIdForTest('current'));

    expect(selection).toEqual({ kind: 'batch', nodeIds: [first, second] });
    expect(mintTargetSelectionToSet(selection)).toEqual(new Set([first, second]));
    expect(mintTargetSelectionCount(selection)).toBe(2);
  });

  it('admits only integers in the move and visit domains and gamma in [0.01, 1]', () => {
    const valid = validateMintCardNumbers({
      numMoves: '50',
      defaultVisits: '1000',
      gamma: '0.91',
    });
    expect(valid.kind).toBe('valid');

    if (valid.kind !== 'valid') throw new Error('Expected valid numeric fields.');
    expect(valid.value).toEqual({ numMoves: 50, defaultVisits: 1000, gamma: 0.91 });
  });

  it('collects field-specific errors instead of coercing invalid strings', () => {
    const invalid = validateMintCardNumbers({
      numMoves: '1.5',
      defaultVisits: '',
      gamma: '0',
    });

    expect(invalid).toEqual({
      kind: 'invalid',
      errors: [
        { field: 'numMoves', reason: 'integer' },
        { field: 'defaultVisits', reason: 'required' },
        { field: 'gamma', reason: 'range' },
      ],
    });
  });

  it('preserves active-palette config and its engine overrides in the grading projection', () => {
    const analysisConfig = {
      bindings: { delta_fn: 'delta', state_fns: { stable: 'stable' }, summary_fn: 'summary' },
      parameters: { visits: 100 },
      symbols: { komi: '7.5' },
    };
    const config: MintGradingParameterConfig = {
      data: { analysis_config: analysisConfig, overrideSettings: { reportAnalysisWinratesAs: 'WHITE' } },
    };
    const validation = validateMintCardNumbers({
      numMoves: '8',
      defaultVisits: '2000',
      gamma: '0.9',
    });
    const environment: AnalysisEnvironment = {
      symbols: { komi: '0' },
      parameters: {},
      palettes: [],
      activePaletteId: 'active',
    };
    if (validation.kind !== 'valid') throw new Error('Expected valid numeric fields.');

    const result = buildMintGradingParameter(
      config,
      validation.value,
      mintPaletteChoiceFromOption('active'),
      environment,
    );

    expect(result.data).toEqual({
      analysis_config: analysisConfig,
      overrideSettings: { reportAnalysisWinratesAs: 'WHITE' },
      default_visits: 2000,
      gamma: 0.9,
    });
  });

  it('projects a specific palette while retaining engine overrides and form numbers', () => {
    const config: MintGradingParameterConfig = {
      data: {
        analysis_config: undefined,
        overrideSettings: { reportAnalysisWinratesAs: 'WHITE' },
      },
    };
    const validation = validateMintCardNumbers({
      numMoves: '8',
      defaultVisits: '2000',
      gamma: '0.9',
    });
    const palette: AnalysisPalette = {
      id: 'alternate',
      name: 'Alternate',
      delta_fn: 'other-delta',
      delta_ordering: 'lower_is_worse',
      summary_fn: 'other-summary',
      state_fns: { stable: 'other-stable' },
    };
    const environment: AnalysisEnvironment = {
      symbols: { komi: '0' },
      parameters: { visits: 500 },
      palettes: [palette],
      activePaletteId: 'active',
    };
    if (validation.kind !== 'valid') throw new Error('Expected valid numeric fields.');

    const result = buildMintGradingParameter(
      config,
      validation.value,
      mintPaletteChoiceFromOption('alternate'),
      environment,
    );

    expect(result.data.analysis_config).toEqual({
      bindings: {
        delta_fn: 'other-delta',
        state_fns: { stable: 'other-stable' },
        summary_fn: 'other-summary',
      },
      parameters: { visits: 500 },
      symbols: { komi: '0' },
    });
    expect(result.data.default_visits).toBe(2000);
    expect(result.data.gamma).toBe(0.9);
    // Palette projection is orthogonal to KataGo's engine overrides.
    expect(result.data.overrideSettings).toEqual({ reportAnalysisWinratesAs: 'WHITE' });
  });

  it('omits absent engine overrides from the outbound wire object', () => {
    const config: MintGradingParameterConfig = {
      data: { analysis_config: undefined, overrideSettings: undefined },
    };
    const validation = validateMintCardNumbers({
      numMoves: '8',
      defaultVisits: '2000',
      gamma: '0.9',
    });
    const environment: AnalysisEnvironment = {
      symbols: {},
      parameters: {},
      palettes: [],
      activePaletteId: 'active',
    };
    if (validation.kind !== 'valid') throw new Error('Expected valid numeric fields.');

    const result = buildMintGradingParameter(
      config,
      validation.value,
      mintPaletteChoiceFromOption('active'),
      environment,
    );

    expect('overrideSettings' in result.data).toBe(false);
  });

  it('normalizes and deduplicates ordinary and dynamic-query tags', () => {
    expect(appendMintTag([], '  Brand-New  ', false)).toEqual(['brand-new']);
    expect(appendMintTag(['brand-new'], 'BRAND-NEW', false)).toEqual(['brand-new']);
    expect(appendMintTag([], 'fight', true)).toEqual(['$fight']);
    expect(appendMintTag([], '$fight', true)).toEqual(['$fight']);
    expect(appendMintTag([], '$price', false)).toEqual(['$price']);
  });

  it('filters suggestions by query and excludes already-added tags', () => {
    expect(filterMintTagSuggestions(
      ['Life and Death', 'Life & Death', 'Opening', 'Life Basics'],
      ['Life and Death'],
      ' LIFE ',
    )).toEqual(['Life & Death', 'Life Basics']);
    expect(filterMintTagSuggestions(['Opening'], [], '  ')).toEqual([]);
  });
});
