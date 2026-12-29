#!/usr/bin/env node
/**
 * Build a fail-closed analysis report for an issue #734 capture directory.
 *
 * The report validates isolation sidecars and raw artefact existence before it
 * admits a capture. It compares workload structure before presenting any
 * cross-browser timing distributions. It does not choose a faster browser or
 * infer GC pause cost from sample counts, long tasks, or marker names.
 *
 * Usage (from frontend/):
 *   npm run perf:issue-734:analyze -- --input "$OUT"
 *   npm run perf:issue-734:analyze -- --input "$OUT" \
 *     --node-baseline "$OUT/node-baseline.json"
 *
 * Outputs default to issue-734-analysis.json/.md inside the input directory.
 *
 * License: Public Domain (The Unlicense)
 */
import { readdir, readFile, stat, lstat, realpath, writeFile, mkdir } from 'node:fs/promises';
import {
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from 'node:path';
import { errorToMessage } from '../../src/lib/error-message.ts';
import {
  validateBrowserIdentity,
  validateCaptureHostIdentity,
  assessBrowserAttribution,
} from './browserProvenance.ts';
import {
  analyzeChromiumTrace,
  analyzeGeckoProfile,
  decodeTimedAutorepeatEvidence,
  decodeTreePresentationMilestoneEvidence,
  decodeTreeExpansionEvidence,
  compareWorkloadSummaries,
  isChromiumTrace,
  isGeckoProfile,
  isJsonRecord,
  isAdmittedSpaCapture,
  bindScenarioSummaryToCapture,
  describeIssue734Failure,
  summarizeNumbers,
} from './analysis.ts';

const SCENARIOS = ['keyboard-autorepeat', 'tree-expand-collapse'];
const BROWSERS = ['chromium', 'firefox'];

function parseArguments(args) {
  let inputRoot = null;
  let nodeBaselinePath = null;
  let topN = 15;
  let jsonOut = null;
  let markdownOut = null;
  for (let index = 0; index < args.length; index += 1) {
    const value = args[index];
    const next = args[index + 1];
    if (value === '--input') {
      if (next === undefined || next.startsWith('--')) throw new Error('--input requires a directory.');
      inputRoot = resolve(next);
      index += 1;
    } else if (value === '--node-baseline') {
      if (next === undefined || next.startsWith('--')) throw new Error('--node-baseline requires a file.');
      nodeBaselinePath = resolve(next);
      index += 1;
    } else if (value === '--top') {
      if (next === undefined || !/^[1-9][0-9]*$/u.test(next)) {
        throw new Error('--top requires a positive integer.');
      }
      topN = Number(next);
      if (!Number.isSafeInteger(topN)) throw new RangeError('--top exceeds the safe integer range.');
      index += 1;
    } else if (value === '--json-out') {
      if (next === undefined || next.startsWith('--')) throw new Error('--json-out requires a file.');
      jsonOut = resolve(next);
      index += 1;
    } else if (value === '--markdown-out') {
      if (next === undefined || next.startsWith('--')) throw new Error('--markdown-out requires a file.');
      markdownOut = resolve(next);
      index += 1;
    } else {
      throw new Error(`Unknown option: ${value}`);
    }
  }
  if (inputRoot === null) throw new Error('--input is required.');
  jsonOut ??= join(inputRoot, 'issue-734-analysis.json');
  markdownOut ??= join(inputRoot, 'issue-734-analysis.md');
  if (jsonOut === markdownOut) throw new Error('--json-out and --markdown-out must be different files.');
  return { inputRoot, nodeBaselinePath, topN, jsonOut, markdownOut };
}

async function loadCampaignManifest(inputRoot) {
  const manifestPath = join(inputRoot, 'campaign-manifest.json');
  let serialized;
  try {
    serialized = await readFile(manifestPath, 'utf8');
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
  const manifest = JSON.parse(serialized);
  if (
    !isJsonRecord(manifest) ||
    ![1, 2].includes(manifest.schemaVersion) ||
    manifest.benchmark !== 'issue-734-capture-campaign' ||
    !Array.isArray(manifest.tasks) ||
    !['running', 'completed', 'failed', 'interrupted'].includes(String(manifest.status))
  ) {
    throw new TypeError('campaign-manifest.json does not satisfy the Issue #734 campaign schema.');
  }
  if (!manifest.tasks.every(isJsonRecord)) {
    throw new TypeError('campaign-manifest.json contains a malformed task record.');
  }
  return { manifestPath, manifest };
}

async function resolveManifestBaselinePath(inputRoot, storedPath) {
  if (typeof storedPath !== 'string' || storedPath.length === 0 || isAbsolute(storedPath)) {
    throw new TypeError('campaign manifest Node baseline path must be a non-empty relative path.');
  }
  const root = resolve(inputRoot);
  const candidate = resolve(root, storedPath);
  const lexicalRelative = relative(root, candidate);
  if (lexicalRelative === '..' || lexicalRelative.startsWith('..' + sep) || isAbsolute(lexicalRelative)) {
    throw new TypeError('campaign manifest Node baseline path escapes the input directory.');
  }
  const [realRoot, realCandidate] = await Promise.all([realpath(root), realpath(candidate)]);
  const realRelative = relative(realRoot, realCandidate);
  if (realRelative === '..' || realRelative.startsWith('..' + sep) || isAbsolute(realRelative)) {
    throw new TypeError('campaign manifest Node baseline resolves outside the input directory.');
  }
  return realCandidate;
}

async function walkFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const result = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) result.push(...await walkFiles(path));
    else if (entry.isFile()) result.push(path);
  }
  return result;
}

async function safeArtifactPath(root, sidecarPath, storedPath) {
  if (typeof storedPath !== 'string' || storedPath.length === 0) {
    throw new TypeError('sidecar does not contain an artefact path.');
  }
  const candidate = isAbsolute(storedPath)
    ? resolve(storedPath)
    : resolve(dirname(sidecarPath), storedPath);
  const realRoot = await realpath(root);
  const realCandidate = await realpath(candidate);
  const relativePath = relative(realRoot, realCandidate);
  if (
    relativePath === '..' ||
    relativePath.startsWith(`..${sep}`) ||
    isAbsolute(relativePath)
  ) {
    throw new Error(`artefact path escapes the selected input directory: ${realCandidate}`);
  }
  const linkInfo = await lstat(candidate);
  if (linkInfo.isSymbolicLink()) {
    throw new Error(`raw artefact must not be a symbolic link: ${candidate}`);
  }
  return realCandidate;
}

function listNetworkPolicyFailures(sidecar) {
  const failures = [];
  if (!Array.isArray(sidecar.requests)) {
    failures.push('sidecar request audit is missing');
  } else {
    for (const request of sidecar.requests) {
      if (!isJsonRecord(request) || request.disposition !== 'stubbed') {
        failures.push(
          isJsonRecord(request)
            ? `unexpected API request: ${String(request.method)} ${String(request.pathname)} (${String(request.disposition)})`
            : 'request audit contains a malformed record',
        );
      }
    }
  }
  if (!Array.isArray(sidecar.externalReadsRefused)) {
    failures.push('external-read audit is missing');
  } else if (sidecar.externalReadsRefused.length > 0) {
    failures.push(`${sidecar.externalReadsRefused.length} external HTTP request(s) were refused`);
  }
  if (!Array.isArray(sidecar.webSockets)) {
    failures.push('WebSocket audit is missing');
  } else if (sidecar.webSockets.some(socket =>
    !isJsonRecord(socket) || socket.disposition !== 'forwarded-app-hmr',
  )) {
    failures.push('one or more WebSocket records are malformed or not the app HMR socket');
  }
  if (sidecar.realBackendRequests !== 0) {
    failures.push('sidecar does not attest zero real-backend requests');
  }
  return failures;
}

function sidecarProblems(sidecar) {
  const problems = [];
  if (![3, 4, 5, 6].includes(sidecar.schemaVersion)) {
    problems.push(`sidecar schema ${String(sidecar.schemaVersion)} is not an admitted Issue #734 schema (3, 4, 5, or 6)`);
  }
  if (
    sidecar.schemaVersion >= 5 &&
    sidecar.browserMode !== 'headed' &&
    sidecar.browserMode !== 'headless' &&
    sidecar.browserMode !== 'attached-cdp'
  ) {
    problems.push('sidecar is missing a valid browser presentation-mode discriminator');
  }
  if (sidecar.schemaVersion >= 6 && sidecar.browserMode === 'headed') {
    const display = isJsonRecord(sidecar.x11Display) ? sidecar.x11Display : null;
    const outputs = Array.isArray(display?.connectedOutputs) ? display.connectedOutputs : [];
    const activeOutputs = outputs.filter(output =>
      isJsonRecord(output) &&
      typeof output.name === 'string' &&
      typeof output.geometry === 'string' &&
      /^\d+x\d+[-+]\d+[-+]\d+$/u.test(output.geometry),
    );
    if (
      display === null ||
      display.backend !== 'x11' ||
      display.probe !== 'xrandr --query' ||
      typeof display.display !== 'string' ||
      display.display.length === 0 ||
      !Number.isSafeInteger(display.screenWidth) ||
      display.screenWidth <= 0 ||
      !Number.isSafeInteger(display.screenHeight) ||
      display.screenHeight <= 0 ||
      activeOutputs.length === 0
    ) {
      problems.push('headed capture lacks a successful XRandR attestation with an active connected X11 output');
    }
    const presentation = isJsonRecord(sidecar.pagePresentation) ? sidecar.pagePresentation : null;
    if (
      presentation === null ||
      presentation.visibilityState !== 'visible' ||
      !Number.isFinite(presentation.outerWidth) ||
      presentation.outerWidth <= 0 ||
      !Number.isFinite(presentation.outerHeight) ||
      presentation.outerHeight <= 0 ||
      !Number.isFinite(presentation.screenWidth) ||
      presentation.screenWidth <= 0 ||
      !Number.isFinite(presentation.screenHeight) ||
      presentation.screenHeight <= 0
    ) {
      problems.push('headed capture lacks a visible browser-window and screen-dimensions witness');
    }
  }
  if (sidecar.benchmark !== 'issue-734-browser-isolation') {
    problems.push('sidecar benchmark identity is not issue-734-browser-isolation');
  }
  if (!BROWSERS.includes(sidecar.browser)) problems.push('unknown or missing browser discriminator');
  if (!SCENARIOS.includes(sidecar.scenario)) problems.push('unknown or missing scenario discriminator');
  if (typeof sidecar.browserVersion !== 'string' || sidecar.browserVersion.length === 0) {
    problems.push('browser version is missing');
  }
  if (
    typeof sidecar.generatedAt !== 'string' ||
    !Number.isFinite(Date.parse(sidecar.generatedAt))
  ) {
    problems.push('sidecar completion timestamp is missing or invalid');
  }
  if (sidecar.auditInstalled !== true) problems.push('closed isolation policy was not confirmed installed');
  if (sidecar.persistentStorageClearedBeforeBootstrap !== true) {
    problems.push('persistent browser storage clearing was not confirmed');
  }
  if (sidecar.syntheticIdentity !== 'local_user (in-memory API stub only)') {
    problems.push('synthetic identity boundary is missing or unexpected');
  }
  if (sidecar.scenarioCompleted !== true) problems.push('scenario did not complete');
  if (sidecar.valid !== true) {
    problems.push('sidecar.valid is not true (' + describeIssue734Failure(sidecar.failure) + ')');
  }
  if (sidecar.failure !== null) {
    problems.push('sidecar failure: ' + describeIssue734Failure(sidecar.failure));
  }
  if (sidecar.scenarioSummaryAvailable !== true || !isJsonRecord(sidecar.scenarioSummary)) {
    problems.push('structured workload summary is missing from sidecar');
  }
  if (sidecar.isolationFailure !== null) {
    problems.push('isolation failure: ' + describeIssue734Failure(sidecar.isolationFailure));
  }
  if (sidecar.scenarioFailure !== null) {
    problems.push('scenario failure: ' + describeIssue734Failure(sidecar.scenarioFailure));
  }
  problems.push(...listNetworkPolicyFailures(sidecar));
  return problems;
}

