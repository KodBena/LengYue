/**
 * scripts/vitest-benchmark-reporter.mjs
 *
 * Vitest custom reporter used only by test-suite-benchmark.mjs. Records
 * module lifecycle timings and individual test durations from Vitest's
 * supported reporter diagnostics. No test hooks, environment, pool, or
 * isolation settings are changed.
 *
 * License: Public Domain (The Unlicense)
 */
import { writeFileSync } from 'node:fs';
import { basename, isAbsolute, relative } from 'node:path';

function roundedMs(value) {
  return Number.isFinite(value) ? Number(value.toFixed(3)) : null;
}

function portableModuleId(moduleId) {
  const normalized = String(moduleId).replaceAll('\\\\', '/');
  if (!isAbsolute(normalized)) return normalized;

  const projectRelative = relative(process.cwd(), normalized).replaceAll('\\\\', '/');
  if (projectRelative !== '..' && !projectRelative.startsWith('../')) {
    return projectRelative;
  }
  return `<external>/${basename(normalized)}`;
}

function errorSummary(error) {
  return {
    name: typeof error?.name === 'string' ? error.name : 'Error',
    message: typeof error?.message === 'string' ? error.message : String(error),
  };
}

function collectModule(testModule) {
  const diagnostic = testModule.diagnostic();
  const tests = Array.from(testModule.children.allTests(), (testCase) => {
    const result = testCase.result();
    const testDiagnostic = testCase.diagnostic();

    return {
      name: testCase.fullName,
      state: result.state,
      mode: testCase.options.mode,
      durationMs: roundedMs(testDiagnostic?.duration),
      slow: testDiagnostic?.slow ?? false,
      retryCount: testDiagnostic?.retryCount ?? 0,
      repeatCount: testDiagnostic?.repeatCount ?? 0,
      flaky: testDiagnostic?.flaky ?? false,
      errorCount: result.errors?.length ?? 0,
    };
  });

  const stateCounts = {};
  for (const test of tests) {
    stateCounts[test.state] = (stateCounts[test.state] ?? 0) + 1;
  }

  const importDurations = Object.entries(diagnostic.importDurations ?? {})
    .map(([moduleId, timing]) => ({
      module: portableModuleId(moduleId),
      selfTimeMs: roundedMs(timing.selfTime),
      totalTimeMs: roundedMs(timing.totalTime),
    }))
    .sort((left, right) => (right.totalTimeMs ?? 0) - (left.totalTimeMs ?? 0))
    .slice(0, 10);

  const collectionErrors = [
    ...testModule.errors(),
    ...Array.from(testModule.children.allSuites()).flatMap((suite) => suite.errors()),
  ].map(errorSummary);

  return {
    file: testModule.relativeModuleId,
    state: testModule.state(),
    environment: testModule.project?.config?.environment ?? null,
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
    importDurationEntryCount: Object.keys(diagnostic.importDurations ?? {}).length,
    slowestImports: importDurations,
    testCount: tests.length,
    testStates: stateCounts,
    tests,
    collectionErrors,
  };
}

function rankFiles(modules, phase) {
  return modules
    .slice()
    .sort((left, right) =>
      (right.phasesMs[phase] ?? 0) - (left.phasesMs[phase] ?? 0),
    )
    .slice(0, 30)
    .map((module) => ({
      file: module.file,
      environment: module.environment,
      workerId: module.workerId,
      state: module.state,
      durationMs: module.phasesMs[phase],
    }));
}

export default {
  onTestRunEnd(testModules, unhandledErrors, reason) {
    const reportPath = process.env.VITEST_BENCHMARK_REPORT_PATH;
    if (!reportPath) {
      throw new Error(
        'VITEST_BENCHMARK_REPORT_PATH is required by the benchmark reporter.',
      );
    }

    const modules = testModules.map(collectModule);
    const allTests = modules.flatMap((module) =>
      module.tests.map((test) => ({
        file: module.file,
        ...test,
      })),
    );
    const testStates = {};
    for (const test of allTests) {
      testStates[test.state] = (testStates[test.state] ?? 0) + 1;
    }

    const phaseNames = [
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
          modules.reduce(
            (sum, module) => sum + (module.phasesMs[phase] ?? 0),
            0,
          ),
        ),
      ]),
    );

    const slowestTests = allTests
      .filter((test) => test.durationMs !== null)
      .sort((left, right) => right.durationMs - left.durationMs)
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
      reporterVersion: 1,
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
      ],
      modules: modules.sort((left, right) => left.file.localeCompare(right.file)),
      slowestTests,
    };

    writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  },
};
