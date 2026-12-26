// @vitest-environment node
/**
 * tests/unit/scripts/perf-browser-api.test.ts
 *
 * Contract tests for #734's closed synthetic identity, workspace and resource
 * API policy. They ensure the benchmark cannot register a real local_user or
 * let unmodelled backend traffic escape the BrowserContext stub.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it } from 'vitest';
import {
  assertIssue734ApiAuditClean,
  buildIssue734PositionHashBatchResponse,
  type Issue734BrowserApiAudit,
  resolveIssue734ApiPolicy,
} from '../../../scripts/perf-browser-api';

describe('issue 734 isolated API policy', () => {
  it('uses a synthetic local_user identity without a registration endpoint', () => {
    const token = resolveIssue734ApiPolicy('POST', '/auth/token');
    const identity = resolveIssue734ApiPolicy('GET', '/auth/me');
    const registration = resolveIssue734ApiPolicy('POST', '/auth/register');

    expect(token).toMatchObject({
      kind: 'stub',
      status: 200,
      reason: expect.stringContaining('no authentication backend request'),
    });
    if (token.kind !== 'stub') throw new Error('Expected the token route to be stubbed.');
    expect(JSON.parse(token.body)).toEqual({
      access_token: 'issue-734-in-memory-token',
      token_type: 'bearer',
    });

    expect(identity).toMatchObject({
      kind: 'stub',
      status: 200,
      reason: expect.stringContaining('no user database lookup'),
    });
    if (identity.kind !== 'stub') throw new Error('Expected the identity route to be stubbed.');
    expect(JSON.parse(identity.body)).toEqual({
      id: 734000734,
      username: 'local_user',
      has_password: false,
    });
    expect(registration.kind).toBe('refuse-mutation');
  });

  it('returns only empty or deterministic workspace bootstrap data', () => {
    const document = resolveIssue734ApiPolicy('GET', '/documents/user_workspace_01');
    const tags = resolveIssue734ApiPolicy('GET', '/stats/tags');
    const hashes = resolveIssue734ApiPolicy('GET', '/cards/hashes');
    const distribution = resolveIssue734ApiPolicy('GET', '/resources/visit-distribution');
    const save = resolveIssue734ApiPolicy('PUT', '/documents/user_workspace_01');

    for (const response of [document, tags, hashes, distribution]) {
      expect(response.kind).toBe('stub');
      if (response.kind !== 'stub') throw new Error('Expected an isolated API response.');
      expect(response.status).toBe(200);
    }

    if (document.kind !== 'stub' || tags.kind !== 'stub' ||
        hashes.kind !== 'stub' || distribution.kind !== 'stub') {
      throw new Error('Expected every known bootstrap read to have a typed stub.');
    }
    expect(JSON.parse(document.body)).toEqual({
      data: { profile: { settings: { onboarding: { completed: true } } } },
    });
    expect(JSON.parse(tags.body)).toEqual([]);
    expect(JSON.parse(hashes.body)).toEqual([]);
    expect(JSON.parse(distribution.body)).toEqual({
      name: 'visit-distribution',
      content: { quantiles: [0, 0.25, 0.5, 0.75, 1] },
    });
    expect(save).toMatchObject({
      kind: 'stub',
      status: 204,
      reason: expect.stringContaining('discard synthetic workspace save'),
    });
  });

  it('provides deterministic bootstrap responses for the #734 UI scenarios', () => {
    const calibration = resolveIssue734ApiPolicy('GET', '/qeubo/experiment/status');
    const bundleIndex = resolveIssue734ApiPolicy('GET', '/analysis-bundles');
    const missingBundle = resolveIssue734ApiPolicy('GET', '/analysis-bundles/board-123');
    const forests = resolveIssue734ApiPolicy('GET', '/stats/forests');

    expect(bundleIndex).toMatchObject({ kind: 'stub', status: 200 });
    expect(forests).toMatchObject({ kind: 'stub', status: 200 });
    if (bundleIndex.kind !== 'stub' || forests.kind !== 'stub' || calibration.kind !== 'stub' || missingBundle.kind !== 'stub') {
      throw new Error('Expected every known scenario bootstrap read to have a typed stub.');
    }
    expect(JSON.parse(bundleIndex.body)).toEqual([]);
    expect(JSON.parse(forests.body)).toEqual([]);
    expect(calibration.status).toBe(404);
    expect(JSON.parse(calibration.body)).toEqual({
      detail: 'no experiment exists in the isolated benchmark workspace',
    });
    expect(missingBundle.status).toBe(404);
    expect(JSON.parse(missingBundle.body)).toEqual({
      detail: 'no analysis bundle exists in the isolated benchmark workspace',
    });
  });

  it('stubs rendered-node hash batches with index-aligned ephemeral hashes', () => {
    expect(resolveIssue734ApiPolicy('POST', '/positions/hash-batch')).toEqual({
      kind: 'stub-position-hash-batch',
      reason: expect.stringContaining('no backend normalizer or persistence'),
    });
    expect(resolveIssue734ApiPolicy('POST', '/positions/hash')).toMatchObject({
      kind: 'refuse-mutation',
    });
  });

  it('returns deterministic, index-aligned ephemeral hashes for each raw-content item', () => {
    const body = JSON.stringify({ raw_contents: ['(;SZ[19];B[aa])', '(;SZ[19];W[bb])'] });
    const first = buildIssue734PositionHashBatchResponse(body);
    const second = buildIssue734PositionHashBatchResponse(body);

    expect(first).toEqual(second);
    expect(first.content_hashes).toHaveLength(2);
    expect(first.content_hashes[0]).toMatch(/^[a-f0-9]{64}$/u);
    expect(first.content_hashes[1]).toMatch(/^[a-f0-9]{64}$/u);
    expect(first.content_hashes[0]).not.toBe(first.content_hashes[1]);
  });

  it.each([
    null,
    '{invalid json',
    JSON.stringify({ raw_contents: 'not-an-array' }),
    JSON.stringify({ raw_contents: ['valid', 42] }),
  ])('refuses malformed position hash batch input: %s', invalidBody => {
    expect(() => buildIssue734PositionHashBatchResponse(invalidBody))
      .toThrow(/requires|not valid JSON/u);
  });

  it('locally acknowledges only the exact analysis-bundle teardown route', () => {
    expect(resolveIssue734ApiPolicy('DELETE', '/analysis-bundles/board_123').kind)
      .toBe('stub');
    expect(resolveIssue734ApiPolicy('DELETE', '/analysis-bundles').kind)
      .toBe('refuse-mutation');
    expect(resolveIssue734ApiPolicy('DELETE', '/documents/user_workspace_01').kind)
      .toBe('refuse-mutation');
  });

  it('refuses every unmodelled backend read and mutation', () => {
    expect(resolveIssue734ApiPolicy('GET', '/cards').kind).toBe('refuse-read');
    expect(resolveIssue734ApiPolicy('POST', '/cards').kind).toBe('refuse-mutation');
    expect(resolveIssue734ApiPolicy('PATCH', '/documents/user_workspace_01').kind)
      .toBe('refuse-mutation');
  });

  it('invalidates the audit on refused API, external HTTP, or external WebSocket attempts', () => {
    const clean: Issue734BrowserApiAudit = {
      apiOrigin: 'http://localhost:8764',
      appOrigin: 'http://localhost:5173',
      requests: [],
      webSockets: [{ url: 'ws://localhost:5173/?token=hmr', disposition: 'forwarded-app-hmr' }],
      externalReadsRefused: [],
    };
    expect(() => assertIssue734ApiAuditClean(clean)).not.toThrow();

    expect(() => assertIssue734ApiAuditClean({
      ...clean,
      externalReadsRefused: ['GET https://example.invalid/font.woff2'],
    })).toThrow('unexpected network activity');

    expect(() => assertIssue734ApiAuditClean({
      ...clean,
      webSockets: [{ url: 'ws://localhost:8765', disposition: 'blocked-external' }],
    })).toThrow('unexpected network activity');

    expect(() => assertIssue734ApiAuditClean({
      ...clean,
      requests: [{
        method: 'GET',
        pathname: '/unexpected',
        disposition: 'refused',
        reason: 'unmodeled',
      }],
    })).toThrow('unexpected network activity');
  });

  it('refuses a same-origin API configuration before installing routes', async () => {
    const source = await (await import('node:fs/promises')).readFile(
      new URL('../../../scripts/perf-browser-api.ts', import.meta.url),
      'utf8',
    );
    expect(source).toContain('api.origin === app.origin');
    expect(source).toContain('dedicated API origin separate from the Vite app origin');
  });

  it('resolves Vite environment files from the frontend root in both benchmark drivers', async () => {
    const fs = await import('node:fs/promises');
    const capture = await fs.readFile(new URL('../../../scripts/perf-capture.mjs', import.meta.url), 'utf8');
    const sgfLoad = await fs.readFile(new URL('../../../scripts/sgf-load-browser.mjs', import.meta.url), 'utf8');
    for (const source of [capture, sgfLoad]) {
      expect(source).toContain("resolve(dirname(fileURLToPath(import.meta.url)), '..')");
      expect(source).toContain("loadEnv('development', frontendRoot, '')");
    }
  });

  it('does not make the real local-user database registration path representable', async () => {
    const source = await (await import('node:fs/promises')).readFile(
      new URL('../../../scripts/perf-browser-api.ts', import.meta.url),
      'utf8',
    );
    expect(source).toContain("context.addInitScript");
    expect(source).toContain('browserEnvironment.localStorage?.clear()');
    expect(source).toContain("context.routeWebSocket('**/*'");
    expect(source).toContain("if (method === 'OPTIONS')");
    expect(source).toContain('access-control-allow-origin');
    expect(source).toContain('CORS preflight for an unmodelled API method/route was refused');
    expect(source).toContain("await context.route('**/*'");
    expect(source).toContain('socket.connectToServer()');
    expect(source).toContain("socket.close({");
  });
});
