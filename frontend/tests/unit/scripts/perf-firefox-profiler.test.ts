/**
 * tests/unit/scripts/perf-firefox-profiler.test.ts
 *
 * Contract tests for Gecko's local startup/shutdown profile export environment.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import {
  assertIssue734FirefoxProfileJson,
  createIssue734FirefoxProfilerEnvironment,
} from '../../../scripts/perf-firefox-profiler';
import { createFirefoxRemoteAgentEnvironment } from '../../../scripts/issue-745-firefox-bidi';

describe('Issue-734 Firefox profiler environment', () => {
  it('preserves ordinary process settings and strips inherited privileged access', () => {
    const environment = createIssue734FirefoxProfilerEnvironment(
      {
        PATH: '/usr/bin',
        DISPLAY: ':0',
        MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1',
        MOZ_PROFILER_STARTUP_FEATURES: 'js,stackwalk',
        MOZ_PROFILER_STARTUP_FEATURES_BITFIELD: '0',
      },
      '/tmp/keyboard-autorepeat.profile.json',
      { kind: 'standard' },
    );
    expect(environment).toMatchObject({
      PATH: '/usr/bin',
      DISPLAY: ':0',
      MOZ_PROFILER_STARTUP: '1',
      MOZ_PROFILER_SHUTDOWN: '/tmp/keyboard-autorepeat.profile.json',
    });
    expect(environment.MOZ_REMOTE_ALLOW_SYSTEM_ACCESS).toBeUndefined();
    expect(environment.MOZ_PROFILER_STARTUP_FEATURES).toBeUndefined();
    expect(environment.MOZ_PROFILER_STARTUP_FEATURES_BITFIELD).toBeUndefined();
  });

  it('enables Remote Agent system access and JS allocations only for memory reports', () => {
    const environment = createIssue734FirefoxProfilerEnvironment(
      {
        PATH: '/usr/bin',
        MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '0',
        MOZ_PROFILER_STARTUP_FEATURES: 'nativeallocations',
      },
      '/tmp/tree-expand-collapse.profile.json',
      { kind: 'issue-745-memory-report', port: 45_321 },
    );
    expect(environment.MOZ_REMOTE_ALLOW_SYSTEM_ACCESS).toBe('1');
    expect(environment.MOZ_PROFILER_STARTUP_FEATURES).toBe('default,jsallocations');
    expect(environment.MOZ_PROFILER_STARTUP_FEATURES_BITFIELD).toBeUndefined();
    expect(environment.MOZ_PROFILER_STARTUP).toBe('1');
  });

  it('does not grant system access through the standard environment constructor', () => {
    const environment = createFirefoxRemoteAgentEnvironment(
      { PATH: '/usr/bin', MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' },
      { kind: 'standard' },
    );
    expect(environment.MOZ_REMOTE_ALLOW_SYSTEM_ACCESS).toBeUndefined();
  });

  it('grants system access only to the explicit Issue #745 mode', () => {
    const environment = createFirefoxRemoteAgentEnvironment(
      { PATH: '/usr/bin', MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '0' },
      { kind: 'issue-745-memory-report', port: 45_321 },
    );
    expect(environment.MOZ_REMOTE_ALLOW_SYSTEM_ACCESS).toBe('1');
  });

  it.each([
    'relative.profile.json',
    '/tmp/profile.txt',
    '/tmp/profile',
  ])('refuses an invalid profile destination: %s', profilePath => {
    expect(() => createIssue734FirefoxProfilerEnvironment(
      {},
      profilePath,
      { kind: 'standard' },
    )).toThrow('absolute path ending in .json');
  });

  it('accepts a syntactically valid Gecko profile JSON object', () => {
    expect(() => assertIssue734FirefoxProfileJson(
      JSON.stringify({ meta: { version: 1 }, threads: [] }),
    )).not.toThrow();
  });

  it.each(['{invalid', '[]', 'null', '42', '"not a profile object"'])(
    'rejects malformed or non-object profiler output: %s',
    serializedProfile => {
      expect(() => assertIssue734FirefoxProfileJson(serializedProfile))
        .toThrow();
    },
  );
});
