#!/usr/bin/env node
/**
 * Analyze one local Issue #745 Firefox capture without uploading its raw profile.
 *
 * Usage:
 *   node scripts/perf-issue-745-firefox-analyze.mjs \
 *     --input "$HOME/w/issue-745-memory/firefox-bidi"
 *
 * Optional:
 *   --out "$HOME/w/issue-745-memory/firefox-bidi/analysis"
 *   --top 20
 *
 * License: Public Domain (The Unlicense)
 */
import { createHash } from 'node:crypto';
import {
  lstat,
  mkdir,
  readFile,
  readdir,
  realpath,
  stat,
  writeFile,
} from 'node:fs/promises';
import { basename, isAbsolute, relative, resolve, sep } from 'node:path';
import { errorToMessage } from '../src/lib/error-message.ts';
import {
  summarizeIssue745FirefoxCapture,
  validateIssue745FirefoxCaptureAttestation,
} from './issue-745-firefox-analysis.ts';

function usage() {
  process.stdout.write([
    'Analyze one local Issue #745 Firefox capture.',
    '',
    'Usage:',
    '  node scripts/perf-issue-745-firefox-analyze.mjs --input <capture-directory> [--out <directory>] [--top <count>]',
    '',
    'The input directory must contain exactly one matching trio:',
    '  *.profile.json  *.memory.json  *.isolation.json',
    '',
    'The raw Gecko profile and raw about:memory report are read locally and are',
    'not copied into the generated JSON or Markdown evidence.',
    '',
  ].join('\n'));
}

function parseArguments(argv) {
  const values = { input: null, out: null, top: 20, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--help' || argument === '-h') {
      values.help = true;
      continue;
    }
    const next = argv[index + 1];
    if (next === undefined || next.startsWith('--')) {
      throw new TypeError('Expected a value after ' + argument + '.');
    }
    if (argument === '--input') {
      values.input = next;
    } else if (argument === '--out') {
      values.out = next;
    } else if (argument === '--top') {
      const top = Number(next);
      if (!Number.isSafeInteger(top) || top < 1 || top > 100) {
        throw new RangeError('--top must be an integer between 1 and 100.');
      }
      values.top = top;
    } else {
      throw new TypeError('Unknown argument: ' + argument);
    }
    index += 1;
  }
  if (!values.help && values.input === null) {
    throw new TypeError('--input <capture-directory> is required.');
  }
  return values;
}

function isPathInside(parent, child) {
  const relativePath = relative(parent, child);
  return relativePath === '' ||
    (!relativePath.startsWith('..' + sep) && relativePath !== '..' && !isAbsolute(relativePath));
}

async function verifiedFile(root, filename, description) {
  const candidate = resolve(root, filename);
  const info = await lstat(candidate);
  if (!info.isFile() || info.isSymbolicLink()) {
    throw new TypeError(description + ' must be a regular, non-symlink file.');
  }
  const actual = await realpath(candidate);
  if (!isPathInside(root, actual)) {
    throw new TypeError(description + ' resolves outside the capture directory.');
  }
  return { path: actual, bytes: info.size };
}

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function parseJson(buffer, description) {
  try {
    return JSON.parse(buffer.toString('utf8'));
  } catch (error) {
    throw new TypeError(description + ' is not valid UTF-8 JSON: ' +
      errorToMessage(error));
  }
}

function byteLabel(value) {
  if (value === 0) return '0 B';
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let amount = value;
  let unitIndex = 0;
  while (Math.abs(amount) >= 1024 && unitIndex < units.length - 1) {
    amount /= 1024;
    unitIndex += 1;
  }
  return amount.toFixed(unitIndex === 0 ? 0 : 2) + ' ' + units[unitIndex];
}

function escapeMarkdown(value) {
  return String(value).replaceAll('|', '\\|').replaceAll('\n', ' ');
}

function renderTable(headers, rows) {
  const lines = [
    '| ' + headers.map(escapeMarkdown).join(' | ') + ' |',
    '| ' + headers.map(() => '---').join(' | ') + ' |',
  ];
  for (const row of rows) {
    lines.push('| ' + row.map(escapeMarkdown).join(' | ') + ' |');
  }
  return lines.join('\n');
}

