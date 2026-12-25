/**
 * src/store/default-settings.type-test.ts
 *
 * Compile-time regression witness for the fresh profile settings seed.
 * The seed itself is checked against AppSettings; this file pins the
 * complete analysis_env key set and each default palette's conformance
 * to the persisted AnalysisPalette contract.
 * Value-level defaults remain covered by the runtime defaults suite.
 *
 * License: Public Domain (The Unlicense)
 */

import type { defaultSettings } from './defaults';
import type { AnalysisEnvironment, AnalysisPalette } from '../types/analysis-env';

type Equal<Left, Right> =
  (<Value>() => Value extends Left ? 1 : 2) extends
  (<Value>() => Value extends Right ? 1 : 2)
    ? true
    : false;

type Expect<Condition extends true> = Condition;

type DefaultAnalysisEnvironment =
  typeof defaultSettings.engine.katago.analysis_env;
type DefaultAnalysisPalette =
  (typeof defaultSettings.engine.katago.analysis_env.palettes)[number];

function __defaultSettingsTypeAssertions(): void {
  const keySetMatches: Expect<
    Equal<keyof DefaultAnalysisEnvironment, keyof AnalysisEnvironment>
  > = true;
  void keySetMatches;

  const paletteShapeMatches: Expect<
    DefaultAnalysisPalette extends AnalysisPalette ? true : false
  > = true;
  void paletteShapeMatches;
}

// This source-only artifact is checked by vue-tsc -b. It has no runtime caller.
export const __DEFAULT_SETTINGS_TYPE_TEST =
  false && __defaultSettingsTypeAssertions();
