// @vitest-environment node
/**
 * Regression tests for isolated, explicitly owned Playwright benchmark
 * contexts and their default workspace-write guard.
 *
 * License: Public Domain (The Unlicense)
 */
import type { Browser, BrowserContext, Route } from 'playwright-core';
import { readFile } from 'node:fs/promises';
import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import {
  createOwnedBenchmarkBrowserSession,
  type BrowserContextFactory,
} from '../../../scripts/perf-browser-session';

type RouteHandler = (route: Route) => void | Promise<void>;

describe('browser context factory type', () => {
  it('accepts a Playwright Browser while exposing only newContext', () => {
    const fromPlaywrightBrowser = (browser: Browser): BrowserContextFactory => browser;
    expect(fromPlaywrightBrowser).toBeTypeOf('function');
    expectTypeOf<keyof BrowserContextFactory>().toEqualTypeOf<'newContext'>();
  });
});

function fakeRoute(method: string, origin = 'http://localhost:5173') {
  const continueRoute = vi.fn(async () => undefined);
  const fulfillRoute = vi.fn(async () => undefined);
  const request = {
    method: () => method,
    headers: () => ({ origin }),
  };
  const route = {
    request: () => request,
    continue: continueRoute,
    fulfill: fulfillRoute,
  } as unknown as Route;
  return { route, continueRoute, fulfillRoute };
}

describe('owned benchmark browser session', () => {
  it('creates a new context and closes exactly the context it acquired', async () => {
    const ownedClose = vi.fn(async () => undefined);
    const userClose = vi.fn(async () => undefined);
    const ownedContext = {
      close: ownedClose,
      route: vi.fn(async () => undefined),
    } as unknown as BrowserContext;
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
    expect(session.workspaceWrites).toBe('blocked');
    await session.close();
    await session.close();

    expect(ownedClose).toHaveBeenCalledOnce();
    expect(userClose).not.toHaveBeenCalled();
  });

  it('continues workspace reads/preflight and explicitly rejects mutations inside the owned context', async () => {
    let handler: RouteHandler | undefined;
    const route = vi.fn(async (_pattern: string, callback: unknown) => {
      handler = callback as RouteHandler;
    });
    const close = vi.fn(async () => undefined);
    const context = { close, route } as unknown as BrowserContext;
    const browser: BrowserContextFactory = {
      newContext: async () => context,
    };

    const session = await createOwnedBenchmarkBrowserSession(browser);
    expect(route).toHaveBeenCalledOnce();
    expect(route).toHaveBeenCalledWith('**/documents/**', expect.any(Function));
    if (handler === undefined) throw new Error('Expected the workspace write guard handler.');

    const get = fakeRoute('GET');
    await handler(get.route);
    expect(get.continueRoute).toHaveBeenCalledOnce();
    expect(get.fulfillRoute).not.toHaveBeenCalled();

    const preflight = fakeRoute('OPTIONS');
    await handler(preflight.route);
    expect(preflight.continueRoute).toHaveBeenCalledOnce();

    const put = fakeRoute('PUT');
    await handler(put.route);
    expect(put.continueRoute).not.toHaveBeenCalled();
    expect(put.fulfillRoute).toHaveBeenCalledWith({
      status: 403,
      contentType: 'application/json',
      headers: {
        'access-control-allow-origin': 'http://localhost:5173',
        'access-control-allow-credentials': 'true',
        vary: 'Origin',
      },
      body: JSON.stringify({
        detail: 'Workspace-document writes are blocked by this benchmark context.',
      }),
    });
    expect(session.workspaceWrites).toBe('blocked');
  });

  it('allows workspace writes only when the caller explicitly opts in', async () => {
    const route = vi.fn(async () => undefined);
    const context = { close: vi.fn(async () => undefined), route } as unknown as BrowserContext;
    const browser: BrowserContextFactory = { newContext: async () => context };

    const session = await createOwnedBenchmarkBrowserSession(browser, {
      workspaceWrites: 'allowed',
    });

    expect(route).not.toHaveBeenCalled();
    expect(session.workspaceWrites).toBe('allowed');
    await session.close();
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

  it('closes the newly-created context if workspace-guard installation fails', async () => {
    const close = vi.fn(async () => undefined);
    const route = vi.fn(async () => { throw new Error('route install failed'); });
    const context = { close, route } as unknown as BrowserContext;
    const browser: BrowserContextFactory = { newContext: async () => context };

    await expect(createOwnedBenchmarkBrowserSession(browser)).rejects.toThrow('route install failed');
    expect(close).toHaveBeenCalledOnce();
  });
});

const contextDrivers = ['perf-capture.mjs', 'perf-heap.mjs', 'perf-capture-firefox.mjs'] as const;

describe('browser capture drivers', () => {
  it.each(contextDrivers)('%s acquires and disposes an isolated context', async fileName => {
    const source = await readFile(
      new URL(`../../../scripts/${fileName}`, import.meta.url),
      'utf8',
    );
    expect(source).toContain('createOwnedBenchmarkBrowserSession');
    expect(source).toMatch(
      /benchmarkSession\s*=\s*await createOwnedBenchmarkBrowserSession\(browser/,
    );
    expect(source).not.toMatch(/browser\.contexts\s*\(/);
    expect(source).toMatch(/benchmarkSession\?\.close\(\)/);
    expect(source).toContain("workspaceWrites: persist ? 'allowed' : 'blocked'");
  });
});