function artifactDetails(sidecar) {
  if (sidecar.browser === 'chromium') {
    const trace = isJsonRecord(sidecar.trace) ? sidecar.trace : null;
    return {
      storedPath: trace?.path,
      sidecarExists: trace?.exists === true,
      sidecarBytes: typeof trace?.bytes === 'number' ? trace.bytes : null,
      kind: 'chromium-trace',
    };
  }
  if (sidecar.browser === 'firefox') {
    const profile = isJsonRecord(sidecar.profile) ? sidecar.profile : null;
    return {
      storedPath: profile?.path,
      sidecarExists: profile?.exists === true,
      sidecarBytes: typeof profile?.bytes === 'number' ? profile.bytes : null,
      kind: 'gecko-profile',
    };
  }
  return { storedPath: null, sidecarExists: false, sidecarBytes: null, kind: 'unknown' };
}

function inspectScenarioSummary(scenario, summary) {
  if (scenario === 'keyboard-autorepeat') {
    const decoded = decodeTimedAutorepeatEvidence(summary);
    return decoded.kind === 'admitted'
      ? { status: 'admitted', evidence: decoded.evidence, problems: [] }
      : { status: 'rejected', evidence: null, problems: decoded.reasons };
  }
  if (scenario === 'tree-expand-collapse') {
    const decoded = decodeTreeExpansionEvidence(summary);
    return decoded.kind === 'admitted'
      ? { status: 'admitted', evidence: decoded.signature, problems: [] }
      : { status: 'rejected', evidence: null, problems: decoded.reasons };
  }
  return { status: 'rejected', evidence: null, problems: ['scenario has no typed SPA evidence decoder'] };
}

async function analyzeCapture(inputRoot, sidecarPath, topN) {
  let sidecar;
  try {
    sidecar = JSON.parse(await readFile(sidecarPath, 'utf8'));
  } catch (error) {
    const message = 'could not read JSON sidecar: ' + errorToMessage(error);
    return {
      sidecarPath, browser: null, scenario: null, status: 'invalid',
      sidecarStatus: 'rejected', scenarioEvidenceStatus: 'rejected',
      browserIdentityStatus: 'not-established', captureHostStatus: 'not-established',
      nativeAnalysisStatus: 'not-attempted', problems: [message],
      sidecarProblems: [message], scenarioEvidenceProblems: [],
      nativeAnalysisProblems: [], artifactIntegrityProblems: [],
      browserIdentityFailure: null, browserIdentity: null, captureHost: null,
      scenarioEvidence: null, presentationMilestoneStatus: 'not-applicable', presentationMilestoneEvidence: null, presentationMilestoneProblems: [], analysis: null, scenarioSummary: null,
    };
  }
  if (!isJsonRecord(sidecar)) {
    return {
      sidecarPath, browser: null, scenario: null, status: 'invalid',
      sidecarStatus: 'rejected', scenarioEvidenceStatus: 'rejected',
      browserIdentityStatus: 'not-established', captureHostStatus: 'not-established',
      nativeAnalysisStatus: 'not-attempted',
      problems: ['sidecar JSON is not an object'],
      sidecarProblems: ['sidecar JSON is not an object'],
      scenarioEvidenceProblems: [], nativeAnalysisProblems: [],
      artifactIntegrityProblems: [], browserIdentityFailure: null,
      browserIdentity: null, captureHost: null, scenarioEvidence: null,
      presentationMilestoneStatus: 'not-applicable', presentationMilestoneEvidence: null, presentationMilestoneProblems: [], analysis: null, scenarioSummary: null,
    };
  }

  const artifact = artifactDetails(sidecar);
  const traceMetadata = isJsonRecord(sidecar.trace) ? sidecar.trace : null;
  const traceCategories = Array.isArray(traceMetadata?.categories)
    ? traceMetadata.categories.filter(value => typeof value === 'string')
    : [];
  const isolationProblems = sidecarProblems(sidecar);
  const browserIdentityResult = validateBrowserIdentity(sidecar.browserIdentity);
  const captureHostResult = validateCaptureHostIdentity(sidecar.captureHost);
  const browserIdentity = browserIdentityResult.kind === 'admitted'
    ? browserIdentityResult.identity
    : null;
  const captureHost = captureHostResult.kind === 'admitted'
    ? captureHostResult.identity
    : null;
  const browserIdentityStatus = browserIdentity === null ? 'not-established' : 'admitted';
  const captureHostStatus = captureHost === null ? 'not-established' : 'admitted';
  const browserIdentityFailure = browserIdentity === null
    ? (typeof sidecar.browserIdentityFailure === 'string'
        ? sidecar.browserIdentityFailure
        : browserIdentityResult.kind === 'rejected' ? browserIdentityResult.reason : null)
    : null;
  const scenarioSummary = bindScenarioSummaryToCapture(sidecar.scenarioSummary, sidecar);
  const decodedScenario = inspectScenarioSummary(sidecar.scenario, scenarioSummary);
  const decodedPresentationMilestone = sidecar.scenario === 'keyboard-autorepeat'
    ? decodeTreePresentationMilestoneEvidence(scenarioSummary)
    : null;
  const presentationMilestoneStatus = sidecar.scenario === 'keyboard-autorepeat'
    ? (decodedPresentationMilestone?.kind === 'admitted' ? 'admitted' : 'rejected')
    : 'not-applicable';
  const presentationMilestoneEvidence = decodedPresentationMilestone?.kind === 'admitted'
    ? decodedPresentationMilestone.evidence
    : null;
  const presentationMilestoneProblems = decodedPresentationMilestone?.kind === 'rejected'
    ? [...decodedPresentationMilestone.reasons]
    : [];
  const scenarioEvidenceProblems = [...decodedScenario.problems];
  let artifactPath = null;
  let artifactBytes = null;
  let artifactExists = false;
  let analysis = null;
  const artifactIntegrityProblems = [];
  const nativeAnalysisProblems = [];

  try {
    artifactPath = await safeArtifactPath(inputRoot, sidecarPath, artifact.storedPath);
    const fileInfo = await stat(artifactPath);
    artifactExists = fileInfo.isFile();
    artifactBytes = fileInfo.size;
    if (!artifactExists || artifactBytes <= 0) artifactIntegrityProblems.push('raw artefact is absent or empty');
    if (artifact.sidecarExists !== true) artifactIntegrityProblems.push('sidecar does not attest that the raw artefact was written');
    if (artifact.sidecarBytes !== null && artifactBytes !== artifact.sidecarBytes) {
      artifactIntegrityProblems.push('artefact size mismatch (sidecar ' + artifact.sidecarBytes + ', file ' + artifactBytes + ')');
    }
    const filenamePrefix = sidecar.scenario + '-';
    const artifactName = artifactPath.split(sep).at(-1) ?? '';
    if (!artifactName.startsWith(filenamePrefix)) artifactIntegrityProblems.push('raw artefact filename does not match the scenario');
    if (sidecar.browser === 'firefox') {
      const profile = isJsonRecord(sidecar.profile) ? sidecar.profile : {};
      if (!artifactName.endsWith('.profile.json')) artifactIntegrityProblems.push('Firefox artefact is not a raw .profile.json export');
      if (profile.environmentConfigured !== true || profile.mode !== 'MOZ_PROFILER_STARTUP + MOZ_PROFILER_SHUTDOWN') {
        artifactIntegrityProblems.push('Firefox native profiler startup/shutdown configuration was not confirmed');
      }
      if (profile.jsonObjectParsed !== true || profile.writtenAtBrowserShutdown !== true) {
        artifactIntegrityProblems.push('Firefox profile did not pass shutdown-write and JSON-object checks');
      }
    } else if (sidecar.browser === 'chromium' && !artifactName.endsWith('.json')) {
      artifactIntegrityProblems.push('Chromium artefact is not a JSON trace');
    }
  } catch (error) {
    artifactIntegrityProblems.push('raw artefact integrity check failed: ' + errorToMessage(error));
  }

  if (artifactIntegrityProblems.length === 0 && artifactExists && artifactPath !== null) {
    try {
      const parsed = JSON.parse(await readFile(artifactPath, 'utf8'));
      if (sidecar.browser === 'chromium') {
        if (!isChromiumTrace(parsed)) throw new TypeError('raw Chromium artefact is not a traceEvents document');
        analysis = analyzeChromiumTrace(parsed, sidecar.scenario, topN);
      } else if (sidecar.browser === 'firefox') {
        if (!isGeckoProfile(parsed)) throw new TypeError('raw Firefox artefact is not a Gecko profile');
        analysis = analyzeGeckoProfile(parsed, topN, artifactPath, sidecar.scenario);
      } else {
        throw new TypeError('raw artefact has no supported browser decoder');
      }
    } catch (error) {
      nativeAnalysisProblems.push('raw native-profiler analysis failed: ' + errorToMessage(error));
    }
  } else {
    nativeAnalysisProblems.push(...artifactIntegrityProblems);
  }

  const sidecarStatus = isolationProblems.length === 0 ? 'admitted' : 'rejected';
  const scenarioEvidenceStatus =
    sidecarStatus === 'admitted' && scenarioEvidenceProblems.length === 0
      ? 'admitted'
      : 'rejected';
  const nativeAnalysisStatus =
    artifactIntegrityProblems.length === 0 && analysis !== null && nativeAnalysisProblems.length === 0
      ? 'admitted'
      : 'rejected';
  let nativeWorkloadScopeStatus = nativeAnalysisStatus === 'admitted' ? 'not-applicable' : 'blocked';
  const nativeWorkloadScopeProblems = [];
  if (nativeAnalysisStatus === 'admitted' && isJsonRecord(analysis)) {
    if (sidecar.browser === 'firefox') {
      nativeWorkloadScopeStatus = analysis.workloadScopeStatus === 'admitted' ? 'admitted' : 'rejected';
      if (Array.isArray(analysis.workloadScopeProblems)) nativeWorkloadScopeProblems.push(...analysis.workloadScopeProblems);
      if (analysis.workloadScopeStatus !== 'admitted' && nativeWorkloadScopeProblems.length === 0) {
        nativeWorkloadScopeProblems.push('Gecko native profile did not admit its process-aligned workload windows.');
      }
    } else if (sidecar.browser === 'chromium') {
      const v8Profiles = Array.isArray(analysis.v8CpuProfiles) ? analysis.v8CpuProfiles : [];
      nativeWorkloadScopeStatus = analysis.workloadWindowStatus === 'admitted' &&
        analysis.v8WorkloadScopeStatus === 'admitted' && v8Profiles.length > 0
          ? 'admitted'
          : 'rejected';
      if (Array.isArray(analysis.workloadWindowProblems)) nativeWorkloadScopeProblems.push(...analysis.workloadWindowProblems);
      for (const profile of v8Profiles) {
        if (isJsonRecord(profile) && Array.isArray(profile.workloadScopeProblems)) {
          nativeWorkloadScopeProblems.push(...profile.workloadScopeProblems);
        }
      }
      if (nativeWorkloadScopeStatus !== 'admitted' && nativeWorkloadScopeProblems.length === 0) {
        nativeWorkloadScopeProblems.push('Chromium V8 profiles or per-sample trace windows were not admitted for workload attribution.');
      }
    }
  }
  const status =
    sidecarStatus !== 'admitted' || scenarioEvidenceStatus !== 'admitted'
      ? 'invalid'
      : nativeAnalysisStatus === 'admitted'
        ? 'valid'
        : 'partial';

  const problems = [
    ...isolationProblems,
    ...scenarioEvidenceProblems,
    ...artifactIntegrityProblems,
    ...nativeAnalysisProblems,
  ];
  return {
    sidecarPath,
    browser: sidecar.browser,
    browserMode: sidecar.browserMode ?? null,
    x11Display: isJsonRecord(sidecar.x11Display) ? sidecar.x11Display : null,
    pagePresentation: isJsonRecord(sidecar.pagePresentation) ? sidecar.pagePresentation : null,
    browserVersion: sidecar.browserVersion ?? null,
    scenario: sidecar.scenario,
    generatedAt: typeof sidecar.generatedAt === 'string' ? sidecar.generatedAt : null,
    status,
    sidecarStatus,
    scenarioEvidenceStatus,
    browserIdentityStatus,
    browserIdentityFailure,
    browserIdentity,
    captureHostStatus,
    captureHost,
    nativeAnalysisStatus,
    nativeWorkloadScopeStatus,
    nativeWorkloadScopeProblems: [...new Set(nativeWorkloadScopeProblems)],
    problems: [...new Set(problems)],
    sidecarProblems: [...new Set(isolationProblems)],
    scenarioEvidenceProblems: [...new Set(scenarioEvidenceProblems)],
    artifactIntegrityProblems: [...new Set(artifactIntegrityProblems)],
    nativeAnalysisProblems: [...new Set(nativeAnalysisProblems)],
    artifactPath,
    artifactBytes,
    traceCategories,
    detailedV8GcEnabled: traceCategories.includes('disabled-by-default-v8.gc'),
    scenarioEvidence: decodedScenario.evidence,
    presentationMilestoneStatus,
    presentationMilestoneEvidence,
    presentationMilestoneProblems,
    scenarioSummary,
    analysis,
  };
}



