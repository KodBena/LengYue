// @vitest-environment node
/**
 * tests/unit/scripts/perf-browser-session.test.ts
 *
 * Regression tests for isolated, explicitly owned Playwright benchmark
 * contexts and the browser capture drivers that consume them.
 *
 * License: Public Domain (The Unlicense)
 */

import type { BrowserContext } from 'playwright-core';
import { readFile } from 'node:fs/promises';
import { describe, expect, it, vi } from 'vitest';
import {
  createOwnedBenchmarkBrowserSession,
  type BrowserContextFactory,
} from '../../../scripts/perf-browser-session';

describe('owned benchmark browser session', () => {
  it('creates a new context and closes exactly the context it acquired', async () => {
    const ownedClose = vi.fn(async () => undefined);
    const userClose = vi.fn(async () => undefined);
    // This fake implements only the BrowserContext operation this contract uses.
    const ownedContext = { close: ownedClose } as unknown as BrowserContext;
    const userContext = { close: userClose } as unknown as BrowserContext;
    const contexts = vi.fn(() => [userContext]);
    const newContext = vi.fn(async () => ownedContext);
    const browser: BrowserContextFactory & { contexts: typeof contexts } = {
      newContext,
      contexts,
    };

    const session = await createOwnedBenchmarkBrowserSession(browser);

    expect(newContext).toHaveBeenCalledOnce();
    expect(newContext).toHaveBeenCalledWith({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 1,
      serviceWorkers: 'block',
    });
    expect(contexts).not.toHaveBeenCalled();
    expect(session.context).toBe(ownedContext);

    await session.close();

    expect(ownedClose).toHaveBeenCalledOnce();
    expect(userClose).not.toHaveBeenCalled();
  });

  it('does not produce an owner when fresh-context acquisition fails', async () => {
    const acquisitionError = new Error('newContext failed');
    const newContext = vi.fn(async (): Promise<BrowserContext> => {
      throw acquisitionError;
    });
    const browser: BrowserContextFactory = { newContext };

    await expect(createOwnedBenchmarkBrowserSession(browser)).rejects.toBe(acquisitionError);
    expect(newContext).toHaveBeenCalledOnce();
  });
});

const contextDrivers = [
  'perf-capture.mjs',
  'perf-capture-firefox.mjs',
  'perf-heap.mjs',
] as const;

