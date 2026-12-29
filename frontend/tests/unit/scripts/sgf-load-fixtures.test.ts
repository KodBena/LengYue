// @vitest-environment node
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseAndLoadSgf } from '../../../src/engine/sgf-load';
import type { SgfLoadObserver, SgfLoadPhase } from '../../../src/engine/sgf-load-observer';
import { getSgfGraphWitness } from '../../../src/engine/sgf-load-witness';

const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const generator = resolve(frontendRoot, 'scripts/generate-sgf-load-fixtures.mjs');
const sharedFixtures = resolve(frontendRoot, 'performance/sgf-load/fixtures/shared');

const structuralWitnessObserver: SgfLoadObserver = {
  measure<T>(_phase: SgfLoadPhase, operation: () => T): T {
    return operation();
  },
  measureAsync<T>(_phase: SgfLoadPhase, operation: () => Promise<T>): Promise<T> {
    return operation();
  },
  record(): void {},
};

function requireAstNodeCount(loaded: ReturnType<typeof parseAndLoadSgf>): number {
  if (loaded.astWitness.kind !== 'measured') {
    throw new Error('Structural fixture assertions require an explicitly measured AST witness.');
  }
  return loaded.astWitness.firstGameTreeAstNodeCount;
}

function mainLineMoveTokens(board: ReturnType<typeof parseAndLoadSgf>['board']): string[] {
  const tokens: string[] = [];
  let node = board.nodes[board.rootNodeId];
  while (node) {
    if (node.move) {
      tokens.push(`${node.move.type}:${node.move.color}:${node.move.x}:${node.move.y}`);
    }
    const nextId = node.children[0];
    node = nextId ? board.nodes[nextId] : undefined;
  }
  return tokens;
}

describe('SGF load benchmark fixtures', () => {
  it('keeps benchmark fixtures outside deployed public assets', () => {
    expect(existsSync(resolve(frontendRoot, 'public/performance/sgf-load'))).toBe(false);
  });

  it('matches the checked-in fixtures to the deterministic generator', () => {
    const output = execFileSync(process.execPath, [generator, '--check'], {
      cwd: frontendRoot,
      encoding: 'utf8',
    });
    expect(output).toContain('[sgf-fixtures] verified: shared/variation-rich.sgf');
    expect(output).toContain('[sgf-fixtures] verified: shared/mainline-control.sgf');
    expect(output).toContain('[sgf-fixtures] verified: self-test/small.sgf');
  });

  it('preserves the full 9k variation graph and an identical main-line control', async () => {
    const [variationText, controlText] = await Promise.all([
      readFile(resolve(sharedFixtures, 'variation-rich.sgf'), 'utf8'),
      readFile(resolve(sharedFixtures, 'mainline-control.sgf'), 'utf8'),
    ]);
    const variationLoaded = parseAndLoadSgf(variationText, structuralWitnessObserver);
    const controlLoaded = parseAndLoadSgf(controlText, structuralWitnessObserver);
    const variation = getSgfGraphWitness(
      variationLoaded.board,
      requireAstNodeCount(variationLoaded),
    );
    const control = getSgfGraphWitness(
      controlLoaded.board,
      requireAstNodeCount(controlLoaded),
    );

    expect(variation).toMatchObject({
      firstGameTreeAstNodeCount: 9303,
      engineNodeCount: 9302,
      mainLineMoveCount: 301,
      mainLineNodeCount: 302,
      variationNodeCount: 9000,
      branchingNodeCount: 300,
      maximumDepth: 310,
      moveNodeCount: 9301,
      setupOnlyNodeCount: 1,
      otherNodeCount: 0,
      fanOutDistribution: { '0': 901, '1': 8101, '4': 300 },
    });
    expect(control).toMatchObject({
      firstGameTreeAstNodeCount: 303,
      engineNodeCount: 302,
      mainLineMoveCount: 301,
      mainLineNodeCount: 302,
      variationNodeCount: 0,
      branchingNodeCount: 0,
      maximumDepth: 301,
      moveNodeCount: 301,
      setupOnlyNodeCount: 1,
      otherNodeCount: 0,
      fanOutDistribution: { '0': 1, '1': 301 },
    });
    expect(variationLoaded.board.nodes[variationLoaded.board.rootNodeId]?.properties)
      .toEqual(controlLoaded.board.nodes[controlLoaded.board.rootNodeId]?.properties);
    expect(mainLineMoveTokens(variationLoaded.board)).toEqual(
      mainLineMoveTokens(controlLoaded.board),
    );
    expect(variation.structuralChecksum).not.toBe(control.structuralChecksum);
  });
});
