#!/usr/bin/env node
/**
 * frontend/scripts/run-static-remediation-audit.mjs
 *
 * Run the pinned, read-only static-analysis census for the frontend
 * simplification workstream. Each collector is an independent step: failures
 * are preserved in its own report and do not prevent later collectors.
 *
 * Usage: node scripts/run-static-remediation-audit.mjs
 *
 * Reports: ephemera/static/<run-id>/
 *
 * License: Public Domain (The Unlicense)
 */
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import {
  dirname,
  join,
  relative,
  resolve,
  sep,
} from 'node:path';
import { fileURLToPath } from 'node:url';
import { platform, release } from 'node:os';

const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outputRoot = join(frontendRoot, 'ephemera', 'static');
const timestamp = new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-');
const runId = timestamp + '-' + process.pid;
const outputDirectory = join(outputRoot, runId);
const startedAt = new Date().toISOString();
const nodeMajor = Number(process.versions.node.split('.')[0]);
const maxBufferBytes = 128 * 1024 * 1024;
const commandTimeoutMs = 20 * 60 * 1000;

const toolVersions = {
  jscpd: '5.4.3',
  knip: '6.50.0',
  astGrep: '0.51.3',
};

/** @type {AuditStep[]} */
const steps = [];
const coverageWarnings = [
  'Knip uses its built-in Vue compiler unless overridden. That compiler extracts imports but does not analyze exports declared inside Vue SFCs; treat .vue unused-export findings as incomplete.',
  'ast-grep scans JavaScript and TypeScript source files. Vue SFC script/template/style blocks are not parsed by this run; their paths are listed separately. jscpd is the Vue-SFC clone census.',
  'A structural match proves syntax occurrence, not semantic equivalence, shared ownership, or safe removal.',
  'Knip runs with --no-exit-code so ordinary unused-code findings remain data rather than aborting later steps. Execution/configuration failures still return a non-zero status.',
];

/**
 * @typedef {'passed' | 'failed'} StepStatus
 * @typedef {object} AuditStep
 * @property {string} id
 * @property {StepStatus} status
 * @property {string} [executable]
 * @property {string[]} [args]
 * @property {string} [startedAt]
 * @property {string} [finishedAt]
 * @property {number} [durationMs]
 * @property {number | null} [exitCode]
 * @property {string | null} [signal]
 * @property {string | null} [spawnError]
 * @property {string | null} [logWriteError]
 * @property {string} [stdout]
 * @property {string} [stderr]
 * @property {string} [reportDirectory]
 */

function relativePath(path) {
  return relative(frontendRoot, path).split(sep).join('/');
}

/** @returns {object} */
function persistSummary(finalized = false) {
  const failedSteps = steps.filter((step) => step.status !== 'passed');
  const summary = {
    schemaVersion: 1,
    kind: 'frontend-static-remediation-audit',
    runId,
    startedAt,
    finishedAt: finalized ? new Date().toISOString() : null,
    complete: finalized,
    repositoryCommit: steps.find((step) => step.id === 'git-revision')?.stdout?.trim() || null,
    nodeVersion: process.version,
    nodeRuntimeSupported: nodeMajor === 26,
    platform: platform(),
    osRelease: release(),
    toolVersions,
    coverageWarnings,
    status: !finalized ? 'running' : (failedSteps.length === 0 && nodeMajor === 26 ? 'passed' : 'failed'),
    failedSteps: failedSteps.map((step) => ({
      id: step.id,
      exitCode: step.exitCode,
      signal: step.signal,
      spawnError: step.spawnError,
      logWriteError: step.logWriteError,
    })),
    steps,
  };
  try {
    writeFileSync(
      join(outputDirectory, 'summary.json'),
      JSON.stringify(summary, null, 2) + '\n',
      'utf8',
    );
  } catch (error) {
    console.error('[static-audit] Could not persist summary.json: ' + error.message);
  }
  return summary;
}

