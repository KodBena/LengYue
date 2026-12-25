// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const generator = resolve(frontendRoot, 'scripts/generate-sgf-load-fixtures.mjs');

describe('SGF load benchmark fixtures', () => {
  it('matches the checked-in fixtures to the deterministic generator', () => {
    const output = execFileSync(process.execPath, [generator, '--check'], {
      cwd: frontendRoot,
      encoding: 'utf8',
    });
    expect(output).toContain('[sgf-fixtures] verified: shared/variation-rich.sgf');
    expect(output).toContain('[sgf-fixtures] verified: shared/mainline-control.sgf');
    expect(output).toContain('[sgf-fixtures] verified: self-test/small.sgf');
  });
});
