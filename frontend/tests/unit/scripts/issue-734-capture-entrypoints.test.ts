// @vitest-environment node
/**
 * Keep the Issue #734 capture entrypoints coherent with their module graph.
 * ESM imports and Vite SSR module IDs are strings at these .mjs boundaries,
 * so the test resolves them explicitly after module relocations.
 *
 * License: Public Domain (The Unlicense)
 */

import { access, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ts from 'typescript';
import { describe, expect, it } from 'vitest';

const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

const captureEntrypoints = [
  'scripts/perf-capture.mjs',
  'scripts/perf-capture-firefox.mjs',
  'scripts/keyboard-tree-baseline.mjs',
  'tools/issue-734-attribution/capture.mjs',
] as const;

interface ModuleReferences {
  readonly relativeImports: readonly string[];
  readonly viteModuleIds: readonly string[];
}

function readModuleReferences(fileName: string, source: string): ModuleReferences {
  const sourceFile = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.JS,
  );
  const relativeImports: string[] = [];
  const viteModuleIds: string[] = [];

  function visit(node: ts.Node): void {
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      node.moduleSpecifier.text.startsWith('.')
    ) {
      relativeImports.push(node.moduleSpecifier.text);
    }

    if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier !== undefined &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      node.moduleSpecifier.text.startsWith('.')
    ) {
      relativeImports.push(node.moduleSpecifier.text);
    }

    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === 'ssrLoadModule' &&
      node.arguments.length === 1 &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      viteModuleIds.push(node.arguments[0].text);
    }

    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments.length === 1 &&
      ts.isStringLiteral(node.arguments[0]) &&
      node.arguments[0].text.startsWith('.')
    ) {
      relativeImports.push(node.arguments[0].text);
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return { relativeImports, viteModuleIds };
}

async function exists(fileName: string): Promise<boolean> {
  try {
    await access(fileName);
    return true;
  } catch {
    return false;
  }
}

describe('Issue #734 capture entrypoint module paths', () => {
  it.each(captureEntrypoints)(
    '%s has resolvable local imports and Vite SSR module IDs',
    async entrypoint => {
      const entrypointPath = resolve(frontendRoot, entrypoint);
      const source = await readFile(entrypointPath, 'utf8');
      const references = readModuleReferences(entrypointPath, source);

      const missingImports: string[] = [];
      for (const specifier of references.relativeImports) {
        const target = resolve(dirname(entrypointPath), specifier);
        if (!await exists(target)) missingImports.push(specifier);
      }

      const missingViteModules: string[] = [];
      for (const moduleId of references.viteModuleIds) {
        if (!moduleId.startsWith('/src/')) {
          missingViteModules.push(moduleId + ' (not rooted under /src/)');
          continue;
        }
        const target = resolve(frontendRoot, moduleId.slice(1));
        if (!await exists(target)) missingViteModules.push(moduleId);
      }

      expect(missingImports, 'unresolved relative ESM imports').toEqual([]);
      expect(missingViteModules, 'unresolved Vite SSR module IDs').toEqual([]);
    },
  );
});
