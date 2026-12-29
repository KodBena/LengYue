// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { parseAndLoadSgf } from '../../../src/engine/sgf-load';
import { loadSgfDetailed } from '../../../src/engine/sgf-loader';
import { getSgfGraphWitness } from '../../../src/engine/sgf-load-witness';
import type { SgfLoadObserver, SgfLoadPhase } from '../../../src/engine/sgf-load-observer';

const SMALL_BRANCHING_SGF =
  '(;FF[4]GM[1]CA[UTF-8]SZ[9]KM[6.5]RU[Japanese];AB[ee]PL[B];B[aa](;W[bb];B[cc])(;W[bc];B[cb]))';
const MULTI_GAME_SGF =
  '(;FF[4]GM[1]SZ[9];B[aa])(;FF[4]GM[1]SZ[9];B[bb];W[cc])';

function createObserver(phases: SgfLoadPhase[] = []): SgfLoadObserver {
  return {
    measure<T>(phase: SgfLoadPhase, operation: () => T): T {
      phases.push(phase);
      return operation();
    },
    async measureAsync<T>(phase: SgfLoadPhase, operation: () => Promise<T>): Promise<T> {
      phases.push(phase);
      return operation();
    },
    record(): void {},
  };
}

describe('shared SGF parse/load instrumentation', () => {
  it('records parser, transform, normalisation, and full-hydration as separate phases', () => {
    const phases: SgfLoadPhase[] = [];
    const observer = createObserver(phases);

    const loaded = parseAndLoadSgf(SMALL_BRANCHING_SGF, observer);
    if (loaded.astWitness.kind !== 'measured') {
      throw new Error('Observed SGF load must return the AST witness.');
    }
    const witness = getSgfGraphWitness(
      loaded.board,
      loaded.astWitness.firstGameTreeAstNodeCount,
    );

    expect(phases).toEqual([
      'sgf-parse',
      'ast-to-engine-transform',
      'ast-structural-witness',
      'leading-setup-normalization',
      'full-graph-hydration',
    ]);
    expect(loaded.astWitness.firstGameTreeAstNodeCount).toBe(7);
    expect(witness).toMatchObject({
      firstGameTreeAstNodeCount: 7,
      engineNodeCount: 6,
      mainLineMoveCount: 3,
      mainLineNodeCount: 4,
      variationNodeCount: 2,
      branchingNodeCount: 1,
      maximumDepth: 3,
      moveNodeCount: 5,
      setupOnlyNodeCount: 1,
      otherNodeCount: 0,
    });
    expect(witness.fanOutDistribution).toEqual({ '0': 2, '1': 3, '2': 1 });
  });

  it('does not perform AST witness traversal on an ordinary unobserved load', () => {
    const loaded = parseAndLoadSgf(SMALL_BRANCHING_SGF);
    expect(loaded.astWitness).toEqual({ kind: 'not-requested' });
  });

  it('produces a stable structural checksum independent of freshly minted NodeIds', () => {
    const observer = createObserver();
    const first = parseAndLoadSgf(SMALL_BRANCHING_SGF, observer);
    const second = parseAndLoadSgf(SMALL_BRANCHING_SGF, observer);

    if (first.astWitness.kind !== 'measured' || second.astWitness.kind !== 'measured') {
      throw new Error('Observed SGF loads must return AST witnesses.');
    }
    expect(first.board.id).not.toBe(second.board.id);
    expect(getSgfGraphWitness(first.board, first.astWitness.firstGameTreeAstNodeCount).structuralChecksum)
      .toBe(getSgfGraphWitness(second.board, second.astWitness.firstGameTreeAstNodeCount).structuralChecksum);
  });

  it('names the AST count as the first game tree count for multi-game collections', () => {
    const loaded = parseAndLoadSgf(MULTI_GAME_SGF, createObserver());
    if (loaded.astWitness.kind !== 'measured') {
      throw new Error('Observed SGF load must return the AST witness.');
    }
    const witness = getSgfGraphWitness(
      loaded.board,
      loaded.astWitness.firstGameTreeAstNodeCount,
    );

    expect(loaded.astWitness.firstGameTreeAstNodeCount).toBe(2);
    expect(witness).toMatchObject({
      firstGameTreeAstNodeCount: 2,
      engineNodeCount: 2,
      mainLineMoveCount: 1,
    });
  });

  it('rejects malformed parser output at the engine boundary', () => {
    expect(() => loadSgfDetailed([])).toThrow(TypeError);
    expect(() => loadSgfDetailed([{ data: { B: 'aa' }, children: [] }])).toThrow(TypeError);
  });
});