describe('CDP benchmark drivers', () => {
  it.each(contextDrivers)('%s acquires and disposes an isolated context', async fileName => {
    const source = await readFile(
      new URL(`../../../scripts/${fileName}`, import.meta.url),
      'utf8',
    );

    expect(source).toContain('createOwnedBenchmarkBrowserSession');
    expect(source).toMatch(
      /benchmarkSession\s*=\s*await createOwnedBenchmarkBrowserSession\(browser\)/,
    );
    expect(source).not.toMatch(/browser\.contexts\s*\(/);
    expect(source).toMatch(/benchmarkSession(?:\?\.)?close\(\)/);
  });

  it('writes the Chromium API audit only after the capture owner has closed', async () => {
    const source = await readFile(
      new URL('../../../scripts/perf-capture.mjs', import.meta.url),
      'utf8',
    );

    expect(source).toContain('async function writeIssue734IsolationAudit()');
    expect(source).toContain('issue734ScenarioCompleted &&');
    expect(source).toContain('issue734TraceWritten &&');
    expect(source).toContain('issue734ApiAudit !== null &&');
    expect(source).toContain('trace: {');
    expect(source).toContain('await benchmarkSession?.close()');
    expect(source).toContain('assertIssue734ApiAuditClean(issue734ApiAudit)');
    expect(source).toContain('await writeIssue734IsolationAudit()');

    const ownerClosedAt = source.indexOf('await benchmarkSession?.close()');
    const policyCheckedAt = source.indexOf('assertIssue734ApiAuditClean(issue734ApiAudit)', ownerClosedAt);
    const auditWrittenAt = source.indexOf('await writeIssue734IsolationAudit()', policyCheckedAt);
    expect(ownerClosedAt).toBeGreaterThanOrEqual(0);
    expect(policyCheckedAt).toBeGreaterThan(ownerClosedAt);
    expect(auditWrittenAt).toBeGreaterThan(policyCheckedAt);
  });

  it('exposes both #734 workloads through the dev-only in-SPA debug menu', async () => {
    const source = await readFile(
      new URL('../../../src/components/chrome/DebugMenu.vue', import.meta.url),
      'utf8',
    );

    expect(source).toContain('data-testid="issue734-run-keyboard-autorepeat"');
    expect(source).toContain('data-testid="issue734-run-tree-expand-collapse"');
    expect(source).toContain('window.__issue734BenchmarkConfig');
    expect(source).toContain('data-testid="issue734-benchmark-status"');
    expect(source).toContain("if (open.value) toggleMenu()");
  });

  it('exports Firefox profiles locally without widening the app network policy', async () => {
    const source = await readFile(
      new URL('../../../scripts/perf-capture-firefox.mjs', import.meta.url),
      'utf8',
    );
    const profilerEnvironment = await readFile(
      new URL('../../../scripts/perf-firefox-profiler.ts', import.meta.url),
      'utf8',
    );
    const remoteAgent = await readFile(
      new URL('../../../scripts/issue-745-firefox-bidi.ts', import.meta.url),
      'utf8',
    );

    expect(source).toContain("import { firefox } from 'playwright-core'");
    expect(source).toContain('installIssue734BrowserIsolation(context, url, apiBaseUrl)');
    expect(source).toContain('assertIssue734ApiAuditClean(audit)');
    expect(source).toContain(
      "{ kind: memoryProfileEnabled ? 'issue-745-memory-report' : 'standard' }",
    );
    expect(source).toContain('createFirefoxRemoteAgentArguments(remoteAgentMode)');
    expect(source).toContain('args: [...remoteAgentArguments]');
    expect(source).toContain('connectFirefoxPrivilegedMemoryReporter');
    expect(source).toContain('await memoryReporter?.close()');
    expect(source).not.toContain('captureFirefoxMemoryReport(browser');
    const profilerEnvironmentCreatedAt = source.indexOf(
      'createIssue734FirefoxProfilerEnvironment(',
    );
    const browserLaunchAt = source.indexOf('browser = await firefox.launch(launchOptions)');
    expect(profilerEnvironmentCreatedAt).toBeGreaterThanOrEqual(0);
    expect(profilerEnvironmentCreatedAt).toBeLessThan(browserLaunchAt);
    expect(profilerEnvironment).toContain('createFirefoxRemoteAgentEnvironment(baseEnvironment, options)');
    expect(remoteAgent).toContain("environment.MOZ_REMOTE_ALLOW_SYSTEM_ACCESS = '1'");
    expect(profilerEnvironment).toContain("environment.MOZ_PROFILER_STARTUP = '1'");
    expect(profilerEnvironment).toContain('environment.MOZ_PROFILER_SHUTDOWN = profilePath');
    expect(source).toContain('const profile = await stat(profilePath)');
    expect(source).toContain('parseIssue734FailurePayload');
    expect(source).toContain("getByRole('button', { name: 'DEBUG' })");
    expect(source).toContain("getByTestId(`issue734-run-${scenario}`)");
    expect(source).toContain('data-failure-payload');
    expect(source).not.toContain('profiler.firefox.com');
    expect(source).not.toContain('readline');
    expect(source).not.toContain('open DevTools → Performance');
    expect(source).not.toMatch(/browser\.contexts\s*\(/);

    const ownerClosedAt = source.indexOf('await browser?.close()');
    const profileInspectedAt = source.indexOf('const profile = await stat(profilePath)');
    const auditWrittenAt = source.indexOf('await writeAudit()');
    expect(ownerClosedAt).toBeGreaterThanOrEqual(0);
    expect(profileInspectedAt).toBeGreaterThan(ownerClosedAt);
    expect(auditWrittenAt).toBeGreaterThan(profileInspectedAt);
  });

  it('keeps the existing SGF browser runner on a fresh context', async () => {
    const source = await readFile(
      new URL('../../../scripts/sgf-load-browser.mjs', import.meta.url),
      'utf8',
    );

    expect(source).toMatch(/context\s*=\s*await browser\.newContext\(\)/);
    expect(source).not.toMatch(/browser\.contexts\s*\(/);
    expect(source).toMatch(/context\.close\(\)/);
  });
});
