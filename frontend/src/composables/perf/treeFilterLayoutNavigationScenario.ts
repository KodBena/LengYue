/**
 * Real-SPA cursor navigation and tree-scroll evidence for issue #670.
 * The scenario visits every non-mainline child from the fixed SGF workload,
 * allowing TreeWidget's ordinary cursor watcher, visibility state, filter,
 * layout, node projection, render, and scroll-follow path to run.
 *
 * License: Public Domain (The Unlicense).
 */
import { nextTick } from 'vue';
import { loadSgfIntoBoard } from '../sgf/loadIntoBoard';
import { getActiveVariationPath } from '../../engine/util';
import { getSgfGraphWitness } from '../../engine/sgf-load-witness';
import { monotonicDeadlineAfter, monotonicNow } from '../../lib/timing';
import { tryUserTimingNow } from '../../utils/user-timing';
import type { BoardId, BoardState, NodeId } from '../../types';
import type { PerfScenario, ScenarioContext } from './types';
import {
  registerTreeLayoutObserver,
  unregisterTreeLayoutObserver,
} from './treeLayoutObserverRegistry';
import type {
  TreeLayoutMeasurementObserver,
  TreeLayoutMeasurementPhase,
} from '../../engine/tree-layout-observer';

const SCENARIO_NAME = 'tree-filter-layout-navigation';
const OBSERVER_TIMEOUT_MS = 60_000;
const WARMUP_BRANCHES = 5;

interface VariationTarget {
  readonly forkNodeId: NodeId;
  readonly childNodeId: NodeId;
  readonly leafNodeId: NodeId;
}

interface NavigationSample {
  readonly forkNodeId: NodeId;
  readonly variationChildNodeId: NodeId;
  readonly leafNodeId: NodeId;
  readonly enterDispatchMs: number;
  readonly enterTwoFrameMs: number;
  readonly returnDispatchMs: number;
  readonly returnTwoFrameMs: number;
}

class TreePhaseObserver implements TreeLayoutMeasurementObserver {
  private readonly samples = new Map<TreeLayoutMeasurementPhase, number[]>();

  private timestamp(): number {
    const value = tryUserTimingNow();
    if (value === undefined) {
      throw new Error('The host monotonic clock is unavailable; refusing an unmeasured tree phase.');
    }
    return value;
  }

  private record(phase: TreeLayoutMeasurementPhase, startedAt: number): void {
    const durationMs = this.timestamp() - startedAt;
    if (!Number.isFinite(durationMs) || durationMs < 0) {
      throw new Error('Tree phase observer produced an invalid duration.');
    }
    const values = this.samples.get(phase) ?? [];
    values.push(durationMs);
    this.samples.set(phase, values);
  }

  measure<T>(phase: TreeLayoutMeasurementPhase, operation: () => T): T {
    const startedAt = this.timestamp();
    try { return operation(); }
    finally { this.record(phase, startedAt); }
  }

  async measureAsync<T>(
    phase: TreeLayoutMeasurementPhase,
    operation: () => Promise<T>,
  ): Promise<T> {
    const startedAt = this.timestamp();
    try { return await operation(); }
    finally { this.record(phase, startedAt); }
  }

  count(phase: TreeLayoutMeasurementPhase): number {
    return this.samples.get(phase)?.length ?? 0;
  }

  clearSynchronousPhases(): void {
    this.samples.delete('visible-subtree-filter');
    this.samples.delete('tree-layout');
  }

  snapshot(): Readonly<Record<string, readonly number[]>> {
    return Object.fromEntries(
      [...this.samples.entries()].map(([phase, values]) => [phase, [...values]]),
    );
  }

  async waitForCount(
    phase: TreeLayoutMeasurementPhase,
    minimum: number,
    timeoutMs = OBSERVER_TIMEOUT_MS,
  ): Promise<void> {
    const deadline = monotonicDeadlineAfter(monotonicNow(), timeoutMs);
    while (this.count(phase) < minimum && monotonicNow() < deadline) {
      await sleep(16);
    }
    if (this.count(phase) < minimum) {
      throw new Error(
        'Timed out waiting for ' + phase + ': observed ' + this.count(phase) +
        ', expected at least ' + minimum + '.',
      );
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => window.setTimeout(resolve, ms));
}

function frame(): Promise<void> {
  return new Promise(resolve => requestAnimationFrame(() => resolve()));
}

async function settleTwoFrames(): Promise<number> {
  const startedAt = monotonicNow();
  await nextTick();
  await frame();
  await frame();
  return monotonicNow() - startedAt;
}

function percentile(values: readonly number[], fraction: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)] ?? null;
}

