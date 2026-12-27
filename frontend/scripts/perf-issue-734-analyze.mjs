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
import { errorToMessage } from '../src/lib/error-message.ts';
import {
  validateBrowserIdentity,
  validateCaptureHostIdentity,
} from '../src/composables/perf/browserProvenance.ts';
import {
  analyzeChromiumTrace,
  analyzeGeckoProfile,
  decodeTimedAutorepeatEvidence,
  decodeTreeExpansionEvidence,
  compareWorkloadSummaries,
  isChromiumTrace,
  isGeckoProfile,
  isJsonRecord,
  summarizeNumbers,
} from './perf-issue-734-analysis.ts';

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
  if (![3, 4].includes(sidecar.schemaVersion)) {
    problems.push(`sidecar schema ${String(sidecar.schemaVersion)} is not an admitted Issue #734 schema (3 or 4)`);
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
    problems.push(`sidecar.valid is not true (${String(sidecar.failure ?? 'no failure detail')})`);
  }
  if (sidecar.failure !== null) problems.push(`sidecar failure: ${String(sidecar.failure)}`);
  if (sidecar.scenarioSummaryAvailable !== true || !isJsonRecord(sidecar.scenarioSummary)) {
    problems.push('structured workload summary is missing from sidecar');
  }
  if (sidecar.isolationFailure !== null) {
    problems.push(`isolation failure: ${String(sidecar.isolationFailure)}`);
  }
  if (sidecar.scenarioFailure !== null) {
    problems.push(`scenario failure: ${String(sidecar.scenarioFailure)}`);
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
      scenarioEvidence: null, analysis: null, scenarioSummary: null,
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
      analysis: null, scenarioSummary: null,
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
  const scenarioSummary = isJsonRecord(sidecar.scenarioSummary) ? sidecar.scenarioSummary : null;
  const decodedScenario = inspectScenarioSummary(sidecar.scenario, scenarioSummary);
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
        analysis = analyzeGeckoProfile(parsed, topN);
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
    scenarioSummary,
    analysis,
  };
}



function browserProductDetails(identity) {
  if (identity === null) return null;
  if (identity.engine === 'firefox') {
    return {
      engine: 'firefox',
      kind: identity.product.kind,
      name: identity.product.name,
      version: identity.version,
      executableKind: identity.executable.kind,
      executablePath: identity.executable.path,
      executableSource: identity.executable.kind === 'explicit-path'
        ? identity.executable.source
        : 'playwright-managed',
      executionHost: 'capture-host',
    };
  }
  return {
    engine: 'chromium',
    kind: identity.product.kind,
    name: identity.product.rawProduct.split('/')[0] ?? identity.product.kind,
    version: identity.product.version,
    rawProduct: identity.product.rawProduct,
    executableKind: identity.executable.kind,
    executablePath: identity.executable.path,
    executableSource: identity.executable.kind === 'launched'
      ? identity.executable.source
      : 'attached-binary-unknown',
    executionHost: identity.executable.kind === 'launched'
      ? 'capture-host'
      : 'unverified-cdp-peer',
  };
}

