// @vitest-environment node
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SGF_LOAD_BENCHMARK_SCHEMA_VERSION } from '../../../src/engine/sgf-load-benchmark-schema';
import { chromiumLaunchOptions, readFlagValue } from '../../../scripts/sgf-load-cli.mjs';
import {
  readNodeReportInput,
  selectNodeReportFixture,
  selectNodeReportInput,
} from '../../../scripts/sgf-load-report-input.mjs';

async function withTemporaryDirectory(
  run: (directory: string) => Promise<void>,
): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), 'sgf-load-node-report-'));
  try {
    await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

describe('SGF browser benchmark Node report input', () => {
  it('treats the conventional default as optional when it is absent', async () => {
    await withTemporaryDirectory(async directory => {
      const selection = selectNodeReportInput([], directory);

      expect(selection).toEqual({
        kind: 'optional-default',
        path: resolve(directory, '.benchmarks/sgf-load/node-benchmark.json'),
      });
      await expect(readNodeReportInput(selection)).resolves.toBeNull();
    });
  });

  it('requires an explicitly selected report to exist', async () => {
    await withTemporaryDirectory(async directory => {
      const selection = selectNodeReportInput(
        ['--node-report', 'missing-node-report.json'],
        directory,
      );

      expect(selection.kind).toBe('required');
      await expect(readNodeReportInput(selection))
        .rejects.toThrow('--node-report file does not exist');
    });
  });

  it('loads an explicitly selected report', async () => {
    await withTemporaryDirectory(async directory => {
      const reportPath = join(directory, 'node-report.json');
      await writeFile(reportPath, '{"files":[]}', 'utf8');

      const selection = selectNodeReportInput(
        ['--node-report', 'node-report.json'],
        directory,
      );

      expect(selection).toEqual({ kind: 'required', path: reportPath });
      await expect(readNodeReportInput(selection)).resolves.toBe('{"files":[]}');
    });
  });

  it('rejects a node-report option without a path', () => {
    expect(() => selectNodeReportInput(['--node-report'], '/workspace/frontend'))
      .toThrow('--node-report requires a file path');
  });
});


describe('SGF benchmark CLI option values', () => {
  it('uses the fallback only when the option is absent', () => {
    expect(readFlagValue([], 'json-out', 'report.json')).toBe('report.json');
    expect(readFlagValue(['--json-out', 'actual.json'], 'json-out', 'report.json'))
      .toBe('actual.json');
  });

  it('rejects a path-valued option with no value or another option as its value', () => {
    expect(() => readFlagValue(['--json-out'], 'json-out', 'report.json'))
      .toThrow('--json-out requires a value.');
    expect(() => readFlagValue(['--json-out', '--help'], 'json-out', 'report.json'))
      .toThrow('--json-out requires a value.');
  });
});

describe('SGF browser benchmark Node report fixture selection', () => {
  const required = { kind: 'required', path: '/reports/node.json' };
  const optional = { kind: 'optional-default', path: '/reports/default.json' };
  const reportFile = relativePath => ({
    relativePath,
    fileSizeBytes: 123,
    graphWitness: { structuralChecksum: '0123456789abcdef' },
  });
  const report = files => ({ schemaVersion: SGF_LOAD_BENCHMARK_SCHEMA_VERSION, files });

  it('selects the exact fixture from a directory report', () => {
    const expected = reportFile('shared/variation-rich.sgf');
    expect(selectNodeReportFixture(report([reportFile('shared/mainline-control.sgf'), expected]),
      required, 'variation-rich')).toBe(expected);
  });

  it('selects the sole entry from an explicitly supplied single-file report', () => {
    const soleEntry = reportFile('variation-rich.sgf');
    expect(selectNodeReportFixture(report([soleEntry]), required, 'variation-rich'))
      .toBe(soleEntry);
  });

  it('rejects an explicit multi-file report that lacks the requested fixture', () => {
    expect(() => selectNodeReportFixture(
      report([reportFile('shared/mainline-control.sgf'), reportFile('other.sgf')]),
      required,
      'variation-rich',
    )).toThrow('--node-report does not contain the requested fixture');
  });

  it('keeps only an implicit default report optional when the fixture is absent', () => {
    expect(selectNodeReportFixture(
      report([reportFile('shared/mainline-control.sgf')]),
      optional,
      'variation-rich',
    )).toBeUndefined();
  });

  it('rejects an older report schema before selecting a fixture', () => {
    expect(() => selectNodeReportFixture(
      { schemaVersion: SGF_LOAD_BENCHMARK_SCHEMA_VERSION - 1, files: [reportFile('variation-rich.sgf')] },
      required,
      'variation-rich',
    )).toThrow(`schema version ${SGF_LOAD_BENCHMARK_SCHEMA_VERSION}`);
  });

  it('rejects a malformed report instead of silently treating it as comparable', () => {
    expect(() => selectNodeReportFixture(report([{ relativePath: 'variation-rich.sgf' }]),
      required, 'variation-rich')).toThrow('Node report contains a file entry');
  });
});


describe('SGF browser synthetic import budget contract', () => {
  it('uses the shared singleton-versus-multi-file source-byte admission policy', async () => {
    const source = await (await import('node:fs/promises')).readFile(
      new URL('../../../scripts/sgf-load-browser.mjs', import.meta.url),
      'utf8',
    );
    expect(source).toContain('isWithinLibraryImportSourceByteBudget(games.length, sourceBytes, LIBRARY_IMPORT_BUDGET)');
  });
});

describe('SGF browser benchmark Chromium launch selection', () => {
  it('uses Playwright-managed Chromium unless an explicit executable override is supplied', () => {
    expect(chromiumLaunchOptions(undefined, true)).toEqual({ headless: true });
    expect(chromiumLaunchOptions('  ', false)).toEqual({ headless: false });
    expect(chromiumLaunchOptions('/opt/chromium/chrome', true)).toEqual({
      executablePath: '/opt/chromium/chrome',
      headless: true,
    });
  });
});
