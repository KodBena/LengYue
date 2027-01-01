/**
 * SGF performance fixtures pin workload shape, not just file existence.
 * License: Public Domain (The Unlicense).
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseAndLoadSgf } from '../../../src/engine/sgf-load';
import {
  getEngineGraphWitness,
  getSgfGraphWitness,
} from '../../../src/engine/sgf-load-witness';
import type { SgfLoadObserver, SgfLoadPhase } from '../../../src/engine/sgf-load-observer';

const observer: SgfLoadObserver = {
  measure<T>(_phase: SgfLoadPhase, operation: () => T): T {
    return operation();
  },
  measureAsync<T>(_phase: SgfLoadPhase, operation: () => Promise<T>): Promise<T> {
    return operation();
  },
  record(): void {},
};

describe('SGF layout benchmark fixtures', () => {
  it('pins the single-fork high-fan-out graph shape', () => {
    const fixturePath = resolve(
      dirname(fileURLToPath(import.meta.url)),
      '../../../performance/sgf-load/fixtures/shared/high-fanout.sgf',
    );
    const content = readFileSync(fixturePath, 'utf8');
    const loaded = parseAndLoadSgf(content, observer);
    if (loaded.astWitness.kind !== 'measured') {
      throw new Error('Fixture load did not return its structural AST witness.');
    }

    const witness = getSgfGraphWitness(
      loaded.board,
      loaded.astWitness.firstGameTreeAstNodeCount,
    );

    const engineWitness = getEngineGraphWitness(loaded.board);

    expect(witness.engineNodeCount).toBe(1049);
    expect(engineWitness.engineNodeCount).toBe(1049);
    expect(engineWitness.structuralChecksum).toBe(witness.structuralChecksum);
    expect(witness.firstGameTreeAstNodeCount).toBe(1050);
    expect(witness.mainLineMoveCount).toBe(24);
    expect(witness.variationNodeCount).toBe(1024);
    expect(witness.branchingNodeCount).toBe(1);
    expect(witness.fanOutDistribution['129']).toBe(1);
    expect(witness.maximumDepth).toBe(24);
  });
});