function renderMarkdown(report) {
  const allocationScopeLabel = report.allocations.scope.kind === 'full-scenario'
    ? 'full scenario envelope'
    : 'measured repetitions only';
  const scenarioEnvelope = report.allocations.scope.kind === 'full-scenario'
    ? report.allocations.scope.envelope
    : null;
  const lines = [
    '# Issue #745 Firefox allocation and retained-memory analysis',
    '',
    '## Capture admission',
    '',
    '- Browser: Firefox ' + report.attestation.browserVersion,
    '- Scenario: ' + report.attestation.scenario,
    '- App origin: ' + report.attestation.appOrigin,
    '- Isolation: admitted; ' + report.attestation.apiRequestCount + ' stubbed API requests, ' +
      report.attestation.webSocketCount + ' app HMR WebSocket(s), ' +
      report.attestation.externalReadRefusalCount + ' refused external reads.',
    '- Privileged memory-report channel: same-process WebDriver BiDi over loopback.',
    '',
    '### Raw input provenance',
    '',
    renderTable(
      ['Artifact', 'Bytes', 'SHA-256'],
      Object.entries(report.sourceFiles).map(([name, file]) => [
        name,
        String(file.bytes),
        file.sha256,
      ]),
    ),
    '',
    'The raw profile and raw about:memory text are not included in this report.',
    '',
    '## Workload window',
    '',
    '- Allocation scope: ' + allocationScopeLabel,
    '- Scenario envelope status: ' + (
      scenarioEnvelope === null
        ? 'unavailable; ' + report.allocations.scope.reason
        : 'admitted'
    ),
    '- Root-relative interval: ' + (
      scenarioEnvelope === null
        ? 'unavailable'
        : scenarioEnvelope.startMs.toFixed(3) + '–' + scenarioEnvelope.endMs.toFixed(3) + ' ms'
    ),
    '- Envelope duration: ' + (
      scenarioEnvelope === null
        ? 'unavailable'
        : scenarioEnvelope.durationMs.toFixed(3) + ' ms'
    ),
    '- Expected measured repetitions (isolation audit): ' + report.attestation.expectedRepetitionCount,
    '- Measured per-repetition window admission: ' + report.allocations.measuredWindowStatus,
    '- Gecko User Timing decode: ' + report.profile.measuredWindowStatus,
    '',
  ];
  if (report.allocations.measuredWindowProblems.length > 0) {
    lines.push('Measured-window problems:');
    for (const problem of report.allocations.measuredWindowProblems) lines.push('- ' + problem);
    lines.push('');
  }
  if (report.allocations.measuredWindows.length > 0) {
    lines.push('### Allocation samples per measured repetition', '');
    lines.push(renderTable(
      ['Sample', 'Duration (ms)', 'Allocation records', 'Estimated sampled bytes'],
      report.allocations.measuredWindows.map(window => [
        window.sampleName,
        window.durationMs.toFixed(3),
        String(window.allocationCount),
        byteLabel(window.estimatedSampledBytes),
      ]),
    ));
    lines.push('');
  }

  lines.push(
    '## JS allocation samples',
    '',
    'Allocation classification, nursery totals, stack rankings, and process/thread breakdowns use the selected scope: ' + allocationScopeLabel + '.',
    '',
    renderTable(
      ['Scope', 'Records', 'Estimated sampled byte weight'],
      [
        ['Entire Gecko profile', String(report.allocations.allocationRecordsInProfile), byteLabel(report.allocations.estimatedSampledBytesInProfile)],
        ['Full scenario envelope', report.allocations.allocationRecordsInScenario === null ? 'unavailable' : String(report.allocations.allocationRecordsInScenario), report.allocations.estimatedSampledBytesInScenario === null ? 'unavailable' : byteLabel(report.allocations.estimatedSampledBytesInScenario)],
        ['Selected allocation scope (' + allocationScopeLabel + ')', String(report.allocations.allocationRecordsInSelectedScope), byteLabel(report.allocations.estimatedSampledBytesInSelectedScope)],
        ['Measured repetitions', report.allocations.allocationRecordsInMeasuredWindows === null ? 'not admitted' : String(report.allocations.allocationRecordsInMeasuredWindows), report.allocations.estimatedSampledBytesInMeasuredWindows === null ? 'not admitted' : byteLabel(report.allocations.estimatedSampledBytesInMeasuredWindows)],
        ['Scenario outside measured windows', report.allocations.allocationRecordsInScenarioOutsideMeasuredWindows === null ? 'unavailable' : String(report.allocations.allocationRecordsInScenarioOutsideMeasuredWindows), report.allocations.estimatedSampledBytesInScenarioOutsideMeasuredWindows === null ? 'unavailable' : byteLabel(report.allocations.estimatedSampledBytesInScenarioOutsideMeasuredWindows)],
        ['Before scenario', report.allocations.allocationRecordsBeforeScenario === null ? 'unavailable' : String(report.allocations.allocationRecordsBeforeScenario), 'excluded'],
        ['After scenario', report.allocations.allocationRecordsAfterScenario === null ? 'unavailable' : String(report.allocations.allocationRecordsAfterScenario), 'excluded'],
      ],
    ),
    '',
    renderTable(
      ['Allocation classification', 'Records', 'Estimated sampled byte weight'],
      [
        ['Nursery at allocation', String(report.allocations.nursery.allocationRecords), byteLabel(report.allocations.nursery.estimatedSampledBytes)],
        ['Non-nursery at allocation', String(report.allocations.nonNursery.allocationRecords), byteLabel(report.allocations.nonNursery.estimatedSampledBytes)],
      ],
    ),
    '',
    '### Top allocation classes (' + allocationScopeLabel + ')',
    '',
    renderTable(
      ['Class', 'Records', 'Estimated sampled bytes'],
      report.allocations.byClass.map(item => [item.name, String(item.sampleCount), byteLabel(item.estimatedSampledBytes)]),
    ),
    '',
    '### Top allocation types',
    '',
    renderTable(
      ['Type', 'Records', 'Estimated sampled bytes'],
      report.allocations.byType.map(item => [item.name, String(item.sampleCount), byteLabel(item.estimatedSampledBytes)]),
    ),
    '',
    '### Top allocation stacks',
    '',
  );
  for (const stack of report.allocations.topStacks) {
    lines.push(
      '- ' + stack.sampleCount + ' records; ' + byteLabel(stack.estimatedSampledBytes) + ': ' +
      (stack.framesLeafToRoot === null ? '(stack unavailable)' : stack.framesLeafToRoot.join(' ← ')),
    );
  }
  lines.push('', '### Allocation records by process/thread', '');
  lines.push(renderTable(
    ['Process', 'Thread', 'PID', 'TID', 'Records', 'Estimated sampled bytes'],
    report.allocations.byThread.map(item => [
      item.process,
      item.thread,
      item.pid === null ? 'unknown' : String(item.pid),
      item.tid === null ? 'unknown' : String(item.tid),
      String(item.allocationRecords),
      byteLabel(item.estimatedSampledBytes),
    ]),
  ));
  lines.push('');

  lines.push(
    '## about:memory retained-memory observations',
    '',
    'Both reports were captured after global heap minimization. The app-origin subtree is selected from explicit → window-objects → top(app origin).',
    '',
    renderTable(
      ['Measurement', 'Baseline', 'Post-scenario', 'Delta'],
      [
        ['explicit', byteLabel(report.retainedMemory.baseline.explicitBytes), byteLabel(report.retainedMemory.postScenario.explicitBytes), byteLabel(report.retainedMemory.deltaBytes.explicit)],
        ['window-objects', byteLabel(report.retainedMemory.baseline.windowObjectsBytes), byteLabel(report.retainedMemory.postScenario.windowObjectsBytes), byteLabel(report.retainedMemory.deltaBytes.windowObjects)],
        ['top(app origin)', byteLabel(report.retainedMemory.baseline.appTopBytes), byteLabel(report.retainedMemory.postScenario.appTopBytes), byteLabel(report.retainedMemory.deltaBytes.appTop)],
      ],
    ),
    '',
    '### App-origin subtrees',
    '',
  );
  for (const [phase, snapshot] of [
    ['Baseline', report.retainedMemory.baseline],
    ['Post-scenario', report.retainedMemory.postScenario],
  ]) {
    lines.push('#### ' + phase + ' (' + snapshot.measuredAt + ')', '');
    for (const appNode of snapshot.appTopNodes) {
      lines.push('- ' + appNode.label + ': ' + byteLabel(appNode.bytes) + ' (' + appNode.percent + ')');
      for (const child of appNode.largestDescendants) {
        lines.push('  - ' + child.label + ': ' + byteLabel(child.bytes));
      }
    }
    lines.push('');
  }

  lines.push('## Gecko GC/CC evidence', '');
  let gcWindowCount = 0;
  for (const thread of report.profile.gcByThread) {
    lines.push(
      '### ' + (thread.process ?? '(unknown process)') + ' / ' + thread.thread +
      ' (PID ' + (thread.pid ?? 'unknown') + ', TID ' + (thread.tid ?? 'unknown') + ')',
      '',
    );
    for (const category of thread.gcCategories) {
      lines.push(
        '- Sampled category ' + category.category + ' / ' + (category.subcategory ?? 'Other') +
        ': ' + category.samples + ' samples; ' +
        (category.estimatedSampledMs === null ? 'sampled-time estimate unavailable' : category.estimatedSampledMs.toFixed(3) + ' ms nominal sample weight') + '.',
      );
    }
    for (const marker of thread.gcMarkerCandidates) {
      lines.push('- GC marker candidate ' + marker.name + ': ' + marker.count + ' record(s).');
    }
    for (const window of thread.measuredWindows) {
      gcWindowCount += 1;
      lines.push('- ' + window.sampleName + ':');
      for (const marker of window.gcMarkerCounts) {
        lines.push('  - ' + marker.name + ' / ' + marker.phase + ': ' + marker.count + ' marker(s).');
      }
      for (const interval of window.gcMarkerIntervals) {
        lines.push(
          '  - ' + interval.name + ' / ' + (interval.category ?? 'uncategorized') +
          ': ' + interval.matchedIntervalCount + ' matched interval(s), ' +
          interval.clippedDurationMs.totalMs.toFixed(3) + ' ms summed individual spans; ' +
          interval.boundaryClippedIntervalCount + ' boundary-clipped.',
        );
      }
    }
    lines.push('');
  }
  if (gcWindowCount === 0) {
    lines.push('No per-repetition GC/CC marker windows were admitted by the Gecko profile parser.', '');
  }

  lines.push(
    '## Interpretation constraints',
    '',
    ...report.limitations.map(item => '- ' + item),
    '',
    'Generated: ' + report.generatedAt,
    '',
  );
  return lines.join('\n');
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  if (options.help) {
    usage();
    return;
  }
  const inputRoot = await realpath(resolve(options.input));
  const entries = await readdir(inputRoot);
  const memoryNames = entries.filter(name => name.endsWith('.memory.json'));
  if (memoryNames.length !== 1) {
    throw new TypeError(
      'Expected exactly one *.memory.json file in the input directory; found ' +
      memoryNames.length + '. Point --input at one capture directory.',
    );
  }
  const memoryName = memoryNames[0];
  if (memoryName === undefined) throw new TypeError('Memory sidecar discovery failed.');
  const captureId = memoryName.slice(0, -'.memory.json'.length);
  const profileName = captureId + '.profile.json';
  const auditName = captureId + '.isolation.json';
  const memoryFile = await verifiedFile(inputRoot, memoryName, 'Memory sidecar');
  const profileFile = await verifiedFile(inputRoot, profileName, 'Raw Gecko profile');
  const auditFile = await verifiedFile(inputRoot, auditName, 'Isolation audit');

  const [memoryBuffer, profileBuffer, auditBuffer] = await Promise.all([
    readFile(memoryFile.path),
    readFile(profileFile.path),
    readFile(auditFile.path),
  ]);
  if (
    memoryBuffer.byteLength !== memoryFile.bytes ||
    profileBuffer.byteLength !== profileFile.bytes ||
    auditBuffer.byteLength !== auditFile.bytes
  ) {
    throw new TypeError('An input artifact changed while it was being read.');
  }
  const memoryValue = parseJson(memoryBuffer, 'Memory sidecar');
  const profileValue = parseJson(profileBuffer, 'Raw Gecko profile');
  const auditValue = parseJson(auditBuffer, 'Isolation audit');

  const sidecarProfilePath = memoryValue?.allocation?.profilePath;
  const auditProfilePath = auditValue?.profile?.path;
  const auditMemoryPath = auditValue?.memoryProfile?.path;
  if (
    typeof sidecarProfilePath !== 'string' ||
    resolve(sidecarProfilePath) !== profileFile.path ||
    typeof auditProfilePath !== 'string' ||
    resolve(auditProfilePath) !== profileFile.path ||
    typeof auditMemoryPath !== 'string' ||
    resolve(auditMemoryPath) !== memoryFile.path
  ) {
    throw new TypeError('Capture sidecar paths do not identify the three discovered files.');
  }
  const attestation = validateIssue745FirefoxCaptureAttestation(
    memoryValue,
    auditValue,
    profileFile.path,
    memoryFile.path,
    profileFile.bytes,
    memoryFile.bytes,
  );
  const summary = summarizeIssue745FirefoxCapture(profileValue, memoryValue, auditValue, options.top);
  const report = {
    schemaVersion: 1,
    kind: 'issue-745-firefox-capture-analysis',
    generatedAt: new Date().toISOString(),
    captureId,
    sourceFiles: {
      profile: {
        name: basename(profileFile.path),
        bytes: profileFile.bytes,
        sha256: sha256(profileBuffer),
      },
      memorySidecar: {
        name: basename(memoryFile.path),
        bytes: memoryFile.bytes,
        sha256: sha256(memoryBuffer),
      },
      isolationAudit: {
        name: basename(auditFile.path),
        bytes: auditFile.bytes,
        sha256: sha256(auditBuffer),
      },
    },
    attestation,
    ...summary,
  };

  const outputRoot = resolve(options.out ?? resolve(inputRoot, 'analysis'));
  await mkdir(outputRoot, { recursive: true });
  const jsonPath = resolve(outputRoot, 'issue-745-firefox-analysis.json');
  const markdownPath = resolve(outputRoot, 'issue-745-firefox-analysis.md');
  if (isPathInside(inputRoot, outputRoot)) {
    const outputEntries = await readdir(outputRoot);
    if (outputEntries.some(name => name.endsWith('.profile.json') || name.endsWith('.memory.json') || name.endsWith('.isolation.json'))) {
      throw new TypeError('Analysis output directory must not contain raw capture input files.');
    }
  }
  const jsonText = JSON.stringify(report, null, 2) + '\n';
  const markdownText = renderMarkdown(report);
  await writeFile(jsonPath, jsonText, { encoding: 'utf8', flag: 'wx' });
  await writeFile(markdownPath, markdownText, { encoding: 'utf8', flag: 'wx' });

  const [jsonStat, markdownStat] = await Promise.all([stat(jsonPath), stat(markdownPath)]);
  process.stdout.write(JSON.stringify({
    result: 'admitted',
    browser: 'Firefox/' + attestation.browserVersion,
    scenario: attestation.scenario,
    captureId,
    allocationRecordsInScenario: report.allocations.allocationRecordsInScenario,
    estimatedSampledBytesInScenario: report.allocations.estimatedSampledBytesInScenario,
    retainedAppOriginDeltaBytes: report.retainedMemory.deltaBytes.appTop,
    outputs: [
      { path: jsonPath, bytes: jsonStat.size },
      { path: markdownPath, bytes: markdownStat.size },
    ],
    rawProfileUploaded: false,
    rawAboutMemoryTextExported: false,
  }, null, 2) + '\n');
}

main().catch(error => {
  process.stderr.write('Issue #745 Firefox analysis failed closed: ' +
    errorToMessage(error) + '\n');
  process.exitCode = 1;
});
