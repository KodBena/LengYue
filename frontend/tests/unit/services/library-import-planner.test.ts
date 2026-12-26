/**
 * tests/unit/services/library-import-planner.test.ts
 *
 * Contract tests for the conservative request-byte estimate used before
 * deferred File contents are read.
 *
 * License: Public Domain (The Unlicense)
 */

import { describe, expect, it } from 'vitest';
import type { LibraryImportSource } from '../../../src/types';
import { utf8ByteLength } from '../../../src/lib/utf8-byte-length';
import {
  isWithinLibraryImportSourceByteBudget,
  LIBRARY_IMPORT_BUDGET,
} from '../../../src/services/library-import-budget';
import {
  classifyLibraryImportSourceAdmission,
  planLibraryImportBatches,
} from '../../../src/services/library-import-planner';

describe('library import request-byte planning', () => {
  it('applies the 8 MiB source ceiling to multi-file batches, not singleton files', () => {
    const budget = { ...LIBRARY_IMPORT_BUDGET, maxSourceBytesPerBatch: 8 };

    expect(isWithinLibraryImportSourceByteBudget(1, 9, budget)).toBe(true);
    const singleton = { file: new File(['x'.repeat(9)], 'large-singleton.sgf') };
    expect(classifyLibraryImportSourceAdmission(9, singleton, budget).kind).toBe('admitted');
    expect(isWithinLibraryImportSourceByteBudget(2, 8, budget)).toBe(true);
    expect(isWithinLibraryImportSourceByteBudget(2, 9, budget)).toBe(false);
    expect(isWithinLibraryImportSourceByteBudget(1, Number.MAX_SAFE_INTEGER + 1, budget)).toBe(false);
  });
  it('uses the same UTF-8 byte semantics as TextEncoder, including adversarial Unicode', () => {
    const samples = [
      '\u0000\u0001\u0008\t\n\f\r',
      '"\\',
      '\u2028\u2029',
      'astral: 😀 🦉',
      '\ud800',
      '\udc00',
    ];

    for (const sample of samples) {
      expect(utf8ByteLength(sample)).toBe(new TextEncoder().encode(sample).byteLength);
    }
  });

  it('admits a source larger than the multi-file batch budget as a singleton when request-bound', async () => {
    const file = new File(['x'.repeat(9)], 'large-singleton.sgf');
    const [work] = [...planLibraryImportBatches([{ file }], {
      ...LIBRARY_IMPORT_BUDGET,
      maxSourceBytesPerBatch: 8,
    })];
    expect(work?.kind).toBe('batch');
    if (work?.kind === 'batch') {
      expect(work.sources).toEqual([{ file }]);
      expect(work.sourceBytes).toBe(9);
    }
  });

  it('keeps the conservative planner estimate at or above the exact serialized body size', async () => {
    const rawContent = '\u0000\u0001\u0008\t\n\f\r"\\\u2028\u2029😀';
    const file = new File([rawContent], 'adversarial.sgf');
    const source: LibraryImportSource = { file };
    const [work] = [...planLibraryImportBatches([source], LIBRARY_IMPORT_BUDGET)];

    expect(work?.kind).toBe('batch');
    if (work?.kind !== 'batch') return;

    const serialized = JSON.stringify({
      games: [{
        raw_content: await file.text(),
        source_path: null,
      }],
    });
    expect(work.estimatedRequestBytes).toBeGreaterThanOrEqual(utf8ByteLength(serialized));
    expect(utf8ByteLength(serialized)).toBe(new TextEncoder().encode(serialized).byteLength);
  });
});
