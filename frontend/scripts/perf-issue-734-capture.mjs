#!/usr/bin/env node
/**
 * Complete Issue #734 evidence producer.
 *
 * One invocation creates:
 * - the pure Node navigation/tree baseline;
 * - keyboard-autorepeat and tree-expand-collapse captures;
 * - two or more Chromium-Firefox-Firefox-Chromium ABBA blocks per workload;
 * - a durable campaign manifest and per-process stdout/stderr/event logs.
 *
 * The default campaign is exhaustive: a failed child capture is recorded and
 * independent matrix tasks continue. Preflight/infrastructure failures still
 * stop the campaign. Pass --fail-fast for targeted diagnosis.
 *
 * Run from frontend/:
 *   npm run perf:issue-734:capture
 *   npm run perf:issue-734:capture -- --out .benchmarks/issue-734/run-01
 *   npm run perf:issue-734:capture -- --connect http://localhost:9222
 *
 * License: Public Domain (The Unlicense)
 */
import { spawnOwnedChildProcess } from './perf-owned-child-process.ts';
import { createWriteStream } from 'node:fs';
import { finished } from 'node:stream/promises';
import { open, access, mkdir, rename, writeFile } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { firefox } from 'playwright-core';
import { inspectX11Display } from './perf-x11-display.mjs';
import {
  shouldContinueCampaign,
  summarizeCampaignOutcomes,
} from './perf-issue-734-campaign-policy.ts';
import { currentCaptureHostIdentity } from './perf-capture-host.mjs';

const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const scriptsRoot = join(frontendRoot, 'scripts');
const scenarios = ['keyboard-autorepeat', 'tree-expand-collapse'];
const abbaOrder = ['chromium', 'firefox', 'firefox', 'chromium'];
const defaultUrl = 'http://localhost:5173';

function usage() {
  process.stdout.write([
    'Issue #734 complete evidence producer',
    '',
    'Usage:',
    '  npm run perf:issue-734:capture -- [options]',
    '',
    'Options:',
    '  --out DIR                    New output directory (must not exist)',
    '  --url URL                    Running development app (default ' + defaultUrl + ')',
    '  --api-origin URL             Optional API origin override',
    '  --connect CDP_URL            Attach Chromium to a live CDP browser (binary path then remains unknown)',
    '  --chromium-executable PATH   Launch this Chromium/Chrome binary (default /usr/bin/chromium)',
    '  --firefox-executable PATH    Launch this Firefox binary (default Playwright-managed Firefox)',
    '  --headed                     Run both browser families headed (not with --connect)',
    '  --warmups N                  Unmeasured repetitions (default 1)',
    '  --repetitions N              Measured repetitions, minimum 5 (default 5)',
    '  --expansion-cycles N         Expand/collapse pairs per tree repetition (default 10)',
    '  --key-initial-delay-ms N     Initial keyboard repeat delay (default 195)',
    '  --key-repeat-hz N            Keyboard repeat frequency (default 62)',
    '  --blocks N                   Full ABBA blocks per scenario, minimum 2 (default 2)',
    '  --fail-fast                  Stop after the first failed child task (default: finish the matrix)',
    '',
    'The Node baseline uses the complete fixture mainline automatically.',
    'Each browser workload runs Chromium, Firefox, Firefox, Chromium per block.',
    'Chromium V8 CPU sampling and detailed V8 GC trace categories are enabled.',
    '',
  ].join('\n'));
}

