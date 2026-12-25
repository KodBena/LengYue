// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { parseAndLoadSgf } from '../../../src/engine/sgf-load';
import { loadSgfDetailed } from '../../../src/engine/sgf-loader';
import { getSgfGraphWitness } from '../../../src/engine/sgf-load-witness';
import type { SgfLoadObserver, SgfLoadPhase } from '../../../src/engine/sgf-load-observer';

const SMALL_BRANCHING_SGF =
  '(;FF[4]GM[1]CA[UTF-8]SZ[9]KM[6.5]RU[Japanese];AB[ee]PL[B];B[aa](;W[bb];B[cc])(;W[bc];B[cb]))';

describe('shared SGF parse/load instrumentation', () => {
  it('records parser, transform, normalisation, and full-hydration as separate phases', () => {
    const phases: SgfLoadPhase[] = [];
    const observer: SgfLoadObserver = {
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

    const loaded = parseAndLoadSgf(SMALL_BRANCHING_SGF, observer);
    const witness = getSgfGraphWitness(loaded.board, loaded.parsedAstNodeCount);

    expect(phases).toEqual([
      'sgf-parse',
      'ast-to-engine-transform',
      'leading-setup-normalization',
      'full-graph-hydration',
    ]);
    expect(loaded.parsedAstNodeCount).toBe(7);
    expect(witness).toMatchObject({
      parsedAstNodeCount: 7,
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

  it('produces a stable structural checksum independent of freshly minted NodeIds', () => {
    const first = parseAndLoadSgf(SMALL_BRANCHING_SGF);
    const second = parseAndLoadSgf(SMALL_BRANCHING_SGF);

    expect(first.board.id).not.toBe(second.board.id);
    expect(getSgfGraphWitness(first.board, first.parsedAstNodeCount).structuralChecksum)
      .toBe(getSgfGraphWitness(second.board, second.parsedAstNodeCount).structuralChecksum);
  });

  it('rejects malformed parser output at the engine boundary', () => {
    expect(() => loadSgfDetailed([])).toThrow(/non-empty collection/);
    expect(() => loadSgfDetailed([{ data: { B: 'aa' }, children: [] }]))
      .toThrow(/not a string list/);
  });
});
