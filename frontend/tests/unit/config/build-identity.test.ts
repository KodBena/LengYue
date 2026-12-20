/**
 * tests/unit/config/build-identity.test.ts
 *
 * Pins the build-provenance parser's branch, detached, clean/dirty, and
 * unavailable cases. These are build metadata contracts, not Git integration
 * tests: each fixture is the porcelain-v2 payload the Vite boundary consumes.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import { parseBuildIdentityFromGitStatus } from '../../../src/types/build-identity';

const COMMIT = '0123456789abcdef0123456789abcdef01234567';

describe('parseBuildIdentityFromGitStatus', () => {
  it('retains the exact attached branch and full commit for a clean frontend tree', () => {
    const status = [
      `# branch.oid ${COMMIT}`,
      '# branch.head feat/606-spa-build-identity',
      '# branch.upstream origin/feat/606-spa-build-identity',
      '# branch.ab +0 -0',
      ''
    ].join('\n');

    expect(parseBuildIdentityFromGitStatus(status)).toEqual({
      kind: 'branch',
      branch: 'feat/606-spa-build-identity',
      commit: COMMIT,
      workingTree: 'clean',
    });
  });

  it('marks the frontend tree modified when porcelain contains a worktree record', () => {
    const status = [
      `# branch.oid ${COMMIT}`,
      '# branch.head main',
      '? frontend/src/new-file.ts',
      ''
    ].join('\n');

    expect(parseBuildIdentityFromGitStatus(status)).toEqual({
      kind: 'branch',
      branch: 'main',
      commit: COMMIT,
      workingTree: 'dirty',
    });
  });

  it('preserves detached HEAD as detached while retaining its commit', () => {
    const status = [
      `# branch.oid ${COMMIT}`,
      '# branch.head (detached)',
      ''
    ].join('\n');

    expect(parseBuildIdentityFromGitStatus(status)).toEqual({
      kind: 'detached',
      commit: COMMIT,
      workingTree: 'clean',
    });
  });

  it('accepts full SHA-256 Git object IDs as well as SHA-1 IDs', () => {
    const sha256 = 'a'.repeat(64);
    const status = `# branch.oid ${sha256}\n# branch.head main\n`;
    expect(parseBuildIdentityFromGitStatus(status)).toEqual({
      kind: 'branch',
      branch: 'main',
      commit: sha256,
      workingTree: 'clean',
    });
  });

  it('reports absent Git metadata rather than synthesizing a branch or commit', () => {
    expect(parseBuildIdentityFromGitStatus(null)).toEqual({
      kind: 'unavailable',
      reason: 'git-command-unavailable',
    });
  });

  it('refuses incomplete or malformed Git metadata', () => {
    expect(parseBuildIdentityFromGitStatus(
      '# branch.oid not-a-full-object-id\n# branch.head main\n',
    )).toEqual({ kind: 'unavailable', reason: 'git-metadata-incomplete' });

    expect(parseBuildIdentityFromGitStatus(
      `# branch.oid ${COMMIT}\n`,
    )).toEqual({ kind: 'unavailable', reason: 'git-metadata-incomplete' });
  });
});