function buildBrowserAttribution(captures, campaignManifest) {
  const reasons = [];
  const manifestHostResult = validateCaptureHostIdentity(campaignManifest?.captureHost);
  const manifestHost = manifestHostResult.kind === 'admitted'
    ? manifestHostResult.identity
    : null;
  if (manifestHost === null) reasons.push('campaign manifest has no valid capture-host fingerprint.');

  const rows = captures.map(capture => {
    const identity = capture.browserIdentity;
    const product = browserProductDetails(identity);
    const identityMatchesBrowser =
      identity !== null &&
      ((capture.browser === 'chromium' && identity.engine === 'chromium') ||
        (capture.browser === 'firefox' && identity.engine === 'firefox'));
    if (capture.browserIdentityStatus !== 'admitted' || !identityMatchesBrowser) {
      reasons.push(
        String(capture.browser ?? 'unknown') + '/' + String(capture.scenario ?? 'unknown') +
        ': product identity is not established or does not match the capture engine.',
      );
    }
    if (capture.captureHostStatus !== 'admitted' || capture.captureHost === null) {
      reasons.push(
        String(capture.browser ?? 'unknown') + '/' + String(capture.scenario ?? 'unknown') +
        ': capture-host fingerprint is not established.',
      );
    } else if (manifestHost !== null &&
      capture.captureHost.fingerprint !== manifestHost.fingerprint) {
      reasons.push(
        String(capture.browser ?? 'unknown') + '/' + String(capture.scenario ?? 'unknown') +
        ': sidecar capture host differs from campaign host.',
      );
    }
    if (product?.executionHost === 'unverified-cdp-peer') {
      reasons.push(
        String(capture.browser ?? 'unknown') + '/' + String(capture.scenario ?? 'unknown') +
        ': CDP attach identifies the browser product but cannot prove that the browser process runs on the capture host.',
      );
    }
    return {
      browser: capture.browser,
      scenario: capture.scenario,
      product,
      identityStatus: capture.browserIdentityStatus,
      identityFailure: capture.browserIdentityFailure,
      captureHostStatus: capture.captureHostStatus,
    };
  });

  const hostFingerprints = captures
    .map(capture => capture.captureHost?.fingerprint)
    .filter(value => typeof value === 'string');
  const uniqueHostFingerprints = [...new Set(hostFingerprints)];
  let sameHost = null;
  const captureHostsComplete =
    captures.length > 0 &&
    captures.every(capture => capture.captureHostStatus === 'admitted');
  const captureHostDiffersFromManifest =
    manifestHost !== null &&
    uniqueHostFingerprints.length === 1 &&
    uniqueHostFingerprints[0] !== manifestHost.fingerprint;
  if (uniqueHostFingerprints.length > 1 || captureHostDiffersFromManifest) {
    sameHost = false;
    reasons.push('capture sidecar host fingerprints disagree with each other or the campaign manifest.');
  } else if (
    manifestHost !== null &&
    uniqueHostFingerprints.length === 1 &&
    uniqueHostFingerprints[0] === manifestHost.fingerprint &&
    captureHostsComplete
  ) {
    const everyBrowserLocal = rows.every(row => row.product?.executionHost === 'capture-host');
    sameHost = everyBrowserLocal ? true : null;
  }

  const identitiesAdmitted =
    captures.length > 0 &&
    rows.every(row => row.identityStatus === 'admitted' && row.product !== null);
  const engines = new Set(rows.map(row => row.product?.engine).filter(Boolean));
  const versionsConsistent = ['chromium', 'firefox'].every(engine => {
    const fingerprints = rows
      .filter(row => row.product?.engine === engine)
      .map(row => [
        row.product.kind,
        row.product.version,
        row.product.executableKind,
        row.product.executablePath ?? '',
        row.product.executableSource,
      ].join('|'));
    return fingerprints.length > 0 && new Set(fingerprints).size === 1;
  });
  const bothEnginesPresent = engines.has('chromium') && engines.has('firefox');
  if (!bothEnginesPresent) reasons.push('both Chromium and Firefox identities are not present.');
  if (!versionsConsistent) reasons.push('browser product, version, or executable provenance varies within one engine campaign.');
  const productRows = rows.map(row => row.product).filter(Boolean);
  const googleChromePresent = productRows.some(product =>
    product.engine === 'chromium' && product.kind === 'google-chrome',
  );
  const performanceComparisonEligible =
    identitiesAdmitted &&
    bothEnginesPresent &&
    versionsConsistent &&
    sameHost === true;

  if (sameHost !== true) {
    reasons.push(sameHost === false
      ? 'same-host comparison is rejected because host fingerprints differ.'
      : 'same-host comparison is not established for every browser process.');
  }
  return {
    identityAdmissible: identitiesAdmitted,
    sameHost,
    performanceComparisonEligible,
    googleChromeVsFirefoxEligible: performanceComparisonEligible && googleChromePresent,
    chromiumProduct: productRows.find(product => product.engine === 'chromium') ?? null,
    firefoxProduct: productRows.find(product => product.engine === 'firefox') ?? null,
    captures: rows,
    reasons: [...new Set(reasons)],
  };
}

