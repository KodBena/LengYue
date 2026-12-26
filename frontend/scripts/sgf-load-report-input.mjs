import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const DEFAULT_NODE_REPORT_PATH = '.benchmarks/sgf-load/node-benchmark.json';

/**
 * @typedef {{
 *   kind: 'optional-default';
 *   path: string;
 * } | {
 *   kind: 'required';
 *   path: string;
 * }} NodeReportSelection
 */

/**
 * Distinguish an optional conventional report from an explicitly requested
 * report. A caller that names a report is asking for a comparison, so the
 * selected file must exist; only the implicit default may be absent.
 *
 * @param {string[]} args
 * @param {string} workingDirectory
 * @returns {NodeReportSelection}
 */
export function selectNodeReportInput(args, workingDirectory) {
  const optionIndex = args.indexOf('--node-report');

  if (optionIndex < 0) {
    return {
      kind: 'optional-default',
      path: resolve(workingDirectory, DEFAULT_NODE_REPORT_PATH),
    };
  }

  const selectedPath = args[optionIndex + 1];
  if (!selectedPath || selectedPath.startsWith('--')) {
    throw new TypeError('--node-report requires a file path.');
  }

  return {
    kind: 'required',
    path: resolve(workingDirectory, selectedPath),
  };
}

/**
 * @param {NodeReportSelection} selection
 * @returns {Promise<string | null>}
 */
export async function readNodeReportInput(selection) {
  try {
    return await readFile(selection.path, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT' && selection.kind === 'optional-default') {
      return null;
    }
    if (error?.code === 'ENOENT' && selection.kind === 'required') {
      throw new Error(
        `--node-report file does not exist: ${selection.path}`,
        { cause: error },
      );
    }
    throw error;
  }
}
