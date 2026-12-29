/**
 * scripts/perf-browser-api.ts
 *
 * Closed API policy for the #734 in-browser workload. The browser gets a
 * synthetic local_user identity and deterministic bootstrap responses; every
 * unmodelled backend read, write, and non-app network request is refused.
 * No request reaches the configured backend origin.
 *
 * License: Public Domain (The Unlicense)
 */
import { createHash } from 'node:crypto';
import type { BrowserContext } from 'playwright-core';

export interface Issue734ApiRequestRecord {
  readonly method: string;
  readonly pathname: string;
  readonly disposition: 'stubbed' | 'refused';
  readonly reason: string;
}

export interface Issue734WebSocketRecord {
  readonly url: string;
  readonly disposition: 'forwarded-app-hmr' | 'blocked-external';
}

export interface Issue734BrowserApiAudit {
  readonly apiOrigin: string;
  readonly appOrigin: string;
  readonly requests: Issue734ApiRequestRecord[];
  readonly webSockets: Issue734WebSocketRecord[];
  readonly externalReadsRefused: string[];
}

interface JsonStub {
  readonly kind: 'stub';
  readonly status: 200 | 204 | 404;
  readonly contentType: 'application/json';
  readonly body: string;
  readonly reason: string;
}

interface RefuseMutation {
  readonly kind: 'refuse-mutation';
  readonly reason: string;
}

interface RefuseRead {
  readonly kind: 'refuse-read';
  readonly status: 404;
  readonly body: string;
  readonly reason: string;
}

interface StubPositionHashBatch {
  readonly kind: 'stub-position-hash-batch';
  readonly reason: string;
}

export type Issue734ApiPolicy = JsonStub | RefuseMutation | RefuseRead | StubPositionHashBatch;

const JSON_CONTENT_TYPE = 'application/json';

function jsonStub(body: unknown, reason: string, status: 200 | 404 = 200): JsonStub {
  return {
    kind: 'stub',
    status,
    contentType: JSON_CONTENT_TYPE,
    body: JSON.stringify(body),
    reason,
  };
}

function noContentStub(reason: string): JsonStub {
  return {
    kind: 'stub',
    status: 204,
    contentType: JSON_CONTENT_TYPE,
    body: '',
    reason,
  };
}

/**
 * The synthetic identity is intentionally not registered in any database.
 * The app's zero-friction bootstrap asks for "local_user"; the token and
 * identity below exist only in this BrowserContext and this route policy.
 */
export function resolveIssue734ApiPolicy(
  method: string,
  pathname: string,
): Issue734ApiPolicy {
  const normalizedMethod = method.toUpperCase();

  if (normalizedMethod === 'POST' && pathname === '/auth/token') {
    return jsonStub(
      { access_token: 'issue-734-in-memory-token', token_type: 'bearer' },
      'synthetic local_user token; no authentication backend request',
    );
  }
  if (normalizedMethod === 'GET' && pathname === '/auth/me') {
    return jsonStub(
      { id: 734000734, username: 'local_user', has_password: false },
      'synthetic issue-734 identity; no user database lookup',
    );
  }
  if (normalizedMethod === 'GET' && pathname === '/documents/user_workspace_01') {
    return jsonStub(
      { data: { profile: { settings: { onboarding: { completed: true } } } } },
      'isolated workspace with onboarding complete; no user document read',
    );
  }
  if (normalizedMethod === 'PUT' && pathname === '/documents/user_workspace_01') {
    return noContentStub(
      'discard synthetic workspace save inside the isolated browser context',
    );
  }
  if (normalizedMethod === 'GET' && pathname === '/qeubo/experiment/status') {
    return jsonStub(
      { detail: 'no experiment exists in the isolated benchmark workspace' },
      'typed no-experiment result; no calibration backend request',
      404,
    );
  }
  if (normalizedMethod === 'GET' && pathname === '/analysis-bundles') {
    return jsonStub([], 'empty isolated analysis-bundle index');
  }
  if (normalizedMethod === 'GET' && /^\/analysis-bundles\/[^/]+$/.test(pathname)) {
    return jsonStub(
      { detail: 'no analysis bundle exists in the isolated benchmark workspace' },
      'typed no-saved-bundle result; no persistence backend request',
      404,
    );
  }
  if (normalizedMethod === 'GET' && pathname === '/stats/forests') {
    return jsonStub([], 'empty isolated forest index');
  }
  if (normalizedMethod === 'GET' && pathname === '/stats/tags') {
    return jsonStub([], 'empty deterministic tag dictionary');
  }
  if (normalizedMethod === 'GET' && pathname === '/cards/hashes') {
    return jsonStub([], 'empty deterministic known-position index');
  }
  if (normalizedMethod === 'POST' && pathname === '/positions/hash-batch') {
    return {
      kind: 'stub-position-hash-batch',
      reason: 'deterministic ephemeral hashes for rendered nodes; no backend normalizer or persistence',
    };
  }
  if (normalizedMethod === 'GET' && pathname === '/resources/visit-distribution') {
    return jsonStub(
      {
        name: 'visit-distribution',
        content: { quantiles: [0, 0.25, 0.5, 0.75, 1] },
      },
      'fixed calibration fixture; no resource-service backend request',
    );
  }
  if (
    normalizedMethod === 'DELETE' &&
    /^\/analysis-bundles\/[A-Za-z0-9_-]+$/.test(pathname)
  ) {
    return noContentStub(
      'local analysis-bundle teardown; no backend DELETE',
    );
  }

  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(normalizedMethod)) {
    return {
      kind: 'refuse-mutation',
      reason: 'unmodelled backend mutation is prohibited in issue-734 captures',
    };
  }

  return {
    kind: 'refuse-read',
    status: 404,
    body: JSON.stringify({
      detail: 'issue-734 isolated API stub has no response for this read endpoint',
    }),
    reason: 'unmodelled backend read refused by the closed issue-734 API policy',
  };
}

