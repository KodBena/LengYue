/**
 * Representation-specific SGF node cardinalities.
 *
 * The parsed AST and normalized engine graph are different structures: the
 * loader can hoist/normalize syntax while building the engine graph. Their
 * counts are therefore intentionally non-interchangeable even though both
 * erase to JSON numbers.
 *
 * License: Public Domain (The Unlicense).
 */
declare const sgfAstNodeCountBrand: unique symbol;
declare const engineNodeCountBrand: unique symbol;

export type SgfAstNodeCount = number & {
  readonly [sgfAstNodeCountBrand]: true;
};

export type EngineNodeCount = number & {
  readonly [engineNodeCountBrand]: true;
};

function requirePositiveSafeCount(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError(label + ' must be a positive safe integer.');
  }
  return value;
}

/** Sole constructor for a syntactic node count in the parsed SGF AST. */
export function makeSgfAstNodeCount(value: number): SgfAstNodeCount {
  return requirePositiveSafeCount(value, 'SGF AST node count') as SgfAstNodeCount;
}

/** Sole constructor for a node count in the normalized engine graph. */
export function makeEngineNodeCount(value: number): EngineNodeCount {
  return requirePositiveSafeCount(value, 'Engine graph node count') as EngineNodeCount;
}

// Compile-time invariant: these representation-layer counts must remain
// mutually non-assignable even though both erase to JavaScript numbers.
type IsAssignable<From, To> = [From] extends [To] ? true : false;
type AssertFalse<T extends false> = T;
export type SgfNodeCountRepresentationSeparation = readonly [
  AssertFalse<IsAssignable<SgfAstNodeCount, EngineNodeCount>>,
  AssertFalse<IsAssignable<EngineNodeCount, SgfAstNodeCount>>,
];

