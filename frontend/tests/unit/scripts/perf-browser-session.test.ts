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

  it('writes the Chromium API audit after failed captures as well as successful traces', async () => {
    const source = await readFile(
      new URL('../../../scripts/perf-capture.mjs', import.meta.url),
      'utf8',
    );

    expect(source).toContain('async function writeIssue734IsolationAudit(failure)');
    expect(source).toContain("capture did not complete before trace finalization");
    expect(source).toMatch(/if \(issue734ApiAudit && !issue734AuditWritten\)/);
    expect(source).toContain('issue734CaptureFailure = error instanceof Error');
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

  it('runs Firefox with the same API isolation policy and manual DevTools gate', async () => {
    const source = await readFile(
      new URL('../../../scripts/perf-capture-firefox.mjs', import.meta.url),
      'utf8',
    );

    expect(source).toContain("import { firefox } from 'playwright-core'");
    expect(source).toContain('installIssue734BrowserIsolation(context, url, apiBaseUrl)');
    expect(source).toContain('assertIssue734ApiAuditClean(audit)');
    expect(source).toContain('open DevTools → Performance');
    expect(source).toContain('Press ENTER here to start the scenario');
    expect(source).toContain("getByRole('button', { name: 'DEBUG' })");
    expect(source).toContain("getByTestId(`issue734-run-${scenario}`)");
    expect(source).toContain('issue734-benchmark-status');
    expect(source).not.toMatch(/browser\.contexts\s*\(/);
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