function parseArguments(args) {
  const values = new Map();
  const switches = new Set();
  const switchesAllowed = new Set(['--headed', '--help', '--fail-fast']);
  const valuesAllowed = new Set([
    '--out', '--url', '--api-origin', '--connect', '--warmups',
    '--repetitions', '--expansion-cycles', '--key-initial-delay-ms',
    '--key-repeat-hz', '--blocks', '--chromium-executable', '--firefox-executable',
  ]);

  for (let index = 0; index < args.length; index += 1) {
    const token = args[index];
    if (switchesAllowed.has(token)) {
      if (switches.has(token)) throw new Error('Duplicate option: ' + token);
      switches.add(token);
      continue;
    }
    if (!valuesAllowed.has(token)) throw new Error('Unknown option: ' + token);
    if (values.has(token)) throw new Error('Duplicate option: ' + token);
    const value = args[index + 1];
    if (value === undefined || value.startsWith('--')) {
      throw new Error(token + ' requires a value.');
    }
    values.set(token, value);
    index += 1;
  }

  if (switches.has('--help')) return { help: true };

  function value(name, fallback) {
    return values.get(name) ?? fallback;
  }
  function integer(name, fallback, minimum) {
    const raw = value(name, String(fallback));
    if (!/^(0|[1-9][0-9]*)$/u.test(raw)) {
      throw new TypeError(name + ' must be a non-negative decimal integer; received ' + JSON.stringify(raw) + '.');
    }
    const parsed = Number(raw);
    if (!Number.isSafeInteger(parsed) || parsed < minimum) {
      throw new RangeError(name + ' must be a safe integer >= ' + minimum + '; received ' + raw + '.');
    }
    return parsed;
  }
  function positiveFinite(name, fallback) {
    const raw = value(name, String(fallback));
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      throw new RangeError(name + ' must be finite and positive; received ' + JSON.stringify(raw) + '.');
    }
    return parsed;
  }
  function absoluteUrl(name, fallback, protocols) {
    const raw = value(name, fallback);
    let parsed;
    try {
      parsed = new URL(raw);
    } catch {
      throw new TypeError(name + ' must be an absolute URL; received ' + JSON.stringify(raw) + '.');
    }
    if (!protocols.includes(parsed.protocol)) {
      throw new TypeError(name + ' must use ' + protocols.join(' or ') + '; received ' + parsed.protocol + '.');
    }
    return parsed.href;
  }

  const connectUrl = values.get('--connect') ?? null;
  if (connectUrl !== null) {
    let parsed;
    try {
      parsed = new URL(connectUrl);
    } catch {
      throw new TypeError('--connect must be an absolute CDP URL.');
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new TypeError('--connect must use HTTP or HTTPS.');
    }
  }
  if (connectUrl !== null && switches.has('--headed')) {
    throw new TypeError('--headed cannot be combined with --connect; the connected browser owns its display mode.');
  }
  const chromiumExecutableArgument = values.get('--chromium-executable') ?? null;
  const chromiumExecutableEnvironment = process.env.CHROMIUM_EXECUTABLE ?? null;
  if (connectUrl !== null && (chromiumExecutableArgument !== null || chromiumExecutableEnvironment !== null)) {
    throw new TypeError('--connect cannot be combined with --chromium-executable or CHROMIUM_EXECUTABLE; the attached browser owns its binary.');
  }
  const chromiumExecutablePath = resolve(
    chromiumExecutableArgument ?? chromiumExecutableEnvironment ?? '/usr/bin/chromium',
  );
  const chromiumExecutableSource = chromiumExecutableArgument !== null
    ? 'explicit-cli'
    : chromiumExecutableEnvironment !== null
      ? 'explicit-environment'
      : 'default-system';
  const firefoxExecutableArgument = values.get('--firefox-executable') ?? null;
  const firefoxExecutableEnvironment = process.env.FIREFOX_EXECUTABLE ?? null;
  const firefoxExecutablePath = resolve(
    firefoxExecutableArgument ?? firefoxExecutableEnvironment ?? firefox.executablePath(),
  );
  const firefoxExecutableSource = firefoxExecutableArgument !== null
    ? 'explicit-cli'
    : firefoxExecutableEnvironment !== null
      ? 'explicit-environment'
      : 'playwright-managed';

  const blocks = integer('--blocks', 2, 2);
  const expectedTaskCount = 1 + scenarios.length * blocks * abbaOrder.length;
  if (!Number.isSafeInteger(expectedTaskCount)) {
    throw new RangeError('--blocks produces a campaign task count outside the safe integer range.');
  }

  return {
    help: false,
    outputRoot: resolve(process.cwd(), value(
      '--out',
      join('.benchmarks', 'issue-734', new Date().toISOString().replace(/[:.]/gu, '-')),
    )),
    url: absoluteUrl('--url', defaultUrl, ['http:', 'https:']),
    apiOrigin: values.has('--api-origin')
      ? absoluteUrl('--api-origin', defaultUrl, ['http:', 'https:'])
      : null,
    connectUrl,
    headed: switches.has('--headed'),
    chromiumExecutablePath,
    chromiumExecutableSource,
    chromiumExecutableArgument,
    firefoxExecutablePath,
    firefoxExecutableSource,
    firefoxExecutableArgument,
    warmups: integer('--warmups', 1, 0),
    repetitions: integer('--repetitions', 5, 5),
    expansionCycles: integer('--expansion-cycles', 10, 1),
    keyInitialDelayMs: positiveFinite('--key-initial-delay-ms', 195),
    keyRepeatHz: positiveFinite('--key-repeat-hz', 62),
    blocks,
    failFast: switches.has('--fail-fast'),
  };
}

