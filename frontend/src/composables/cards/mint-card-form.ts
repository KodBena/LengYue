/**
 * src/composables/cards/mint-card-form.ts
 *
 * Pure card-mint form contracts and transformations. The module owns
 * numeric admission, grading-parameter projection, and the typed modal
 * session contract; it does not own Vue state or effects.
 *
 * License: Public Domain (The Unlicense)
 */

import type { BoardId } from '../../types';
import type { AnalysisEnvironment } from '../../types/analysis-env';
import type { compileAnalysisConfig } from '../../state/analysis-config';
import type { MintTargetSelection } from './mint-card-selection';

export const ACTIVE_PALETTE_OPTION: 'active' = 'active';

export type MintNumericField = 'numMoves' | 'defaultVisits' | 'gamma';

export interface MintNumericFieldDescriptor {
  readonly field: MintNumericField;
  readonly kind: 'integer' | 'decimal';
  readonly labelKey:
    | 'mint.field.targetMoves'
    | 'mint.field.defaultVisits'
    | 'mint.field.discountGamma';
  readonly min: number;
  readonly max?: number;
  readonly step: number;
  readonly hintKey?: 'mint.field.discountGammaHint';
}

const NUMERIC_FIELD_BY_NAME: Readonly<Record<MintNumericField, MintNumericFieldDescriptor>> = {
  numMoves: {
    field: 'numMoves',
    kind: 'integer',
    labelKey: 'mint.field.targetMoves',
    min: 1,
    max: 50,
    step: 1,
  },
  defaultVisits: {
    field: 'defaultVisits',
    kind: 'integer',
    labelKey: 'mint.field.defaultVisits',
    min: 1,
    step: 100,
  },
  gamma: {
    field: 'gamma',
    kind: 'decimal',
    labelKey: 'mint.field.discountGamma',
    min: 0.01,
    max: 1,
    step: 0.01,
    hintKey: 'mint.field.discountGammaHint',
  },
};

export const MINT_NUMERIC_FIELD_DESCRIPTORS: readonly MintNumericFieldDescriptor[] = [
  NUMERIC_FIELD_BY_NAME.numMoves,
  NUMERIC_FIELD_BY_NAME.defaultVisits,
  NUMERIC_FIELD_BY_NAME.gamma,
];

export type MintPaletteChoice =
  | { readonly kind: 'active' }
  | { readonly kind: 'specific'; readonly paletteId: string };

export function mintPaletteChoiceFromOption(value: string): MintPaletteChoice {
  return value === ACTIVE_PALETTE_OPTION
    ? { kind: 'active' }
    : { kind: 'specific', paletteId: value };
}

export function mintPaletteOptionValue(choice: MintPaletteChoice): string {
  return choice.kind === 'active' ? ACTIVE_PALETTE_OPTION : choice.paletteId;
}


/** One palette-selection projection shared by default mint settings and the modal override. */
export function resolveMintAnalysisConfig(
  base: ReturnType<typeof compileAnalysisConfig>,
  paletteChoice: MintPaletteChoice,
  environment: AnalysisEnvironment,
): ReturnType<typeof compileAnalysisConfig> {
  if (paletteChoice.kind !== 'specific') return base;

  const palette = environment.palettes.find(candidate => candidate.id === paletteChoice.paletteId);
  if (palette === undefined) return base;

  return {
    bindings: {
      delta_fn: palette.delta_fn,
      state_fns: palette.state_fns,
      summary_fn: palette.summary_fn,
    },
    parameters: environment.parameters,
    symbols: environment.symbols,
  };
}

export interface MintGradingParameterDataBase {
  analysis_config: ReturnType<typeof compileAnalysisConfig>;
}

export type MintGradingParameterConfig = Record<string, unknown> & {
  data: MintGradingParameterDataBase & {
    overrideSettings: Record<string, unknown> | undefined;
  };
};

export type MintGradingParameter = Record<string, unknown> & {
  data: MintGradingParameterDataBase & {
    overrideSettings?: Record<string, unknown>;
    default_visits: number;
    gamma: number;
  };
};

export interface MintCardDraft {
  numMoves: string;
  defaultVisits: string;
  gamma: string;
  gradingParameterConfig: MintGradingParameterConfig;
  tags: string[];
  validationErrors: readonly MintNumericFieldError[];
}

export interface MintCardFormSession {
  boardId: BoardId;
  selection: MintTargetSelection;
  draft: MintCardDraft;
  paletteChoice: MintPaletteChoice;
  tagInput: string;
  suggestionsOpen: boolean;
  dynamicQueryMode: boolean;
}

export type MintCardModalState =
  | { readonly kind: 'closed' }
  | { readonly kind: 'editing'; readonly form: MintCardFormSession }
  | { readonly kind: 'submitting'; readonly form: MintCardFormSession };

