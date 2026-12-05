/**
 * scripts/vitest-benchmark-reporter.ts
 *
 * Vitest custom reporter used only by test-suite-benchmark.mjs. Records
 * module lifecycle timings and individual test durations from Vitest's
 * supported reporter diagnostics. The exported class implements Vitest's
 * Reporter contract and the CLI's constructible-export contract.
 *
 * License: Public Domain (The Unlicense)
 */
import { errorToMessage } from '../src/lib/error-message';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, isAbsolute, relative } from 'node:path';
import type {
  Reporter,
  SerializedError,
  TestCase,
  TestModule,
  TestRunEndReason,
} from 'vitest/node';

type PhaseName =
  | 'environmentSetup'
  | 'runnerPreparation'
  | 'setupFiles'
  | 'moduleCollectionAndImports'
  | 'testsAndHooks';

interface ImportTiming {
  module: string;
  selfTimeMs: number;
  totalTimeMs: number;
}

interface TestTiming {
  name: string;
  state: string;
  mode: string;
  durationMs: number | null;
  slow: boolean;
  retryCount: number;
  repeatCount: number;
  flaky: boolean;
  errorCount: number;
}

interface ErrorSummary {
  name: string;
  message: string;
}

export type EnvironmentAttribution =
  | { kind: 'file-directive'; name: string }
  | { kind: 'project-default'; name: string };

interface ModuleReport {
  file: string;
  state: string;
  environment: EnvironmentAttribution;
  workerId: number;
  concurrencyId: number;
  phasesMs: Record<PhaseName, number>;
  heapBytes: number | null;
  importDurationEntryCount: number;
  slowestImports: ImportTiming[];
  testCount: number;
  testStates: Record<string, number>;
  tests: TestTiming[];
  collectionErrors: ErrorSummary[];
}

interface ReportTestTiming extends TestTiming {
  file: string;
}

function roundedMs(value: number): number {
  return Number(value.toFixed(3));
}

function portableModuleId(moduleId: string): string {
  const slash = String.fromCharCode(92);
  const normalized = moduleId.split(slash).join('/');
  if (!isAbsolute(normalized)) return normalized;

  const projectRelative = relative(process.cwd(), normalized).split(slash).join('/');
  if (projectRelative !== '..' && !projectRelative.startsWith('../')) {
    return projectRelative;
  }
  return '<external>/' + basename(normalized);
}

function errorSummary(error: unknown): ErrorSummary {
  if (error instanceof Error) {
    return { name: error.name, message: errorToMessage(error) };
  }
  const serialized = JSON.stringify(error);
  return { name: 'Error', message: serialized ?? errorToMessage(error) };
}

function collectTest(testCase: TestCase): TestTiming {
  const result = testCase.result();
  const diagnostic = testCase.diagnostic();

  return {
    name: testCase.fullName,
    state: result.state,
    mode: testCase.options.mode,
    durationMs: diagnostic ? roundedMs(diagnostic.duration) : null,
    slow: diagnostic?.slow ?? false,
    retryCount: diagnostic?.retryCount ?? 0,
    repeatCount: diagnostic?.repeatCount ?? 0,
    flaky: diagnostic?.flaky ?? false,
    errorCount: result.errors?.length ?? 0,
  };
}

export function environmentAttributionFromSource(
  testSource: string,
  projectEnvironment: string | undefined,
): EnvironmentAttribution {
  // Match Vitest 5.1.2's getSpecificationDocblock() directive grammar.
  const directive = testSource.match(
    /@(?:vitest|jest)-environment\s+([\w-]+)\b/,
  )?.[1];

  if (directive) return { kind: 'file-directive', name: directive };
  return {
    kind: 'project-default',
    name: projectEnvironment || 'node',
  };
}

function effectiveEnvironment(testModule: TestModule): EnvironmentAttribution {
  const source = readFileSync(testModule.moduleId, 'utf8');
  return environmentAttributionFromSource(
    source,
    testModule.project.config.environment,
  );
}

