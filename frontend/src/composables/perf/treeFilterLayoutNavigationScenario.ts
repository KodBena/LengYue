/**
 * Real-SPA cursor navigation and tree-scroll evidence for issue #670.
 * The scenario visits each non-mainline leaf and returns to its fork,
 * allowing TreeWidget's ordinary cursor watcher, visibility state,
 * filter/layout, projection/render, and scroll-follow path to execute.
 *
 * License: Public Domain (The Unlicense).
 */
import { computed, nextTick } from 'vue';
import { loadSgfIntoBoard } from '../sgf/loadIntoBoard';
import { getActiveVariationPath } from '../../engine/util';
import { getEngineGraphWitness } from '../../engine/sgf-load-witness';
import { monotonicDeadlineAfter, monotonicNow } from '../../lib/timing';
import { tryUserTimingNow } from '../../utils/user-timing';
import { summarizeTimingSamples } from '../../lib/performance-statistics';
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
import { domAttributeReadiness, reactiveReadiness, scenarioWaitBudget } from './scenarioReadiness';

const SCENARIO_NAME = 'tree-filter-layout-navigation';
const OBSERVER_TIMEOUT_MS = 60_000;
const WARMUP_BRANCHES = 5;
const NAVIGATION_PROGRESS_INTERVAL = 100;
const SCROLL_CHANGE_EPSILON_PX = 0.5;

function reportProgress(
  ctx: ScenarioContext,
  enabled: boolean,
  stage: string,
  detail: Readonly<Record<string, number | string | boolean>> = {},
): void {
  if (!enabled) return;
  const record = { stage, ...detail };
  ctx.mark('progress:' + stage, record);
  console.info('PERF670_NAVIGATION_PROGRESS=' + JSON.stringify(record));
}

interface VariationTarget {
  readonly forkNodeId: NodeId;
  readonly childNodeId: NodeId;
  readonly leafNodeId: NodeId;
}

interface ScrollObservation {
  readonly deltaLeftPx: number;
  readonly deltaTopPx: number;
  readonly scrollChanged: boolean;
  readonly targetCenterVisible: boolean;
  readonly targetCenterXWithinViewportPx: number;
  readonly targetCenterYWithinViewportPx: number;
}

interface NavigationActionSample {
  readonly targetNodeId: NodeId;
  readonly dispatchMs: number;
  readonly twoFrameMs: number;
  readonly scroll: ScrollObservation;
}

interface NavigationSample {
  readonly forkNodeId: NodeId;
  readonly variationChildNodeId: NodeId;
  readonly leafNodeId: NodeId;
  readonly enter: NavigationActionSample;
  readonly returnToFork: NavigationActionSample;
}

class TreePhaseObserver implements TreeLayoutMeasurementObserver {
  private readonly samples = new Map<TreeLayoutMeasurementPhase, number[]>();
  private readonly activeAsyncSamples = new Map<TreeLayoutMeasurementPhase, number>();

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
    this.activeAsyncSamples.set(phase, (this.activeAsyncSamples.get(phase) ?? 0) + 1);
    try { return await operation(); }
    finally {
      this.record(phase, startedAt);
      this.activeAsyncSamples.set(phase, Math.max(0, (this.activeAsyncSamples.get(phase) ?? 1) - 1));
    }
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