function summarize(values: readonly number[]) {
  return {
    sampleCount: values.length,
    medianMs: percentile(values, 0.5),
    p90Ms: percentile(values, 0.9),
    minimumMs: values.length > 0 ? Math.min(...values) : null,
    maximumMs: values.length > 0 ? Math.max(...values) : null,
  };
}

function leafAlongMainline(nodes: BoardState['nodes'], startNodeId: NodeId): NodeId {
  let currentNodeId = startNodeId;
  for (;;) {
    const node = nodes[currentNodeId];
    if (!node) throw new Error('Variation target references missing node ' + currentNodeId + '.');
    const nextNodeId = node.children[0];
    if (nextNodeId === undefined) return currentNodeId;
    currentNodeId = nextNodeId;
  }
}

function collectVariationTargets(board: BoardState): VariationTarget[] {
  const targets: VariationTarget[] = [];
  const pending: NodeId[] = [board.rootNodeId];
  const visited = new Set<NodeId>();
  while (pending.length > 0) {
    const forkNodeId = pending.pop();
    if (forkNodeId === undefined) throw new Error('Variation traversal stack underflow.');
    if (visited.has(forkNodeId)) {
      throw new Error('Source graph repeats node identity ' + forkNodeId + '.');
    }
    visited.add(forkNodeId);
    const node = board.nodes[forkNodeId];
    if (!node) throw new Error('Source graph is missing node ' + forkNodeId + '.');
    for (let index = 1; index < node.children.length; index += 1) {
      const childNodeId = node.children[index];
      if (childNodeId === undefined) throw new Error('Empty variation child at ' + forkNodeId + '.');
      targets.push({
        forkNodeId,
        childNodeId,
        leafNodeId: leafAlongMainline(board.nodes, childNodeId),
      });
    }
    for (let index = node.children.length - 1; index >= 0; index -= 1) {
      const childNodeId = node.children[index];
      if (childNodeId !== undefined) pending.push(childNodeId);
    }
  }
  return targets;
}

function requireBoard(ctx: ScenarioContext, boardId: BoardId): BoardState {
  const board = ctx.store.boards.find(candidate => candidate.id === boardId);
  if (!board) throw new Error('Scenario board disappeared before navigation measurement.');
  return board;
}

async function navigateAndSettle(
  ctx: ScenarioContext,
  nodeId: NodeId,
): Promise<{ dispatchMs: number; twoFrameMs: number }> {
  const dispatchStartedAt = monotonicNow();
  ctx.nav.goTo(nodeId);
  const dispatchMs = monotonicNow() - dispatchStartedAt;
  const twoFrameMs = await settleTwoFrames();
  const rendered = [...document.querySelectorAll<HTMLElement>('[data-tree-node-id]')]
    .some(element => element.dataset.treeNodeId === nodeId);
  if (!rendered) {
    throw new Error('Navigated node ' + nodeId + ' was not present in the rendered TreeWidget projection.');
  }
  return { dispatchMs, twoFrameMs };
}

