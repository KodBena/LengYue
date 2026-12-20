/**
 * tests/unit/config/build-identity.test.ts
 *
 * Pins the build-provenance parser's attached, detached, clean/dirty, and
 * unavailable cases. These are build metadata contracts, not Git integration
 * tests: each fixture combines porcelain-v2 output with an independent
 * symbolic-HEAD observation.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import { parseBuildIdentityFromGitObservation } from '../../../src/types/build-identity';

const COMMIT = '0123456789abcdef0123456789abcdef01234567';

function statusFor(branchHead: string, records: readonly string[] = []): string {
  return [
    `# branch.oid ${COMMIT}`,
    `# branch.head ${branchHead}`,
    ...records,
    '',
  ].join('\n');
}

function attachedHead(branch: string) {
  return {
    kind: 'attached' as const,
    symbolicRef: `refs/heads/${branch}`,
  };
}

const unavailable = {
  kind: 'unavailable' as const,
  reason: 'git-metadata-incomplete' as const,
};

describe('parseBuildIdentityFromGitObservation', () => {
  it('retains the exact attached branch and full commit for a clean frontend tree', () => {
    const status = [
      `# branch.oid ${COMMIT}`,
      '# branch.head feat/606-spa-build-identity',
      '# branch.upstream origin/feat/606-spa-build-identity',
      '# branch.ab +0 -0',
      '',
    ].join('\n');

    expect(parseBuildIdentityFromGitObservation(
      status,
      attachedHead('feat/606-spa-build-identity'),
    )).toEqual({
      kind: 'branch',
      branch: 'feat/606-spa-build-identity',
      commit: COMMIT,
      workingTree: 'clean',
    });
  });

  it('marks the frontend tree modified when porcelain contains a worktree record', () => {
    expect(parseBuildIdentityFromGitObservation(
      statusFor('main', ['? frontend/src/new-file.ts']),
      attachedHead('main'),
    )).toEqual({
      kind: 'branch',
      branch: 'main',
      commit: COMMIT,
      workingTree: 'dirty',
    });
  });

  it('preserves detached HEAD only when both Git observations agree', () => {
    expect(parseBuildIdentityFromGitObservation(
      statusFor('(detached)'),
      { kind: 'detached' },
    )).toEqual({
      kind: 'detached',
      commit: COMMIT,
      workingTree: 'clean',
    });
  });

  it.each(['(detached)', '(initial)', '(unknown)'])(
    'preserves the legal attached branch name %s instead of interpreting it as a marker',
    branch => {
      expect(parseBuildIdentityFromGitObservation(
        statusFor(branch),
        attachedHead(branch),
      )).toEqual({
        kind: 'branch',
        branch,
        commit: COMMIT,
        workingTree: 'clean',
      });
    },
  );

  it('refuses the porcelain unknown marker when the symbolic ref does not identify that name', () => {
    expect(parseBuildIdentityFromGitObservation(
      statusFor('(unknown)'),
      attachedHead('actual-branch'),
    )).toEqual(unavailable);
  });

  it('refuses contradictory detached and porcelain observations', () => {
    expect(parseBuildIdentityFromGitObservation(
      statusFor('(unknown)'),
      { kind: 'detached' },
    )).toEqual(unavailable);
  });

  it('refuses a mismatch between the symbolic branch and porcelain branch name', () => {
    expect(parseBuildIdentityFromGitObservation(
      statusFor('porcelain-branch'),
      attachedHead('symbolic-branch'),
    )).toEqual(unavailable);
  });

  it('refuses symbolic HEAD targets outside refs/heads', () => {
    expect(parseBuildIdentityFromGitObservation(
      statusFor('release-tag'),
      { kind: 'attached', symbolicRef: 'refs/tags/release-tag' },
    )).toEqual(unavailable);
  });

  it('accepts full SHA-256 Git object IDs as well as SHA-1 IDs', () => {
    const sha256 = 'a'.repeat(64);
    const status = `# branch.oid ${sha256}\n# branch.head main\n`;
    expect(parseBuildIdentityFromGitObservation(
      status,
      attachedHead('main'),
    )).toEqual({
      kind: 'branch',
      branch: 'main',
      commit: sha256,
      workingTree: 'clean',
    });
  });

  it('reports absent status output as unavailable rather than synthesizing an identity', () => {
    expect(parseBuildIdentityFromGitObservation(
      null,
      attachedHead('main'),
    )).toEqual({
      kind: 'unavailable',
      reason: 'git-command-unavailable',
    });
  });

  it('reports an unavailable symbolic-HEAD observation as unavailable', () => {
    expect(parseBuildIdentityFromGitObservation(
      statusFor('main'),
      { kind: 'unavailable' },
    )).toEqual({
      kind: 'unavailable',
      reason: 'git-command-unavailable',
    });
  });

  it('refuses incomplete or malformed porcelain metadata', () => {
    expect(parseBuildIdentityFromGitObservation(
      `# branch.oid not-a-full-object-id\n# branch.head main\n`,
      attachedHead('main'),
    )).toEqual(unavailable);

    expect(parseBuildIdentityFromGitObservation(
      `# branch.oid ${COMMIT}\n`,
      attachedHead('main'),
    )).toEqual(unavailable);
  });

  it('refuses an empty or malformed symbolic ref', () => {
    expect(parseBuildIdentityFromGitObservation(
      statusFor('main'),
      { kind: 'attached', symbolicRef: 'refs/heads/' },
    )).toEqual(unavailable);
    expect(parseBuildIdentityFromGitObservation(
      statusFor('main'),
      { kind: 'attached', symbolicRef: 'refs/heads/main\nother' },
    )).toEqual(unavailable);
  });
});
