/**
 * Acquire an isolated Playwright BrowserContext and return the capability
 * that owns and disposes that exact context. The input contract deliberately
 * exposes only newContext(), never the browser's ambient contexts collection.
 *
 * Workspace-document mutations are rejected with HTTP 403 by default. This
 * is deliberately narrower than a closed API sandbox: reads and non-document
 * API/engine traffic remain live so existing analysis scenarios retain their meaning.
 *
 * License: Public Domain (The Unlicense)
 */
import type { Browser, BrowserContext } from 'playwright-core';

export type WorkspaceWritePolicy = 'blocked' | 'allowed';

/** Capability to create a fresh, isolated context; existing contexts are not addressable. */
export type BrowserContextFactory = Pick<Browser, 'newContext'>;

const ownedBenchmarkBrowserSessionBrand: unique symbol = Symbol('owned-benchmark-browser-session');

/** A context whose acquisition, workspace-write policy, and disposal are owned by one benchmark session. */
export interface OwnedBenchmarkBrowserSession {
  readonly [ownedBenchmarkBrowserSessionBrand]: true;
  readonly context: BrowserContext;
  readonly workspaceWrites: WorkspaceWritePolicy;
  close(): Promise<void>;
}

/**
 * Create a fresh context and bind its lifetime to the returned owner.
 * The caller cannot supply or select an existing BrowserContext.
 *
 * The default policy intercepts mutations under /documents/**. It does not
 * block workspace reads, unrelated API operations, or external WebSockets.
 */
export async function createOwnedBenchmarkBrowserSession(
  browser: BrowserContextFactory,
  options: Readonly<{ workspaceWrites?: WorkspaceWritePolicy }> = {},
): Promise<OwnedBenchmarkBrowserSession> {
  const workspaceWrites = options.workspaceWrites ?? 'blocked';
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
    serviceWorkers: 'block',
  });

  try {
    if (workspaceWrites === 'blocked') {
      await context.route('**/documents/**', async route => {
        const request = route.request();
        const method = request.method().toUpperCase();
        if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
          await route.continue();
          return;
        }

        const origin = request.headers().origin;
        const headers = origin === undefined
          ? undefined
          : {
              'access-control-allow-origin': origin,
              'access-control-allow-credentials': 'true',
              vary: 'Origin',
            };
        await route.fulfill({
          status: 403,
          contentType: 'application/json',
          ...(headers === undefined ? {} : { headers }),
          body: JSON.stringify({
            detail: 'Workspace-document writes are blocked by this benchmark context.',
          }),
        });
      });
    }
  } catch (error) {
    await context.close().catch(() => undefined);
    throw error;
  }

  let closePromise: Promise<void> | undefined;
  return Object.freeze({
    [ownedBenchmarkBrowserSessionBrand]: true as const,
    context,
    workspaceWrites,
    close(): Promise<void> {
      closePromise ??= context.close();
      return closePromise;
    },
  });
}
