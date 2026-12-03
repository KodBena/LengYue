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
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';

const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const nodeMajor = Number(process.versions.node.split('.')[0]);
if (nodeMajor !== 26) {
  console.error(
    `This benchmark requires the repository's Node 26.x runtime; found ${process.version}.`,
  );
  process.exit(2);
}

const timestamp = new Date().toISOString();
const fileTimestamp = timestamp.replaceAll(':', '-').replaceAll('.', '-');
const outputDirectory = join(frontendRoot, '.vitest', 'test-suite-benchmark');
const rawReportPath = join(outputDirectory, `${fileTimestamp}.vitest.json`);
const reportPath = join(outputDirectory, `${fileTimestamp}.json`);
const vitestCliPath = join(frontendRoot, 'node_modules', 'vitest', 'vitest.mjs');
const vitestPackagePath = join(frontendRoot, 'node_modules', 'vitest', 'package.json');
const reporterPath = fileURLToPath(
  new URL('./vitest-benchmark-reporter.mjs', import.meta.url),
);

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

function optionalNpmVersion() {
  const result = spawnSync('npm', ['--version'], {
    cwd: frontendRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  return result.status === 0 ? result.stdout.trim() : null;
}

if (!existsSync(vitestCliPath) || !existsSync(vitestPackagePath)) {
  console.error('Vitest is not installed. Run npm ci in frontend/ first.');
  process.exit(2);
}

mkdirSync(outputDirectory, { recursive: true });

const vitestPackage = JSON.parse(readFileSync(vitestPackagePath, 'utf8'));
const cpuList = cpus();
const startedAt = new Date().toISOString();
const start = performance.now();

const child = spawnSync(
  process.execPath,
  [
    vitestCliPath,
    'run',
    '--reporter=default',
    `--reporter=${reporterPath}`,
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
  logicalCpuCount: cpuList.length,
  availableParallelism: availableParallelism(),
  totalMemoryBytes: totalmem(),
};

const report = {
  schemaVersion: 1,
  kind: 'vitest-test-suite-benchmark',
  startedAt,
  finishedAt,
  wallTimeMs,
  git: {
    commit: gitOutput(['rev-parse', 'HEAD']),
    branch: gitOutput(['rev-parse', '--abbrev-ref', 'HEAD']),
    workingTreeDirty: Boolean(
      gitOutput(['status', '--porcelain', '--untracked-files=no']),
    ),
  },
  machine,
  vitestVersion: vitestPackage.version,
  invocation: {
    command: 'vitest run',
    testFileSelection: 'vite.config.ts include: tests/**/*.test.ts',
    configurationOverrides: [],
    additionalReporter: 'vitest-benchmark-reporter.mjs',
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
console.log(`Vitest version: ${vitestPackage.version}`);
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
if (child.status !== 0 || !vitestReport || vitestReport.reason !== 'passed') {
  process.exitCode = 1;
}