function buildBrowserAttribution(captures, campaignManifest) {
  return assessBrowserAttribution({
    campaignHost: validateCaptureHostIdentity(campaignManifest?.captureHost),
    captures: captures.map(capture => ({
      browser: capture.browser === 'chromium' || capture.browser === 'firefox'
        ? capture.browser
        : null,
      scenario: typeof capture.scenario === 'string' ? capture.scenario : null,
      browserIdentity: validateBrowserIdentity(capture.browserIdentity),
      captureHost: validateCaptureHostIdentity(capture.captureHost),
    })),
  });
}


function compareNodeBaseline(baseline, captures) {
  const reasons = [];
  const structural = isJsonRecord(baseline?.structuralWitness) ? baseline.structuralWitness : null;
  const graph = isJsonRecord(structural?.graph) ? structural.graph : null;
  const checksum = typeof graph?.structuralChecksum === 'string' ? graph.structuralChecksum : null;
  if (checksum === null) reasons.push('Node baseline has no graph structural checksum.');
  const admittedCaptures = captures.filter(isAdmittedSpaCapture);
  if (admittedCaptures.length === 0) reasons.push('No browser SPA workload summaries were admitted.');
  let treeCaptureCount = 0;
  for (const capture of admittedCaptures) {
    const summary = capture.scenarioSummary;
    if (!isJsonRecord(summary.graphWitness)) {
      reasons.push(capture.browser + '/' + capture.scenario + ': workload graph witness is missing.');
      continue;
    }
    if (checksum !== null && summary.graphWitness.structuralChecksum !== checksum) {
      reasons.push(capture.browser + '/' + capture.scenario + ': graph checksum differs from the Node baseline.');
    }
    if (capture.scenario === 'tree-expand-collapse' && isJsonRecord(structural)) {
      treeCaptureCount += 1;
      if (
        structural.forkChildCount !== summary.forkChildCount ||
        !isJsonRecord(structural.collapsed) ||
        !isJsonRecord(structural.expanded) ||
        !isJsonRecord(summary.collapsedWitness) ||
        !isJsonRecord(summary.expandedWitness) ||
        structural.collapsed.layoutChecksum !== summary.collapsedWitness.layoutChecksum ||
        structural.expanded.layoutChecksum !== summary.expandedWitness.layoutChecksum
      ) {
        reasons.push(capture.browser + ': tree fork/layout witnesses differ from the Node baseline.');
      }
    }
  }
  if (treeCaptureCount === 0) reasons.push('No admitted tree-expansion captures are available for the Node structural comparison.');
  return {
    comparable: reasons.length === 0 && checksum !== null && treeCaptureCount > 0,
    scope: 'graph-and-tree-structure-only',
    graphStructuralChecksum: checksum,
    browserCaptureCount: admittedCaptures.length,
    treeCaptureCount,
    navigationComparison: {
      kind: 'not-comparable-by-design',
      reason: 'The Node baseline executes a fixed number of navigation commands; browser keyboard-autorepeat is a timed synthetic event stream whose processed command count is measured, not fixed.',
    },
    reasons: [...new Set(reasons)],
  };
}


function aggregateSpaPhaseDistributions(captures, workloadComparisons) {
  const treeComparison = workloadComparisons.find(comparison => comparison.scenario === 'tree-expand-collapse');
  if (!treeComparison?.comparable) return [];
  const result = [];
  const phaseNames = [
    'expandDispatchMs', 'expandVueFlushMs', 'expandTwoFrameMs',
    'collapseDispatchMs', 'collapseVueFlushMs', 'collapseTwoFrameMs',
  ];
  for (const capture of captures) {
    if (
      capture.scenario !== 'tree-expand-collapse' ||
      !isAdmittedSpaCapture(capture) ||
      !isJsonRecord(capture.scenarioSummary.aggregate)
    ) continue;
    for (const phase of phaseNames) {
      const distribution = capture.scenarioSummary.aggregate[phase];
      if (
        !isJsonRecord(distribution) ||
        !Number.isSafeInteger(distribution.sampleCount) ||
        typeof distribution.median !== 'number' ||
        typeof distribution.p90 !== 'number'
      ) continue;
      result.push({
        scenario: capture.scenario,
        browser: capture.browser,
        capture: capture.sidecarPath.split(sep).at(-1) ?? capture.sidecarPath,
        phase,
        sampleCount: distribution.sampleCount,
        medianMs: distribution.median,
        p90Ms: distribution.p90,
      });
    }
  }
  return result.sort((left, right) =>
    String(left.browser).localeCompare(String(right.browser)) ||
    String(left.capture).localeCompare(String(right.capture)) ||
    String(left.phase).localeCompare(String(right.phase)),
  );
}