function collectModule(testModule: TestModule): ModuleReport {
  const diagnostic = testModule.diagnostic();
  const tests = Array.from(testModule.children.allTests(), collectTest);
  const stateCounts: Record<string, number> = {};

  for (const test of tests) {
    stateCounts[test.state] = (stateCounts[test.state] ?? 0) + 1;
  }

  const importDurations = Object.entries(diagnostic.importDurations)
    .map(([moduleId, timing]) => ({
      module: portableModuleId(moduleId),
      selfTimeMs: roundedMs(timing.selfTime),
      totalTimeMs: roundedMs(timing.totalTime),
    }))
    .sort((left, right) => right.totalTimeMs - left.totalTimeMs)
    .slice(0, 10);

  const collectionErrors = [
    ...testModule.errors(),
    ...Array.from(testModule.children.allSuites()).flatMap((suite) => suite.errors()),
  ].map(errorSummary);

  return {
    file: testModule.relativeModuleId,
    state: testModule.state(),
    environment: effectiveEnvironment(testModule),
    workerId: diagnostic.workerId,
    concurrencyId: diagnostic.concurrencyId,
    phasesMs: {
      environmentSetup: roundedMs(diagnostic.environmentSetupDuration),
      runnerPreparation: roundedMs(diagnostic.prepareDuration),
      setupFiles: roundedMs(diagnostic.setupDuration),
      moduleCollectionAndImports: roundedMs(diagnostic.collectDuration),
      testsAndHooks: roundedMs(diagnostic.duration),
    },
    heapBytes: diagnostic.heap ?? null,
    importDurationEntryCount: Object.keys(diagnostic.importDurations).length,
    slowestImports: importDurations,
    testCount: tests.length,
    testStates: stateCounts,
    tests,
    collectionErrors,
  };
}

function rankFiles(modules: ModuleReport[], phase: PhaseName) {
  return modules
    .slice()
    .sort((left, right) => right.phasesMs[phase] - left.phasesMs[phase])
    .slice(0, 30)
    .map((module) => ({
      file: module.file,
      environment: module.environment,
      workerId: module.workerId,
      state: module.state,
      durationMs: module.phasesMs[phase],
    }));
}

/** Vitest's CLI constructs the default export of a custom reporter module. */
export default class VitestBenchmarkReporter implements Reporter {
  onTestRunEnd(
    testModules: ReadonlyArray<TestModule>,
    unhandledErrors: ReadonlyArray<SerializedError>,
    reason: TestRunEndReason,
  ): void {
    const reportPath = process.env.VITEST_BENCHMARK_REPORT_PATH;
    if (!reportPath) {
      throw new Error(
        'VITEST_BENCHMARK_REPORT_PATH is required by the benchmark reporter.',
      );
    }

    const modules = testModules.map(collectModule);
    const allTests: ReportTestTiming[] = modules.flatMap((module) =>
      module.tests.map((test) => ({ file: module.file, ...test })),
    );
    const testStates: Record<string, number> = {};

    for (const test of allTests) {
      testStates[test.state] = (testStates[test.state] ?? 0) + 1;
    }

    const phaseNames: PhaseName[] = [
      'environmentSetup',
      'runnerPreparation',
      'setupFiles',
      'moduleCollectionAndImports',
      'testsAndHooks',
    ];
    const phaseSumsAcrossModulesMs = Object.fromEntries(
      phaseNames.map((phase) => [
        phase,
        roundedMs(
          modules.reduce((sum, module) => sum + module.phasesMs[phase], 0),
        ),
      ]),
    );

    const slowestTests = allTests
      .filter((test) => test.durationMs !== null)
      .sort((left, right) => (right.durationMs ?? 0) - (left.durationMs ?? 0))
      .slice(0, 100);

    const summary = {
      moduleCount: modules.length,
      testCount: allTests.length,
      testStates,
      unhandledErrorCount: unhandledErrors.length,
      collectionErrorCount: modules.reduce(
        (sum, module) => sum + module.collectionErrors.length,
        0,
      ),
      flakyTestCount: allTests.filter((test) => test.flaky).length,
      retriedTestCount: allTests.filter((test) => test.retryCount > 0).length,
    };

    const report = {
      reporterVersion: 2,
      reason,
      summary,
      phaseSumsAcrossModulesMs,
      slowestFiles: {
        environmentSetup: rankFiles(modules, 'environmentSetup'),
        moduleCollectionAndImports: rankFiles(modules, 'moduleCollectionAndImports'),
        testsAndHooks: rankFiles(modules, 'testsAndHooks'),
      },
      timingNotes: [
        'Phase sums aggregate work across test modules and parallel workers; they are not wall-clock durations and can exceed process wall time.',
        'Module testsAndHooks includes the accumulated duration of tests and hooks. Individual test durations are recorded separately.',
        'Per-module transform duration is not exposed by TestModule.diagnostic(); the standard Vitest terminal duration summary remains the source for aggregate transform timing.',
        'Heap usage is null unless the existing Vitest run enables logHeapUsage; this benchmark does not enable it.',
        'Import-duration entries are recorded when the active Vitest configuration exposes them; no experimental import-duration instrumentation is enabled by this benchmark.',
        'Module environment names follow Vitest per-file @vitest/@jest-environment directives, falling back to project.config.environment or node; kind records which source selected the environment.',
      ],
      modules: modules.sort((left, right) => left.file.localeCompare(right.file)),
      slowestTests,
    };

    writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n');
  }
}
