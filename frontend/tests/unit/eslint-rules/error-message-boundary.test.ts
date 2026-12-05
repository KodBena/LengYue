/**
 * tests/unit/eslint-rules/error-message-boundary.test.ts
 *
 * Pins the custom lint rule's own behavior: it catches both spellings of
 * the duplicated conversion while admitting domain classification,
 * identity-preserving wrapping, and the explicit Error-key presentation.
 *
 * License: Public Domain (The Unlicense)
 */
import { RuleTester } from 'eslint';
import { afterAll, describe, it } from 'vitest';
import { errorMessageBoundary } from '../../../eslint-rules/error-message-boundary.js';

// ESLint's RuleTester defaults to Mocha-style globals; wire it to vitest.
RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const ruleTester = new RuleTester({
  languageOptions: { ecmaVersion: 2022, sourceType: 'module' },
});

ruleTester.run('error-message-boundary', errorMessageBoundary, {
  valid: [
    { code: 'const message = errorToMessage(error);' },
    { code: 'const wrapped = error instanceof Error ? error : new Error(errorToMessage(error));' },
    { code: 'const message = err instanceof LearnPathError ? errorToMessage(err) : String(err);' },
    { code: 'const key = reason instanceof Error ? `Error: ${errorToMessage(reason)}` : errorToMessage(reason);' },
    { code: 'const text = String(value);' },
  ],
  invalid: [
    {
      code: 'const message = error instanceof Error ? error.message : String(error);',
      errors: [{ messageId: 'useBoundary' }],
    },
    {
      code: 'function messageOf(reason) { if (reason instanceof Error) return reason.message; return String(reason); }',
      errors: [{ messageId: 'useBoundary' }],
    },
    {
      code: 'function messageOf(reason) { if (reason instanceof Error) { return reason.message; } else { return String(reason); } }',
      errors: [{ messageId: 'useBoundary' }],
    },
  ],
});
