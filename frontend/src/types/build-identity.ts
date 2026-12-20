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

/**
 * Independent observation of HEAD attachment, obtained from
 * `git symbolic-ref --quiet HEAD`. A resolved symbolic ref is the full
 * ref name (for example `refs/heads/topic`); exit status 1 is represented
 * as detached, while execution/other command failures are unavailable.
 *
 * Porcelain's `branch.head` text is deliberately not used to infer this
 * discriminant: legal branch names can equal its marker strings.
 */
export type GitHeadObservation =
  | { readonly kind: 'attached'; readonly symbolicRef: string }
  | { readonly kind: 'detached' }
  | { readonly kind: 'unavailable' };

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

function parseBranchNameFromSymbolicRef(symbolicRef: string): string | undefined {
  const prefix = 'refs/heads/';
  if (!symbolicRef.startsWith(prefix)) return undefined;

  const branch = symbolicRef.slice(prefix.length);
  if (branch.length === 0 || branch.trim() !== branch || /[\r\n]/.test(branch)) {
    return undefined;
  }
  return branch;
}

/**
 * Interpret porcelain-v2 status together with the independent symbolic-HEAD
 * observation. An attached branch is emitted only when Git's full symbolic
 * ref resolves to refs/heads/<name> and porcelain reports that exact name.
 * Detached state likewise requires both observations to agree. Any absent,
 * malformed, or contradictory evidence is refused.
 */
export function parseBuildIdentityFromGitObservation(
  statusOutput: string | null,
  headObservation: GitHeadObservation,
): BuildIdentity {
  if (statusOutput === null || headObservation.kind === 'unavailable') {
    return { kind: 'unavailable', reason: 'git-command-unavailable' };
  }

  const lines = statusOutput.split(/\r?\n/).filter(line => line.length > 0);
  const commit = parseGitCommitSha(uniqueHeaderValue(lines, 'branch.oid'));
  const porcelainHead = uniqueHeaderValue(lines, 'branch.head');
  if (commit === undefined || porcelainHead === undefined || porcelainHead.length === 0) {
    return { kind: 'unavailable', reason: 'git-metadata-incomplete' };
  }

  const workingTree: BuildWorkingTreeState =
    lines.some(line => !line.startsWith('#')) ? 'dirty' : 'clean';

  switch (headObservation.kind) {
    case 'attached': {
      const branch = parseBranchNameFromSymbolicRef(headObservation.symbolicRef);
      if (branch === undefined || porcelainHead !== branch) {
        return { kind: 'unavailable', reason: 'git-metadata-incomplete' };
      }
      return { kind: 'branch', branch, commit, workingTree };
    }
    case 'detached':
      if (porcelainHead !== '(detached)') {
        return { kind: 'unavailable', reason: 'git-metadata-incomplete' };
      }
      return { kind: 'detached', commit, workingTree };
    case 'unavailable':
      return { kind: 'unavailable', reason: 'git-command-unavailable' };
    default: {
      const exhaustive: never = headObservation;
      return exhaustive;
    }
  }
}

/**
 * Legacy porcelain-only parser retained temporarily while the Vite boundary
 * is migrated to parseBuildIdentityFromGitObservation. New callers must use
 * the independent HEAD observation; porcelain marker strings are ambiguous.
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
