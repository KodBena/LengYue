/**
 * Contract tests for Gecko's unprivileged startup/shutdown profile export.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import {
  assertFirefoxProfileJson,
  createFirefoxProfilerEnvironment,
} from '../../../scripts/perf-firefox-profiler';

describe('Firefox profiler environment', () => {
  it('sets one absolute JSON destination and strips inherited profiler/privileged options', () => {
    const baseEnvironment: NodeJS.ProcessEnv = {
      PATH: '/usr/bin',
      DISPLAY: ':0',
      MOZ_PROFILER_STARTUP: '0',
      MOZ_PROFILER_STARTUP_ENTRIES: '100000',
      MOZ_PROFILER_STARTUP_INTERVAL: '0.5',
      MOZ_PROFILER_STARTUP_FEATURES: 'js,stackwalk',
      MOZ_PROFILER_STARTUP_FEATURES_BITFIELD: '0',
      MOZ_PROFILER_STARTUP_FILTERS: 'Parent',
      MOZ_PROFILER_SHUTDOWN: '/tmp/old-profile.json',
      MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1',
    };

    const environment = createFirefoxProfilerEnvironment(
      baseEnvironment,
      '/tmp/firefox-capture.profile.json',
    );

    expect(environment).toMatchObject({
      PATH: '/usr/bin',
      DISPLAY: ':0',
      MOZ_PROFILER_STARTUP: '1',
      MOZ_PROFILER_SHUTDOWN: '/tmp/firefox-capture.profile.json',
    });
    for (const key of [
      'MOZ_PROFILER_STARTUP_ENTRIES',
      'MOZ_PROFILER_STARTUP_INTERVAL',
      'MOZ_PROFILER_STARTUP_FEATURES',
      'MOZ_PROFILER_STARTUP_FEATURES_BITFIELD',
      'MOZ_PROFILER_STARTUP_FILTERS',
      'MOZ_REMOTE_ALLOW_SYSTEM_ACCESS',
    ]) {
      expect(environment[key]).toBeUndefined();
    }
    expect(baseEnvironment.MOZ_PROFILER_STARTUP).toBe('0');
    expect(baseEnvironment.MOZ_REMOTE_ALLOW_SYSTEM_ACCESS).toBe('1');
  });

  it.each([
    'relative.profile.json',
    '/tmp/profile.txt',
    '/tmp/profile',
  ])('refuses an invalid profile destination: %s', profilePath => {
    expect(() => createFirefoxProfilerEnvironment({}, profilePath))
      .toThrow('absolute path ending in .json');
  });

  it('accepts a syntactically valid Gecko profile object without schema coupling', () => {
    expect(() => assertFirefoxProfileJson(
      JSON.stringify({ meta: { version: 1 }, threads: [] }),
    )).not.toThrow();
  });

  it.each(['{invalid', '[]', 'null', '42', '"not a profile object"'])(
    'rejects malformed or non-object profiler output: %s',
    serializedProfile => {
      expect(() => assertFirefoxProfileJson(serializedProfile)).toThrow();
    },
  );
});
