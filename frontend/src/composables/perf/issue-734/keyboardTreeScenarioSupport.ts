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
import type { SgfLoadObserver, SgfLoadPhase } from '../../../engine/sgf-load-observer';
import { loadSgfFile } from '../../sgf/loadSgfFile';
import { unregisterSgfLoadObserver } from '../../sgf/sgfLoadObserverRegistry';
import type { BoardId, BoardState } from '../../../types';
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

export class TreePhaseObserver implements SgfLoadObserver {
  private readonly samples = new Map<SgfLoadPhase, number[]>();

  public measure<T>(phase: SgfLoadPhase, operation: () => T): T {
    const startedAt = performance.now();
    try {
      return operation();
    } finally {
      this.record(phase, performance.now() - startedAt);
    }
  }

  public async measureAsync<T>(
    phase: SgfLoadPhase,
    operation: () => Promise<T>,
  ): Promise<T> {
    const startedAt = performance.now();
    try {
      return await operation();
    } finally {
      this.record(phase, performance.now() - startedAt);
    }
  }

  public record(phase: SgfLoadPhase, durationMs: number): void {
    const values = this.samples.get(phase) ?? [];
    values.push(durationMs);
    this.samples.set(phase, values);
  }

  public count(phase: SgfLoadPhase): number {
    return this.samples.get(phase)?.length ?? 0;
  }

  public take(phase: SgfLoadPhase): number[] {
    const values = this.samples.get(phase) ?? [];
    this.samples.delete(phase);
    return values;
  }

  public clear(): void {
    this.samples.clear();
  }

  public async waitFor(phase: SgfLoadPhase, minimum: number, timeoutMs = 10_000): Promise<void> {
    const deadline = performance.now() + timeoutMs;
    while (this.count(phase) < minimum && performance.now() < deadline) {
      await new Promise<void>(resolve => window.setTimeout(resolve, 16));
    }
    if (this.count(phase) < minimum) {
      throw new Error(
        `Timed out waiting for ${phase}: observed ${this.count(phase)}, expected ${minimum}.`,
      );
    }
  }
}

export interface BenchmarkFixture {
  readonly boardId: BoardId;
  readonly board: BoardState;
  readonly firstGameTreeAstNodeCount: number;
  readonly graphWitness: ReturnType<typeof getSgfGraphWitness>;
  readonly treePhaseObserver: TreePhaseObserver | null;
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

export async function loadVariationRichFixture(
  ctx: ScenarioContext,
  observeTreePhases = false,
): Promise<BenchmarkFixture> {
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
  const treePhaseObserver = observeTreePhases ? new TreePhaseObserver() : null;
  const receipt = await loadSgfFile(file, {
    workspaceOwnership: 'ephemeral',
    ...(treePhaseObserver ? { observer: treePhaseObserver } : {}),
  });
  const board = boardsById.value[receipt.board.id];
  if (!board) {
    if (treePhaseObserver) unregisterSgfLoadObserver(receipt.board.id, treePhaseObserver);
    closeBoard(receipt.board.id);
    throw new Error('#734 fixture publication did not produce an indexed board.');
  }
  try {
    return {
      boardId: board.id,
      board,
      firstGameTreeAstNodeCount: receipt.firstGameTreeAstNodeCount,
      graphWitness: getSgfGraphWitness(board, receipt.firstGameTreeAstNodeCount),
      treePhaseObserver,
    };
  } catch (error) {
    if (treePhaseObserver) unregisterSgfLoadObserver(receipt.board.id, treePhaseObserver);
    closeBoard(receipt.board.id);
    throw error;
  }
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
  options: { readonly observeTreePhases?: boolean } = {},
): Promise<void> {
  let fixture: BenchmarkFixture | null = null;
  let boardId: BoardId | null = null;
  let releaseActiveBoardLease: (() => void) | null = null;
  try {
    fixture = await loadVariationRichFixture(ctx, options.observeTreePhases ?? false);
    boardId = fixture.boardId;
    releaseActiveBoardLease = acquireActiveBoardLease(boardId);
    ctx.nav.home();
    await settleTwoFrames();
    await run(fixture);
  } finally {
    releaseActiveBoardLease?.();
    if (fixture?.treePhaseObserver && boardId !== null) {
      unregisterSgfLoadObserver(boardId, fixture.treePhaseObserver);
    }
    if (boardId !== null && boardsById.value[boardId] !== undefined) {
      try {
        closeBoard(boardId);
      } finally {
        await settleTwoFrames();
      }
    }
  }
}