function relativeOutputPath(root, path) {
  return relative(root, path).split(sep).join('/');
}

async function writeManifest(manifestPath, manifest) {
  const temporaryPath = manifestPath + '.' + process.pid + '.tmp';
  await writeFile(temporaryPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  await rename(temporaryPath, manifestPath);
}

function printAnalyzerCommand(outputRoot) {
  process.stdout.write('[perf:#734:capture] analyse with: npm run perf:issue-734:analyze -- --input "' +
    outputRoot + '"\n');
}

function installProducerOutputLogs(outputRoot) {
  const logsDirectory = join(outputRoot, 'logs');
  const stdoutPath = join(logsDirectory, 'producer.stdout.log');
  const stderrPath = join(logsDirectory, 'producer.stderr.log');
  const originalStdoutWrite = process.stdout.write.bind(process.stdout);
  const originalStderrWrite = process.stderr.write.bind(process.stderr);
  let logFailure = null;

  const stdoutLog = createWriteStream(stdoutPath, { flags: 'wx' });
  const stderrLog = createWriteStream(stderrPath, { flags: 'wx' });
  const stdoutFinished = finished(stdoutLog).catch(error => {
    logFailure ??= 'producer stdout log failed: ' + error.message;
  });
  const stderrFinished = finished(stderrLog).catch(error => {
    logFailure ??= 'producer stderr log failed: ' + error.message;
  });
  stdoutLog.on('error', error => {
    logFailure ??= 'producer stdout log failed: ' + error.message;
  });
  stderrLog.on('error', error => {
    logFailure ??= 'producer stderr log failed: ' + error.message;
  });

  process.stdout.write = function writeStdout(chunk, encoding, callback) {
    if (logFailure === null) stdoutLog.write(chunk, encoding);
    return originalStdoutWrite(chunk, encoding, callback);
  };
  process.stderr.write = function writeStderr(chunk, encoding, callback) {
    if (logFailure === null) stderrLog.write(chunk, encoding);
    return originalStderrWrite(chunk, encoding, callback);
  };

  return async function closeProducerOutputLogs() {
    process.stdout.write = originalStdoutWrite;
    process.stderr.write = originalStderrWrite;
    stdoutLog.end();
    stderrLog.end();
    await Promise.all([stdoutFinished, stderrFinished]);
    if (logFailure !== null) throw new Error(logFailure);
  };
}

async function writeAll(file, buffer) {
  let offset = 0;
  while (offset < buffer.byteLength) {
    const { bytesWritten } = await file.write(buffer, offset, buffer.byteLength - offset);
    if (bytesWritten <= 0) throw new Error('diagnostic log write made no forward progress.');
    offset += bytesWritten;
  }
}

async function preflight(options) {
  let x11Display = null;
  if (options.headed) {
    const display = inspectX11Display();
    if (display.kind === 'rejected') {
      throw new Error('Headed capture requires an attested X11 display: ' + display.reason);
    }
    x11Display = display.evidence;
  }

  if (Number(process.versions.node.split('.')[0]) < 26) {
    throw new Error('Issue #734 capture requires Node.js 26 or newer; running ' + process.versions.node + '.');
  }

  const response = await fetch(options.url, { signal: AbortSignal.timeout(10_000) });
  await response.body?.cancel();
  if (!response.ok) {
    throw new Error('Development server preflight returned HTTP ' + response.status + ' for ' + options.url + '.');
  }

  await access(options.firefoxExecutablePath, fsConstants.X_OK).catch(() => {
    throw new Error('Firefox executable is unavailable: ' + options.firefoxExecutablePath + '. Install the repository Playwright Firefox browser or select an executable with --firefox-executable.');
  });

  if (options.connectUrl === null) {
    await access(options.chromiumExecutablePath, fsConstants.X_OK).catch(() => {
      throw new Error('Chromium executable is unavailable: ' + options.chromiumExecutablePath + '. Select a valid --chromium-executable or use --connect URL.');
    });
  }

  await access(join(scriptsRoot, 'keyboard-tree-baseline.mjs'), fsConstants.R_OK);
  await access(join(scriptsRoot, 'perf-capture.mjs'), fsConstants.R_OK);
  await access(join(scriptsRoot, 'perf-capture-firefox.mjs'), fsConstants.R_OK);
  return { x11Display };
}

let activeChild = null;
let receivedSignal = null;
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.once(signal, () => {
    receivedSignal = signal;
    activeChild?.signal(signal);
  });
}

