/**
 * Smoke-test the one-command #782 measurement CLI without starting services.
 *
 * License: Public Domain (The Unlicense)
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const runnerPath = fileURLToPath(
  new URL('../../../scripts/perf-782-rooted-tree-comparison.mjs', import.meta.url),
);

describe('rooted-tree comparison CLI', () => {
  it('prints usage without starting Vite or requiring browser/backend services', () => {
    const result = spawnSync(process.execPath, [runnerPath, '--help'], {
      encoding: 'utf8',
      timeout: 10_000,
    });

    expect(result.error).toBeUndefined();
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('npm run perf:782:compare');
    expect(result.stdout).toContain('$HOME/w/capture_output/782');
    expect(result.stderr).toBe('');
  });

  it('refuses unknown options with a non-zero exit and a useful diagnostic', () => {
    const result = spawnSync(process.execPath, [runnerPath, '--not-a-supported-option'], {
      encoding: 'utf8',
      timeout: 10_000,
    });

    expect(result.error).toBeUndefined();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Unknown option: --not-a-supported-option');
    expect(result.stderr).toContain('[perf:782] FAILED:');
  });
});
