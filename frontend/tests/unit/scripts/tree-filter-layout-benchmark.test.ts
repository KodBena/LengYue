/**
 * CLI admission tests for the #670 measurement runner.
 * These paths must refuse invalid configuration before starting Vite or a
 * browser/API process.
 * License: Public Domain (The Unlicense).
 */
import { spawnSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const benchmarkScript = resolve(frontendRoot, 'scripts/tree-filter-layout-benchmark.mjs');
const fixtureGenerator = resolve(frontendRoot, 'scripts/generate-sgf-load-fixtures.mjs');

function runNode(script: string, args: readonly string[]) {
  return spawnSync(process.execPath, [script, ...args], {
    cwd: frontendRoot,
    encoding: 'utf8',
    timeout: 10_000,
  });
}

describe('tree filter/layout benchmark CLI', () => {
  it('prints usage without starting Vite or requiring local services', () => {
    const result = runNode(benchmarkScript, ['--help']);

    expect(result.error).toBeUndefined();
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Four pinned workloads');
    expect(result.stdout).toContain('--allocation-iterations');
  });

  it('refuses fewer than five measured repetitions before starting Vite', () => {
    const result = runNode(benchmarkScript, ['--repetitions', '3']);

    expect(result.error).toBeUndefined();
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('--repetitions must be an integer >= 5');
  });

  it('refuses non-positive per-repetition iteration counts before starting Vite', () => {
    const result = runNode(benchmarkScript, ['--iterations', '0']);

    expect(result.error).toBeUndefined();
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('--iterations must be an integer >= 1');
  });

  it('keeps checked-in SGF fixtures byte-for-byte aligned with their generator', () => {
    const result = runNode(fixtureGenerator, ['--check']);

    expect(result.error).toBeUndefined();
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('verified: shared/high-fanout.sgf');
  });
});
