/**
 * Locale parity for the grind-mode controls and per-review score feedback.
 *
 * This pins presence/non-empty translations, not linguistic quality; native
 * review is still needed for translation quality.
 */
import { describe, expect, it } from 'vitest';
import en from '../../src/locales/en.json';
import ja from '../../src/locales/ja.json';
import ko from '../../src/locales/ko.json';
import zhCN from '../../src/locales/zh-CN.json';

const KEYS = [
  'cards.decks.grindMode',
  'cards.decks.grindThreshold',
  'cards.decks.grindThresholdInvalid',
  'review.session.discountedScore',
  'review.session.discountedScorePending',
  'review.session.discountedScoreValue',
  'review.session.grindRound',
  'review.session.nextGrindRound',
  'review.session.reviewOperationFailed',
] as const satisfies readonly (keyof typeof en)[];

type FeatureLocaleKey = (typeof KEYS)[number];
type FeatureLocaleMessages = Pick<typeof en, FeatureLocaleKey>;

const CATALOGS: readonly {
  locale: string;
  messages: FeatureLocaleMessages;
}[] = [
  { locale: 'ja', messages: ja },
  { locale: 'ko', messages: ko },
  { locale: 'zh-CN', messages: zhCN },
];

// A numeric interpolation template with no locale-specific words or
// punctuation is formatting, not prose. Its identity across catalogs is
// intentional; all user-facing wording around the value is translated.
const LOCALE_INVARIANT_FORMAT_KEYS = new Set<FeatureLocaleKey>([
  'review.session.discountedScoreValue',
]);

const UNIT_INTERVAL_KEYS = [
  'cards.decks.grindThreshold',
  'cards.decks.grindThresholdInvalid',
  'review.session.discountedScoreValue',
  'review.session.grindRound',
] as const satisfies readonly FeatureLocaleKey[];

describe('grind-mode and discounted-score locale parity', () => {
  it('uses the unit-interval representation in every locale', () => {
    for (const key of UNIT_INTERVAL_KEYS) {
      expect(en[key]).not.toContain('%');
      for (const { messages } of CATALOGS) {
        expect(messages[key]).not.toContain('%');
      }
    }
  });

  for (const key of KEYS) {
    it(`en.${key} exists`, () => {
      expect(typeof en[key]).toBe('string');
      expect(en[key].length).toBeGreaterThan(0);
    });

    for (const { locale, messages } of CATALOGS) {
      it(`${locale}.${key} has a non-empty translation`, () => {
        const value = messages[key];
        expect(value.length).toBeGreaterThan(0);
        if (!LOCALE_INVARIANT_FORMAT_KEYS.has(key)) {
          expect(value).not.toBe(en[key]);
        }
      });
    }
  }
});
