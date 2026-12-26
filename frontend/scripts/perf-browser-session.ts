/**
 * scripts/perf-browser-session.ts
 *
 * Acquire an isolated Playwright BrowserContext and return the capability
 * that owns and disposes that exact context. The input contract deliberately
 * exposes only newContext(), never the browser's ambient contexts collection.
 *
 * License: Public Domain (The Unlicense)
 */
import type { Browser, BrowserContext } from 'playwright-core';

const ownedBenchmarkBrowserSessionBrand: unique symbol = Symbol('owned-benchmark-browser-session');

/** Capability to create a fresh, isolated context; existing contexts are not addressable. */
export type BrowserContextFactory = Pick<Browser, 'newContext'>;

/** A context whose acquisition and disposal are owned by one benchmark session. */
export interface OwnedBenchmarkBrowserSession {
  readonly [ownedBenchmarkBrowserSessionBrand]: true;
  readonly context: BrowserContext;
  close(): Promise<void>;
}

/**
 * Create a fresh isolated context and bind its lifetime to the returned owner.
 * The caller cannot supply or select an existing BrowserContext.
 */
export async function createOwnedBenchmarkBrowserSession(
  browser: BrowserContextFactory,
): Promise<OwnedBenchmarkBrowserSession> {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
    serviceWorkers: 'block',
  });
  return Object.freeze({
    [ownedBenchmarkBrowserSessionBrand]: true as const,
    context,
    close: () => context.close(),
  });
}
