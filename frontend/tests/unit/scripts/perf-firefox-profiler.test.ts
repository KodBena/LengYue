/**
 * tests/unit/scripts/perf-firefox-profiler.test.ts
 *
 * Contract tests for Gecko's local startup/shutdown profile export environment.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import { createIssue734FirefoxProfilerEnvironment } from '../../../scripts/perf-firefox-profiler';

describe('Issue-734 Firefox profiler environment', () => {
  it('preserves the base environment and targets one absolute local JSON file', () => {
    const environment = createIssue734FirefoxProfilerEnvironment(
      { PATH: '/usr/bin', DISPLAY: ':0', MOZ_PROFILER_STARTUP_FEATURES: 'js,stackwalk' },
      '/tmp/keyboard-autorepeat.profile.json',
    );
    expect(environment).toMatchObject({
      PATH: '/usr/bin',
      DISPLAY: ':0',
      MOZ_PROFILER_STARTUP: '1',
      MOZ_PROFILER_SHUTDOWN: '/tmp/keyboard-autorepeat.profile.json',
    });
    expect(environment.MOZ_PROFILER_STARTUP_FEATURES).toBeUndefined();
  });

  it.each([
    'relative.profile.json',
    '/tmp/profile.txt',
    '/tmp/profile',
  ])('refuses an invalid profile destination: %s', profilePath => {
    expect(() => createIssue734FirefoxProfilerEnvironment({}, profilePath))
      .toThrow('absolute path ending in .json');
  });
});