function buildNativeWorkloadAttribution(captures) {
  return captures.filter(capture => capture.scenario === 'tree-expand-collapse' &&
    isAdmittedSpaCapture(capture) && capture.nativeAnalysisStatus === 'admitted' &&
    capture.nativeWorkloadScopeStatus === 'admitted' && isJsonRecord(capture.analysis)).map(capture => {
    const analysis = capture.analysis;
    const captureName = capture.sidecarPath.split(sep).at(-1) ?? capture.sidecarPath;
    if (capture.browser === 'firefox') {
      const windows = Array.isArray(analysis.workloadWindows) ? analysis.workloadWindows : [];
      const threads = Array.isArray(analysis.threads) ? analysis.threads : [];
      return { browser: capture.browser, browserVersion: capture.browserVersion, capture: captureName, kind: 'gecko-profile',
        windows: windows.map(window => ({
          window,
          threads: threads.flatMap(thread => {
            if (!isJsonRecord(thread) || !Array.isArray(thread.workloadWindows)) return [];
            return thread.workloadWindows.filter(item => isJsonRecord(item) && isJsonRecord(item.window) &&
              item.window.sampleName === window.sampleName).map(item => ({
                processName: thread.processName ?? thread.processType ?? 'process',
                threadName: thread.threadName, pid: thread.pid ?? null, tid: thread.tid ?? null,
                sampleCount: item.sampleCount, estimatedSampledMs: item.estimatedSampledMs,
                topSelfFrames: item.topSelfFrames, topCallStacks: item.topCallStacks,
                categorySamples: item.categorySamples, gcMarkerCounts: item.gcMarkerCounts,
                gcMarkerIntervals: item.gcMarkerIntervals,
              }));
          }),
        })),
      };
    }
    if (capture.browser === 'chromium') {
      const windows = Array.isArray(analysis.workloadWindows) ? analysis.workloadWindows : [];
      const profiles = Array.isArray(analysis.v8CpuProfiles) ? analysis.v8CpuProfiles : [];
      const gcWindows = Array.isArray(analysis.gcWorkloadWindows) ? analysis.gcWorkloadWindows : [];
      return { browser: capture.browser, browserVersion: capture.browserVersion, capture: captureName, kind: 'chromium-trace',
        windows: windows.map(window => {
          const cpuProfiles = profiles.flatMap(profile => {
            if (!isJsonRecord(profile) || !Array.isArray(profile.workloadWindows)) return [];
            return profile.workloadWindows.filter(item => isJsonRecord(item) && isJsonRecord(item.window) &&
              item.window.sampleName === window.sampleName).map(item => ({
                pid: profile.pid ?? null, tid: profile.tid ?? null, profileId: profile.profileId,
                sampleCount: item.sampleCount, sampledDurationMs: item.sampledDurationMs,
                topFunctions: item.topFunctions, topCallStacks: item.topCallStacks,
              }));
          });
          const gc = gcWindows.find(item => isJsonRecord(item) && isJsonRecord(item.window) &&
            item.window.sampleName === window.sampleName);
          return { window, cpuProfiles,
            gcCollectorEvents: isJsonRecord(gc) && Array.isArray(gc.collectorEvents) ? gc.collectorEvents : [],
            gcPhaseEvents: isJsonRecord(gc) && Array.isArray(gc.phaseEvents) ? gc.phaseEvents : [],
          };
        }),
      };
    }
    return null;
  }).filter(item => item !== null);
}
function buildKeyboardInputPathEvidence(captures) {
  return captures.filter(capture =>
    capture.scenario === 'keyboard-autorepeat' &&
    isAdmittedSpaCapture(capture) &&
    isJsonRecord(capture.scenarioEvidence) &&
    capture.scenarioEvidence.kind === 'synthetic-timed-autorepeat',
  ).map(capture => ({
    browser: capture.browser,
    browserVersion: capture.browserVersion,
    capture: capture.sidecarPath.split(sep).at(-1) ?? capture.sidecarPath,
    evidence: capture.scenarioEvidence,
  }));
}


function abbaOrder(captures, scenario) {
  const sequence = captures
    .filter(capture => isAdmittedSpaCapture(capture) && capture.scenario === scenario)
    .slice()
    .sort((left, right) => {
      const leftTime = Date.parse(left.generatedAt ?? '') || 0;
      const rightTime = Date.parse(right.generatedAt ?? '') || 0;
      return leftTime - rightTime || left.sidecarPath.localeCompare(right.sidecarPath);
    })
    .map(capture => capture.browser);
  const expected = ['chromium', 'firefox', 'firefox', 'chromium'];
  let blocks = 0;
  let index = 0;
  while (index <= sequence.length - expected.length) {
    if (expected.every((browser, offset) => sequence[index + offset] === browser)) {
      blocks += 1;
      index += expected.length;
    } else {
      index += 1;
    }
  }
  return {
    sequence,
    completeAbbaBlocks: blocks,
    twoBlockCampaignOrderPresent: blocks >= 2,
    note: 'Order is evaluated on complete, sidecar-valid captures; the two-block threshold follows the #734 repeated ABBA protocol.',
  };
}

function workloadGcDurationTotals(attributions) {
  const totals = new Map();
  const add = (browser, family, eventCount, totalMs) => {
    if (!Number.isSafeInteger(eventCount) || eventCount <= 0 ||
        typeof totalMs !== 'number' || !Number.isFinite(totalMs)) return;
    const key = JSON.stringify([browser, family]);
    const total = totals.get(key) ?? { browser, family, eventCount: 0, totalMs: 0 };
    total.eventCount += eventCount;
    total.totalMs += totalMs;
    totals.set(key, total);
  };

  for (const capture of attributions) {
    if (!isJsonRecord(capture) || !Array.isArray(capture.windows)) continue;
    for (const item of capture.windows) {
      if (!isJsonRecord(item)) continue;
      if (capture.kind === 'gecko-profile') {
        const threads = Array.isArray(item.threads) ? item.threads : [];
        for (const thread of threads) {
          if (!isJsonRecord(thread) ||
              thread.processName !== 'Web Content' ||
              thread.threadName !== 'GeckoMain') continue;
          const intervals = Array.isArray(thread.gcMarkerIntervals)
            ? thread.gcMarkerIntervals
            : [];
          for (const interval of intervals) {
            if (!isJsonRecord(interval) ||
                !isJsonRecord(interval.clippedDurationMs)) continue;
            const family = String(interval.name) + ' [' +
              String(interval.category ?? 'uncategorized') + ']';
            add(String(capture.browser), family,
              interval.matchedIntervalCount, interval.clippedDurationMs.totalMs);
          }
        }
      } else if (capture.kind === 'chromium-trace') {
        const collectors = Array.isArray(item.gcCollectorEvents)
          ? item.gcCollectorEvents
          : [];
        for (const event of collectors) {
          if (!isJsonRecord(event) || !isJsonRecord(event.durationMs)) continue;
          add(String(capture.browser), String(event.name) + ' (collector events)',
            event.eventCount, event.durationMs.totalMs);
        }
      }
    }
  }

  return [...totals.values()].sort((left, right) =>
    left.browser.localeCompare(right.browser) || left.family.localeCompare(right.family));
}