function readRawContents(serializedBody: string | null): readonly string[] {
  if (serializedBody === null) {
    throw new Error('Issue-734 position hash batch requires a JSON request body.');
  }
  let payload: unknown;
  try {
    payload = JSON.parse(serializedBody);
  } catch {
    throw new Error('Issue-734 position hash batch body is not valid JSON.');
  }
  if (typeof payload !== 'object' || payload === null || !('raw_contents' in payload)) {
    throw new Error('Issue-734 position hash batch requires string raw_contents.');
  }

  const rawContents: unknown = payload.raw_contents;
  if (!Array.isArray(rawContents)) {
    throw new Error('Issue-734 position hash batch requires string raw_contents.');
  }

  const validated: string[] = [];
  for (const value of rawContents as readonly unknown[]) {
    if (typeof value !== 'string') {
      throw new Error('Issue-734 position hash batch requires string raw_contents.');
    }
    validated.push(value);
  }
  return validated;
}

/** A deterministic 64-hex placeholder; it is never canonical or persisted. */
function syntheticPositionHash(rawContent: string): string {
  return createHash('sha256')
    .update('issue-734-ephemeral-position-hash:')
    .update(rawContent, 'utf8')
    .digest('hex');
}

export interface Issue734PositionHashBatchResponse {
  readonly content_hashes: readonly string[];
}

/**
 * Local replacement for POST /positions/hash-batch. Each result is a
 * deterministic 64-hex placeholder aligned with the request. It exists only
 * in this benchmark page's memory and is never persisted or treated as a
 * canonical backend content hash.
 */
export function buildIssue734PositionHashBatchResponse(
  serializedBody: string | null,
): Issue734PositionHashBatchResponse {
  return {
    content_hashes: readRawContents(serializedBody).map(syntheticPositionHash),
  };
}

/**
 * Install storage isolation, the closed HTTP API policy, and a WebSocket
 * boundary that forwards only the dev-server HMR socket. External sockets
 * (including the configured KataGo middleware) cannot reach a server.
 */
