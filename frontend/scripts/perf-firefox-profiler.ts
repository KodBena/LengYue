/**
 * Build a clean Gecko startup/shutdown profiler environment.
 *
 * The profile is written by Firefox itself when the browser process exits.
 * Inherited profiler configuration and privileged Remote Agent access are
 * removed so the result belongs to this capture alone.
 *
 * License: Public Domain (The Unlicense)
 */
import { extname, isAbsolute } from 'node:path';

const INHERITED_STARTUP_OPTIONS = [
  'MOZ_PROFILER_STARTUP_ENTRIES',
  'MOZ_PROFILER_STARTUP_INTERVAL',
  'MOZ_PROFILER_STARTUP_FEATURES',
  'MOZ_PROFILER_STARTUP_FEATURES_BITFIELD',
  'MOZ_PROFILER_STARTUP_FILTERS',
] as const;

/**
 * Construct the environment for one unprivileged Gecko startup/shutdown
 * profile. The caller must pass an absolute JSON destination.
 */
export function createFirefoxProfilerEnvironment(
  baseEnvironment: NodeJS.ProcessEnv,
  profilePath: string,
): NodeJS.ProcessEnv {
  if (!isAbsolute(profilePath) || extname(profilePath).toLowerCase() !== '.json') {
    throw new TypeError('Firefox profile output must be an absolute path ending in .json.');
  }

  const environment: NodeJS.ProcessEnv = { ...baseEnvironment };
  for (const key of INHERITED_STARTUP_OPTIONS) delete environment[key];
  delete environment.MOZ_REMOTE_ALLOW_SYSTEM_ACCESS;
  environment.MOZ_PROFILER_STARTUP = '1';
  environment.MOZ_PROFILER_SHUTDOWN = profilePath;
  return environment;
}

/**
 * Assert JSON integrity without depending on a particular Firefox-version
 * profile schema. This boundary qualifies a syntactically valid top-level
 * object; it does not normalize or interpret the Gecko profile format.
 */
export function assertFirefoxProfileJson(serializedProfile: string): void {
  let parsed: unknown;
  try {
    parsed = JSON.parse(serializedProfile);
  } catch {
    throw new TypeError('Firefox profiler output is not valid JSON.');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new TypeError('Firefox profiler output must be a top-level JSON object.');
  }
}


/** Evidence required to treat the Firefox profile as a usable capture artifact. */
export interface FirefoxProfileCaptureEvidence {
  readonly scenarioCompleted: boolean;
  readonly browserShutdown: boolean;
  readonly profileExists: boolean;
  readonly profileBytes: number;
  readonly profileJsonObjectParsed: boolean;
  readonly failures: readonly Readonly<{ stage: string }>[];
}

/**
 * A failed engine-disconnect hook is retained as a cleanup failure, but does
 * not invalidate the profile when the owned context and browser subsequently
 * shut down and profile integrity is confirmed. Other failures remain fatal.
 */
export function isFirefoxProfileCaptureValid(
  evidence: FirefoxProfileCaptureEvidence,
): boolean {
  return evidence.scenarioCompleted &&
    evidence.browserShutdown &&
    evidence.profileExists &&
    Number.isSafeInteger(evidence.profileBytes) && evidence.profileBytes > 0 &&
    evidence.profileJsonObjectParsed &&
    evidence.failures.every(({ stage }) => stage === 'engine-disconnect');
}
