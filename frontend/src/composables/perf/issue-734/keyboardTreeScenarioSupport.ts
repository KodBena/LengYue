/**
 * src/composables/perf/keyboardTreeScenarioSupport.ts
 *
 * Shared fixture, timing and lifecycle primitives for the independent #734
 * keyboard and tree-rendering scenarios. Workload-specific state machines
 * remain in their own modules.
 *
 * License: Public Domain (The Unlicense)
 */
import { nextTick } from 'vue';
import { activeBoard, acquireActiveBoardLease, boardsById, closeBoard } from '../../../store';
import { getActiveVariationPath } from '../../../engine/util';
import { getSgfGraphWitness } from '../../../engine/sgf-load-witness';
import { loadSgfFile } from '../../sgf/loadSgfFile';
import type { BoardId, BoardState } from '../../.../types';
import type { ScenarioContext } from '../types';

const VARIATION_RICH_FIXTURE_URL =
  '/performance/sgf-load/fixtures/shared/variation-rich.sgf';
const DEFAULT_WARMUPS = 1;
const DEFAULT_REPETITIONS = 5;

export interface KeyboardTreeScenarioOptions {
  readonly keyboardRepeats?: number;
  readonly keyboardInitialDelayMs?: number;
  readonly keyboardRepeatHz?: number;
  readonly expansionCycles?: number;
  readonly warmups?: number;
  readonly repetitions?: number;
}

export interface BenchmarkFixture {
  readonly boardId: BoardId;
  readonly board: BoardState;
  readonly firstGameTreeAstNodeCount: number;
  readonly graphWitness: ReturnType<typeof getSgfGraphWitness>;
}

export interface NumericSummary {
  readonly sampleCount: number;
  readonly median: number | null;
  readonly p90: number | null;
}

export function percentile(values: readonly number[], fraction: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)] ?? null;
}

export function summarize(values: readonly number[]): NumericSummary {
  return {
    sampleCount: values.length,
    median: percentile(values, 0.5),
    p90: percentile(values, 0.9),
  };
}

export function requireInteger(
  value: number,
  label: string,
  minimum: number,
): number {
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw new RangeError(`${label} must be a safe integer >= ${minimum}; received ${value}.`);
  }
  return value;
}

export function requirePositiveFinite(value: number, label: string): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${label} must be finite and positive; received ${value}.`);
  }
  return value;
}

export function resolveCommonOptions(options: KeyboardTreeScenarioOptions) {
  return {
    warmups: requireInteger(options.warmups ?? DEFAULT_WARMUPS, 'warmups', 0),
    repetitions: requireInteger(options.repetitions ?? DEFAULT_REPETITIONS, 'repetitions', 5),
  };
}

export function browserEnvironment() {
  return {
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    hardwareConcurrency: navigator.hardwareConcurrency || null,
    viewport: {
      width: window.innerWidth,
      height: window.innerHeight,
    },
    deviceScaleFactor: window.devicePixelRatio,
  };
}

export function frame(): Promise<void> {
  return new Promise(resolve => requestAnimationFrame(() => resolve()));
}

export async function settleTwoFrames(): Promise<void> {
  await nextTick();
  await frame();
  await frame();
}

export async function waitUntil(deadline: number): Promise<void> {
  const remainingMs = deadline - performance.now();
  if (remainingMs > 0) {
    await new Promise<void>(resolve => window.setTimeout(resolve, remainingMs));
  }
}

export async function loadVariationRichFixture(ctx: ScenarioContext): Promise<BenchmarkFixture> {
  if (ctx.store.workspaceLoadState.kind !== 'loaded') {
    throw new Error('#734 benchmark requires the workspace hydration gate to be loaded.');
  }
  const response = await fetch(VARIATION_RICH_FIXTURE_URL, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(
      `#734 fixture fetch failed (${response.status}): ${VARIATION_RICH_FIXTURE_URL}`,
    );
  }
  const content = await response.text();
  const file = new File([content], 'issue-734-variation-rich.sgf', {
    type: 'application/x-go-sgf',
  });
  const receipt = await loadSgfFile(file, { workspaceOwnership: 'ephemeral' });
  const board = boardsById.value[receipt.board.id];
  if (!board) {
    closeBoard(receipt.board.id);
    throw new Error('#734 fixture publication did not produce an indexed board.');
  }
  return {
    boardId: board.id,
    board,
    firstGameTreeAstNodeCount: receipt.firstGameTreeAstNodeCount,
    graphWitness: getSgfGraphWitness(board, receipt.firstGameTreeAstNodeCount),
  };
}

export function assertActiveBenchmarkBoard(board: BoardState, stage: string): void {
  if (activeBoard.value?.id !== board.id) {
    throw new Error(`#734 active-board lease was lost before ${stage}; refusing to measure a different board.`);
  }
}

export function mainlinePath(board: BoardState) {
  const path = getActiveVariationPath(board);
  if (path.length < 2) {
    throw new Error('#734 variation-rich fixture has no navigable mainline.');
  }
  return path;
}

export async function withFixture(
  ctx: ScenarioContext,
  run: (fixture: BenchmarkFixture) => Promise<void>,
): Promise<void> {
  let boardId: BoardId | null = null;
  let releaseActiveBoardLease: (() => void) | null = null;
  try {
    const fixture = await loadVariationRichFixture(ctx);
    boardId = fixture.boardId;
    releaseActiveBoardLease = acquireActiveBoardLease(boardId);
    ctx.nav.home();
    await settleTwoFrames();
    await run(fixture);
  } finally {
    releaseActiveBoardLease?.();
    if (boardId !== null && boardsById.value[boardId] !== undefined) {
      try {
        closeBoard(boardId);
      } finally {
        await settleTwoFrames();
      }
    }
  }
}