/** @returns {import('./perf-issue-734-campaign-policy.ts').CampaignTaskOutcome} */
async function runChildTask(manifest, manifestPath, outputRoot, taskSpec) {
  const sequence = manifest.tasks.length + 1;
  const id = String(sequence).padStart(3, '0') + '-' + taskSpec.id;
  const logsDirectory = join(outputRoot, 'logs');
  const stdoutPath = join(logsDirectory, id + '.stdout.log');
  const stderrPath = join(logsDirectory, id + '.stderr.log');
  const eventsPath = join(logsDirectory, id + '.events.jsonl');
  const task = {
    id,
    kind: taskSpec.kind,
    browser: taskSpec.browser ?? null,
    scenario: taskSpec.scenario ?? null,
    status: 'running',
    command: [process.execPath, taskSpec.script, ...taskSpec.args],
    cwd: frontendRoot,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    durationMs: null,
    exitCode: null,
    signal: null,
    pid: null,
    spawnError: null,
    logError: null,
    stdoutBytes: 0,
    stderrBytes: 0,
    stdoutLog: relativeOutputPath(outputRoot, stdoutPath),
    stderrLog: relativeOutputPath(outputRoot, stderrPath),
    eventsLog: relativeOutputPath(outputRoot, eventsPath),
  };
  manifest.tasks.push(task);
  await writeManifest(manifestPath, manifest);

  await mkdir(logsDirectory, { recursive: true });
  let stdoutFile;
  let stderrFile;
  let eventsFile;
  try {
    stdoutFile = await open(stdoutPath, 'wx');
    stderrFile = await open(stderrPath, 'wx');
    eventsFile = await open(eventsPath, 'wx');
  } catch (error) {
    await Promise.all([stdoutFile?.close(), stderrFile?.close(), eventsFile?.close()]);
    task.status = 'failed';
    task.finishedAt = new Date().toISOString();
    task.logError = 'unable to create diagnostic logs: ' + (error instanceof Error ? error.message : String(error));
    await writeManifest(manifestPath, manifest);
    throw new Error(task.id + ' could not create diagnostic logs: ' + task.logError);
  }
  let outputQueue = Promise.resolve();
  let outputError = null;
  let eventSequence = 0;
  let spawnError = null;
  const started = process.hrtime.bigint();

  let child;
  try {
    child = spawnOwnedChildProcess(process.execPath, [taskSpec.script, ...taskSpec.args], {
      cwd: frontendRoot,
      env: process.env,
    });
    activeChild = child;
    task.pid = child.pid ?? null;
  } catch (error) {
    spawnError = error instanceof Error ? error.message : String(error);
  }

  function recordChunk(streamName, chunk) {
    const isStdout = streamName === 'stdout';
    if (isStdout) {
      task.stdoutBytes += chunk.length;
      process.stdout.write(chunk);
    } else {
      task.stderrBytes += chunk.length;
      process.stderr.write(chunk);
    }
    if (outputError !== null) return;
    const event = JSON.stringify({
      sequence: ++eventSequence,
      monotonicTimeNs: process.hrtime.bigint().toString(),
      stream: streamName,
      text: chunk.toString('utf8'),
    }) + '\n';
    outputQueue = outputQueue.then(async () => {
      await writeAll(isStdout ? stdoutFile : stderrFile, chunk);
      await writeAll(eventsFile, Buffer.from(event, 'utf8'));
    }).catch(error => {
      outputError = error instanceof Error ? error.message : String(error);
      if (child) child.signal('SIGTERM');
    });
  }

  let exit = { code: null, signal: null };
  if (child) {
    child.stdout.on('data', chunk => recordChunk('stdout', chunk));
    child.stderr.on('data', chunk => recordChunk('stderr', chunk));
    child.onError(error => {
      spawnError = error instanceof Error ? error.message : String(error);
    });
    exit = await child.closed;
  }

  await outputQueue;
  await Promise.all([
    stdoutFile.close(),
    stderrFile.close(),
    eventsFile.close(),
  ]);
  activeChild = null;

  task.finishedAt = new Date().toISOString();
  task.durationMs = Number(process.hrtime.bigint() - started) / 1_000_000;
  task.exitCode = exit.code;
  task.signal = exit.signal;
  task.spawnError = spawnError;
  task.logError = outputError;
  task.status = (
    spawnError === null &&
    outputError === null &&
    exit.code === 0 &&
    exit.signal === null
  ) ? 'succeeded' : 'failed';

  await writeManifest(manifestPath, manifest);
  if (task.status !== 'succeeded') {
    const problems = [
      spawnError === null ? null : 'spawn failed: ' + spawnError,
      outputError === null ? null : 'diagnostic logging failed: ' + outputError,
      exit.code === 0 ? null : 'exit code: ' + String(exit.code),
      exit.signal === null ? null : 'signal: ' + exit.signal,
    ].filter(Boolean);
    return {
      kind: outputError === null ? 'failed' : 'infrastructure-failure',
      taskId: task.id,
      reason: task.id + ' failed (' + problems.join('; ') + '). Logs: ' +
        task.stdoutLog + ', ' + task.stderrLog + ', ' + task.eventsLog,
    };
  }
  return { kind: 'succeeded', taskId: task.id };
}

