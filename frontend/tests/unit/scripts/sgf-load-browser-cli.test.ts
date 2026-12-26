// @vitest-environment node
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  readNodeReportInput,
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
