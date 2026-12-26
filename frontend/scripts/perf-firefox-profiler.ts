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

const INHERITED_STARTUP_OPTIONS = [
  'MOZ_PROFILER_STARTUP_ENTRIES',
  'MOZ_PROFILER_STARTUP_INTERVAL',
  'MOZ_PROFILER_STARTUP_FEATURES',
  'MOZ_PROFILER_STARTUP_FILTERS',
] as const;

export function createIssue734FirefoxProfilerEnvironment(
  baseEnvironment: NodeJS.ProcessEnv,
  profilePath: string,
): NodeJS.ProcessEnv {
  if (!isAbsolute(profilePath) || extname(profilePath).toLowerCase() !== '.json') {
    throw new TypeError(
      'Issue-734 Firefox profile output must be an absolute path ending in .json.',
    );
  }
  const environment: NodeJS.ProcessEnv = { ...baseEnvironment };
  for (const key of INHERITED_STARTUP_OPTIONS) delete environment[key];
  environment.MOZ_PROFILER_STARTUP = '1';
  environment.MOZ_PROFILER_SHUTDOWN = profilePath;
  return environment;
}
