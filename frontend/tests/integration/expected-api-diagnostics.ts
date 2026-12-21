/**
 * tests/integration/expected-api-diagnostics.ts
 *
 * Own the API client's secondary console.error surface in tests that
 * deliberately exercise HTTP failures. Only recognized [API] status
 * diagnostics are captured; all other console errors continue to the
 * original console. The caller supplies the complete expected multiset,
 * so a new or missing failure diagnostic fails the owning test file.
 *
 * License: Public Domain (The Unlicense)
 */
import { afterAll, expect, vi } from 'vitest';

type ExpectedSyncDiagnostic = 'Hydration failed' | 'Failed to save document';

export function captureExpectedApiDiagnostics(
  expected: readonly string[],
  expectedSync: readonly ExpectedSyncDiagnostic[] = [],
): void {
  const actual: string[] = [];
  const actualSync: ExpectedSyncDiagnostic[] = [];
  const originalError = console.error.bind(console);

  const spy = vi.spyOn(console, 'error').mockImplementation((...args) => {
    if (args[0] === '[API]' && typeof args[1] === 'string') {
      const match = /^API ([A-Z]+) (\S+) → (\d+):/.exec(args[1]);
      if (match) {
        actual.push(`${match[1]} ${match[2]} ${match[3]}`);
        return;
      }
    }

    originalError(...args);
  });

  afterAll(() => {
    spy.mockRestore();
    expect([...actual].sort()).toEqual([...expected].sort());
    expect([...actualSync].sort()).toEqual([...expectedSync].sort());
  });
}