export async function installIssue734BrowserIsolation(
  context: BrowserContext,
  appUrl: string,
  apiBaseUrl: string,
): Promise<Issue734BrowserApiAudit> {
  const app = new URL(appUrl);
  const api = new URL(apiBaseUrl);
  if (api.pathname !== '/' || api.search !== '' || api.hash !== '') {
    throw new TypeError(
      'Issue-734 API origin must not include a path, query, or fragment.',
    );
  }
  if (api.origin === app.origin) {
    throw new TypeError(
      'Issue-734 API isolation requires a dedicated API origin separate from the Vite app origin.',
    );
  }
  const audit: Issue734BrowserApiAudit = {
    apiOrigin: api.origin,
    appOrigin: app.origin,
    requests: [],
    webSockets: [],
    externalReadsRefused: [],
  };

  await context.clearCookies();
  await context.addInitScript(() => {
    // The init script also runs for the initial about:blank document.
    // Only the app's HTTP(S) origin has the storage surface we must clear.
    const browserEnvironment = globalThis as unknown as {
      readonly location?: { readonly protocol?: string };
      readonly localStorage?: { clear(): void };
      readonly sessionStorage?: { clear(): void };
    };
    const protocol = browserEnvironment.location?.protocol;
    if (protocol === 'http:' || protocol === 'https:') {
      browserEnvironment.localStorage?.clear();
      browserEnvironment.sessionStorage?.clear();
    }
  });

  await context.route('**/*', async route => {
    const request = route.request();
    const method = request.method().toUpperCase();
    const requestUrl = new URL(request.url());

    if (requestUrl.origin === api.origin) {
      const corsHeaders = {
        'access-control-allow-origin': app.origin,
        'access-control-allow-credentials': 'true',
        'access-control-allow-methods': request.headers()['access-control-request-method'] ?? 'GET, POST, PUT, DELETE, OPTIONS',
        'access-control-allow-headers': request.headers()['access-control-request-headers'] ?? 'authorization, content-type',
        'access-control-max-age': '0',
        vary: 'Origin',
      };
      if (method === 'OPTIONS') {
        const requestedMethod = request.headers()['access-control-request-method'];
        const preflightPolicy = requestedMethod === undefined
          ? null
          : resolveIssue734ApiPolicy(requestedMethod, requestUrl.pathname);
        const isSupported = preflightPolicy !== null &&
          (preflightPolicy.kind === 'stub' ||
            preflightPolicy.kind === 'stub-position-hash-batch');
        audit.requests.push({
          method,
          pathname: requestUrl.pathname,
          disposition: isSupported ? 'stubbed' : 'refused',
          reason: isSupported
            ? 'local CORS preflight response for a supported stub; no backend request'
            : 'CORS preflight for an unmodelled API method/route was refused',
        });
        await route.fulfill({
          status: isSupported ? 204 : 403,
          headers: corsHeaders,
        });
        return;
      }
      const policy = resolveIssue734ApiPolicy(method, requestUrl.pathname);
      if (policy.kind === 'stub-position-hash-batch') {
        const response = buildIssue734PositionHashBatchResponse(request.postData());
        audit.requests.push({
          method,
          pathname: requestUrl.pathname,
          disposition: 'stubbed',
          reason: policy.reason,
        });
        await route.fulfill({
          status: 200,
          contentType: JSON_CONTENT_TYPE,
          headers: corsHeaders,
          body: JSON.stringify(response),
        });
        return;
      }
      if (policy.kind === 'stub') {
        if (method === 'POST' && requestUrl.pathname === '/auth/token') {
          const form = new URLSearchParams(request.postData() ?? '');
          if (form.get('username') !== 'local_user') {
            throw new Error(
              'Issue-734 synthetic identity boundary expected the local_user token request.',
            );
          }
        }
        audit.requests.push({
          method,
          pathname: requestUrl.pathname,
          disposition: 'stubbed',
          reason: policy.reason,
        });
        await route.fulfill({
          status: policy.status,
          contentType: policy.contentType,
          headers: corsHeaders,
          body: policy.body,
        });
        return;
      }

      audit.requests.push({
        method,
        pathname: requestUrl.pathname,
        disposition: 'refused',
        reason: policy.reason,
      });
      if (policy.kind === 'refuse-mutation') {
        await route.abort('blockedbyclient');
      } else {
        await route.fulfill({
          status: policy.status,
          contentType: JSON_CONTENT_TYPE,
          headers: corsHeaders,
          body: policy.body,
        });
      }
      return;
    }

    if (requestUrl.origin !== app.origin) {
      audit.externalReadsRefused.push(`${method} ${requestUrl.origin}${requestUrl.pathname}`);
      await route.abort('blockedbyclient');
      return;
    }

    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      audit.externalReadsRefused.push(`${method} ${requestUrl.origin}${requestUrl.pathname}`);
      await route.abort('blockedbyclient');
      return;
    }

    await route.continue();
  });

  context.routeWebSocket('**/*', socket => {
    const socketUrl = new URL(socket.url());
    if (socketUrl.host === app.host && socketUrl.pathname === '/') {
      audit.webSockets.push({
        url: socket.url(),
        disposition: 'forwarded-app-hmr',
      });
      socket.connectToServer();
      return;
    }

    audit.webSockets.push({
      url: socket.url(),
      disposition: 'blocked-external',
    });
    socket.close({
      code: 1000,
      reason: 'External WebSockets are disabled in issue-734 benchmark captures.',
    });
  });

  return audit;
}

/** Refuse to treat a trace as valid when any required fixture endpoint was unknown. */
export function assertIssue734ApiAuditClean(audit: Issue734BrowserApiAudit): void {
  const refusedApiRequests = audit.requests.filter(
    request => request.disposition === 'refused',
  );
  const externalReads = audit.externalReadsRefused;
  const externalSockets = audit.webSockets.filter(
    socket => socket.disposition === 'blocked-external',
  );

  const failures = [
    ...refusedApiRequests.map(request => `${request.method} ${request.pathname}`),
    ...externalReads,
    ...externalSockets.map(socket => socket.url),
  ];
  if (failures.length > 0) {
    throw new Error(
      'Issue-734 isolation refused unexpected network activity: ' +
      failures.join(', '),
    );
  }
}