async function main() {
  let options;
  try {
    options = parseArguments(process.argv.slice(2));
  } catch (error) {
    process.stderr.write('[perf:#734:capture] argument error: ' +
      (error instanceof Error ? error.message : String(error)) + '\n');
    usage();
    process.exitCode = 2;
    return;
  }
  if (options.help) {
    usage();
    return;
  }

  const parentDirectory = dirname(options.outputRoot);
  await mkdir(parentDirectory, { recursive: true });
  try {
    await mkdir(options.outputRoot, { recursive: false });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'EEXIST') {
      throw new Error('Output directory already exists; refusing to mix or overwrite campaign data: ' + options.outputRoot);
    }
    throw error;
  }

  const logsDirectory = join(options.outputRoot, 'logs');
  await mkdir(logsDirectory, { recursive: true });
  const closeProducerLogs = installProducerOutputLogs(options.outputRoot);
  const manifestPath = join(options.outputRoot, 'campaign-manifest.json');
  const expectedTaskCount = 1 + scenarios.length * options.blocks * abbaOrder.length;
  const manifest = {
    schemaVersion: 2,
    benchmark: 'issue-734-capture-campaign',
    captureHost: currentCaptureHostIdentity(),
    status: 'running',
    startedAt: new Date().toISOString(),
    finishedAt: null,
    outputRoot: options.outputRoot,
    expectedTaskCount,
    nodeBaselinePath: 'node-baseline.json',
    producerStdoutLog: 'logs/producer.stdout.log',
    producerStderrLog: 'logs/producer.stderr.log',
    configuration: {
      url: options.url,
      apiOrigin: options.apiOrigin,
      warmups: options.warmups,
      repetitions: options.repetitions,
      expansionCycles: options.expansionCycles,
      keyInitialDelayMs: options.keyInitialDelayMs,
      keyRepeatHz: options.keyRepeatHz,
      blocksPerScenario: options.blocks,
      scenarios,
      browserOrderPerBlock: abbaOrder,
      chromiumCpuProfile: true,
      chromiumDetailedGcCategory: true,
      chromiumMode: options.connectUrl !== null ? 'connected-cdp' : options.headed ? 'headed' : 'headless',
      firefoxMode: options.headed ? 'headed' : 'headless',
      chromiumConnectUrl: options.connectUrl,
      chromiumExecutable: options.connectUrl !== null
        ? { kind: 'cdp-attached', path: null }
        : {
            kind: 'launched',
            path: options.chromiumExecutablePath,
            source: options.chromiumExecutableSource,
          },
      firefoxExecutable: options.firefoxExecutableSource === 'playwright-managed'
        ? { kind: 'playwright-managed', path: options.firefoxExecutablePath }
        : {
            kind: 'explicit-path',
            path: options.firefoxExecutablePath,
            source: options.firefoxExecutableSource,
          },
    },
    runtime: {
      node: process.versions.node,
      v8: process.versions.v8,
      platform: process.platform,
      architecture: process.arch,
    },
    tasks: [],
    failure: null,
  };
  await writeManifest(manifestPath, manifest);

  process.stdout.write('[perf:#734:capture] output=' + options.outputRoot + '\n');
  process.stdout.write('[perf:#734:capture] workloads=' + scenarios.join(', ') +
    '; ABBA blocks per workload=' + options.blocks + '; expected tasks=' + expectedTaskCount + '\n');

  /** @type {import('./perf-issue-734-campaign-policy.ts').CampaignTaskOutcome[]} */
  const taskOutcomes = [];
  const failurePolicy = options.failFast ? 'fail-fast' : 'continue';
  async function runCampaignTask(taskSpec) {
    const outcome = await runChildTask(manifest, manifestPath, options.outputRoot, taskSpec);
    taskOutcomes.push(outcome);
    return shouldContinueCampaign(outcome, failurePolicy);
  }

  try {
    const preflightEvidence = await preflight(options);
    manifest.configuration.x11Display = preflightEvidence.x11Display;
    await writeManifest(manifestPath, manifest);
    if (receivedSignal !== null) {
      throw new Error('Campaign interrupted by ' + receivedSignal + '.');
    }

    const baselineArgs = [
      '--navigation-steps', 'auto',
      '--warmups', String(options.warmups),
      '--repetitions', String(options.repetitions),
      '--cycles', String(options.expansionCycles),
      '--json-out', join(options.outputRoot, 'node-baseline.json'),
    ];
    const continueAfterBaseline = await runCampaignTask({
      id: 'node-baseline',
      kind: 'node-baseline',
      script: join(scriptsRoot, 'keyboard-tree-baseline.mjs'),
      args: baselineArgs,
    });

    if (continueAfterBaseline) {
      campaignTasks: for (const scenario of scenarios) {
        for (let block = 1; block <= options.blocks; block += 1) {
          for (const browser of abbaOrder) {
            if (receivedSignal !== null) {
              throw new Error('Campaign interrupted by ' + receivedSignal + '.');
            }
            const script = browser === 'chromium'
              ? join(scriptsRoot, 'perf-capture.mjs')
              : join(scriptsRoot, 'perf-capture-firefox.mjs');
            const args = [
              scenario,
              '--out', options.outputRoot,
              '--url', options.url,
              '--warmups', String(options.warmups),
              '--repetitions', String(options.repetitions),
              '--expansion-cycles', String(options.expansionCycles),
            ];
            if (options.apiOrigin !== null) args.push('--api-origin', options.apiOrigin);
            if (scenario === 'keyboard-autorepeat') {
              args.push('--key-initial-delay-ms', String(options.keyInitialDelayMs));
              args.push('--key-repeat-hz', String(options.keyRepeatHz));
            }
            if (browser === 'chromium') {
              args.push('--cpu-profile');
              if (options.connectUrl !== null) {
                args.push('--connect', options.connectUrl);
              } else if (options.chromiumExecutableArgument !== null) {
                args.push('--executable', options.chromiumExecutableArgument);
              }
              if (options.headed) args.push('--headed');
            } else {
              if (options.firefoxExecutableArgument !== null) {
                args.push('--executable', options.firefoxExecutableArgument);
              }
              if (!options.headed) args.push('--headless');
            }
            const label = scenario + '-block-' + block + '-' + browser;
            const continueAfterCapture = await runCampaignTask({
              id: label,
              kind: 'browser-capture',
              browser,
              scenario,
              script,
              args,
            });
            if (!continueAfterCapture) break campaignTasks;
          }
        }
      }
    }

    if (receivedSignal !== null) {
      throw new Error('Campaign interrupted by ' + receivedSignal + '.');
    }
    const campaignSummary = summarizeCampaignOutcomes(taskOutcomes);
    manifest.status = campaignSummary.kind === 'completed' ? 'completed' : 'failed';
    manifest.finishedAt = new Date().toISOString();
    if (campaignSummary.kind === 'failed') {
      manifest.failure = {
        kind: campaignSummary.failureKind,
        message: campaignSummary.failures.length + ' campaign task(s) failed.',
        failedTaskIds: [...campaignSummary.failedTaskIds],
        failures: [...campaignSummary.failures],
        failurePolicy,
        expectedTaskCount,
        attemptedTaskCount: campaignSummary.taskCount,
      };
    }
    await writeManifest(manifestPath, manifest);
    if (campaignSummary.kind === 'failed') {
      const stoppingReason = campaignSummary.failureKind === 'campaign-infrastructure-failure'
        ? 'stopped after diagnostic-storage infrastructure failure'
        : options.failFast
          ? 'stopped by --fail-fast after a child-task failure'
          : 'finished the full task matrix with child-task failures';
      process.stderr.write('[perf:#734:capture] ' + stoppingReason + '; ' +
        campaignSummary.failures.length + ' failed task(s); attempted ' +
        campaignSummary.taskCount + '/' + expectedTaskCount + '.\n');
      for (const failure of campaignSummary.failures) {
        process.stderr.write('  - ' + failure.taskId + ': ' + failure.reason + '\n');
      }
      process.stderr.write('[perf:#734:capture] raw artefacts and diagnostics are preserved in ' +
        options.outputRoot + '\n');
      printAnalyzerCommand(options.outputRoot);
      process.exitCode = 1;
    } else {
      process.stdout.write('[perf:#734:capture] completed ' + manifest.tasks.length +
        ' tasks. Raw traces, raw Gecko profiles, sidecars, Node baseline, manifest, and logs are in ' +
        options.outputRoot + '\n');
      printAnalyzerCommand(options.outputRoot);
    }
  } catch (error) {
    manifest.status = receivedSignal !== null ? 'interrupted' : 'failed';
    manifest.finishedAt = new Date().toISOString();
    manifest.failure = {
      kind: receivedSignal !== null ? 'campaign-interrupted' : 'campaign-execution',
      message: error instanceof Error ? error.message : String(error),
      name: error instanceof Error ? error.name : 'NonErrorThrown',
      signal: receivedSignal,
      failedTaskIds: manifest.tasks
        .filter(task => task.status === 'failed')
        .map(task => task.id),
    };
    await writeManifest(manifestPath, manifest);
    process.stderr.write('[perf:#734:capture] STOPPED: ' + manifest.failure.message + '\n');
    process.stderr.write('[perf:#734:capture] diagnostics preserved in ' + options.outputRoot + '\n');
    printAnalyzerCommand(options.outputRoot);
    process.exitCode = receivedSignal === 'SIGINT' ? 130
      : receivedSignal === 'SIGTERM' ? 143
        : receivedSignal === 'SIGHUP' ? 129 : 1;
  }
  try {
    await closeProducerLogs();
  } catch (error) {
    process.stderr.write('[perf:#734:capture] diagnostic log finalization failed: ' +
      (error instanceof Error ? error.message : String(error)) + '\n');
    process.exitCode = 1;
  }
}

main().catch(error => {
  process.stderr.write('[perf:#734:capture] fatal: ' +
    (error instanceof Error ? error.stack ?? error.message : String(error)) + '\n');
  process.exitCode = 1;
});
