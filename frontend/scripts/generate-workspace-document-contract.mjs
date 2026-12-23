/**
 * Generate the frontend's typed Workspace document binding from the
 * backend-owned canonical resource. The generated module is committed so
 * the frontend's isolated Docker build context remains self-contained;
 * CI checks that it has not drifted from the JSON authority.
 *
 * The backend's pure domain contract owns path grammar validation. This
 * generator validates the resource envelope and emits the declared strings;
 * the frontend's type-level parity assertion checks their meaning.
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
const expectedKeys = [
  'active_workspace_document_key',
  'card_id_reference_paths',
  'structural_fields',
];
const keys = parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
  ? Object.keys(parsed).sort()
  : [];
const documentKey = parsed?.active_workspace_document_key;
const cardIdPaths = parsed?.card_id_reference_paths;
const structuralFields = parsed?.structural_fields;
const structuralModels = [
  'BoardState',
  'ReviewCardLoadFailure',
  'ReviewSessionData',
  'SessionState',
];
const fieldTypes = new Set([
  'string', 'number', 'integer', 'boolean', 'object', 'array', 'json', 'cardId',
]);
const structuralFieldsValid = structuralFields !== null &&
  typeof structuralFields === 'object' &&
  !Array.isArray(structuralFields) &&
  JSON.stringify(Object.keys(structuralFields).sort()) === JSON.stringify(structuralModels) &&
  structuralModels.every(model => {
    const fields = structuralFields[model];
    return fields !== null && typeof fields === 'object' && !Array.isArray(fields) &&
      Object.keys(fields).length > 0 &&
      Object.values(fields).every(field =>
        field !== null && typeof field === 'object' && !Array.isArray(field) &&
        fieldTypes.has(field.type) &&
        (field.nullable === undefined || typeof field.nullable === 'boolean') &&
        (field.required === undefined || typeof field.required === 'boolean'),
      );
  });
if (
  JSON.stringify(keys) !== JSON.stringify(expectedKeys) ||
  typeof documentKey !== 'string' ||
  !/^[a-z0-9][a-z0-9_-]*$/.test(documentKey) ||
  !Array.isArray(cardIdPaths) ||
  cardIdPaths.length === 0 ||
  !cardIdPaths.every(path => typeof path === 'string' && path.length > 0) ||
  new Set(cardIdPaths).size !== cardIdPaths.length ||
  !structuralFieldsValid
) {
  throw new Error(
    'Canonical Workspace document contract must contain the active key, a unique CardId path table, and valid structural field catalogs.',
  );
}

const structuralTypeHelpers = String.raw`
export type WorkspaceStructuralFields = typeof WORKSPACE_DOCUMENT_STRUCTURAL_FIELDS;

type WorkspaceIsAny<Value> = 0 extends (1 & Value) ? true : false;

type WorkspaceJsonMember<Value> =
  [Value] extends [string | number | boolean | null]
    ? true
    : Value extends readonly (infer Element)[]
      ? WorkspaceJsonValue<Element>
      : Value extends object
        ? [Extract<keyof Value, symbol>] extends [never]
          ? false extends {
              [Key in keyof Value]-?: WorkspaceJsonValue<
                Exclude<Value[Key], undefined>
              >
            }[keyof Value]
            ? false
            : true
          : false
        : false;

type WorkspaceJsonValue<Value> =
  WorkspaceIsAny<Value> extends true
    ? false
    : false extends (
        Value extends unknown ? WorkspaceJsonMember<Value> : never
      )
      ? false
      : true;

type WorkspaceJsonObject<Value> =
  false extends (
    Value extends unknown
      ? Value extends object
        ? Value extends readonly unknown[]
          ? false
          : WorkspaceJsonValue<Value>
        : false
      : never
  )
    ? false
    : true;

type WorkspaceFieldBaseMatches<Value, Field> =
  Field extends { readonly type: 'string' }
    ? [Value] extends [string]
      ? true
      : false
    : Field extends { readonly type: 'number' | 'integer' }
      ? [Value] extends [number]
        ? true
        : false
      : Field extends { readonly type: 'boolean' }
        ? [Value] extends [boolean]
          ? true
          : false
        : Field extends { readonly type: 'cardId' }
          ? [Value] extends [number]
            ? true
            : false
          : Field extends { readonly type: 'object' }
            ? WorkspaceJsonObject<Value>
            : Field extends { readonly type: 'array' }
              ? [Value] extends [readonly unknown[]]
                ? WorkspaceJsonValue<Value>
                : false
              : Field extends { readonly type: 'json' }
                ? WorkspaceJsonValue<Value>
                : false;

type WorkspaceFieldMatches<Value, Field> =
  WorkspaceIsAny<Value> extends true
    ? false
    : WorkspaceFieldBaseMatches<
        Exclude<Value, null | undefined>,
        Field
      > extends true
      ? null extends Value
        ? Field extends { readonly nullable: true }
          ? true
          : false
        : true
      : false;

/**
 * Checks the frontend's declared value type against the canonical field
 * descriptor. Optionality remains separately governed by the legacy
 * persisted-document contract; nullability and value/container kinds are
 * checked here.
 */
export type WorkspaceStructuralValuesMatch<
  Actual extends object,
  Model extends keyof WorkspaceStructuralFields,
> = false extends {
  [Key in keyof WorkspaceStructuralFields[Model]]:
    Key extends keyof Actual
      ? WorkspaceFieldMatches<
          Actual[Key],
          WorkspaceStructuralFields[Model][Key]
        >
      : false
}[keyof WorkspaceStructuralFields[Model]]
  ? false
  : true;
`;

const generated = `/**
 * GENERATED FILE — do not edit by hand.
 * Source: backend/resources_data/workspace-document-contract.json
 * Regenerate with: npm run contract:workspace-document:generate
 */
export const ACTIVE_WORKSPACE_DOCUMENT_KEY = ${JSON.stringify(documentKey)} as const;

export const WORKSPACE_CARD_ID_REFERENCE_PATHS = ${JSON.stringify(cardIdPaths, null, 2)} as const;

export const WORKSPACE_DOCUMENT_STRUCTURAL_FIELDS = ${JSON.stringify(structuralFields, null, 2)} as const;
` + structuralTypeHelpers;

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
