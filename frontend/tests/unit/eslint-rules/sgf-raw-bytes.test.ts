/**
 * tests/unit/eslint-rules/sgf-raw-bytes.test.ts
 *
 * Pins the production ESLint configuration against raw-byte @sabaki/sgf
 * entrypoints and import aliases. The package's untyped surface means the
 * compiler cannot enforce this boundary; this test exercises the same
 * flattened config that frontend-static-ci runs via npm run lint.
 *
 * License: Public Domain (The Unlicense)
 */
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';
import { resolve } from 'node:path';

const frontendRoot = resolve(import.meta.dirname, '../../..');
const probeFile = resolve(frontendRoot, 'src/engine/sgf-load.ts');
const eslint = new ESLint({ cwd: frontendRoot });

async function relevantMessages(code: string): Promise<Array<{ ruleId: string | null; message: string }>> {
  const [result] = await eslint.lintText(code, { filePath: probeFile });
  return result.messages
    .filter(message =>
      message.ruleId === 'no-restricted-properties' ||
      message.ruleId === 'no-restricted-syntax'
    )
    .map(message => ({ ruleId: message.ruleId, message: message.message }));
}

describe('@sabaki/sgf raw-byte boundary', () => {
  it('admits the canonical default binding and decoded-text parser', async () => {
    const messages = await relevantMessages([
      "import sgf from '@sabaki/sgf';",
      'const trees = sgf.parse(decodedText);',
    ].join('\n'));

    expect(messages).toEqual([]);
  });

  it.each([
    'parseBuffer',
    'parseFile',
    'tokenizeBuffer',
    'stringifyDates',
  ])('rejects sgf.%s', async property => {
    const messages = await relevantMessages([
      "import sgf from '@sabaki/sgf';",
      'sgf.' + property + '(input);',
    ].join('\n'));

    expect(messages).toHaveLength(1);
    expect(messages[0].ruleId).toBe('no-restricted-properties');
    expect(messages[0].message).toContain('@sabaki/sgf');
  });

  it('rejects a renamed default import so the property guard cannot be bypassed', async () => {
    const messages = await relevantMessages([
      "import parser from '@sabaki/sgf';",
      'parser.parseBuffer(input);',
    ].join('\n'));

    expect(messages).toHaveLength(1);
    expect(messages[0].ruleId).toBe('no-restricted-syntax');
    expect(messages[0].message).toContain('canonical default binding');
  });

  it.each([
    "import * as sgf from '@sabaki/sgf';",
    "import { parse } from '@sabaki/sgf';",
    "const sgf = require('@sabaki/sgf');",
    "const sgf = await import('@sabaki/sgf');",
  ])('rejects alternate package import form: %s', async importLine => {
    const messages = await relevantMessages(importLine);

    expect(messages).toHaveLength(1);
    expect(messages[0].ruleId).toBe('no-restricted-syntax');
  });
});
