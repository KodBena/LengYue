/**
 * Shared typed memory contract for the #732 standalone Node stress witness.
 *
 * Old-space and semi-space options configure different V8 heap generations;
 * heap_size_limit observes the aggregate V8 heap ceiling. Keep those
 * quantities distinct at the type boundary.
 *
 * License: Public Domain (The Unlicense)
 */

declare const v8OldSpaceLimitMiBBrand: unique symbol;
declare const v8SemiSpaceLimitMiBBrand: unique symbol;
declare const v8TotalHeapLimitMiBBrand: unique symbol;

export type V8OldSpaceLimitMiB = number & {
  readonly [v8OldSpaceLimitMiBBrand]: 'V8OldSpaceLimitMiB';
};
export type V8SemiSpaceLimitMiB = number & {
  readonly [v8SemiSpaceLimitMiBBrand]: 'V8SemiSpaceLimitMiB';
};
export type V8TotalHeapLimitMiB = number & {
  readonly [v8TotalHeapLimitMiBBrand]: 'V8TotalHeapLimitMiB';
};

export interface SgfImportV8MemoryLimits {
  readonly oldSpaceLimitMiB: V8OldSpaceLimitMiB;
  readonly semiSpaceLimitMiB: V8SemiSpaceLimitMiB;
  readonly maxTotalHeapLimitMiB: V8TotalHeapLimitMiB;
}

export interface SgfImportV8HeapObservation {
  readonly oldSpaceLimitMiB: V8OldSpaceLimitMiB;
  readonly semiSpaceLimitMiB: V8SemiSpaceLimitMiB;
  readonly totalHeapLimitMiB: V8TotalHeapLimitMiB;
}

export const SGF_IMPORT_V8_MEMORY_LIMITS = Object.freeze({
  oldSpaceLimitMiB: 192 as V8OldSpaceLimitMiB,
  semiSpaceLimitMiB: 16 as V8SemiSpaceLimitMiB,
  maxTotalHeapLimitMiB: 256 as V8TotalHeapLimitMiB,
} satisfies SgfImportV8MemoryLimits);

const BYTES_PER_MIB = 1024 * 1024;

function readMiBFlag(args: readonly string[], flagName: string): number {
  const prefix = flagName + '=';
  let rawValue: string | undefined;

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === undefined) continue;
    if (argument === flagName) {
      rawValue = args[index + 1];
      index += 1;
    } else if (argument.startsWith(prefix)) {
      rawValue = argument.slice(prefix.length);
    }
  }

  if (rawValue === undefined || rawValue.length === 0) {
    throw new Error('Missing required Node option ' + flagName + '.');
  }
  const value = Number(rawValue);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError(
      'Node option ' + flagName + ' must be a positive safe integer MiB value.',
    );
  }
  return value;
}

/**
 * Decode the configured per-space caps and measured aggregate V8 limit.
 * Branded outputs prevent confusing a per-generation cap with the total.
 */
export function assertSgfImportV8MemoryBudget(
  execArgv: readonly string[],
  heapSizeLimitBytes: number,
): SgfImportV8HeapObservation {
  const oldSpaceLimitMiB = readMiBFlag(execArgv, '--max-old-space-size');
  const semiSpaceLimitMiB = readMiBFlag(execArgv, '--max-semi-space-size');

  if (oldSpaceLimitMiB !== SGF_IMPORT_V8_MEMORY_LIMITS.oldSpaceLimitMiB) {
    throw new RangeError(
      'SGF import witness requires --max-old-space-size=' +
        SGF_IMPORT_V8_MEMORY_LIMITS.oldSpaceLimitMiB +
        '; observed ' + oldSpaceLimitMiB + '.',
    );
  }
  if (semiSpaceLimitMiB !== SGF_IMPORT_V8_MEMORY_LIMITS.semiSpaceLimitMiB) {
    throw new RangeError(
      'SGF import witness requires --max-semi-space-size=' +
        SGF_IMPORT_V8_MEMORY_LIMITS.semiSpaceLimitMiB +
        '; observed ' + semiSpaceLimitMiB + '.',
    );
  }
  if (!Number.isSafeInteger(heapSizeLimitBytes) || heapSizeLimitBytes <= 0) {
    throw new RangeError('V8 reported an invalid total heap-size limit.');
  }

  const totalHeapLimitMiB =
    (heapSizeLimitBytes / BYTES_PER_MIB) as V8TotalHeapLimitMiB;
  if (totalHeapLimitMiB > SGF_IMPORT_V8_MEMORY_LIMITS.maxTotalHeapLimitMiB) {
    throw new RangeError(
      'SGF import witness requires a total V8 heap limit <= ' +
        SGF_IMPORT_V8_MEMORY_LIMITS.maxTotalHeapLimitMiB +
        ' MiB; observed ' + totalHeapLimitMiB.toFixed(1) +
        ' MiB. The package runner must constrain both old and semi spaces.',
    );
  }

  return {
    oldSpaceLimitMiB: oldSpaceLimitMiB as V8OldSpaceLimitMiB,
    semiSpaceLimitMiB: semiSpaceLimitMiB as V8SemiSpaceLimitMiB,
    totalHeapLimitMiB,
  };
}
