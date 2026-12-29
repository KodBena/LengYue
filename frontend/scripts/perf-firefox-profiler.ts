/**
 * scripts/perf-firefox-profiler.ts
 *
 * Build the environment for Gecko's native startup/shutdown profiler export.
 * Capture goes directly to a local JSON file; no hosted viewer network access
 * is needed, so the benchmark BrowserContext policy remains closed.
 *
 * License: Public Domain (The Unlicense)
 */
import { extname, isAbsolute } from 'node:path';
import {
  createFirefoxRemoteAgentEnvironment,
  type FirefoxRemoteAgentMode,
} from './issue-745-firefox-bidi.ts';

export const ISSUE_745_GECKO_PROFILE_FEATURES = 'default,jsallocations';

const INHERITED_STARTUP_OPTIONS = [
  'MOZ_PROFILER_STARTUP_ENTRIES',
  'MOZ_PROFILER_STARTUP_INTERVAL',
  'MOZ_PROFILER_STARTUP_FEATURES',
  'MOZ_PROFILER_STARTUP_FEATURES_BITFIELD',
  'MOZ_PROFILER_STARTUP_FILTERS',
] as const;

export type Issue734FirefoxProfilerOptions = FirefoxRemoteAgentMode;

export function createIssue734FirefoxProfilerEnvironment(
  baseEnvironment: NodeJS.ProcessEnv,
  profilePath: string,
  options: Issue734FirefoxProfilerOptions,
): NodeJS.ProcessEnv {
  if (!isAbsolute(profilePath) || extname(profilePath).toLowerCase() !== '.json') {
    throw new TypeError(
      'Issue-734 Firefox profile output must be an absolute path ending in .json.',
    );
  }
  const environment = createFirefoxRemoteAgentEnvironment(baseEnvironment, options);
  for (const key of INHERITED_STARTUP_OPTIONS) delete environment[key];
  environment.MOZ_PROFILER_STARTUP = '1';
  environment.MOZ_PROFILER_SHUTDOWN = profilePath;
  if (options.kind === 'issue-745-memory-report') {
    // Gecko's jsallocations feature emits timestamped, byte-weighted JS
    // allocation markers with stacks. It does not record object frees.
    environment.MOZ_PROFILER_STARTUP_FEATURES = ISSUE_745_GECKO_PROFILE_FEATURES;
  }
  return environment;
}


/**
 * Refuse a missing, malformed, or non-object profile document before the
 * sidecar can qualify it as a raw profiler artefact. The exact Gecko profile
 * schema is versioned by Firefox; this boundary asserts JSON integrity without
 * hard-coding a particular browser-version schema.
 */
export function assertIssue734FirefoxProfileJson(serializedProfile: string): void {
  let parsed: unknown;
  try {
    parsed = JSON.parse(serializedProfile);
  } catch {
    throw new TypeError('Gecko profiler output is not valid JSON.');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new TypeError('Gecko profiler output must be a top-level JSON object.');
  }
}
