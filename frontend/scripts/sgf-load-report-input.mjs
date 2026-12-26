import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { SGF_LOAD_BENCHMARK_SCHEMA_VERSION } from '../src/engine/sgf-load-benchmark-schema.ts';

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


/**
 * @typedef {{
 *   relativePath: string;
 *   fileSizeBytes: number;
 *   graphWitness: { structuralChecksum: string };
 * }} NodeReportFile
 */

/**
 * Validate and select the Node-run report entry for a browser fixture.
 *
 * An explicit report must be comparable. A directory report is matched by its
 * canonical shared-fixture path. The Node runner's supported single-file mode
 * has a caller-relative path instead, so its sole entry is selected and then
 * checked against the browser's complete graph witness and byte count.
 *
 * @param {unknown} report
 * @param {NodeReportSelection} selection
 * @param {string} fixture
 * @returns {NodeReportFile | undefined}
 */
export function selectNodeReportFixture(report, selection, fixture) {
  if (
    typeof report !== 'object' ||
    report === null ||
    report.schemaVersion !== SGF_LOAD_BENCHMARK_SCHEMA_VERSION ||
    !Array.isArray(report.files)
  ) {
    throw new TypeError(
      `Node report must use schema version ${SGF_LOAD_BENCHMARK_SCHEMA_VERSION} and contain a files array.`,
    );
  }

  const isNodeReportFile = value =>
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    typeof value.relativePath === 'string' &&
    Number.isSafeInteger(value.fileSizeBytes) &&
    value.fileSizeBytes >= 0 &&
    typeof value.graphWitness === 'object' &&
    value.graphWitness !== null &&
    typeof value.graphWitness.structuralChecksum === 'string';

  if (!report.files.every(isNodeReportFile)) {
    throw new TypeError(
      'Node report contains a file entry without a relative path, byte count, and graph witness.',
    );
  }

  const expectedRelativePath = `shared/${fixture}.sgf`;
  const matchingFixture = report.files.find(
    item => item.relativePath === expectedRelativePath,
  );
  if (matchingFixture) return matchingFixture;

  if (selection.kind === 'required') {
    if (report.files.length === 1) return report.files[0];
    throw new Error(
      `--node-report does not contain the requested fixture: ${expectedRelativePath}`,
    );
  }

  return undefined;
}
