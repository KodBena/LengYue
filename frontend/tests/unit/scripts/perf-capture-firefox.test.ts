/**
 * Source-contract tests for the generic Firefox profiler capture entry point.
 *
 * License: Public Domain (The Unlicense)
 */
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

describe('Firefox profiler capture driver', () => {
  it('runs the shared DEV scenario registry under an owned isolated browser session', async () => {
    const source = await readFile(
      new URL('../../../scripts/perf-capture-firefox.mjs', import.meta.url),
      'utf8',
    );

    expect(source).toContain("import { firefox } from 'playwright-core'");
    expect(source).toContain('createOwnedBenchmarkBrowserSession');
    expect(source).toContain('createFirefoxProfilerEnvironment');
    expect(source).toContain('window.__perfScenario.list()');
    expect(source).toContain('window.__perfScenario.run(name, config)');
    expect(source).toContain("workspaceWrites: persist ? 'allowed' : 'blocked'");
    expect(source).not.toContain('browser.contexts(');
    expect(source).not.toContain('perf-browser-api');
    expect(source).not.toContain('issue-745');
    expect(source).not.toContain('MOZ_REMOTE_ALLOW_SYSTEM_ACCESS');
  });

  it('shuts down Firefox before inspecting its native profile and writing the audit sidecar', async () => {
    const source = await readFile(
      new URL('../../../scripts/perf-capture-firefox.mjs', import.meta.url),
      'utf8',
    );
    const browserClosedAt = source.indexOf('await browser.close()');
    const profileReadAt = source.indexOf('assertFirefoxProfileJson(await readFile(profilePath');
    const auditWriteAt = source.indexOf('await writeFile(auditPath');
    expect(browserClosedAt).toBeGreaterThanOrEqual(0);
    expect(profileReadAt).toBeGreaterThan(browserClosedAt);
    expect(auditWriteAt).toBeGreaterThan(profileReadAt);
  });
});