function runStep(id, executable, args, options = {}) {
  const stepDirectory = join(outputDirectory, id);
  let logWriteError = null;
  try {
    mkdirSync(stepDirectory, { recursive: true });
  } catch (error) {
    logWriteError = 'Could not create step directory: ' + error.message;
    console.error('[static-audit] ' + id + ': ' + logWriteError);
  }

  const invocation = {
    executable,
    args,
    cwd: frontendRoot,
    timeoutMs: options.timeoutMs ?? commandTimeoutMs,
  };
  try {
    writeFileSync(
      join(stepDirectory, 'command.json'),
      JSON.stringify(invocation, null, 2) + '\n',
      'utf8',
    );
  } catch (error) {
    logWriteError = logWriteError
      ? logWriteError + '; could not write command.json: ' + error.message
      : 'Could not write command.json: ' + error.message;
    console.error('[static-audit] ' + id + ': ' + logWriteError);
  }

  console.log('\n[static-audit] ' + id);
  console.log('  ' + executable + ' ' + args.join(' '));

  const stepStartedAt = new Date().toISOString();
  const start = Date.now();
  let result;
  let spawnError = null;
  try {
    result = spawnSync(executable, args, {
      cwd: frontendRoot,
      encoding: 'utf8',
      env: {
        ...process.env,
        NO_COLOR: '1',
        FORCE_COLOR: '0',
      },
      timeout: invocation.timeoutMs,
      maxBuffer: maxBufferBytes,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (result.error) spawnError = result.error.message;
  } catch (error) {
    spawnError = error.message;
  }

  const stdout = typeof result?.stdout === 'string' ? result.stdout : '';
  const stderr = typeof result?.stderr === 'string' ? result.stderr : '';
  try {
    writeFileSync(join(stepDirectory, 'stdout.txt'), stdout, 'utf8');
    writeFileSync(join(stepDirectory, 'stderr.txt'), stderr, 'utf8');
    writeFileSync(
      join(stepDirectory, 'result.json'),
      JSON.stringify({
        startedAt: stepStartedAt,
        finishedAt: new Date().toISOString(),
        durationMs: Date.now() - start,
        exitCode: result?.status ?? null,
        signal: result?.signal ?? null,
        spawnError,
      }, null, 2) + '\n',
      'utf8',
    );
  } catch (error) {
    logWriteError = logWriteError
      ? logWriteError + '; could not persist step logs: ' + error.message
      : 'Could not persist step logs: ' + error.message;
    console.error('[static-audit] Could not persist step logs for ' + id + ': ' + error.message);
  }

  const exitCode = result?.status ?? null;
  const passed = exitCode === 0 && spawnError === null && logWriteError === null;
  const step = {
    id,
    status: passed ? 'passed' : 'failed',
    executable,
    args,
    startedAt: stepStartedAt,
    finishedAt: new Date().toISOString(),
    durationMs: Date.now() - start,
    exitCode,
    signal: result?.signal ?? null,
    spawnError,
    logWriteError,
    stdout: stdout.slice(0, 1000),
    stderr: stderr.slice(0, 1000),
    reportDirectory: relativePath(stepDirectory),
  };
  steps.push(step);
  persistSummary(false);

  console.log(
    '  ' + step.status.toUpperCase() +
    ' (exit=' + String(exitCode) +
    (step.signal ? ', signal=' + step.signal : '') +
    ', ' + step.durationMs + ' ms)',
  );
  if (spawnError) console.error('  spawn error: ' + spawnError);
  if (logWriteError) console.error('  log error: ' + logWriteError);
  return { ...step, fullStdout: stdout, fullStderr: stderr };
}

function runNpmTool(id, packageName, binary, args) {
  return runStep(id, 'npm', [
    'exec',
    '--yes',
    '--package=' + packageName,
    '--',
    binary,
    ...args,
  ]);
}

function writeRule(ruleDirectory, id, language, pattern) {
  const path = join(ruleDirectory, id + '-' + language.toLowerCase() + '.yml');
  const contents = [
    'id: ' + id,
    'language: ' + language,
    'rule:',
    '  pattern: ' + pattern,
    '',
  ].join('\n');
  writeFileSync(path, contents, 'utf8');
  return path;
}

function collectVueFiles(directory, relativePrefix, output = []) {
  let entries;
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch {
    return output;
  }
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('.')) continue;
    const fullPath = join(directory, entry.name);
    const localPath = relativePrefix ? relativePrefix + '/' + entry.name : entry.name;
    if (entry.isDirectory()) collectVueFiles(fullPath, localPath, output);
    else if (entry.isFile() && entry.name.endsWith('.vue')) output.push(localPath);
  }
  return output;
}

mkdirSync(outputDirectory, { recursive: true });
mkdirSync(join(outputDirectory, 'jscpd'), { recursive: true });
mkdirSync(join(outputDirectory, 'ast-grep', 'rules'), { recursive: true });