export function createMintCardDraft(
  compiled: MintGradingParameter,
  defaultNumMoves: number,
): MintCardDraft {
  const {
    default_visits: defaultVisits,
    gamma,
    ...gradingParameterData
  } = compiled.data;

  return {
    numMoves: String(defaultNumMoves),
    defaultVisits: String(defaultVisits),
    gamma: String(gamma),
    gradingParameterConfig: {
      data: {
        analysis_config: gradingParameterData.analysis_config,
        overrideSettings: gradingParameterData.overrideSettings,
      },
    },
    tags: [],
    validationErrors: [],
  };
}

declare const mintMoveCountBrand: unique symbol;
declare const mintVisitCountBrand: unique symbol;
declare const mintGammaBrand: unique symbol;

export type MintMoveCount = number & { readonly [mintMoveCountBrand]: 'MintMoveCount' };
export type MintVisitCount = number & { readonly [mintVisitCountBrand]: 'MintVisitCount' };
export type MintGamma = number & { readonly [mintGammaBrand]: 'MintGamma' };

export type MintNumericFieldError = {
  readonly field: MintNumericField;
  readonly reason: 'required' | 'number' | 'integer' | 'range';
};

export interface MintValidatedNumbers {
  readonly numMoves: MintMoveCount;
  readonly defaultVisits: MintVisitCount;
  readonly gamma: MintGamma;
}

export type MintCardNumbersValidation =
  | { readonly kind: 'valid'; readonly value: MintValidatedNumbers }
  | { readonly kind: 'invalid'; readonly errors: readonly MintNumericFieldError[] };

type NumericParse =
  | { readonly kind: 'valid'; readonly value: number }
  | { readonly kind: 'invalid'; readonly error: MintNumericFieldError };

function parseNumericField(
  input: string,
  descriptor: MintNumericFieldDescriptor,
): NumericParse {
  const { field, kind, min, max } = descriptor;
  if (input.trim() === '') return { kind: 'invalid', error: { field, reason: 'required' } };

  const value = Number(input);
  if (!Number.isFinite(value)) return { kind: 'invalid', error: { field, reason: 'number' } };
  if (kind === 'integer' && !Number.isInteger(value)) {
    return { kind: 'invalid', error: { field, reason: 'integer' } };
  }

  if (value < min || (max !== undefined && value > max)) {
    return { kind: 'invalid', error: { field, reason: 'range' } };
  }
  return { kind: 'valid', value };
}

function asMintMoveCount(value: number): MintMoveCount {
  // Sole brand constructor; callers reach it only after the descriptor's integer/range check.
  return value as MintMoveCount;
}

function asMintVisitCount(value: number): MintVisitCount {
  // Sole brand constructor; callers reach it only after the descriptor's positive-integer check.
  return value as MintVisitCount;
}

function asMintGamma(value: number): MintGamma {
  // Sole brand constructor; callers reach it only after the descriptor's decimal/range check.
  return value as MintGamma;
}

export function validateMintCardNumbers(
  draft: Pick<MintCardDraft, MintNumericField>,
): MintCardNumbersValidation {
  const numMoves = parseNumericField(draft.numMoves, NUMERIC_FIELD_BY_NAME.numMoves);
  const defaultVisits = parseNumericField(draft.defaultVisits, NUMERIC_FIELD_BY_NAME.defaultVisits);
  const gamma = parseNumericField(draft.gamma, NUMERIC_FIELD_BY_NAME.gamma);

  if (numMoves.kind === 'invalid' || defaultVisits.kind === 'invalid' || gamma.kind === 'invalid') {
    return {
      kind: 'invalid',
      errors: [
        ...(numMoves.kind === 'invalid' ? [numMoves.error] : []),
        ...(defaultVisits.kind === 'invalid' ? [defaultVisits.error] : []),
        ...(gamma.kind === 'invalid' ? [gamma.error] : []),
      ],
    };
  }

  return {
    kind: 'valid',
    value: {
      numMoves: asMintMoveCount(numMoves.value),
      defaultVisits: asMintVisitCount(defaultVisits.value),
      gamma: asMintGamma(gamma.value),
    },
  };
}


export function buildMintGradingParameter(
  config: MintGradingParameterConfig,
  numbers: MintValidatedNumbers,
  paletteChoice: MintPaletteChoice,
  environment: AnalysisEnvironment,
): MintGradingParameter {
  const analysisConfig = resolveMintAnalysisConfig(
    config.data.analysis_config,
    paletteChoice,
    environment,
  );

  return {
    data: {
      analysis_config: analysisConfig,
      ...(config.data.overrideSettings !== undefined
        ? { overrideSettings: config.data.overrideSettings }
        : {}),
      default_visits: numbers.defaultVisits,
      gamma: numbers.gamma,
    },
  };
}


