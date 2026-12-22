/**
 * Generate the frontend's typed Workspace document binding from the
 * backend-owned canonical resource. The generated module is committed so
 * the frontend's isolated Docker build context remains self-contained;
 * CI checks that it has not drifted from the JSON authority.
 *
 * License: Public Domain (The Unlicense).
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(scriptDirectory, '../..');
const sourcePath = resolve(
  repositoryRoot,
  'backend/resources_data/workspace-document-contract.json',
);
const outputPath = resolve(
  scriptDirectory,
  '../src/generated/workspace-document-contract.ts',
);

const arguments_ = process.argv.slice(2);
let mode;
if (arguments_.length === 0) {
  mode = 'write';
} else if (arguments_.length === 1 && arguments_[0] === '--check') {
  mode = 'check';
} else {
  throw new Error(
    'Usage: node scripts/generate-workspace-document-contract.mjs [--check]',
  );
}

const parsed = JSON.parse(await readFile(sourcePath, 'utf8'));
const keys = parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
  ? Object.keys(parsed)
  : [];
const documentKey = parsed?.active_workspace_document_key;
if (
  keys.length !== 1 ||
  keys[0] !== 'active_workspace_document_key' ||
  typeof documentKey !== 'string' ||
  !/^[a-z0-9][a-z0-9_-]*$/.test(documentKey)
) {
  throw new Error(
    'Canonical Workspace document contract must contain exactly one valid active_workspace_document_key.',
  );
}

const generated = `/**
 * GENERATED FILE — do not edit by hand.
 * Source: backend/resources_data/workspace-document-contract.json
 * Regenerate with: npm run contract:workspace-document:generate
 */
export const ACTIVE_WORKSPACE_DOCUMENT_KEY = ${JSON.stringify(documentKey)} as const;

export type ActiveWorkspaceDocumentKey = typeof ACTIVE_WORKSPACE_DOCUMENT_KEY;
`;

if (mode === 'check') {
  const actual = await readFile(outputPath, 'utf8');
  if (actual !== generated) {
    throw new Error(
      'Generated Workspace document contract is stale. Run npm run contract:workspace-document:generate.',
    );
  }
} else {
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, generated, 'utf8');
}
