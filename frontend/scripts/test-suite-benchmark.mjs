#!/usr/bin/env node
/**
 * scripts/test-suite-benchmark.mjs
 *
 * Run the complete configured Vitest suite once and preserve the per-file
 * lifecycle diagnostics for performance investigation. The runner receives
 * the same tests and Vite configuration as `npm run test:run`; this wrapper
 * adds a second reporter only. Output is machine-local under .vitest/.
 *
 * Usage: npm run perf:test-suite
 *
 * License: Public Domain (The Unlicense)
 */
import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import {
  availableParallelism,
  cpus,
  platform,
  release,
  totalmem,
} from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { parseBenchmarkSelectionArgs } from './vitest-benchmark-selection.ts';

const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const nodeMajor = Number(process.versions.node.split('.')[0]);
if (nodeMajor !== 26) {
  console.error(
    `This benchmark requires the repository's Node 26.x runtime; found ${process.version}.`,
  );
  process.exit(2);
}

const selectionResult = parseBenchmarkSelectionArgs(process.argv.slice(2));
if (selectionResult.kind === 'rejected') {
  console.error(selectionResult.message);
  process.exit(2);
}
const selection = selectionResult.selection;
const projectArguments =
  selection.kind === 'single-project'
    ? [`--project=${selection.project}`]
    : [];

const timestamp = new Date().toISOString();
const fileTimestamp = `${timestamp.replaceAll(':', '-').replaceAll('.', '-')}-${process.pid}`;
const outputDirectory = join(frontendRoot, '.vitest', 'test-suite-benchmark');
const rawReportPath = join(outputDirectory, `${fileTimestamp}.vitest.json`);
const reportPath = join(outputDirectory, `${fileTimestamp}.json`);
const vitestCliPath = join(frontendRoot, 'node_modules', 'vitest', 'vitest.mjs');
const reporterPath = fileURLToPath(
  new URL('./vitest-benchmark-reporter.ts', import.meta.url),
);
const reporterArgument = `--reporter=${relative(frontendRoot, reporterPath)}`;

function gitOutput(args) {
  try {
    return execFileSync('git', args, {
      cwd: frontendRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

function packageVersion(packageName) {
  const packagePath = join(
    frontendRoot,
    'node_modules',
    ...packageName.split('/'),
    'package.json',
  );
  try {
    return JSON.parse(readFileSync(packagePath, 'utf8')).version;
  } catch {
    return null;
  }
}

function optionalNpmVersion() {
  const result = spawnSync('npm', ['--version'], {
    cwd: frontendRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  return result.status === 0 ? result.stdout.trim() : null;
}

if (!existsSync(vitestCliPath)) {
  console.error('Vitest is not installed. Run npm ci in frontend/ first.');
  process.exit(2);
}

const gitCommit = gitOutput(['rev-parse', 'HEAD']);
if (!gitCommit) {
  console.error('Could not identify the Git commit; run this inside a repository checkout.');
  process.exit(2);
}

mkdirSync(outputDirectory, { recursive: true });

const cpuList = cpus();
const startedAt = new Date().toISOString();
const start = performance.now();

const child = spawnSync(
  process.execPath,
  [
    vitestCliPath,
    'run',
    '--reporter=default',
    reporterArgument,
    ...projectArguments,
  ],
  {
    cwd: frontendRoot,
    env: {
      ...process.env,
      VITEST_BENCHMARK_REPORT_PATH: rawReportPath,
    },
    stdio: 'inherit',
    windowsHide: true,
  },
);

const wallTimeMs = Number((performance.now() - start).toFixed(3));
const finishedAt = new Date().toISOString();
let vitestReport = null;
let reporterError = null;

if (existsSync(rawReportPath)) {
  try {
    vitestReport = JSON.parse(readFileSync(rawReportPath, 'utf8'));
  } catch (error) {
    reporterError = `Could not parse reporter output: ${error.message}`;
  }
} else {
  reporterError = 'The custom reporter did not produce its report.';
}

const machine = {
  nodeVersion: process.version,
  npmVersion: optionalNpmVersion(),
  platform: platform(),
  osRelease: release(),
  architecture: process.arch,
  cpuModel: cpuList[0]?.model ?? null,
  cpuSpeedMHz: cpuList[0]?.speed ?? null,
  logicalCpuCount: cpuList.length,
  availableParallelism: availableParallelism(),
  totalMemoryBytes: totalmem(),
  ci: Boolean(process.env.CI),
  nodeOptionsPresent: Boolean(process.env.NODE_OPTIONS),
};

const report = {
  schemaVersion: 3,
  kind: 'vitest-test-suite-benchmark',
  startedAt,
  finishedAt,
  wallTimeMs,
  git: {
    commit: gitCommit,
    branch: gitOutput(['rev-parse', '--abbrev-ref', 'HEAD']),
    workingTreeDirty: Boolean(
      gitOutput(['status', '--porcelain', '--untracked-files=no']),
    ),
  },
  machine,
  dependencyVersions: Object.fromEntries(
    ['vitest', 'vite', 'jsdom', 'vue', '@vue/test-utils'].map((name) => [
      name,
      packageVersion(name),
    ]),
  ),
  invocation: {
    command: 'vitest run',
    testFileSelection:
      selection.kind === 'full-suite'
        ? 'vite.config.ts projects: all configured projects (all tests/**/*.test.ts)'
        : `vite.config.ts project: ${selection.project}`,
    projectSelection: selection,
    vitestArguments: [
      'run',
      '--reporter=default',
      reporterArgument,
      ...projectArguments,
    ],
    configurationOverrides: [],
    additionalReporter: basename(reporterPath),
  },
  cli: {
    exitCode: child.status,
    signal: child.signal,
    spawnError: child.error?.message ?? null,
  },
  reporterError,
  vitest: vitestReport,
};

writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
if (existsSync(rawReportPath)) rmSync(rawReportPath);

console.log('');
console.log(`Benchmark report: ${relative(frontendRoot, reportPath)}`);
console.log(`Vitest version: ${report.dependencyVersions.vitest ?? 'unknown'}`);
console.log(`Projects: ${selection.selectedProjects.join(', ')}`);
console.log(`Process wall time: ${(wallTimeMs / 1000).toFixed(2)} s`);

if (vitestReport) {
  console.log(
    `Files: ${vitestReport.summary.moduleCount}; tests: ${vitestReport.summary.testCount}; unhandled errors: ${vitestReport.summary.unhandledErrorCount}`,
  );
  const phases = vitestReport.phaseSumsAcrossModulesMs;
  console.log(
    'Summed module phases (parallel-worker totals; not wall time): ' +
      Object.entries(phases)
        .map(([name, value]) => `${name} ${(value / 1000).toFixed(2)} s`)
        .join('; '),
  );
}

if (reporterError) console.error(reporterError);
if (child.error) console.error(child.error);
if (
  child.status !== 0 ||
  !vitestReport ||
  vitestReport.reason !== 'passed' ||
  vitestReport.summary.moduleCount === 0
) {
  process.exitCode = child.signal === 'SIGINT' ? 130 : 1;
}