const reportHeader = [
  '# Frontend static remediation audit',
  '',
  'Run: ' + runId,
  'Started: ' + startedAt,
  'Node: ' + process.version + (nodeMajor === 26 ? '' : ' (UNSUPPORTED: frontend requires Node 26.x)'),
  'Pinned tools: jscpd ' + toolVersions.jscpd + ', Knip ' + toolVersions.knip + ', ast-grep ' + toolVersions.astGrep,
  '',
  'This is a read-only discovery run. It does not rewrite source, install permanent project dependencies, or modify package.json/package-lock.json.',
  'npm exec downloads pinned tools into npm cache when they are not already cached.',
  '',
].join('\n');
writeFileSync(join(outputDirectory, 'README.md'), reportHeader, 'utf8');

console.log('[static-audit] Writing results to ' + relativePath(outputDirectory));
console.log('[static-audit] Continuing after individual collector failures.');

runStep('runtime-node-version', process.execPath, ['--version']);
runStep('runtime-npm-version', 'npm', ['--version']);
runStep('git-revision', 'git', ['rev-parse', 'HEAD']);
runStep('git-branch', 'git', ['branch', '--show-current']);
runStep('git-status', 'git', ['status', '--short']);

if (nodeMajor !== 26) {
  const step = {
    id: 'runtime-contract',
    status: 'failed',
    exitCode: 1,
    signal: null,
    spawnError: 'The frontend declares Node 26.x; this run used ' + process.version + '.',
    logWriteError: null,
    reportDirectory: relativePath(outputDirectory),
  };
  steps.push(step);
  persistSummary(false);
  console.error('[static-audit] Runtime contract failed, but the collectors will still be attempted.');
}

const jscpdPackage = 'jscpd@' + toolVersions.jscpd;
const jscpdVersion = runNpmTool('jscpd-version', jscpdPackage, 'jscpd', ['--version']);
const jscpdFormats = runNpmTool('jscpd-supported-formats', jscpdPackage, 'jscpd', ['--list']);
runNpmTool('jscpd-effective-config', jscpdPackage, 'jscpd', ['--debug']);

const jscpdArgs = [
  'src',
  'tests',
  '--format=javascript,typescript,vue,css',
  '--cross-formats=javascript,typescript',
  '--skip-comments',
  '--min-tokens=50',
  '--min-lines=5',
  '--reporters=console,json',
  '--output=' + relativePath(join(outputDirectory, 'jscpd')),
  '--report-name=clone-census',
  '--threshold=100',
  '--fail-on-empty',
];
const cloneRun = runNpmTool('jscpd-clone-census', jscpdPackage, 'jscpd', jscpdArgs);

const normalizedArgs = [
  'src',
  'tests',
  '--format=javascript,typescript,vue,css',
  '--cross-formats=javascript,typescript',
  '--skip-comments',
  '--ignore-identifiers=consistent',
  '--min-tokens=50',
  '--min-lines=5',
  '--reporters=console,json',
  '--output=' + relativePath(join(outputDirectory, 'jscpd')),
  '--report-name=clone-census-identifiers-normalized',
  '--threshold=100',
  '--fail-on-empty',
];
const normalizedRun = runNpmTool(
  'jscpd-identifier-normalized-census',
  jscpdPackage,
  'jscpd',
  normalizedArgs,
);

if (jscpdVersion.status === 'passed' && jscpdFormats.status === 'passed') {
  const formats = jscpdFormats.fullStdout.toLowerCase();
  if (!formats.includes('vue')) {
    coverageWarnings.push('The pinned jscpd --list output did not advertise Vue support; inspect the format inventory and treat SFC clone coverage as missing.');
  }
}
if (cloneRun.status !== 'passed' || normalizedRun.status !== 'passed') {
  coverageWarnings.push('At least one jscpd census failed. Inspect its command, stdout, stderr, and tool-generated reports before interpreting coverage.');
}

const knipPackage = 'knip@' + toolVersions.knip;
runNpmTool('knip-version', knipPackage, 'knip', ['--version']);
runNpmTool('knip-debug-entrypoint-and-config-census', knipPackage, 'knip', [
  '--debug',
  '--no-progress',
  '--no-exit-code',
]);
runNpmTool('knip-json-reachability-census', knipPackage, 'knip', [
  '--no-progress',
  '--no-exit-code',
  '--include-entry-exports',
  '--reporter',
  'json',
  '--output-file',
  'json=' + relativePath(join(outputDirectory, 'knip-report.json')),
]);

const astPackage = '@ast-grep/cli@' + toolVersions.astGrep;
runNpmTool('ast-grep-version', astPackage, 'ast-grep', ['--version']);