export function treeFilterLayoutNavigationScenario(sgf: string): PerfScenario {
  return {
    name: SCENARIO_NAME,
    async run(ctx) {
      await ctx.waitFor(() => ctx.store.workspaceLoadState.kind === 'loaded');
      const observer = new TreePhaseObserver();
      const boardId = ctx.createBoard();
      registerTreeLayoutObserver(boardId, observer);
      try {
        loadSgfIntoBoard(boardId, sgf);
        const hashFillCountBeforeInitialRender = observer.count('node-position-hash-fill');
        const board = requireBoard(ctx, boardId);
        const graphWitness = getSgfGraphWitness(board, 0);
        const mainlinePath = getActiveVariationPath(board);
        const targets = collectVariationTargets(board);

        ctx.nav.home();
        await ctx.waitFor(() =>
          [...document.querySelectorAll<HTMLElement>('[data-tree-node-id]')].some(
            element => element.dataset.treeNodeId === board.rootNodeId,
          ),
        );
        await observer.waitForCount('visible-subtree-filter', 1);
        await observer.waitForCount('tree-layout', 1);
        await observer.waitForCount('node-position-hash-fill', hashFillCountBeforeInitialRender + 1);

        const warmupCount = Math.min(WARMUP_BRANCHES, Math.max(0, targets.length - 1));
        const warmups = targets.slice(0, warmupCount);
        const measuredTargets = targets.slice(warmupCount);
        const hashFillCountBeforeWarmup = observer.count('node-position-hash-fill');
        for (const target of warmups) {
          await navigateAndSettle(ctx, target.leafNodeId);
          await navigateAndSettle(ctx, target.forkNodeId);
        }

        if (warmups.length > 0 && observer.count('node-position-hash-fill') <= hashFillCountBeforeWarmup) {
          await observer.waitForCount('node-position-hash-fill', hashFillCountBeforeWarmup + 1);
        }
        const warmupHashFillCount = observer.count('node-position-hash-fill');
        observer.clearSynchronousPhases();

        const navigationSamples: NavigationSample[] = [];
        const measuredStartedAt = monotonicNow();
        await ctx.measure('variation-navigation', async () => {
          for (const target of measuredTargets) {
            const enter = await navigateAndSettle(ctx, target.leafNodeId);
            const back = await navigateAndSettle(ctx, target.forkNodeId);
            navigationSamples.push({
              forkNodeId: target.forkNodeId,
              variationChildNodeId: target.childNodeId,
              leafNodeId: target.leafNodeId,
              enterDispatchMs: enter.dispatchMs,
              enterTwoFrameMs: enter.twoFrameMs,
              returnDispatchMs: back.dispatchMs,
              returnTwoFrameMs: back.twoFrameMs,
            });
          }
        });
        const measuredDurationMs = monotonicNow() - measuredStartedAt;

        const measuredHashFillCount = observer.count('node-position-hash-fill');
        if (measuredTargets.length > 0 && measuredHashFillCount <= warmupHashFillCount) {
          await observer.waitForCount('node-position-hash-fill', warmupHashFillCount + 1);
        }
        await settleTwoFrames();

        const mainlineLeafId = mainlinePath[mainlinePath.length - 1];
        if (!mainlineLeafId) throw new Error('SGF fixture has no active mainline leaf.');
        await navigateAndSettle(ctx, mainlineLeafId);
        await navigateAndSettle(ctx, board.rootNodeId);
        const activePathSamples: number[] = [];
        const activePathStartedAt = monotonicNow();
        await ctx.measure('active-line-navigation', () => ctx.autonav());
        activePathSamples.push(monotonicNow() - activePathStartedAt);

        const phases = observer.snapshot();
        const result = {
          schemaVersion: 1,
          scenario: SCENARIO_NAME,
          fixture: {
            rootNodeId: board.rootNodeId,
            engineNodeCount: graphWitness.engineNodeCount,
            mainLineMoveCount: graphWitness.mainLineMoveCount,
            variationNodeCount: graphWitness.variationNodeCount,
            branchingNodeCount: graphWitness.branchingNodeCount,
            maximumDepth: graphWitness.maximumDepth,
            fanOutDistribution: graphWitness.fanOutDistribution,
            structuralChecksum: graphWitness.structuralChecksum,
            activePathLength: mainlinePath.length,
          },
          protocol: {
            totalVariationEdges: targets.length,
            warmupVariationEdges: warmupCount,
            measuredVariationEdges: measuredTargets.length,
            navigationActionsPerVariation: 2,
            settleFramesPerAction: 2,
            measuredDurationMs,
            hashFillIsConcurrentAndReportedSeparately: true,
          },
          variationNavigation: {
            samples: navigationSamples,
            enterDispatch: summarize(navigationSamples.map(sample => sample.enterDispatchMs)),
            enterTwoFrame: summarize(navigationSamples.map(sample => sample.enterTwoFrameMs)),
            returnDispatch: summarize(navigationSamples.map(sample => sample.returnDispatchMs)),
            returnTwoFrame: summarize(navigationSamples.map(sample => sample.returnTwoFrameMs)),
          },
          activeLineNavigation: {
            autonavDurationMs: activePathSamples[0] ?? null,
            steps: mainlinePath.length > 0 ? mainlinePath.length - 1 : 0,
          },
          treeLayoutPhases: {
            visibleSubtreeFilter: summarize(phases['visible-subtree-filter'] ?? []),
            treeLayout: summarize(phases['tree-layout'] ?? []),
            nodePositionHashFill: summarize(phases['node-position-hash-fill'] ?? []),
          },
          renderedTreeNodeCount: document.querySelectorAll('[data-tree-node-id]').length,
        };
        ctx.mark('tree-filter-layout-navigation-result', result);
        console.info('PERF670_NAVIGATION_RESULT=' + JSON.stringify(result));
      } finally {
        unregisterTreeLayoutObserver(boardId, observer);
      }
    },
  };
}
