// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import {
  assertSgfImportV8MemoryBudget,
  SGF_IMPORT_V8_MEMORY_LIMITS,
} from '../../../scripts/sgf-import-memory-contract';

const MIB = 1024 * 1024;
const EXPECTED_FLAGS = [
  '--max-old-space-size=192',
  '--max-semi-space-size=16',
] as const;

describe('SGF import V8 memory contract', () => {
  it('distinguishes generation limits from the measured total heap limit', () => {
    const observed = assertSgfImportV8MemoryBudget(EXPECTED_FLAGS, 240 * MIB);
    expect(observed).toEqual({
      oldSpaceLimitMiB: 192,
      semiSpaceLimitMiB: 16,
      totalHeapLimitMiB: 240,
    });
    expect(SGF_IMPORT_V8_MEMORY_LIMITS.maxTotalHeapLimitMiB).toBe(256);
  });

  it('rejects a missing old-space cap', () => {
    expect(() =>
      assertSgfImportV8MemoryBudget(['--max-semi-space-size=16'], 240 * MIB),
    ).toThrow('--max-old-space-size');
  });

  it('rejects an old-space cap that differs from the declared contract', () => {
    expect(() =>
      assertSgfImportV8MemoryBudget(
        ['--max-old-space-size=256', '--max-semi-space-size=16'],
        288 * MIB,
      ),
    ).toThrow('--max-old-space-size=192');
  });

  it('rejects an unbounded or changed semi-space setting', () => {
    expect(() =>
      assertSgfImportV8MemoryBudget(
        ['--max-old-space-size=192', '--max-semi-space-size=32'],
        288 * MIB,
      ),
    ).toThrow('--max-semi-space-size=16');
  });

  it('rejects a total heap limit above the aggregate budget', () => {
    expect(() =>
      assertSgfImportV8MemoryBudget(EXPECTED_FLAGS, 288 * MIB),
    ).toThrow('total V8 heap limit <= 256 MiB');
  });

  it('refuses invalid heap statistics', () => {
    expect(() =>
      assertSgfImportV8MemoryBudget(EXPECTED_FLAGS, Number.NaN),
    ).toThrow('invalid total heap-size limit');
  });

  it('keeps the actual Node runtime total heap below the aggregate budget', () => {
    const oldSpaceFlag =
      '--max-old-space-size=' + SGF_IMPORT_V8_MEMORY_LIMITS.oldSpaceLimitMiB;
    const semiSpaceFlag =
      '--max-semi-space-size=' + SGF_IMPORT_V8_MEMORY_LIMITS.semiSpaceLimitMiB;
    const probe = [
      oldSpaceFlag,
      semiSpaceFlag,
      '-p',
      'require("node:v8").getHeapStatistics().heap_size_limit',
    ];
    const child = spawnSync(process.execPath, probe, { encoding: 'utf8' });

    if (child.error !== undefined) throw child.error;
    expect(child.signal).toBeNull();
    expect(child.status).toBe(0);

    const measuredTotalHeapBytes = Number(child.stdout.trim());
    expect(Number.isSafeInteger(measuredTotalHeapBytes)).toBe(true);
    expect(measuredTotalHeapBytes).toBeGreaterThan(0);
    expect(measuredTotalHeapBytes).toBeLessThanOrEqual(
      SGF_IMPORT_V8_MEMORY_LIMITS.maxTotalHeapLimitMiB * MIB,
    );
  });

});
