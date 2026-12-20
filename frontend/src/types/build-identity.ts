/**
 * src/types/build-identity.ts
 *
 * Closed build-provenance contract and validating parser for Git's
 * porcelain-v2 status envelope. A detached checkout is not assigned
 * an invented branch, and missing/invalid metadata is first-class.
 *
 * License: Public Domain (The Unlicense)
 */

import type { Brand } from './ids';

/** Full Git object ID; only minted after validating a 40- or 64-hex value. */
export type GitCommitSha = Brand<string, 'GitCommitSha'>;

export type BuildWorkingTreeState = 'clean' | 'dirty';

export type BuildIdentityUnavailableReason =
  | 'git-command-unavailable'
  | 'git-metadata-incomplete';

export type BuildIdentity =
  | {
      readonly kind: 'branch';
      readonly branch: string;
      readonly commit: GitCommitSha;
      readonly workingTree: BuildWorkingTreeState;
    }
  | {
      readonly kind: 'detached';
      readonly commit: GitCommitSha;
      readonly workingTree: BuildWorkingTreeState;
    }
  | {
      readonly kind: 'unavailable';
      readonly reason: BuildIdentityUnavailableReason;
    };

function parseGitCommitSha(value: string | undefined): GitCommitSha | undefined {
  if (value === undefined || !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(value)) {
    return undefined;
  }
  // The full-object-ID regex above is the validation boundary that mints this nominal identifier.
  return value as GitCommitSha;
}

function uniqueHeaderValue(
  lines: readonly string[],
  header: 'branch.oid' | 'branch.head',
): string | undefined {
  const prefix = `# ${header} `;
  const matches = lines.filter(line => line.startsWith(prefix));
  return matches.length === 1 ? matches[0]?.slice(prefix.length) : undefined;
}

/**
 * Interpret `git status --porcelain=v2 --branch` as the build source identity.
 * The caller passes null when Git is unavailable; malformed/incomplete output
 * is refused rather than replaced with a guessed branch or commit.
 */
export function parseBuildIdentityFromGitStatus(output: string | null): BuildIdentity {
  if (output === null) {
    return { kind: 'unavailable', reason: 'git-command-unavailable' };
  }

  const lines = output.split(/\r?\n/).filter(line => line.length > 0);
  const commit = parseGitCommitSha(uniqueHeaderValue(lines, 'branch.oid'));
  const head = uniqueHeaderValue(lines, 'branch.head');
  if (commit === undefined || head === undefined || head.length === 0) {
    return { kind: 'unavailable', reason: 'git-metadata-incomplete' };
  }

  const workingTree: BuildWorkingTreeState =
    lines.some(line => !line.startsWith('#')) ? 'dirty' : 'clean';

  if (head === '(detached)' || head === 'HEAD') {
    return { kind: 'detached', commit, workingTree };
  }
  if (head === '(initial)' || head.trim() !== head) {
    return { kind: 'unavailable', reason: 'git-metadata-incomplete' };
  }

  return { kind: 'branch', branch: head, commit, workingTree };
}
