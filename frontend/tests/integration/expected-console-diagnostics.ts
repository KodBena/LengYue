/**
 * tests/integration/expected-console-diagnostics.ts
 *
 * Test-file-scoped ownership for deliberate application diagnostics.
 * Only recognized, explicitly declared signatures are captured. Every
 * unrelated console.error / console.warn call is forwarded unchanged.
 * The owner supplies the complete expected multiset; drift in declared
 * signatures therefore fails that test file rather than being hidden by a
 * global reporter filter.
 *
 * This is file-scoped, not test-scoped: the multiset enforces aggregate
 * counts only, so identical events in another test in the same file can
 * mask a missing event from its intended test. Use a per-test collector
 * where event-to-test attribution is part of the contract.
 *
 * Unknown diagnostics remain visible but do not automatically fail a test.
 * Visibility is not enforcement: this helper only enforces signatures it
 * recognizes and that an owner declares in its expected multiset.
 *
 * License: Public Domain (The Unlicense)
 */
import { afterAll, expect, vi } from 'vitest';

export type ExpectedOwnedDiagnostic =
  | { readonly kind: 'katago-client-error'; readonly message: string }
  | { readonly kind: 'analysis-service-error'; readonly message: string }
  | { readonly kind: 'minting-error'; readonly message: string }
  | { readonly kind: 'proxy-upstream-error'; readonly message: string };

export type ExpectedSyncDiagnostic = 'Hydration failed' | 'Failed to save document';

type ExpectedApiMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export type ExpectedApiDiagnostic = `${ExpectedApiMethod} ${string} ${number}`;

function sortDiagnostics<T>(values: readonly T[]): string[] {
  return values.map(value => JSON.stringify(value) ?? '').sort();
}

function expectedApiMethod(value: string): ExpectedApiMethod | undefined {
  switch (value) {
    case 'GET':
    case 'POST':
    case 'PUT':
    case 'PATCH':
    case 'DELETE':
      return value;
    default:
      return undefined;
  }
}

export function captureExpectedDiagnostics(
  expectedApi: readonly ExpectedApiDiagnostic[],
  expectedSync: readonly ExpectedSyncDiagnostic[] = [],
  expectedOwned: readonly ExpectedOwnedDiagnostic[] = [],
): void {
  const actualApi: ExpectedApiDiagnostic[] = [];
  const actualSync: ExpectedSyncDiagnostic[] = [];
  const actualOwned: ExpectedOwnedDiagnostic[] = [];
  const originalError = console.error.bind(console);
  const originalWarn = console.warn.bind(console);

  const errorSpy = vi.spyOn(console, 'error').mockImplementation((...args) => {
    if (args[0] === '[API]' && typeof args[1] === 'string') {
      // Keep this prefix parser in sync with the localized api.errorResponse
      // formatter (en.json); the excerpt is intentionally not part of identity.
      const match = /^API ([A-Z]+) (\S+) → (\d+):/.exec(args[1]);
      const method = match === null ? undefined : expectedApiMethod(match[1]);
      if (match !== null && method !== undefined) {
        actualApi.push(`${method} ${match[2]} ${Number(match[3])}`);
        return;
      }
    }

    if (args[0] === '[Sync] Hydration failed:') {
      actualSync.push('Hydration failed');
      return;
    }
    if (args[0] === '[Sync] Failed to save document:') {
      actualSync.push('Failed to save document');
      return;
    }

    if (args[0] === '[katago-client] Received Error Packet:' && typeof args[1] === 'string') {
      actualOwned.push({ kind: 'katago-client-error', message: args[1] });
      return;
    }
    if (args[0] === '[Minting] Failed to create card(s):' && args[1] instanceof Error) {
      actualOwned.push({ kind: 'minting-error', message: args[1].message });
      return;
    }
    if (args[0] === '[proxyUpstream] discovery failed:' && args[1] instanceof Error) {
      actualOwned.push({ kind: 'proxy-upstream-error', message: args[1].message });
      return;
    }

    originalError(...args);
  });

  const warnSpy = vi.spyOn(console, 'warn').mockImplementation((...args) => {
    if (
      typeof args[0] === 'string' &&
      args[0].startsWith('[analysis-service] error packet routed onto analysis query ') &&
      typeof args[1] === 'string'
    ) {
      actualOwned.push({ kind: 'analysis-service-error', message: args[1] });
      return;
    }

    originalWarn(...args);
  });

  afterAll(() => {
    errorSpy.mockRestore();
    warnSpy.mockRestore();
    expect([...actualApi].sort()).toEqual([...expectedApi].sort());
    expect([...actualSync].sort()).toEqual([...expectedSync].sort());
    expect(sortDiagnostics(actualOwned)).toEqual(sortDiagnostics(expectedOwned));
  });
}