const vueFiles = [
  ...collectVueFiles(join(frontendRoot, 'src'), 'src'),
  ...collectVueFiles(join(frontendRoot, 'tests'), 'tests'),
].sort();
writeFileSync(
  join(outputDirectory, 'vue-sfc-inventory.txt'),
  [
    'Vue SFC files under src/ and tests/: ' + vueFiles.length,
    '',
    'These files are parsed by the jscpd Vue format. They are not passed directly to ast-grep in this run.',
    'Use the Vue-aware parser/compiler in a subsequent semantic review before making claims about script or template reachability.',
    '',
    ...vueFiles,
    '',
  ].join('\n'),
  'utf8',
);

const astRules = [
  ['resize-observer-acquire', 'new ResizeObserver($CALLBACK)'],
  ['mutation-observer-acquire', 'new MutationObserver($CALLBACK)'],
  ['echarts-init-direct-name', 'echarts.init($$$ARGS)'],
  ['error-instance-check', '$ERROR instanceof Error'],
  ['promise-construction', 'new Promise($EXECUTOR)'],
  ['event-listener-add', '$TARGET.addEventListener($$$ARGS)'],
  ['event-listener-remove', '$TARGET.removeEventListener($$$ARGS)'],
  ['zero-initialized-ref', 'ref(0)'],
  ['timeout-acquisition', 'setTimeout($$$ARGS)'],
];

const ruleDirectory = join(outputDirectory, 'ast-grep', 'rules');
for (const [id, pattern] of astRules) {
  for (const language of ['TypeScript', 'JavaScript']) {
    const rulePath = writeRule(ruleDirectory, id, language, pattern);
    const resultPath = join(
      outputDirectory,
      'ast-grep',
      id + '-' + language.toLowerCase() + '.json',
    );
    runNpmTool(
      'ast-grep-' + id + '-' + language.toLowerCase(),
      astPackage,
      'ast-grep',
      [
        'scan',
        '--rule',
        relativePath(rulePath),
        '--json=pretty',
        '--inspect',
        'summary',
        'src',
        'tests',
      ],
    );
    const lastStep = steps[steps.length - 1];
    if (lastStep.status === 'passed') {
      const stepDir = join(outputDirectory, lastStep.id);
      const stdoutPath = join(stepDir, 'stdout.txt');
      try {
        const { readFileSync } = await import('node:fs');
        writeFileSync(resultPath, readFileSync(stdoutPath, 'utf8'), 'utf8');
      } catch (error) {
        lastStep.status = 'failed';
        lastStep.logWriteError = 'Could not materialize ast-grep JSON result: ' + error.message;
        persistSummary(false);
      }
    }
  }
}

const failedSteps = steps.filter((step) => step.status !== 'passed');
const finalSummary = persistSummary(true);
const finalReadme = [
  reportHeader.trimEnd(),
  '',
  '## Result',
  '',
  'Status: ' + finalSummary.status.toUpperCase(),
  'Completed: ' + finalSummary.finishedAt,
  'Steps: ' + steps.length,
  'Failed steps: ' + failedSteps.length,
  '',
  failedSteps.length === 0 ? 'All collection commands completed successfully.' : 'The following steps failed; all later independent steps were still attempted:',
  ...failedSteps.map((step) => '- ' + step.id + ' (exit ' + String(step.exitCode) + '): ' + String(step.spawnError ?? step.logWriteError ?? 'see stderr.txt')),
  '',
  '## Coverage caveats',
  '',
  ...coverageWarnings.map((warning) => '- ' + warning),
  '',
  '## Reading the reports',
  '',
  '- Each step has command.json, stdout.txt, stderr.txt, and result.json.',
  '- jscpd machine-readable reports are under jscpd/.',
  '- Knip JSON is knip-report.json; its resolved entrypoint/config census is in the Knip debug step stdout.',
  '- ast-grep rules are under ast-grep/rules/ and each match report is under ast-grep/.',
  '- vue-sfc-inventory.txt records SFC paths not parsed by ast-grep.',
  '- summary.json records all commands, versions, exit statuses, and failures.',
  '',
  'Do not delete source solely because a tool reports it as unused. Review dynamic entrypoints, Vue registrations, tests, exports, and the typed contracts first.',
  '',
].join('\n');
writeFileSync(join(outputDirectory, 'README.md'), finalReadme, 'utf8');

console.log('\n[static-audit] ' + finalSummary.status.toUpperCase());
console.log('[static-audit] Report: ' + relativePath(outputDirectory));
console.log('[static-audit] Steps: ' + steps.length + '; failures: ' + failedSteps.length);
if (failedSteps.length > 0) {
  console.error('[static-audit] Review summary.json and each failed step directory.');
  process.exitCode = 1;
}
