/**
 * src/store/default-settings.type-test.ts
 *
 * Compile-time regression witness for the fresh profile settings seed.
 * The seed itself is checked against AppSettings; this file pins the
 * required analysis_env keys and palette record shape to their schema.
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

type RequiredKeys<Shape> = {
  [Key in keyof Shape]-?: {} extends Pick<Shape, Key> ? never : Key;
}[keyof Shape];

type DefaultAnalysisEnvironment =
  typeof defaultSettings.engine.katago.analysis_env;
type DefaultAnalysisPalette =
  (typeof defaultSettings.engine.katago.analysis_env.palettes)[number];

function __defaultSettingsTypeAssertions(): void {
  const requiredKeysMatch: Expect<
    Equal<keyof DefaultAnalysisEnvironment, RequiredKeys<AnalysisEnvironment>>
  > = true;
  void requiredKeysMatch;

  const paletteShapeMatches: Expect<
    Equal<keyof DefaultAnalysisPalette, keyof AnalysisPalette>
  > = true;
  void paletteShapeMatches;
}

// This source-only artifact is checked by vue-tsc -b. It has no runtime caller.
export const __DEFAULT_SETTINGS_TYPE_TEST =
  false && __defaultSettingsTypeAssertions();
