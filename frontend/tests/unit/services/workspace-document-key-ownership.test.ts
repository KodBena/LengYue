/**
 * tests/unit/services/workspace-document-key-ownership.test.ts
 *
 * ADR-0011 source tripwire for the CardId-bearing Workspace document
 * invariant (PR #676, concordance B6).
 *
 * SyncService hydrates and persists the full GlobalStore payload. That
 * payload contains numeric CardIds, which backup/restore translates to
 * stable Card public UUIDs only at the active-Workspace boundary. A
 * second frontend /documents key would bypass that transformation and
 * could later rebind a numeric ID to a different Card.
 *
 * The backend documents API intentionally remains generic: this guard
 * concerns frontend document owners, not arbitrary tenant-owned document
 * rows such as settings or future non-CardId documents.
 *
 * This Tier-1 source scan covers every frontend .ts/.vue source file,
 * excluding only the generated OpenAPI type declaration (which describes
 * the generic backend route but does not issue requests). It strips
 * comments before finding request-path literals so prose does not count
 * as a second owner.
 *
 * License: Public Domain (The Unlicense)
 */

import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const SRC_ROOT = resolve(process.cwd(), 'src');
const GENERATED_BACKEND_TYPES = 'types/backend.ts';
const DOCUMENT_ROUTE_PREFIX = /\/documents(?:\/|$)/g;

interface DocumentRouteReference {
  readonly file: string;
  readonly line: number;
}

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      out.push(...sourceFiles(fullPath));
    } else if (
      (entry.endsWith('.ts') || entry.endsWith('.vue')) &&
      !entry.endsWith('.d.ts') &&
      relative(SRC_ROOT, fullPath).replace(/\\/g, '/') !== GENERATED_BACKEND_TYPES
    ) {
      out.push(fullPath);
    }
  }
  return out;
}

function stripComments(source: string): string {
  const preserveLineBreaks = (comment: string): string =>
    comment.replace(/[^\n]/g, ' ');
  return source
    .replace(/<!--[\s\S]*?-->/g, preserveLineBreaks)
    .replace(/\/\*[\s\S]*?\*\//g, preserveLineBreaks)
    .replace(/(?<![:/])\/\/.*$/gm, ' ');
}

function documentRouteReferences(files: readonly string[]): DocumentRouteReference[] {
  const refs: DocumentRouteReference[] = [];
  for (const file of files) {
    const source = stripComments(readFileSync(file, 'utf-8'));
    for (const match of source.matchAll(DOCUMENT_ROUTE_PREFIX)) {
      if (match.index === undefined) {
        throw new Error('Global document-route matcher did not report its source offset.');
      }
      refs.push({
        file: relative(SRC_ROOT, file).replace(/\\/g, '/'),
        line: source.slice(0, match.index).split('\n').length,
      });
    }
  }
  return refs;
}

describe('CardId-bearing Workspace document has one frontend owner (PR #676 B6)', () => {
  const files = sourceFiles(SRC_ROOT);
  const routes = documentRouteReferences(files);

  it('scans a non-trivial frontend source set', () => {
    expect(files.length).toBeGreaterThan(100);
  });

  it('keeps every frontend /documents request in SyncService', () => {
    const owners = routes.map(({ file }) => file).sort();
    const locations = routes.map(({ file, line }) => file + ':' + line).join('\n');
    expect(owners, locations).toEqual([
      'services/sync-service.ts',
      'services/sync-service.ts',
    ]);
  });
});
