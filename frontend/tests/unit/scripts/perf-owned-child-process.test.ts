// @vitest-environment node
/**
 * tests/unit/scripts/perf-owned-child-process.test.ts
 *
 * Regression witnesses for process ownership and CLI parseability.
 *
 * License: Public Domain (The Unlicense)
 */
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const analysisUrl = new URL('../../../tools/issue-734-attribution/analysis.ts', import.meta.url);
const analyzerUrl = new URL('../../../tools/issue-734-attribution/analyze.mjs', import.meta.url);
const captureUrl = new URL('../../../tools/issue-734-attribution/capture.mjs', import.meta.url);
const chromiumUrl = new URL('../../../scripts/perf-capture.mjs', import.meta.url);
const firefoxUrl = new URL('../../../scripts/perf-capture-firefox.mjs', import.meta.url);
const ownedProcessUrl = new URL('../../../scripts/perf-owned-child-process.ts', import.meta.url);
const x11DisplayUrl = new URL('../../../scripts/perf-x11-display.mjs', import.meta.url);
const packageJson = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'));

describe('Issue #734 command process boundaries', () => {
  it('exposes the standalone Firefox capture command documented for diagnostics', () => {
    expect(packageJson.scripts['perf:capture:firefox']).toBe(
      'node scripts/perf-capture-firefox.mjs',
    );
  });

  it('defaults the producer to a complete matrix and makes fail-fast opt-in', () => {
    const result = spawnSync(
      process.execPath,
      [fileURLToPath(captureUrl), '--help'],
      { encoding: 'utf8' },
    );
    if (result.error !== undefined) throw result.error;
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('--fail-fast');
    expect(result.stdout).toContain('default: finish the matrix');
    expect(result.stdout).toContain('--chromium-executable PATH');
    expect(result.stdout).toContain('--headed');
  });

  it.each([analyzerUrl, captureUrl, chromiumUrl, firefoxUrl, x11DisplayUrl])(
    'keeps JavaScript entry point %s syntactically valid before runtime',
    scriptUrl => {
      const scriptPath = fileURLToPath(scriptUrl);
      const result = spawnSync(process.execPath, ['--check', scriptPath], { encoding: 'utf8' });
      if (result.error !== undefined) throw result.error;
      expect(result.status, result.stderr).toBe(0);
    },
  );

  it.each([analysisUrl, ownedProcessUrl])(
    'loads TypeScript module %s as an ES module under the minimum supported Node runtime',
    moduleUrl => {
      const result = spawnSync(
        process.execPath,
        ['--input-type=module', '--eval', `await import(${JSON.stringify(moduleUrl.href)})`],
        { encoding: 'utf8' },
      );
      if (result.error !== undefined) throw result.error;
      expect(result.status, result.stderr).toBe(0);
    },
  );

  it.skipIf(process.platform === 'win32')(
    'keeps worker process-group signals outside the invoking process group',
    async () => {
      const supervisorSource = [
        `import { spawnOwnedChildProcess } from ${JSON.stringify(ownedProcessUrl.href)};`,
        `const worker = spawnOwnedChildProcess(process.execPath, ['-e', ${JSON.stringify("process.kill(0, 'SIGTERM')")}], { cwd: process.cwd(), env: process.env });`,
        'const outcome = await worker.closed;',
        "process.exitCode = outcome.code === null && outcome.signal === 'SIGTERM' ? 0 : 1;",
      ].join('\n');
      // Keep the supervisor itself in a separate group so a regression in
      // worker isolation fails this test without signalling the Vitest runner.
      const supervisor = spawn(
        process.execPath,
        ['--input-type=module', '-e', supervisorSource],
        { detached: true, stdio: ['ignore', 'ignore', 'pipe'] },
      );
      let stderr = '';
      supervisor.stderr?.setEncoding('utf8');
      supervisor.stderr?.on('data', chunk => { stderr += String(chunk); });
      const [code, signal] = await once(supervisor, 'close') as [number | null, NodeJS.Signals | null];
      expect({ code, signal, stderr }).toEqual({ code: 0, signal: null, stderr: '' });
    },
    10_000,
  );
});