  /**
   * Wait through the hash-fill debounce window and any active flush. The
   * quiet interval starts again after every completion, so the final report
   * cannot race a still-running owner-held async observation.
   */
  async waitForAsyncQuiescence(
    phase: TreeLayoutMeasurementPhase,
    quietMs = 300,
    timeoutMs = OBSERVER_TIMEOUT_MS,
  ): Promise<void> {
    const deadline = monotonicDeadlineAfter(monotonicNow(), timeoutMs);
    let lastCount = this.count(phase);
    let quietSince = monotonicNow();
    while (monotonicNow() < deadline) {
      await sleep(20);
      const now = monotonicNow();
      const count = this.count(phase);
      const active = this.activeAsyncSamples.get(phase) ?? 0;
      if (count !== lastCount || active > 0) quietSince = now;
      lastCount = count;
      if (active === 0 && now - quietSince >= quietMs) return;
    }
    throw new Error('Timed out waiting for ' + phase + ' to become quiescent.');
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

function clockResolutionMs(): number | null {
  let previous = tryUserTimingNow();
  if (previous === undefined) return null;
  let minimumPositiveDelta = Number.POSITIVE_INFINITY;
  for (let index = 0; index < 10_000; index += 1) {
    const current = tryUserTimingNow();
    if (current === undefined) return null;
    const delta = current - previous;
    if (delta > 0) minimumPositiveDelta = Math.min(minimumPositiveDelta, delta);
    previous = current;
  }
  return Number.isFinite(minimumPositiveDelta) ? minimumPositiveDelta : null;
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

function findRenderedNode(nodeId: NodeId): SVGGElement {
  const element = [...document.querySelectorAll<SVGGElement>('[data-tree-node-id]')]
    .find(candidate => candidate.dataset.treeNodeId === nodeId);
  if (!element) {
    throw new Error('Node ' + nodeId + ' was not present in the rendered TreeWidget projection.');
  }
  return element;
}

function findTreeViewport(rootNodeId: NodeId): HTMLElement {
  const rootElement = findRenderedNode(rootNodeId);
  const viewport = rootElement.closest<HTMLElement>('.tree-widget-outer');
  if (!viewport) {
    throw new Error('Rendered tree root is not inside the TreeWidget scroll viewport.');
  }
  return viewport;
}

function observeScrollAndTarget(
  viewport: HTMLElement,
  nodeId: NodeId,
  beforeLeft: number,
  beforeTop: number,
): ScrollObservation {
  const target = findRenderedNode(nodeId);
  if (!viewport.contains(target)) {
    throw new Error('Navigated node belongs to a different TreeWidget scroll viewport.');
  }

  const viewportRect = viewport.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  const contentLeft = viewportRect.left + viewport.clientLeft;
  const contentTop = viewportRect.top + viewport.clientTop;
  const centerX = (targetRect.left + targetRect.right) / 2;
  const centerY = (targetRect.top + targetRect.bottom) / 2;
  const targetCenterXWithinViewportPx = centerX - contentLeft;
  const targetCenterYWithinViewportPx = centerY - contentTop;
  const targetCenterVisible =
    centerX >= contentLeft &&
    centerX <= contentLeft + viewport.clientWidth &&
    centerY >= contentTop &&
    centerY <= contentTop + viewport.clientHeight;
  const deltaLeftPx = viewport.scrollLeft - beforeLeft;
  const deltaTopPx = viewport.scrollTop - beforeTop;

  if (!targetCenterVisible) {
    throw new Error(
      'Navigated node ' + nodeId + ' is rendered but its center is outside the scroll viewport.',
    );
  }

  return {
    deltaLeftPx,
    deltaTopPx,
    scrollChanged:
      Math.abs(deltaLeftPx) > SCROLL_CHANGE_EPSILON_PX ||
      Math.abs(deltaTopPx) > SCROLL_CHANGE_EPSILON_PX,
    targetCenterVisible,
    targetCenterXWithinViewportPx,
    targetCenterYWithinViewportPx,
  };
}

async function navigateAndSettle(
  ctx: ScenarioContext,
  viewport: HTMLElement,
  nodeId: NodeId,
): Promise<NavigationActionSample> {
  const beforeLeft = viewport.scrollLeft;
  const beforeTop = viewport.scrollTop;
  const dispatchStartedAt = monotonicNow();
  ctx.nav.goTo(nodeId);
  const dispatchMs = monotonicNow() - dispatchStartedAt;
  const twoFrameMs = await settleTwoFrames();
  const scroll = observeScrollAndTarget(viewport, nodeId, beforeLeft, beforeTop);
  return { targetNodeId: nodeId, dispatchMs, twoFrameMs, scroll };
}

function browserEnvironment() {
  const userAgent = navigator.userAgent;
  return {
    userAgent,
    platform: navigator.platform,
    viewport: { width: window.innerWidth, height: window.innerHeight },
    deviceScaleFactor: window.devicePixelRatio,
    observedMonotonicClockResolutionMs: clockResolutionMs(),
  };
}

export function treeFilterLayoutNavigationScenario(
  sgf: string,
  diagnostic = false,
): PerfScenario {
  return {
    name: SCENARIO_NAME,
    async run(ctx) {
      await ctx.waitFor(reactiveReadiness(
        computed(() => ctx.store.workspaceLoadState.kind === 'loaded'),
        scenarioWaitBudget('workspace hydration', OBSERVER_TIMEOUT_MS),
      ));
      reportProgress(ctx, diagnostic, 'workspace-ready');
      const observer = new TreePhaseObserver();
      const boardId = ctx.createBoard();
      registerTreeLayoutObserver(boardId, observer);
      try {
        loadSgfIntoBoard(boardId, sgf);
        const board = requireBoard(ctx, boardId);
        const graphWitness = getEngineGraphWitness(board);
        const mainlinePath = getActiveVariationPath(board);
        const targets = collectVariationTargets(board);
        if (targets.length === 0) {
          throw new Error('The tree navigation workload requires at least one non-mainline variation edge.');
        }
        reportProgress(ctx, diagnostic, 'fixture-loaded', {
          engineNodes: graphWitness.engineNodeCount,
          variationEdges: targets.length,
          mainlineMoves: graphWitness.mainLineMoveCount,
        });

        ctx.nav.home();
        reportProgress(ctx, diagnostic, 'waiting-for-tree-dom', {
          rootNodePresent: false,
        });
        await ctx.waitFor(domAttributeReadiness(
          document.documentElement,
          '[data-tree-node-id]',
          'data-tree-node-id',
          board.rootNodeId,
          scenarioWaitBudget('TreeWidget root node rendered', OBSERVER_TIMEOUT_MS),
        ));
        const viewport = findTreeViewport(board.rootNodeId);
        reportProgress(ctx, diagnostic, 'tree-dom-ready', {
          renderedNodes: document.querySelectorAll('[data-tree-node-id]').length,
        });
        await observer.waitForCount('visible-subtree-filter', 1);
        await observer.waitForCount('tree-layout', 1);
        await observer.waitForCount('node-position-hash-fill', 1);
        reportProgress(ctx, diagnostic, 'initial-layout-ready', {
          filterCount: observer.count('visible-subtree-filter'),
          layoutCount: observer.count('tree-layout'),
          hashFillCount: observer.count('node-position-hash-fill'),
        });

        const warmupCount = Math.min(WARMUP_BRANCHES, Math.max(0, targets.length - 1));
        const warmups = targets.slice(0, warmupCount);
        const measuredTargets = targets.slice(warmupCount);
        const hashFillCountBeforeWarmup = observer.count('node-position-hash-fill');
        for (const target of warmups) {
          await navigateAndSettle(ctx, viewport, target.leafNodeId);
          await navigateAndSettle(ctx, viewport, target.forkNodeId);
        }

        if (
          warmups.length > 0 &&
          observer.count('node-position-hash-fill') <= hashFillCountBeforeWarmup
        ) {
          await observer.waitForCount('node-position-hash-fill', hashFillCountBeforeWarmup + 1);
        }
        observer.clearSynchronousPhases();
        reportProgress(ctx, diagnostic, 'warmup-complete', {
          warmupEdges: warmupCount,
          measuredEdges: measuredTargets.length,
        });

        const navigationSamples: NavigationSample[] = [];
        const measuredStartedAt = monotonicNow();
        reportProgress(ctx, diagnostic, 'variation-navigation-start', {
          total: measuredTargets.length,
          completed: 0,
        });
        await ctx.measure('variation-navigation', async () => {
          for (const target of measuredTargets) {
            const enter = await navigateAndSettle(ctx, viewport, target.leafNodeId);
            const returnToFork = await navigateAndSettle(ctx, viewport, target.forkNodeId);
            navigationSamples.push({
              forkNodeId: target.forkNodeId,
              variationChildNodeId: target.childNodeId,
              leafNodeId: target.leafNodeId,
              enter,
              returnToFork,
            });
            const completed = navigationSamples.length;
            if (completed % NAVIGATION_PROGRESS_INTERVAL === 0 || completed === measuredTargets.length) {
              reportProgress(ctx, diagnostic, 'variation-navigation-progress', {
                completed,
                total: measuredTargets.length,
                elapsedMs: monotonicNow() - measuredStartedAt,
                filterCount: observer.count('visible-subtree-filter'),
                layoutCount: observer.count('tree-layout'),
              });
            }
          }
        });
        const measuredDurationMs = monotonicNow() - measuredStartedAt;

        await observer.waitForAsyncQuiescence('node-position-hash-fill');
        reportProgress(ctx, diagnostic, 'hash-fill-quiescent', {
          hashFillCount: observer.count('node-position-hash-fill'),
        });
        // Snapshot the variation-navigation phase before the separate return
        // to root and mainline autonav pass; those operations must not pollute
        // the cursor-to-variation filter/layout distributions.
        const phases = observer.snapshot();

        const mainlineLeafId = mainlinePath[mainlinePath.length - 1];
        if (!mainlineLeafId) throw new Error('SGF fixture has no active mainline leaf.');
        await navigateAndSettle(ctx, viewport, mainlineLeafId);
        await navigateAndSettle(ctx, viewport, board.rootNodeId);
        const activePathStartedAt = monotonicNow();
        await ctx.measure('active-line-navigation', () => ctx.autonav());
        const activePathDurationMs = monotonicNow() - activePathStartedAt;
        reportProgress(ctx, diagnostic, 'mainline-navigation-complete', {
          steps: mainlinePath.length > 0 ? mainlinePath.length - 1 : 0,
          durationMs: activePathDurationMs,
        });

        const filterSamples = phases['visible-subtree-filter'] ?? [];
        const layoutSamples = phases['tree-layout'] ?? [];
        if (filterSamples.length === 0 || filterSamples.length !== layoutSamples.length) {
          throw new Error(
            'TreeWidget observer did not produce paired filter/layout samples: ' +
            filterSamples.length + ' filter, ' + layoutSamples.length + ' layout.',
          );
        }

        const actionSamples = navigationSamples.flatMap(sample => [
          sample.enter,
          sample.returnToFork,
        ]);
        const scrollChanges = actionSamples.filter(sample => sample.scroll.scrollChanged);
        const result = {
          schemaVersion: 1,
          scenario: SCENARIO_NAME,
          environment: browserEnvironment(),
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
            scrollChangeThresholdPx: SCROLL_CHANGE_EPSILON_PX,
          },
          variationNavigation: {
            samples: navigationSamples,
            enterDispatch: summarizeTimingSamples(navigationSamples.map(sample => sample.enter.dispatchMs)),
            enterTwoFrame: summarizeTimingSamples(navigationSamples.map(sample => sample.enter.twoFrameMs)),
            returnDispatch: summarizeTimingSamples(navigationSamples.map(sample => sample.returnToFork.dispatchMs)),
            returnTwoFrame: summarizeTimingSamples(navigationSamples.map(sample => sample.returnToFork.twoFrameMs)),
          },
          scrolling: {
            actionCount: actionSamples.length,
            scrollChangeCount: scrollChanges.length,
            scrollChangeRatio: actionSamples.length === 0 ? null : scrollChanges.length / actionSamples.length,
            deltaLeft: summarizeTimingSamples(actionSamples.map(sample => Math.abs(sample.scroll.deltaLeftPx))),
            deltaTop: summarizeTimingSamples(actionSamples.map(sample => Math.abs(sample.scroll.deltaTopPx))),
            allNavigatedNodeCentersVisible: actionSamples.every(sample => sample.scroll.targetCenterVisible),
          },
          activeLineNavigation: {
            durationMs: activePathDurationMs,
            steps: mainlinePath.length > 0 ? mainlinePath.length - 1 : 0,
          },
          treeLayoutPhases: {
            pairedRecomputeCount: filterSamples.length,
            visibleSubtreeFilter: summarizeTimingSamples(filterSamples),
            treeLayout: summarizeTimingSamples(layoutSamples),
            nodePositionHashFill: summarizeTimingSamples(phases['node-position-hash-fill'] ?? []),
          },
          renderedTreeNodeCount: document.querySelectorAll('[data-tree-node-id]').length,
        };
        reportProgress(ctx, diagnostic, 'scenario-complete', {
          measuredVariationEdges: navigationSamples.length,
          measuredDurationMs,
          pairedRecomputeCount: filterSamples.length,
        });
        ctx.mark('tree-filter-layout-navigation-result', result);
        console.info('PERF670_NAVIGATION_RESULT=' + JSON.stringify(result));
      } finally {
        unregisterTreeLayoutObserver(boardId, observer);
      }
    },
  };
}
