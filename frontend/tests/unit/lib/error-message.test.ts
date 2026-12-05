/**
 * tests/unit/lib/error-message.test.ts
 *
 * Tier-1 contract tests for the pure unknown-to-message boundary.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import { errorToMessage } from '../../../src/lib/error-message';

describe('errorToMessage', () => {
  it('returns Error.message unchanged, including an empty message', () => {
    expect(errorToMessage(new Error('failure'))).toBe('failure');
    expect(errorToMessage(new Error(''))).toBe('');
  });

  it('uses the same Error.message contract for subclasses', () => {
    class DomainFailure extends Error {}

    expect(errorToMessage(new DomainFailure('domain failure'))).toBe('domain failure');
  });

  it.each([
    ['string', 'failure', 'failure'],
    ['number', 17, '17'],
    ['boolean', false, 'false'],
    ['bigint', 17n, '17'],
    ['symbol', Symbol('failure'), 'Symbol(failure)'],
    ['null', null, 'null'],
    ['undefined', undefined, 'undefined'],
  ])('uses String conversion for non-Error %s values', (_label, value, expected) => {
    expect(errorToMessage(value)).toBe(expected);
  });

  it('honors an object’s Symbol.toPrimitive conversion', () => {
    const value = {
      [Symbol.toPrimitive](hint: string) {
        expect(hint).toBe('string');
        return 'converted value';
      },
    };

    expect(errorToMessage(value)).toBe('converted value');
  });

  it('propagates a throwing Error.message accessor unchanged', () => {
    const failure = new Error('message accessor failed');
    const error = new Error();
    Object.defineProperty(error, 'message', {
      configurable: true,
      get() {
        throw failure;
      },
    });

    expect(() => errorToMessage(error)).toThrow(failure);
  });

  it('propagates a throwing non-Error coercion unchanged', () => {
    const failure = new Error('coercion failed');
    const value = {
      [Symbol.toPrimitive]() {
        throw failure;
      },
    };

    expect(() => errorToMessage(value)).toThrow(failure);
  });
});
