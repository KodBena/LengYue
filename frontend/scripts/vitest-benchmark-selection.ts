/**
 * scripts/vitest-benchmark-selection.ts
 *
 * Closed command-line selection contract for the test-suite benchmark.
 * The default is the complete configured suite; a project measurement selects
 * exactly one configured Vitest project so its wall time is independently
 * attributable.
 *
 * License: Public Domain (The Unlicense)
 */

import {
  VITEST_PROJECT_NAMES,
  type VitestProjectName,
} from './vitest-project-names.ts';

export const BENCHMARK_PROJECT_NAMES: readonly VitestProjectName[] =
  Object.values(VITEST_PROJECT_NAMES);

export type BenchmarkProjectName = VitestProjectName;

export type BenchmarkSelection =
  | {
      kind: 'full-suite';
      selectedProjects: typeof BENCHMARK_PROJECT_NAMES;
    }
  | {
      kind: 'single-project';
      project: BenchmarkProjectName;
      selectedProjects: readonly [BenchmarkProjectName];
    };

export type BenchmarkSelectionParseResult =
  | {
      kind: 'accepted';
      selection: BenchmarkSelection;
    }
  | {
      kind: 'rejected';
      message: string;
    };

const USAGE =
  'Usage: npm run perf:test-suite [-- --project <unit-node|integration|integration-vm-teardown|e2e-node>]';

function isBenchmarkProjectName(
  value: string | undefined,
): value is BenchmarkProjectName {
  return (
    typeof value === 'string' &&
    BENCHMARK_PROJECT_NAMES.some((projectName) => projectName === value)
  );
}

function rejected(reason: string): BenchmarkSelectionParseResult {
  return {
    kind: 'rejected',
    message: `${reason}\n${USAGE}`,
  };
}

export function parseBenchmarkSelectionArgs(
  args: readonly string[],
): BenchmarkSelectionParseResult {
  if (args.length === 0) {
    return {
      kind: 'accepted',
      selection: {
        kind: 'full-suite',
        selectedProjects: BENCHMARK_PROJECT_NAMES,
      },
    };
  }

  let projectName: string | undefined;
  if (args.length === 2 && args[0] === '--project') {
    projectName = args[1];
  } else if (args.length === 1 && args[0]?.startsWith('--project=')) {
    projectName = args[0].slice('--project='.length);
  } else {
    return rejected(
      'Select at most one project per benchmark invocation; unsupported arguments were supplied.',
    );
  }

  if (!isBenchmarkProjectName(projectName)) {
    return rejected(`Unknown benchmark project: ${String(projectName)}.`);
  }

  return {
    kind: 'accepted',
    selection: {
      kind: 'single-project',
      project: projectName,
      selectedProjects: [projectName],
    },
  };
}