function compareNodeBaseline(baseline, captures) {
  const reasons = [];
  const structural = isJsonRecord(baseline?.structuralWitness) ? baseline.structuralWitness : null;
  const graph = isJsonRecord(structural?.graph) ? structural.graph : null;
  const checksum = typeof graph?.structuralChecksum === 'string' ? graph.structuralChecksum : null;
  if (checksum === null) reasons.push('Node baseline has no graph structural checksum.');
  const admittedCaptures = captures.filter(capture =>
    capture.scenarioEvidenceStatus === 'admitted' && isJsonRecord(capture.scenarioSummary),
  );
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


function aggregatePhaseDistributions(captures, workloadComparisons, performanceComparisonEligible) {
  if (!performanceComparisonEligible) return [];
  const comparableScenarios = new Set(
    workloadComparisons
      .filter(comparison => comparison.comparable)
      .filter(comparison => {
        const admitted = captures.filter(capture =>
          capture.scenario === comparison.scenario &&
          capture.scenarioEvidenceStatus === 'admitted',
        );
        const browsers = new Set(admitted.map(capture => capture.browser));
        return admitted.length > 0 && browsers.has('chromium') && browsers.has('firefox') &&
          admitted.every(capture => capture.nativeAnalysisStatus === 'admitted');
      })
      .map(comparison => comparison.scenario),
  );
  const grouped = new Map();
  for (const capture of captures) {
    if (
      capture.nativeAnalysisStatus !== 'admitted' ||
      !comparableScenarios.has(capture.scenario) ||
      !isJsonRecord(capture.analysis)
    ) continue;
    const distributions = isJsonRecord(capture.analysis.measuredPhaseMs)
      ? capture.analysis.measuredPhaseMs
      : {};
    for (const [rawName, distribution] of Object.entries(distributions)) {
      if (!isJsonRecord(distribution) || typeof distribution.median !== 'number') continue;
      const phase = rawName.split(':').at(-1) ?? rawName;
      const key = capture.scenario + '|' + capture.browser + '|' + phase;
      const values = grouped.get(key) ?? [];
      values.push(distribution.median);
      grouped.set(key, values);
    }
  }
  return [...grouped.entries()].map(([key, values]) => {
    const [scenario, browser, phase] = key.split('|');
    return { scenario, browser, phase, distributionMs: summarizeNumbers(values) };
  }).sort((left, right) =>
    String(left.scenario).localeCompare(String(right.scenario)) ||
    String(left.browser).localeCompare(String(right.browser)) ||
    String(left.phase).localeCompare(String(right.phase)),
  );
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
      capture.scenarioEvidenceStatus !== 'admitted' ||
      !isJsonRecord(capture.scenarioSummary) ||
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

function buildKeyboardInputPathEvidence(captures) {
  return captures.filter(capture =>
    capture.scenario === 'keyboard-autorepeat' &&
    capture.scenarioEvidenceStatus === 'admitted' &&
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
    .filter(capture => capture.scenarioEvidenceStatus === 'admitted' && capture.scenario === scenario)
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
      ? 'Full campaign admissible: producer ledger, sidecars, SPA workloads, native profiles, ABBA blocks, and baseline evidence passed.'
      : 'Full profiler campaign NOT admissible: one or more required evidence surfaces remain incomplete.',
    `Independent SPA evidence: **${report.spaEvidenceAdmissible ? 'admitted' : 'not admitted'}** (${report.scenarioEvidenceAdmittedCount}/${report.captureCount} capture summaries admitted).`,
    `Native profiler evidence: **${report.nativeProfilerEvidenceAdmissible ? 'admitted' : 'not admitted'}** (${report.nativeAnalysisAdmittedCount}/${report.captureCount} raw profiles/traces admitted).`,
    '',
  );
  for (const failure of report.admissionFailures) lines.push('- ' + failure);
  lines.push(
    '',
    '## Capture admission',
    '',
    '| Browser | Scenario | Overall | Sidecar | SPA evidence | Native analysis | Artefact | Reason(s) |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
  );
  for (const capture of report.captures) {
    const reasons = capture.problems.length > 0 ? capture.problems.join('; ') : '—';
    lines.push(
      `| ${capture.browser ?? 'unknown'} | ${capture.scenario ?? 'unknown'} | ${capture.status} | ${capture.sidecarStatus ?? '—'} | ${capture.scenarioEvidenceStatus ?? '—'} | ${capture.nativeAnalysisStatus ?? '—'} | ${capture.artifactPath ? capture.artifactPath.split(sep).at(-1) : 'missing'} | ${reasons.replaceAll('|', '\\|')} |`,
    );
  }
  lines.push('', '## Workload equivalence', '', '| Scenario | Comparable | Captures | Browsers | Reason(s) |', '| --- | --- | ---: | --- | --- |');
  for (const comparison of report.workloadComparisons) {
    lines.push(
      `| ${comparison.scenario} | ${comparison.comparable ? 'yes' : 'no'} | ${comparison.captureCount} | ${comparison.browserNames.join(', ') || '—'} | ${comparison.reasons.join('; ') || '—'} |`,
    );
  }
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
  lines.push('', '## Native profiler phase distributions', '');
  if (report.phaseDistributions.length === 0) {
    lines.push('No cross-browser native-profiler phase distributions were emitted: the workload must match and every contributing Chromium and Firefox native trace/profile must decode successfully. Per-capture SPA evidence and parser diagnostics remain available above and in the JSON report.');
  } else {
    lines.push('| Scenario | Browser | Phase | n | Median (ms) | p90 (ms) |', '| --- | --- | --- | ---: | ---: | ---: |');
    for (const item of report.phaseDistributions) {
      lines.push(
        `| ${item.scenario} | ${item.browser} | ${item.phase} | ${item.distributionMs.sampleCount} | ${item.distributionMs.median?.toFixed(3) ?? 'n/a'} | ${item.distributionMs.p90?.toFixed(3) ?? 'n/a'} |`,
      );
    }
  }
  lines.push('', '## Memory and garbage-collection evidence', '');
  const validCaptures = report.captures.filter(capture => capture.nativeAnalysisStatus === 'admitted');
  if (validCaptures.length === 0) {
    lines.push('No native-profiler captures were admitted for memory/GC analysis.');
  }
  for (const capture of validCaptures) {
    lines.push(
      `### ${capture.browser} / ${capture.scenario} (${capture.artifactPath ? capture.artifactPath.split(sep).at(-1) : 'artefact'})`,
      '',
    );
    if (capture.browser === 'chromium' && isJsonRecord(capture.analysis)) {
      const memory = isJsonRecord(capture.analysis.memoryCounters)
        ? capture.analysis.memoryCounters
        : null;
      if (memory === null || memory.sampleCount === 0 || !Array.isArray(memory.processes)) {
        lines.push('No UpdateCounters heap/DOM samples were observed in the scenario window.');
      } else {
        lines.push('Heap and DOM counters are kept process-scoped:');
        for (const process of memory.processes) {
          if (!isJsonRecord(process)) continue;
          const heap = isJsonRecord(process.jsHeapUsedBytes) ? process.jsHeapUsedBytes : {};
          lines.push(
            `- PID ${String(process.pid)}: n=${String(process.sampleCount)}, JS heap median/p90=${String(heap.median ?? 'n/a')}/${String(heap.p90 ?? 'n/a')} bytes, first-to-last delta=${String(process.firstToLastHeapDeltaBytes ?? 'n/a')} bytes, peak=${String(process.peakHeapUsedBytes ?? 'n/a')} bytes.`,
          );
        }
      }
      const collectors = Array.isArray(capture.analysis.gcCollectorEvents)
        ? capture.analysis.gcCollectorEvents
        : [];
      if (collectors.length === 0) {
        lines.push('No MajorGC/MinorGC/GCEvent collector spans were observed in the scenario window.');
      } else {
        for (const event of collectors) {
          if (!isJsonRecord(event) || !isJsonRecord(event.durationMs)) continue;
          lines.push(
            `- ${String(event.name)} PID ${String(event.pid)}: n=${String(event.eventCount)}, duration median/p90=${String(event.durationMs.median ?? 'n/a')}/${String(event.durationMs.p90 ?? 'n/a')} ms; heap before/after median=${String(isJsonRecord(event.usedHeapSizeBeforeBytes) ? event.usedHeapSizeBeforeBytes.median ?? 'n/a' : 'n/a')}/${String(isJsonRecord(event.usedHeapSizeAfterBytes) ? event.usedHeapSizeAfterBytes.median ?? 'n/a' : 'n/a')} bytes.`,
          );
        }
      }
      const phases = Array.isArray(capture.analysis.gcPhaseEvents)
        ? capture.analysis.gcPhaseEvents
        : [];
      if (!capture.detailedV8GcEnabled) {
        lines.push('Detailed disabled-by-default-v8.gc phases were not enabled in this capture.');
      } else if (phases.length === 0) {
        lines.push('The detailed V8 GC category was enabled, but no V8.GC phase spans were observed in the scenario window.');
      } else {
        lines.push('Detailed V8 GC phase spans (do not sum nested phases):');
        for (const phase of phases) {
          if (!isJsonRecord(phase) || !isJsonRecord(phase.durationMs)) continue;
          lines.push(
            `- PID ${String(phase.pid)} ${String(phase.name)}: n=${String(phase.eventCount)}, median/p90=${String(phase.durationMs.median ?? 'n/a')}/${String(phase.durationMs.p90 ?? 'n/a')} ms.`,
          );
        }
      }
    } else if (capture.browser === 'firefox' && isJsonRecord(capture.analysis)) {
      lines.push(
        `GC/CC category sample count: ${String(capture.analysis.gcCategorySampleCount ?? 'unavailable')}; sampled-time estimate: ${String(capture.analysis.gcCategoryEstimatedSampledMs ?? 'unavailable')} ms.`,
      );
      for (const thread of Array.isArray(capture.analysis.threads) ? capture.analysis.threads : []) {
        if (!isJsonRecord(thread)) continue;
        const gcCategories = Array.isArray(thread.categorySamples)
          ? thread.categorySamples.filter(category =>
            isJsonRecord(category) && /\bgc\b|\bgc(?=[A-Z])|garbage.?collect|cycle.?collector/i.test(String(category.category)),
          )
          : [];
        const markers = Array.isArray(thread.gcMarkerCandidates) ? thread.gcMarkerCandidates : [];
        lines.push(
          `- ${String(thread.processName ?? thread.processType ?? 'process')} / ${String(thread.threadName)}: eventDelay samples=${String(isJsonRecord(thread.eventDelayMs) ? thread.eventDelayMs.sampleCount : 0)}; GC/CC frame categories=${gcCategories.map(category => isJsonRecord(category) ? `${String(category.category)} / ${String(category.subcategory ?? 'Other')} (n=${String(category.samples)})` : '').join(', ') || 'none observed'}; marker candidates=${markers.map(marker => isJsonRecord(marker) ? `${String(marker.name)} (n=${String(marker.count)})` : '').join(', ') || 'none observed'}.`,
        );
        const markerIntervals = Array.isArray(thread.gcMarkerIntervals) ? thread.gcMarkerIntervals : [];
        for (const interval of markerIntervals) {
          if (!isJsonRecord(interval) || !isJsonRecord(interval.durationMs)) continue;
          lines.push(
            '  - GC/CC marker interval ' + String(interval.name) +
            ' [' + String(interval.category ?? 'uncategorized') + ']: matched=' +
            String(interval.matchedIntervals) + ', duration median/p90=' +
            String(interval.durationMs.median ?? 'n/a') + '/' +
            String(interval.durationMs.p90 ?? 'n/a') + ' ms, unmatched start/end=' +
            String(interval.unmatchedStartCount) + '/' +
            String(interval.unmatchedEndCount) + '.',
          );
        }
      }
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
    .filter(capture => capture.scenarioEvidenceStatus === 'admitted' && isJsonRecord(capture.scenarioSummary))
    .map(capture => ({
      browser: capture.browser,
      scenario: capture.scenario,
      summary: capture.scenarioSummary,
    }));
  const workloadComparisons = SCENARIOS.map(scenario =>
    compareWorkloadSummaries(validSummaries, scenario),
  );
  const browserAttribution = buildBrowserAttribution(captures, campaignManifest);
  const phaseDistributions = aggregatePhaseDistributions(
    captures,
    workloadComparisons,
    browserAttribution.performanceComparisonEligible,
  );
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
    nativeProfilerEvidenceAdmissible,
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
    phaseDistributions,
    abbaOrder: abba,
    nodeBaseline,
    limitations: [
      'Isolation sidecar, typed SPA workload summary, raw artefact integrity, and native-profiler decoding are independent evidence admissions; native parsing failure does not invalidate an independently captured User Timing summary.',
      'Campaign execution status and exact subprocess diagnostics are recorded in campaign-manifest.json; stdout/stderr and chronological event logs remain beside the raw captures.',
      'Tree workloads are cross-browser comparable only when both browsers agree on graph, fork, viewport, collapsed/expanded DOM and layout witnesses. Timed autorepeat is separately characterized as delivered input and processed navigation; it is not an equivalent fixed-command workload when the resulting paths differ.',
      'Chromium PipelineReporter measures browser pipeline latency-to-present, not isolated CPU or paint time.',
      'Gecko function costs are statistical sampler estimates (sample count multiplied by the configured interval), not exact function execution durations.',
      'Gecko GC-like marker names are candidates only; marker counts are not GC pause durations unless a separately validated duration field is available.',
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