function buildMarkdown(report) {
  const lines = [
    '# Issue #734 capture analysis',
    '',
    `Generated: ${report.generatedAt}`,
    `Input: \`${report.inputRoot}\``,
    '',
    '## Campaign execution',
    '',
  ];
  if (report.campaign === null) {
    lines.push('No campaign manifest was found; legacy input-directory analysis was used.');
  } else {
    const campaign = report.campaign;
    lines.push(
      `Status: **${campaign.status}**. Completed tasks: ${campaign.completedTaskCount}/${campaign.expectedTaskCount}.`,
      `Manifest: \`${campaign.manifestPath}\``,
      `Producer stdout: \`${String(campaign.producerStdoutLog ?? 'unavailable')}\``,
      `Producer stderr: \`${String(campaign.producerStderrLog ?? 'unavailable')}\``,
      '',
      '| Task | Kind | Browser | Scenario | Status | Exit | Diagnostics |',
      '| --- | --- | --- | --- | --- | ---: | --- |',
    );
    for (const task of campaign.tasks) {
      if (!isJsonRecord(task)) continue;
      const diagnostics = [task.stdoutLog, task.stderrLog, task.eventsLog]
        .filter(value => typeof value === 'string').join('<br>');
      lines.push(
        `| ${String(task.id ?? 'unknown')} | ${String(task.kind ?? 'unknown')} | ${String(task.browser ?? '—')} | ${String(task.scenario ?? '—')} | ${String(task.status ?? 'unknown')} | ${String(task.exitCode ?? '—')} | ${diagnostics} |`,
      );
    }
    if (campaign.failure !== null) {
      lines.push('', `Failure: ${String(campaign.failure?.message ?? 'unclassified campaign failure')}`);
    }
  }
  lines.push(
    '',
    '## Analysis gate',
    '',
    report.admissible
      ? 'Full campaign admissible: producer ledger, sidecars, SPA workloads, fixed-cursor presentation witnesses, native artifact parsing, workload-scoped tree attribution, ABBA blocks, and baseline evidence passed.'
      : 'Full profiler campaign NOT admissible: one or more required evidence surfaces remain incomplete.',
    `Independent SPA evidence: **${report.spaEvidenceAdmissible ? 'admitted' : 'not admitted'}** (${report.scenarioEvidenceAdmittedCount}/${report.captureCount} capture summaries admitted).`,
    `Native artifact parsing: **${report.nativeProfilerEvidenceAdmissible ? 'admitted' : 'not admitted'}** (${report.nativeAnalysisAdmittedCount}/${report.captureCount} raw profiles/traces parsed).`,
    `Tree native workload attribution: **${report.nativeWorkloadAttributionAdmissible ? 'admitted' : 'not admitted'}** (${report.captures.filter(capture => capture.scenario === 'tree-expand-collapse' && capture.nativeWorkloadScopeStatus === 'admitted').length}/${report.captures.filter(capture => capture.scenario === 'tree-expand-collapse').length} tree captures scoped to their per-sample windows).`,
    `Fixed-cursor TreeWidget presentation evidence: **${report.presentationMilestoneEvidenceAdmissible ? 'admitted' : 'not admitted'}** (${report.captures.filter(capture => capture.scenario === 'keyboard-autorepeat' && capture.sidecarStatus === 'admitted' && capture.presentationMilestoneStatus === 'admitted').length}/${report.captures.filter(capture => capture.scenario === 'keyboard-autorepeat').length} keyboard captures admitted).`,
    '',
  );
  for (const failure of report.admissionFailures) lines.push('- ' + failure);
  lines.push(
    '',
    '## Capture admission',
    '',
    '| Browser | Mode | X11 display witness | Scenario | Overall | Sidecar | SPA evidence | Presentation milestone | Native parse | Native workload scope | Artefact | Reason(s) |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  );
  for (const capture of report.captures) {
    const captureReasons = [
      ...capture.problems,
      ...(capture.presentationMilestoneProblems ?? []),
      ...(capture.nativeWorkloadScopeProblems ?? []),
    ];
    const reasons = captureReasons.length > 0 ? [...new Set(captureReasons)].join('; ') : '—';
    const display = isJsonRecord(capture.x11Display) ? capture.x11Display : null;
    const outputs = Array.isArray(display?.connectedOutputs)
      ? display.connectedOutputs.filter(isJsonRecord)
      : [];
    const outputNames = outputs
      .map(output => typeof output.name === 'string' ? output.name : null)
      .filter(name => name !== null);
    const pageVisible = isJsonRecord(capture.pagePresentation) &&
      capture.pagePresentation.visibilityState === 'visible';
    const displayLabel = display === null
      ? (capture.browserMode === 'headless' ? 'headless' : 'not attested')
      : 'X11 ' + String(display.display) + ' · ' +
        String(display.screenWidth) + '×' + String(display.screenHeight) + ' · ' +
        (outputNames.join(', ') || 'no output names') + ' · page ' +
        (pageVisible ? 'visible' : 'not visible');
    lines.push(
      `| ${capture.browser ?? 'unknown'} | ${capture.browserMode ?? 'unknown'} | ${displayLabel} | ${capture.scenario ?? 'unknown'} | ${capture.status} | ${capture.sidecarStatus ?? '—'} | ${capture.scenarioEvidenceStatus ?? '—'} | ${capture.presentationMilestoneStatus ?? '—'} | ${capture.nativeAnalysisStatus ?? '—'} | ${capture.nativeWorkloadScopeStatus ?? '—'} | ${capture.artifactPath ? capture.artifactPath.split(sep).at(-1) : 'missing'} | ${reasons.replaceAll('|', '\\|')} |`,
    );
  }
  lines.push(
    '',
    '## Browser presentation observations',
    '',
    'Browser Screen API and outer-window dimensions are retained as per-capture observations, not workload identity. Cross-browser workload equality uses the attested host X11 display/output geometry and the actual page viewport; a browser Screen API difference alone does not establish different application work.',
    '',
    '| Browser | Capture | Host X11 framebuffer | Browser Screen API | Outer window | Page viewport |',
    '| --- | --- | --- | --- | --- | --- |',
  );
  for (const capture of report.captures) {
    const display = isJsonRecord(capture.x11Display) ? capture.x11Display : null;
    const presentation = isJsonRecord(capture.pagePresentation) ? capture.pagePresentation : null;
    const summary = isJsonRecord(capture.scenarioSummary) ? capture.scenarioSummary : null;
    const environment = isJsonRecord(summary?.environment) ? summary.environment : null;
    const viewport = isJsonRecord(environment?.viewport) ? environment.viewport : null;
    const dimensions = (value, widthKey, heightKey) => {
      if (!isJsonRecord(value)) return 'unavailable';
      const width = value[widthKey];
      const height = value[heightKey];
      return Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0
        ? String(width) + '×' + String(height)
        : 'unavailable';
    };
    const captureName = typeof capture.sidecarPath === 'string'
      ? capture.sidecarPath.split(sep).at(-1)
      : 'unknown capture';
    lines.push(
      '| ' + String(capture.browser ?? 'unknown') +
      ' | ' + String(captureName ?? 'unknown capture') +
      ' | ' + dimensions(display, 'screenWidth', 'screenHeight') +
      ' | ' + dimensions(presentation, 'screenWidth', 'screenHeight') +
      ' | ' + dimensions(presentation, 'outerWidth', 'outerHeight') +
      ' | ' + dimensions(viewport, 'width', 'height') + ' |',
    );
  }
  lines.push(
    '',
    'The host X11 framebuffer is measured independently with XRandR. window.screen is a browser-exposed API value and may reflect browser-context emulation; it is not interchangeable with host output geometry or window.innerWidth/window.innerHeight.',
  );
  lines.push('', '## Workload equivalence', '', '| Scenario | Comparable | Captures | Browsers | Reason(s) |', '| --- | --- | ---: | --- | --- |');
  for (const comparison of report.workloadComparisons) {
    lines.push(
      `| ${comparison.scenario} | ${comparison.comparable ? 'yes' : 'no'} | ${comparison.captureCount} | ${comparison.browserNames.join(', ') || '—'} | ${comparison.reasons.join('; ') || '—'} |`,
    );
  }
  lines.push(
    'The timed-autorepeat result is an input-path characterization, not an equivalent fixed-command application workload. The comparator remains false unless processed command/path witnesses actually match.',
    '',
    '## Synthetic timed-autorepeat input path',
    '',
    '| Browser | Capture | Requested | Delivered / claimed | Handler / steps (median) | Coalescing (median) | Inter-arrival median / p90 (ms) | Dispatch median (ms) | Schedule offset median / p90 (ms) | Repeat stability |',
    '| --- | --- | --- | --- | --- | --- | --- | ---: | --- | --- |',
  );
  for (const item of report.keyboardInputPathEvidence) {
    const evidence = item.evidence;
    const summarize = key => summarizeNumbers(evidence.samples.map(sample => sample[key]));
    const delivered = summarize('deliveredKeydownCount');
    const claimed = summarize('claimedKeydownCount');
    const lateness = evidence.scheduleLatenessMedianMs;
    lines.push(
      `| ${item.browser} | ${item.capture} | ${evidence.initialDelayMs} ms / ${evidence.requestedRepeatHz} Hz (${evidence.requestedKeydownsPerSample} keydowns) | ${delivered.median} / ${claimed.median} | ${evidence.navigationHandlerInvocations.median} / ${evidence.actualNavigationSteps.median} | ${evidence.coalescingRatio.median?.toFixed(3) ?? 'n/a'} | ${evidence.interArrivalMedianMs.median?.toFixed(3) ?? 'n/a'} / ${evidence.interArrivalMedianMs.p90?.toFixed(3) ?? 'n/a'} | ${evidence.dispatchDurationMedianMs.median?.toFixed(3) ?? 'n/a'} | ${lateness === null ? 'not present in this capture' : `${lateness.median?.toFixed(3) ?? 'n/a'} / ${lateness.p90?.toFixed(3) ?? 'n/a'}`} | ${evidence.withinBrowserSamplesEquivalent ? 'stable' : 'variable'} |`,
    );
  }
  lines.push(
    '',
    'Delivered, claimed, invoked, and processed counts are separate stages. Inter-arrival describes observed delivery; it is not the requested cadence. The original campaign predates schedule-offset recording, so its dispatch offset is explicitly unavailable.',
    '',
    '## Fixed-cursor TreeWidget presentation milestone',
    '',
    'This is a fixed-command output observation after the timed-autorepeat samples. Each browser navigates to the same midpoint mainline node with `nav.goTo`, waits for Vue flush and two animation frames, then measures rendered node-circle geometry against the TreeWidget scrollport, clipping ancestors and page viewport.',
    '',
    'A visible line is defined as a mainline node whose rendered circle centre lies inside the measured effective clip. Partially intersecting and fully contained circles are reported separately. Mainline indices are root-based (the root is index 0). This output witness is independent of timed-autorepeat workload equivalence.',
    '',
    '| Browser | Capture | Evidence | Page viewport | Tree scrollport | Effective clip | Orientation / cell (px) | Cursor / target index | Visible centres | Partially intersecting | Fully visible | Target visible | Scroll offset (px) | Time to two-frame observation (ms) | Tree nodes / edges / checksum |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | ---: | --- |',
  );
  for (const capture of report.captures.filter(item => item.scenario === 'keyboard-autorepeat')) {
    const captureName = typeof capture.sidecarPath === 'string'
      ? capture.sidecarPath.split(sep).at(-1) ?? 'unknown capture'
      : 'unknown capture';
    const milestone = isJsonRecord(capture.presentationMilestoneEvidence)
      ? capture.presentationMilestoneEvidence
      : null;
    const witness = isJsonRecord(milestone?.viewportWitness)
      ? milestone.viewportWitness
      : null;
    const viewport = isJsonRecord(witness?.viewport) ? witness.viewport : null;
    const summary = isJsonRecord(capture.scenarioSummary) ? capture.scenarioSummary : null;
    const environment = isJsonRecord(summary?.environment) ? summary.environment : null;
    const pageViewport = isJsonRecord(environment?.viewport) ? environment.viewport : null;
    if (milestone === null || witness === null || viewport === null) {
      const unavailableCells = Array.from({ length: 12 }, () => 'unavailable');
      lines.push(
        '| ' + [
          String(capture.browser ?? 'unknown'),
          captureName,
          'rejected: ' + (capture.presentationMilestoneProblems ?? []).join('; ').replaceAll('|', '\\|'),
          ...unavailableCells,
        ].join(' | ') + ' |',
      );
      continue;
    }
    const size = (width, height) =>
      Number.isFinite(width) && width >= 0 && Number.isFinite(height) && height >= 0
        ? String(width) + '×' + String(height)
        : 'unavailable';
    const rectSize = rect => isJsonRecord(rect)
      ? size(rect.right - rect.left, rect.bottom - rect.top)
      : 'unavailable';
    const indices = value => Array.isArray(value)
      ? value.filter(Number.isSafeInteger).join(', ')
      : 'unavailable';
    const scrollOffset = size(viewport.scrollLeftPx, viewport.scrollTopPx);
    const tree = isJsonRecord(witness.treeLayoutWitness) ? witness.treeLayoutWitness : null;
    const layoutLabel = tree === null
      ? 'unavailable'
      : String(tree.visibleNodeCount ?? 'n/a') + ' / ' +
        String(tree.visibleEdgeCount ?? 'n/a') + ' / ' +
        String(tree.layoutChecksum ?? 'n/a');
    const elapsed = Number.isFinite(milestone.elapsedMs)
      ? milestone.elapsedMs.toFixed(2)
      : 'unavailable';
    lines.push(
      '| ' + String(capture.browser ?? 'unknown') +
      ' | ' + captureName +
      ' | ' + (capture.sidecarStatus === 'admitted' ? 'admitted' : 'untrusted (sidecar rejected)') +
      ' | ' + size(pageViewport?.width, pageViewport?.height) +
      ' | ' + size(viewport.clientWidthPx, viewport.clientHeightPx) +
      ' | ' + rectSize(viewport.visibleClip) +
      ' | ' + String(witness.orientation ?? 'unavailable') + ' / ' +
        (Number.isFinite(witness.cellSizePx) ? String(witness.cellSizePx) : 'unavailable') +
      ' | ' + String(witness.cursorPathIndex ?? 'n/a') + ' / ' +
        String(witness.targetPathIndex ?? 'n/a') +
      ' | ' + String(witness.visibleMainlineLineCount ?? 'n/a') +
        ' [' + indices(witness.visibleMainlinePathIndices) + ']' +
      ' | ' + indices(witness.partiallyVisibleMainlinePathIndices) +
      ' | ' + indices(witness.fullyVisibleMainlinePathIndices) +
      ' | ' + (witness.targetCursorCenterVisible === true ? 'yes' : 'no') +
      ' | ' + scrollOffset +
      ' | ' + elapsed +
      ' | ' + layoutLabel + ' |',
    );
  }
  lines.push(
    '',
    'The elapsed time is measured from the fixed navigation command until the post-flush, two-frame DOM observation. It is not browser process startup/shutdown time or an isolated CPU/paint duration. Compare page viewport, scrollport/effective clip, orientation, cell size, graph and tree-layout witnesses before attributing a visible-line difference to a browser engine.',
    '',
    '## SPA User Timing distributions',
    '',
  );
  if (report.spaPhaseDistributions.length === 0) {
    lines.push('No independently admitted SPA User Timing distributions were available with an equivalent tree workload witness.');
  } else {
    lines.push(
      '| Browser | Capture | Phase | Cycles | Median (ms) | p90 (ms) |',
      '| --- | --- | --- | ---: | ---: | ---: |',
    );
    for (const item of report.spaPhaseDistributions) {
      lines.push(
        `| ${item.browser} | ${item.capture} | ${item.phase} | ${item.sampleCount} | ${item.medianMs.toFixed(3)} | ${item.p90Ms.toFixed(3)} |`,
      );
    }
  }
  lines.push('', '## Native workload-scoped CPU and GC evidence', '');
  const gcDurationTotals = workloadGcDurationTotals(report.nativeWorkloadAttribution);
  lines.push('### GC marker / collector-event duration sums across admitted tree windows', '');
  if (gcDurationTotals.length === 0) {
    lines.push('No workload-scoped GC duration sums are available in this generated artifact.');
  } else {
    lines.push(
      '| Browser | Marker / collector family | Intervals / events | Sum of individual durations (ms) |',
      '| --- | --- | ---: | ---: |',
    );
    for (const total of gcDurationTotals) {
      lines.push('| ' + total.browser + ' | ' + total.family + ' | ' +
        total.eventCount + ' | ' + total.totalMs.toFixed(3) + ' |');
    }
  }
  lines.push(
    '',
    'These sums add individual clipped Gecko marker intervals on Web Content / GeckoMain and Chromium collector-event durations across the reported trace PIDs. They are not interval unions or unique blocked wall time; do not add overlapping marker families. In particular, GCMajor and CC are cycle envelopes, not uninterrupted pauses.',
    '',
  );
  if (report.nativeWorkloadAttribution.length === 0) {
    lines.push('No tree capture has admitted per-sample native CPU/GC attribution. Successful profile parsing alone does not qualify whole-profile stacks or GC markers for this comparison.');
  }
  for (const capture of report.nativeWorkloadAttribution) {
    lines.push('### ' + String(capture.browser) + ' ' + String(capture.browserVersion ?? 'unknown version') +
      ' — ' + String(capture.capture), '');
    for (const item of capture.windows) {
      if (!isJsonRecord(item) || !isJsonRecord(item.window)) continue;
      const window = item.window;
      const start = window.startMs ?? window.startUs;
      const end = window.endMs ?? window.endUs;
      const unit = window.clockDomain === 'chromium-trace-us' ? ' µs' : ' ms';
      lines.push('#### ' + String(window.sampleName) + ' (' + String(start) + '–' + String(end) + unit + ')', '');
      if (capture.kind === 'gecko-profile') {
        const threads = Array.isArray(item.threads) ? item.threads : [];
        if (threads.length === 0) lines.push('No Gecko thread stack samples fell inside this window.');
        for (const thread of threads) {
          if (!isJsonRecord(thread)) continue;
          lines.push('- ' + String(thread.processName) + ' / ' + String(thread.threadName) +
            ' (PID ' + String(thread.pid) + ', TID ' + String(thread.tid) + '): n=' +
            String(thread.sampleCount) + ', sample-interval estimate=' +
            String(thread.estimatedSampledMs ?? 'unavailable') + ' ms.');
          const frames = Array.isArray(thread.topSelfFrames) ? thread.topSelfFrames : [];
          for (const frame of frames.slice(0, 8)) {
            if (!isJsonRecord(frame)) continue;
            lines.push('  - self ' + String(frame.location) + ': n=' + String(frame.samples) +
              ', sample-interval estimate=' + String(frame.estimatedSampledMs ?? 'unavailable') + ' ms.');
          }
          if (thread.processName === 'Web Content' && thread.threadName === 'GeckoMain') {
            const stacks = Array.isArray(thread.topCallStacks) ? thread.topCallStacks : [];
            for (const stack of stacks.slice(0, 8)) {
              if (!isJsonRecord(stack) || !Array.isArray(stack.framesLeafToRoot)) continue;
              lines.push('  - call stack leaf→root: n=' + String(stack.samples) +
                ', sample-interval estimate=' + String(stack.estimatedSampledMs ?? 'unavailable') +
                ' ms: ' + stack.framesLeafToRoot.map(String).join(' ← '));
            }
          }
          const categories = Array.isArray(thread.categorySamples) ? thread.categorySamples : [];
          for (const category of categories.filter(value => isJsonRecord(value) &&
            /\bgc\b|\bgc(?=[A-Z])|garbage.?collect|cycle.?collector/i.test(String(value.category)))) {
            lines.push('  - sampled category ' + String(category.category) + ' / ' +
              String(category.subcategory ?? 'Other') + ': n=' + String(category.samples) +
              ', sample-interval estimate=' + String(category.estimatedSampledMs ?? 'unavailable') + ' ms.');
          }
          const markers = Array.isArray(thread.gcMarkerCounts) ? thread.gcMarkerCounts : [];
          for (const marker of markers) {
            if (!isJsonRecord(marker)) continue;
            lines.push('  - GC marker ' + String(marker.name) + ' [' +
              String(marker.category ?? 'uncategorized') + ', phase=' + String(marker.phase) +
              ']: n=' + String(marker.count) + '.');
          }
          const intervals = Array.isArray(thread.gcMarkerIntervals) ? thread.gcMarkerIntervals : [];
          for (const interval of intervals) {
            if (!isJsonRecord(interval) || !isJsonRecord(interval.clippedDurationMs)) continue;
            const duration = interval.clippedDurationMs;
            lines.push('  - GC marker interval ' + String(interval.name) + ' [' +
              String(interval.category ?? 'uncategorized') + ']: n=' +
              String(interval.matchedIntervalCount) + ', contained=' +
              String(interval.containedIntervalCount) + ', boundary-clipped=' +
              String(interval.boundaryClippedIntervalCount) + ', per-interval clipped duration ' +
              'min/median/p90/max=' + String(duration.min ?? 'n/a') + '/' +
              String(duration.median ?? 'n/a') + '/' + String(duration.p90 ?? 'n/a') + '/' +
              String(duration.max ?? 'n/a') + ' ms, sum of individual intervals=' +
              (Number.isFinite(duration.totalMs) ? duration.totalMs.toFixed(3) : 'unavailable') +
              ' ms. This is a per-family event-duration sum, not unique blocked time.');
          }
        }
      } else if (capture.kind === 'chromium-trace') {
        const profiles = Array.isArray(item.cpuProfiles) ? item.cpuProfiles : [];
        if (profiles.length === 0) lines.push('No V8 CPU profile samples fell inside this workload window.');
        for (const profile of profiles) {
          if (!isJsonRecord(profile)) continue;
          lines.push('- V8 profile PID ' + String(profile.pid) + ', sampled TID ' + String(profile.tid) +
            ', profile ' + String(profile.profileId) + ': n=' + String(profile.sampleCount) +
            ', sample-weight estimate=' + String(profile.sampledDurationMs ?? 'unavailable') + ' ms.');
          const functions = Array.isArray(profile.topFunctions) ? profile.topFunctions : [];
          for (const fn of functions.slice(0, 8)) {
            if (!isJsonRecord(fn)) continue;
            lines.push('  - self ' + String(fn.functionName) + ' (' + String(fn.url) +
              '): n=' + String(fn.sampleCount) + ', sample-weight estimate=' +
              String(fn.estimatedSelfMs ?? 'unavailable') + ' ms.');
          }
          const stacks = Array.isArray(profile.topCallStacks) ? profile.topCallStacks : [];
          for (const stack of stacks.slice(0, 8)) {
            if (!isJsonRecord(stack) || !Array.isArray(stack.framesLeafToRoot)) continue;
            const frames = stack.framesLeafToRoot.map(value => {
              if (!isJsonRecord(value)) return String(value);
              const name = String(value.functionName ?? '(anonymous)');
              const url = String(value.url ?? '');
              const scriptId = String(value.scriptId ?? '?');
              const line = typeof value.lineNumberZeroBased === 'number'
                ? String(value.lineNumberZeroBased)
                : '?';
              const column = typeof value.columnNumberZeroBased === 'number'
                ? String(value.columnNumberZeroBased)
                : '?';
              return name + ' @ ' + (url || '(native)') + ':' + line + ':' + column +
                ' [scriptId=' + scriptId + ']';
            });
            lines.push('  - call stack leaf→root: n=' + String(stack.sampleCount) +
              ', sample-weight estimate=' + String(stack.estimatedSampledMs ?? 'unavailable') +
              ' ms: ' + frames.join(' ← '));
          }
        }
        const collectors = Array.isArray(item.gcCollectorEvents) ? item.gcCollectorEvents : [];
        for (const event of collectors) {
          if (!isJsonRecord(event) || !isJsonRecord(event.durationMs)) continue;
          lines.push('- GC collector ' + String(event.name) + ' PID ' + String(event.pid) +
            ': n=' + String(event.eventCount) + ', duration median/p90=' +
            String(event.durationMs.median ?? 'n/a') + '/' + String(event.durationMs.p90 ?? 'n/a') +
            ' ms, event-duration sum=' +
            (Number.isFinite(event.durationMs.totalMs) ? event.durationMs.totalMs.toFixed(3) : 'unavailable') +
            ' ms.');
        }
        const phases = Array.isArray(item.gcPhaseEvents) ? item.gcPhaseEvents : [];
        for (const phase of phases) {
          if (!isJsonRecord(phase) || !isJsonRecord(phase.durationMs)) continue;
          lines.push('- V8 GC phase ' + String(phase.name) + ' PID ' + String(phase.pid) +
            ': n=' + String(phase.eventCount) + ', median/p90=' +
            String(phase.durationMs.median ?? 'n/a') + '/' + String(phase.durationMs.p90 ?? 'n/a') +
            ' ms (do not sum nested phases).');
        }
      }
      lines.push('');
    }
  }
  lines.push('', '## Scenario-envelope memory counters', '');
  lines.push('UpdateCounters are sampled over the scenario envelope, not assigned to individual sample windows. These are contextual memory observations, not causal CPU/GC attribution.');
  const memoryCaptures = report.captures.filter(capture => capture.browser === 'chromium' &&
    capture.nativeAnalysisStatus === 'admitted' && isJsonRecord(capture.analysis));
  for (const capture of memoryCaptures) {
    const memory = isJsonRecord(capture.analysis.memoryCounters) ? capture.analysis.memoryCounters : null;
    if (memory === null || memory.sampleCount === 0 || !Array.isArray(memory.processes)) continue;
    lines.push('### ' + String(capture.browser) + ' / ' +
      String(capture.artifactPath ? capture.artifactPath.split(sep).at(-1) : 'artefact'), '');
    for (const process of memory.processes) {
      if (!isJsonRecord(process) || !isJsonRecord(process.jsHeapUsedBytes)) continue;
      lines.push('- PID ' + String(process.pid) + ': n=' + String(process.sampleCount) +
        ', JS heap median/p90=' + String(process.jsHeapUsedBytes.median ?? 'n/a') + '/' +
        String(process.jsHeapUsedBytes.p90 ?? 'n/a') + ' bytes, peak=' +
        String(process.peakHeapUsedBytes ?? 'n/a') + ' bytes.');
    }
    lines.push('');
  }
  lines.push('', '## Repeated ABBA order', '');
  for (const item of report.abbaOrder) {
    lines.push(
      `- ${item.scenario}: ${item.sequence.join(' → ') || 'no valid captures'}; complete ABBA blocks: ${item.completeAbbaBlocks}; two-block campaign: ${item.twoBlockCampaignOrderPresent ? 'present' : 'not yet present'}.`,
    );
  }
  lines.push('', '## Pure Node baseline', '');
  if (report.nodeBaseline === null) {
    lines.push(report.nodeBaselineFailure === null
      ? 'No Node baseline was supplied.'
      : 'Node baseline was not admitted: ' + report.nodeBaselineFailure);
  } else {
    lines.push(
      `Comparable for graph/tree structure only: **${report.nodeBaseline.comparable ? 'yes' : 'no'}**. SPA summaries checked: ${report.nodeBaseline.browserCaptureCount}; tree captures: ${report.nodeBaseline.treeCaptureCount ?? 'unavailable'}.`,
      `Keyboard navigation comparison: **not comparable by design** — ${report.nodeBaseline.navigationComparison?.reason ?? 'the Node baseline is fixed-command while browser autorepeat is a timed synthetic event stream'}`,
    );
    for (const reason of report.nodeBaseline.reasons) lines.push(`- ${reason}`);
  }
  lines.push('', '## Interpretation constraints', '');
  for (const limitation of report.limitations) lines.push(`- ${limitation}`);
  lines.push('');
  return lines.join('\n');
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  const rootInfo = await stat(options.inputRoot);
  if (!rootInfo.isDirectory()) throw new TypeError('--input must refer to a directory.');
  const loadedCampaign = await loadCampaignManifest(options.inputRoot);
  const campaignManifest = loadedCampaign?.manifest ?? null;
  const files = await walkFiles(options.inputRoot);
  const sidecars = files.filter(path => path.endsWith('.isolation.json')).sort();
  if (sidecars.length === 0 && campaignManifest === null) {
    throw new Error('No *.isolation.json sidecars or campaign-manifest.json were found under --input.');
  }

  const captures = [];
  for (const sidecarPath of sidecars) {
    captures.push(await analyzeCapture(options.inputRoot, sidecarPath, options.topN));
  }

  const validSummaries = captures
    .filter(isAdmittedSpaCapture)
    .map(capture => ({
      browser: capture.browser,
      scenario: capture.scenario,
      capture: capture.sidecarPath.split(sep).at(-1) ?? capture.sidecarPath,
      summary: capture.scenarioSummary,
    }));
  const workloadComparisons = SCENARIOS.map(scenario =>
    compareWorkloadSummaries(validSummaries, scenario),
  );
  const browserAttribution = buildBrowserAttribution(captures, campaignManifest);
  const nativeWorkloadAttribution = buildNativeWorkloadAttribution(captures);
  const spaPhaseDistributions = aggregateSpaPhaseDistributions(captures, workloadComparisons);
  const keyboardInputPathEvidence = buildKeyboardInputPathEvidence(captures);
  const abba = SCENARIOS.map(scenario => ({ scenario, ...abbaOrder(captures, scenario) }));

  let nodeBaseline = null;
  let nodeBaselineFailure = null;
  let nodeBaselinePath = options.nodeBaselinePath;
  if (nodeBaselinePath === null && campaignManifest !== null && campaignManifest.nodeBaselinePath !== undefined) {
    try {
      nodeBaselinePath = await resolveManifestBaselinePath(options.inputRoot, campaignManifest.nodeBaselinePath);
    } catch (error) {
      nodeBaselineFailure = errorToMessage(error);
    }
  }
  if (nodeBaselinePath !== null) {
    try {
      const parsedBaseline = JSON.parse(await readFile(nodeBaselinePath, 'utf8'));
      if (!isJsonRecord(parsedBaseline) || parsedBaseline.benchmark !== 'issue-734-keyboard-tree-node-baseline') {
        throw new TypeError('Node baseline is not an issue-734-keyboard-tree-node-baseline JSON report.');
      }
      nodeBaseline = compareNodeBaseline(parsedBaseline, captures);
      nodeBaseline.path = nodeBaselinePath;
    } catch (error) {
      nodeBaselineFailure = errorToMessage(error);
      nodeBaseline = {
        comparable: false,
        browserCaptureCount: 0,
        reasons: ['Node baseline could not be admitted: ' + nodeBaselineFailure],
        path: nodeBaselinePath,
      };
    }
  } else if (campaignManifest !== null && nodeBaselineFailure !== null) {
    nodeBaseline = {
      comparable: false,
      browserCaptureCount: 0,
      reasons: ['Campaign Node baseline path is invalid: ' + nodeBaselineFailure],
      path: null,
    };
  }

  const campaign = campaignManifest === null ? null : {
    manifestPath: loadedCampaign.manifestPath,
    status: campaignManifest.status,
    expectedTaskCount: Number.isSafeInteger(campaignManifest.expectedTaskCount) ? campaignManifest.expectedTaskCount : campaignManifest.tasks.length,
    completedTaskCount: campaignManifest.tasks.filter(task => task.status === 'succeeded').length,
    failedTaskCount: campaignManifest.tasks.filter(task => task.status === 'failed').length,
    failure: isJsonRecord(campaignManifest.failure) ? campaignManifest.failure : null,
    producerStdoutLog: campaignManifest.producerStdoutLog ?? null,
    producerStderrLog: campaignManifest.producerStderrLog ?? null,
    configuration: isJsonRecord(campaignManifest.configuration) ? campaignManifest.configuration : null,
    runtime: isJsonRecord(campaignManifest.runtime) ? campaignManifest.runtime : null,
    captureHostStatus: validateCaptureHostIdentity(campaignManifest.captureHost).kind === 'admitted'
      ? 'admitted'
      : 'not-established',
    nodeBaselinePath: campaignManifest.nodeBaselinePath ?? null,
    tasks: campaignManifest.tasks,
  };

  const admissionFailures = [];
  if (campaignManifest === null) {
    admissionFailures.push('campaign-manifest.json is missing; the producer task ledger cannot be verified.');
  } else {
    if (campaignManifest.status !== 'completed') {
      admissionFailures.push('producer campaign status is ' + String(campaignManifest.status) + ', not completed.');
    }
    const expectedTaskCount = campaignManifest.expectedTaskCount;
    if (!Number.isSafeInteger(expectedTaskCount) || expectedTaskCount < 1) {
      admissionFailures.push('campaign manifest has an invalid expectedTaskCount.');
    } else if (campaignManifest.tasks.length !== expectedTaskCount) {
      admissionFailures.push(
        'campaign task ledger contains ' + campaignManifest.tasks.length +
        ' tasks; expected ' + expectedTaskCount + '.',
      );
    }
    const failedTasks = campaignManifest.tasks.filter(task => task.status !== 'succeeded');
    if (failedTasks.length > 0) {
      admissionFailures.push(
        failedTasks.length + ' producer task(s) did not succeed: ' +
        failedTasks.map(task => String(task.id ?? 'unknown') + '=' + String(task.status ?? 'missing')).join(', ') + '.',
      );
    }
    const expectedBrowserTasks = campaignManifest.tasks.filter(task => task.kind === 'browser-capture').length;
    if (captures.length !== expectedBrowserTasks) {
      admissionFailures.push(
        'campaign has ' + captures.length + ' sidecars for ' + expectedBrowserTasks + ' browser-capture tasks.',
      );
    }
  }
  if (captures.length === 0) admissionFailures.push('no browser capture sidecars were available for analysis.');
  const keyboardCaptures = captures.filter(capture => capture.scenario === 'keyboard-autorepeat');
  const presentationMilestoneFailures = [];
  if (keyboardCaptures.length === 0) {
    presentationMilestoneFailures.push('no keyboard captures were available for the fixed-cursor TreeWidget presentation witness');
  }
  for (const capture of keyboardCaptures) {
    if (capture.presentationMilestoneStatus !== 'admitted') {
      presentationMilestoneFailures.push(
        String(capture.browser ?? 'unknown') + '/keyboard-autorepeat fixed-cursor presentation witness was rejected: ' +
        (capture.presentationMilestoneProblems ?? []).join('; '),
      );
    }
  }
  const presentationMilestoneEvidenceAdmissible =
    keyboardCaptures.length > 0 &&
    keyboardCaptures.every(capture =>
      capture.sidecarStatus === 'admitted' &&
      capture.presentationMilestoneStatus === 'admitted'
    );
  admissionFailures.push(...presentationMilestoneFailures);
  const treeCaptures = captures.filter(capture => capture.scenario === 'tree-expand-collapse');
  const nativeWorkloadAttributionFailures = [];
  if (treeCaptures.length === 0) nativeWorkloadAttributionFailures.push('no tree-expand-collapse captures were available for native workload-scoped attribution');
  for (const capture of treeCaptures) {
    if (!isAdmittedSpaCapture(capture)) {
      nativeWorkloadAttributionFailures.push(String(capture.browser ?? 'unknown') + '/tree-expand-collapse native attribution is untrusted because its sidecar or SPA workload evidence was not admitted.');
    }
    if (capture.nativeAnalysisStatus !== 'admitted' || capture.nativeWorkloadScopeStatus !== 'admitted') {
      nativeWorkloadAttributionFailures.push(String(capture.browser ?? 'unknown') + '/tree-expand-collapse native workload attribution was rejected: ' +
        (capture.nativeWorkloadScopeProblems ?? []).join('; '));
    }
  }
  const nativeWorkloadAttributionAdmissible = treeCaptures.length > 0 && treeCaptures.every(capture =>
    isAdmittedSpaCapture(capture) && capture.nativeAnalysisStatus === 'admitted' &&
    capture.nativeWorkloadScopeStatus === 'admitted');
  admissionFailures.push(...nativeWorkloadAttributionFailures);
  if (!browserAttribution.performanceComparisonEligible) {
    admissionFailures.push(
      'browser identity and same-host provenance are insufficient for cross-browser performance attribution: ' +
      browserAttribution.reasons.join('; '),
    );
  }
  for (const capture of captures) {
    const label = String(capture.browser ?? 'unknown') + '/' + String(capture.scenario ?? 'unknown');
    if (capture.sidecarStatus !== 'admitted') {
      admissionFailures.push(label + ' sidecar/isolation evidence was rejected: ' + capture.sidecarProblems.join('; '));
    }
    if (capture.scenarioEvidenceStatus !== 'admitted') {
      admissionFailures.push(label + ' SPA workload evidence was rejected: ' + capture.scenarioEvidenceProblems.join('; '));
    }
    if (capture.nativeAnalysisStatus !== 'admitted') {
      admissionFailures.push(label + ' native profiler analysis was rejected: ' + [
        ...capture.artifactIntegrityProblems, ...capture.nativeAnalysisProblems,
      ].join('; '));
    }
  }
  for (const comparison of workloadComparisons) {
    if (comparison.scenario === 'tree-expand-collapse' && !comparison.comparable) {
      admissionFailures.push(
        comparison.scenario + ' SPA workload is not cross-browser comparable: ' +
        comparison.reasons.join('; '),
      );
    }
  }
  for (const item of abba) {
    if (!item.twoBlockCampaignOrderPresent) {
      admissionFailures.push(
        item.scenario + ' does not contain two complete Chromium-Firefox-Firefox-Chromium blocks.',
      );
    }
  }
  if (nodeBaseline === null) {
    admissionFailures.push('the pure Node baseline could not be admitted.');
  } else if (!nodeBaseline.comparable) {
    admissionFailures.push('the pure Node baseline is not comparable: ' + nodeBaseline.reasons.join('; '));
  }

  const spaEvidenceFailures = [];
  if (captures.length === 0) spaEvidenceFailures.push('no browser captures are available');
  for (const capture of captures) {
    if (capture.sidecarStatus !== 'admitted' || capture.scenarioEvidenceStatus !== 'admitted') {
      spaEvidenceFailures.push(
        String(capture.browser ?? 'unknown') + '/' + String(capture.scenario ?? 'unknown') +
        ' sidecar or SPA workload evidence is not admitted',
      );
    }
  }
  const treeWorkloadComparison = workloadComparisons.find(
    comparison => comparison.scenario === 'tree-expand-collapse',
  );
  if (!treeWorkloadComparison?.comparable) {
    spaEvidenceFailures.push('tree SPA workload is not cross-browser comparable');
  }
  for (const item of abba) {
    if (!item.twoBlockCampaignOrderPresent) {
      spaEvidenceFailures.push(item.scenario + ' lacks two complete sidecar-valid ABBA blocks');
    }
  }
  const spaEvidenceAdmissible = spaEvidenceFailures.length === 0;
  const nativeProfilerEvidenceAdmissible =
    captures.length > 0 && captures.every(capture => capture.nativeAnalysisStatus === 'admitted');

  const report = {
    schemaVersion: 1,
    benchmark: 'issue-734-capture-campaign-analysis',
    generatedAt: new Date().toISOString(),
    inputRoot: options.inputRoot,
    campaign,
    nodeBaselineFailure,
    admissible: admissionFailures.length === 0,
    spaEvidenceAdmissible,
    spaEvidenceFailures,
    presentationMilestoneEvidenceAdmissible,
    presentationMilestoneFailures,
    nativeProfilerEvidenceAdmissible,
    nativeWorkloadAttributionAdmissible,
    nativeWorkloadAttributionFailures,
    nativeWorkloadAttribution,
    browserAttributionAdmissible: browserAttribution.identityAdmissible &&
      browserAttribution.sameHost === true &&
      browserAttribution.performanceComparisonEligible,
    performanceComparisonEligible: browserAttribution.performanceComparisonEligible,
    browserAttribution,
    admissionFailures,
    captureCount: captures.length,
    validCaptureCount: captures.filter(capture => capture.status === 'valid').length,
    scenarioEvidenceAdmittedCount: captures.filter(capture => capture.scenarioEvidenceStatus === 'admitted').length,
    nativeAnalysisAdmittedCount: captures.filter(capture => capture.nativeAnalysisStatus === 'admitted').length,
    captures,
    workloadComparisons,
    keyboardInputPathEvidence,
    spaPhaseDistributions,
    abbaOrder: abba,
    nodeBaseline,
    limitations: [
      'Isolation sidecar, typed SPA workload summary, raw artefact integrity, and native-profiler decoding are independent evidence admissions; native parsing failure does not invalidate an independently captured User Timing summary.',
      'Campaign execution status and exact subprocess diagnostics are recorded in campaign-manifest.json; stdout/stderr and chronological event logs remain beside the raw captures.',
      'Tree workloads are cross-browser comparable only when both browsers agree on graph, fork, viewport, collapsed/expanded DOM and layout witnesses. Timed autorepeat is separately characterized as delivered input and processed navigation; it is not an equivalent fixed-command workload when the resulting paths differ.',
      'The fixed-cursor TreeWidget presentation milestone is independently decoded from timed-autorepeat equivalence, but its capture provenance still requires an admitted isolation sidecar. Visible line count means mainline node-circle centres inside the effective scrollport/page clipping rectangle; partial intersections and viewport geometry are retained separately.',
      'Host X11 framebuffer/output geometry and page viewport are separate workload-environment inputs. Browser Screen API dimensions and outer-window geometry remain per-capture presentation observations and are not tree workload equality keys.',
      'Chromium PipelineReporter measures browser pipeline latency-to-present, not isolated CPU or paint time.',
      'Gecko function and call-stack costs are statistical sampler estimates (sample count multiplied by the configured interval), not exact function execution durations.',
      'Gecko workload call stacks are retained leaf-to-root from the raw frame/stack tables; native frame addresses remain unsymbolicated unless the profile itself provides symbols.',
      'V8 CPU call stacks retain the raw profile scriptId and zero-based line/column coordinates. The capture does not retain the exact served module or source map, so source-coordinate mapping to the checked-out source is not independently verified.',
      'Gecko GC markers and Chromium collector events now carry per-window sums of individual durations. These sums are not interval unions or unique blocked time; overlapping markers and nested families must not be added, and GCMajor is a cycle envelope rather than one continuous pause.',
      'Chromium LongTasks are not GC events. V8 CPU sample weights, Gecko stack samples, browser frame latency, and DOM/Vue measures are separate evidence surfaces.',
      'The pure Node fixed-command navigation baseline is not compared with browser timed-autorepeat. Node/browser structural comparison is limited to the graph and tree expansion witnesses.',
      'Cross-browser timing attribution requires explicit product/version/executable identity and proof that both browser processes ran on the same capture host; CDP attachment does not establish the peer process host.',
      'This report never declares a browser faster. Interpretation requires the matching fixture, environment, phase windows, repeated distributions, and ADR-0009 review.',
    ],
  };

  await mkdir(dirname(options.jsonOut), { recursive: true });
  await writeFile(options.jsonOut, JSON.stringify(report, null, 2) + '\n', 'utf8');
  await mkdir(dirname(options.markdownOut), { recursive: true });
  await writeFile(options.markdownOut, buildMarkdown(report) + '\n', 'utf8');

  console.log(
    `[perf:#734:analyze] ${report.validCaptureCount}/${report.captureCount} captures fully admitted; ` +
    `SPA evidence=${spaEvidenceAdmissible}; native profiler evidence=${nativeProfilerEvidenceAdmissible}; ` +
    `presentation milestone evidence=${presentationMilestoneEvidenceAdmissible}; ` +
    `keyboard workload-equivalent=${workloadComparisons[0]?.comparable ?? false}; ` +
    `tree comparable=${workloadComparisons[1]?.comparable ?? false}`,
  );
  for (const capture of captures) {
    console.log(
      `  ${capture.status.padEnd(12)} ${String(capture.browser ?? 'unknown').padEnd(8)} ${String(capture.scenario ?? 'unknown').padEnd(22)} ${capture.artifactPath ?? capture.sidecarPath}`,
    );
  }
  console.log(`[perf:#734:analyze] wrote ${options.jsonOut}`);
  console.log(`[perf:#734:analyze] wrote ${options.markdownOut}`);
  if (!report.admissible) {
    console.error('[perf:#734:analyze] NOT ADMISSIBLE: ' + admissionFailures.length + ' evidence-gate failure(s).');
    for (const failure of admissionFailures) console.error('  - ' + failure);
    process.exitCode = 1;
  }
}

main().catch(error => {
  console.error(`[perf:#734:analyze] FAILED: ${errorToMessage(error)}`);
  process.exitCode = 1;
});
