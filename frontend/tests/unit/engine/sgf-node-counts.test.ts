/**
 * Representation-specific SGF cardinality contracts.
 * License: Public Domain (The Unlicense).
 */
import { describe, expect, it } from 'vitest';
import {
  makeEngineNodeCount,
  makeSgfAstNodeCount,
} from '../../../src/engine/sgf-node-counts';

describe('SGF representation node counts', () => {
  it('retains the numeric wire representation while using distinct static types', () => {
    const astCount = makeSgfAstNodeCount(1050);
    const engineCount = makeEngineNodeCount(1049);

    expect(astCount).toBe(1050);
    expect(engineCount).toBe(1049);
    expect(JSON.stringify({ astCount, engineCount })).toBe(
      '{"astCount":1050,"engineCount":1049}',
    );
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])(
    'refuses invalid AST count %s',
    value => {
      expect(() => makeSgfAstNodeCount(value)).toThrow(
        'SGF AST node count must be a positive safe integer.',
      );
    },
  );

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])(
    'refuses invalid engine graph count %s',
    value => {
      expect(() => makeEngineNodeCount(value)).toThrow(
        'Engine graph node count must be a positive safe integer.',
      );
    },
  );
});
