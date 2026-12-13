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

const CATALOGS: Record<string, Record<string, unknown>> = {
  ja,
  ko,
  'zh-CN': zhCN,
};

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
] as const;

describe('grind-mode and discounted-score locale parity', () => {
  for (const key of KEYS) {
    it(`en.${key} exists`, () => {
      expect(typeof (en as Record<string, unknown>)[key]).toBe('string');
    });

    for (const [locale, catalog] of Object.entries(CATALOGS)) {
      it(`${locale}.${key} has a non-empty translation`, () => {
        const value = catalog[key];
        expect(typeof value).toBe('string');
        expect((value as string).length).toBeGreaterThan(0);
        expect(value).not.toBe((en as Record<string, unknown>)[key]);
      });
    }
  }
});
